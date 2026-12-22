import { create } from 'zustand';
import * as THREE from 'three';
import { resolveLiveDryShoreLootPosition } from '../data/worldRegionsStore';
import {
  AirdropChestEntity,
  BearTrapEntity,
  BossArena,
  BossEntity,
  BossMudPuddle,
  BossSkill,
  ChatMessage,
  ConnectionStatus,
  DifficultyConfig,
  DroppedItem,
  EnemyEntity,
  EnemyKind,
  EnemyState,
  ExplosivePodEntity,
  FloatingDamage,
  GameMode,
  KillFeedItem,
  MeshVfxEntity,
  PerkId,
  PlayerKdaEntry,
  PlayerMatchStats,
  PlayerState,
  PlayerStats,
  ProjectileEntity,
  PublicRoomInfo,
  RingVfx,
  RoomMode,
  RoomPlayerMeta,
  SlashVfx,
  SmokeCloudEntity,
  SpectatorCameraMode,
  TacticalItemKind,
  ToxicFogState,
  WeaponData,
  WindShrineEntity,
  WorldNetSnapshot,
  ZoneId,
} from '../types/game';
import {
  computeSingleLevelEnhanceDelta,
  computeWeaponSellPrice,
  createEmptyBowFallback,
  createUnarmedMeleeFallback,
  ensureWeaponDurability,
  getEffectiveWeaponCritBonus,
  getEffectiveWeaponDamageBonus,
  getEffectiveWeaponMaxDurability,
  getForgeStoneCost,
  getForgeSuccessRate,
  getForgeUpgradeCost,
  getWeaponBaseDamage,
  getStarterWeaponsForCharacter,
  withLiveWeaponConfig,
} from '../data/weapons';
import {
  canCharacterUseWeapon,
  resolveWeaponSlotForCharacter,
  type CharacterDefinition,
} from '../../shared/characterTypes.mjs';
import { WEAPON_CLASS_META, type ItemWeaponClass } from '../../shared/itemAssetTypes.mjs';
import { getActiveCharacterDef } from './useCharacterStore';
import { GameBalanceConfig, getLiveGameConfig, subscribeGameConfig } from '../data/gameConfig';
import { getLiveCreatureAssetById } from './useCreatureAssetStore';
import {
  buildWeaponDataFromItemDef,
  getLiveItemAssetById,
  getLiveItemCatalog,
  getLivePrimaryCurrency,
  resolveItemDefForWeapon,
  rollCatalogWeaponDrop,
} from './useItemAssetStore';
import { applyStaminaRestore } from '../../shared/staminaEngine.mjs';
import { emitGameplayEvent } from '../systems/gameplayEventBus';
import type { NpcBarterCost, NpcBountyQuest, NpcBlessingStat } from '../../shared/npcTypes.mjs';
import type { NearbyShopStationInfo, StationServiceKind } from '../data/dynamicMapAssets';
import {
  getActivePlayerWeaponArt,
  getScaledDodgeCooldownMs,
  getScaledWeaponArtCooldownMs,
  getWeaponDisplayName,
  MAX_TORCHES,
  PERK_CATALOG,
  PERK_LEVEL_MILESTONES,
  rollPerkChoices,
  SHOP_PRICES,
  TORCH_DURATION_MS,
} from '../data/perks';
import {
  computeScaledEnemyStats,
  createDistributedEnemies,
  createEnemyFromSpawn,
  createPvpInitialEnemies,
  ENEMY_TEMPLATES,
  INITIAL_ENEMY_SPAWNS,
} from '../data/enemies';
import {
  generateDynamicWorldAsync,
  generateTutorialWorldBundle,
  getActiveBossArenas,
  getActiveExplosivePods,
  getActiveWindShrines,
  getBushIdAt,
  getWorldHalfSizeForPlayers,
  OPEN_WORLD_BOSS_META,
  PLAYER_SPAWN,
  getActiveWorldHalfSize,
  setActiveBossArenas,
  setActiveSmokeCloudsForStealth,
  SHRINE_CENTER,
  STEALTH_BREAK_DURATION_MS,
} from '../data/worldLayout';
import { buildOpenWorldPortals } from '../data/portals';
import {
  getActiveAuthUser,
  getOrCreateProfileId,
  OpenWorldSaveData,
  SavedPlayerProgress,
  saveOpenWorldProgress,
} from '../net/dbClient';
import {
  computeScaledBossStats,
  DIFFICULTY_PRESETS,
  loadSavedDifficulty,
  sanitizeDifficultyConfig,
  saveDifficulty,
} from '../data/difficulty';
import {
  hasCompletedTutorial,
  Language,
  loadSavedLanguage,
  markTutorialCompleted,
  PERK_TEXT_I18N,
  saveLanguage,
  TUTORIAL_LANDMARKS,
  TUTORIAL_STEPS,
} from '../i18n/translations';
import { gameRefs, triggerCameraShake, triggerHitStop } from './gameRefs';
import {
  removePooledProjectile,
  resetAllVfxPools,
  spawnPooledFloatingDamage,
  spawnPooledMeshVfx,
  spawnPooledProjectile,
  spawnPooledRing,
  spawnPooledSlash,
} from './vfxPool';
import { soundEngine } from '../utils/audio';
import { provokeEnemyRuntime } from '../utils/enemyAi';
import { multiplayerClient } from '../net/multiplayerClient';
import {
  cycleGraphicsQuality,
  getDefaultGraphicsQuality,
  GraphicsQuality,
  saveGraphicsQuality,
} from '../utils/graphicsQuality';

export const PVP_MAX_LEVEL = 15;
export const SPAWN_PROTECTION_MS = 5000;

// Module-level scratch structures for 20Hz applyServerSimTick (zero per-tick GC allocations)
const SIM_ENEMY_STATES: EnemyState[] = [
  'IDLE',
  'PATROL',
  'CHASE',
  'TELEGRAPH',
  'ATTACK',
  'HURT',
  'DEAD',
];
const SIM_BOSS_SKILLS: BossSkill[] = [
  'NONE',
  'GROUND_SLAM',
  'BOULDER_THROW',
  'RING_OF_BLIGHT',
  'MIRE_SPIT',
];
const _simEnemyTupleById = new Map<string, unknown[]>();
const _simExistingEnemyById = new Map<string, EnemyEntity>();
const _simBossTupleById = new Map<string, unknown[]>();
const _simExistingBossById = new Map<string, BossEntity>();

function pushImmediatePlayerState(state: GameStoreState): void {
  if ((state.mode !== 'COOP' && state.mode !== 'PVP') || !state.roomCode) return;
  const now = performance.now();
  const p = gameRefs.playerPosition;
  const v = gameRefs.playerVelocity;
  multiplayerClient.sendPlayerState({
    position: [
      Number(p.x.toFixed(2)),
      Number(p.y.toFixed(2)),
      Number(p.z.toFixed(2)),
    ],
    velocity: [Number(v.x.toFixed(2)), Number(v.z.toFixed(2))],
    yaw: Number(gameRefs.playerYaw.toFixed(3)),
    playerState: state.playerState,
    hp: state.player.currentHp,
    maxHp: state.player.maxHp,
    level: state.player.level,
    meleeColor: state.player.equippedMelee.colorHex,
    meleeType: state.player.equippedMelee.type,
    meleeRarity: state.player.equippedMelee.rarity,
    meleeItemDefId: state.player.equippedMelee.itemDefId,
    meleeModelUrl: state.player.equippedMelee.modelUrl,
    bowColor: state.player.equippedBow.colorHex,
    bowItemDefId: state.player.equippedBow.itemDefId,
    bowModelUrl: state.player.equippedBow.modelUrl,
    isAttacking: gameRefs.isAttackingLocal,
    usingBow: gameRefs.usingBowLocal,
    isDodging: gameRefs.isDodgingLocal,
    comboStep: gameRefs.comboStepLocal,
    hurtFlash: now < gameRefs.playerHurtFlashUntil,
    stealthBroken: now < gameRefs.stealthBrokenUntil,
    inStealth: Boolean(gameRefs.localBushId) && now >= gameRefs.stealthBrokenUntil,
    isSpawnProtected: now < gameRefs.spawnProtectionUntil,
    isDowned: state.playerState === 'DOWNED',
    downedRemainingSec:
      state.playerState === 'DOWNED' && gameRefs.downedUntil > now
        ? Number(((gameRefs.downedUntil - now) / 1000).toFixed(1))
        : 0,
    isRooted: now < gameRefs.rootedUntil,
    hasWindBuff: now < gameRefs.windBuffUntil || now < gameRefs.windStepUntil,
    torchActive: now < gameRefs.torchUntil,
    inForge: state.forgeOpen || state.pendingPerkChoices.length > 0,
    damageDealt: gameRefs.matchDamageDealt,
    damageTaken: gameRefs.matchDamageTaken,
    healingDone: gameRefs.matchHealingDone,
    deaths: gameRefs.matchDeaths,
    deathCause: gameRefs.deathCause,
  }, true);
}

function createInitialMatchStats(): PlayerMatchStats {
  return {
    damageDealt: 0,
    damageTaken: 0,
    healingDone: 0,
    deaths: 0,
    deathCause: null,
  };
}

function resetLocalMatchStatsRefs(): PlayerMatchStats {
  gameRefs.matchDamageDealt = 0;
  gameRefs.matchDamageTaken = 0;
  gameRefs.matchHealingDone = 0;
  gameRefs.matchDeaths = 0;
  gameRefs.lastDamageSource = null;
  gameRefs.deathCause = null;
  return createInitialMatchStats();
}

export function calcExpToNextLevel(level: number): number {
  return Math.floor(100 * Math.pow(level, 1.5));
}

export function getEffectiveMaxStamina(
  level: number,
  cfg: GameBalanceConfig = getLiveGameConfig(),
  explicitCharDef?: CharacterDefinition | null
): number {
  const lvDelta = Math.max(0, Math.round(level || 1) - 1);
  const activeChar = explicitCharDef !== undefined ? explicitCharDef : getActiveCharacterDef();
  const baseMaxStamina =
    activeChar?.baseStats?.maxStamina !== undefined && activeChar.baseStats.maxStamina > 0
      ? activeChar.baseStats.maxStamina
      : cfg.stamina.maxStamina;
  return Math.max(20, Math.round(baseMaxStamina + lvDelta * cfg.stamina.maxStaminaPerLevel));
}

export function getMaxInventorySlots(
  level: number,
  cfg: GameBalanceConfig = getLiveGameConfig()
): number {
  const lvDelta = Math.max(0, Math.round(level || 1) - 1);
  const raw = cfg.inventory.baseSlots + lvDelta * cfg.inventory.slotsPerLevel;
  return Math.max(4, Math.min(cfg.inventory.maxSlotsCap, Math.round(raw)));
}

export function getUsedInventorySlots(player: Pick<PlayerStats, 'inventory' | 'potions' | 'torches' | 'tacticalItems' | 'itemBag'>): number {
  let slots = player.inventory.length;
  if (player.potions > 0) slots += 1;
  if (player.torches > 0) slots += 1;
  if (player.tacticalItems.some((t) => t === 'SMOKE_BOMB')) slots += 1;
  if (player.tacticalItems.some((t) => t === 'BEAR_TRAP')) slots += 1;
  const bag = player.itemBag ?? {};
  const keys = Object.keys(bag);
  for (let i = 0; i < keys.length; i++) {
    if ((bag[keys[i]] ?? 0) > 0) slots += 1;
  }
  return slots;
}

export function canPlayerFitDroppedItem(
  player: Pick<PlayerStats, 'level' | 'inventory' | 'potions' | 'torches' | 'tacticalItems' | 'itemBag'>,
  item: Pick<DroppedItem, 'type' | 'itemId'>
): boolean {
  if (item.type === 'EMBER' || item.type === 'CURRENCY') return true;
  const maxSlots = getMaxInventorySlots(player.level);
  const usedSlots = getUsedInventorySlots(player);
  if (item.type === 'POTION') {
    return player.potions > 0 || usedSlots < maxSlots;
  }
  if (item.type === 'MANA_STONE' || item.type === 'ITEM') {
    const def = getLiveItemAssetById(item.itemId);
    if (def?.itemType === 'AMMO') return true;
    if (def?.itemType === 'TORCH') {
      return player.torches > 0 || usedSlots < maxSlots;
    }
    const key = item.itemId || 'mana_stone_fragment';
    const existingQty = (player.itemBag ?? {})[key] ?? 0;
    return existingQty > 0 || usedSlots < maxSlots;
  }
  if (item.type === 'WEAPON') {
    return usedSlots < maxSlots;
  }
  return usedSlots < maxSlots;
}

function computeLivePlayerBaseStats(
  level: number,
  perks: PerkId[],
  cfg: GameBalanceConfig = getLiveGameConfig(),
  explicitCharDef?: CharacterDefinition | null
) {
  const pCfg = cfg.player;
  const activeChar = explicitCharDef !== undefined ? explicitCharDef : getActiveCharacterDef();
  const cStats = activeChar?.baseStats;
  const charBaseMaxHp = cStats && cStats.maxHp > 0 ? cStats.maxHp : pCfg.baseMaxHp;
  const charBaseAttack = cStats && cStats.baseAtk > 0 ? cStats.baseAtk : pCfg.baseAttack;
  const charBaseDefense = cStats && cStats.baseDef >= 0 ? cStats.baseDef : pCfg.baseDefense;
  const charBaseMoveSpeed = cStats && cStats.moveSpeed > 0 ? cStats.moveSpeed : pCfg.baseMoveSpeed;
  const charCritChance = cStats && cStats.critRate >= 0 ? cStats.critRate : pCfg.baseCritChance;
  const charCritMultiplier = cStats && cStats.critMult > 0 ? cStats.critMult : pCfg.baseCritMultiplier;

  const lvDelta = Math.max(0, Math.round(level || 1) - 1);
  const hasLightArmor = perks.includes('LIGHT_ARMOR');
  const preArmorMaxHp = charBaseMaxHp + lvDelta * 20;
  const maxHp = hasLightArmor
    ? preArmorMaxHp + Math.max(15, Math.round(preArmorMaxHp * 0.15))
    : preArmorMaxHp;
  const baseAttack = charBaseAttack + lvDelta * 4;
  const defense = charBaseDefense + lvDelta * 1 + (hasLightArmor ? 3 : 0);
  const maxStamina = getEffectiveMaxStamina(level, cfg, activeChar);
  return {
    maxHp,
    maxStamina,
    baseAttack,
    defense,
    moveSpeed: charBaseMoveSpeed,
    critChance: charCritChance,
    critMultiplier: charCritMultiplier,
  };
}

function createInitialPlayerStats(): PlayerStats {
  const cfg = getLiveGameConfig();
  const activeChar = getActiveCharacterDef();
  const liveStats = computeLivePlayerBaseStats(1, [], cfg, activeChar);
  const maxStam = liveStats.maxStamina;
  const starters = getStarterWeaponsForCharacter(activeChar);
  const primDef = getLiveItemAssetById(starters.primary.itemDefId || starters.primary.id);
  const secDef = getLiveItemAssetById(starters.secondary.itemDefId || starters.secondary.id);
  const starterMelee = primDef ? withLiveWeaponConfig(buildWeaponDataFromItemDef(primDef)) : starters.primary;
  const starterBow = secDef ? withLiveWeaponConfig(buildWeaponDataFromItemDef(secDef)) : starters.secondary;
  gameRefs.staminaState.current = maxStam;
  gameRefs.staminaState.max = maxStam;
  gameRefs.staminaState.isExhausted = false;
  gameRefs.staminaState.exhaustedUntil = 0;
  gameRefs.staminaState.isSprinting = false;
  return {
    level: 1,
    exp: 0,
    expToNextLevel: calcExpToNextLevel(1),
    maxHp: liveStats.maxHp,
    currentHp: liveStats.maxHp,
    baseAttack: liveStats.baseAttack,
    defense: liveStats.defense,
    moveSpeed: liveStats.moveSpeed,
    critChance: liveStats.critChance,
    critMultiplier: liveStats.critMultiplier,
    embers: 0,
    stamina: maxStam,
    maxStamina: maxStam,
    isExhausted: false,
    potions: 2,
    arrows: 15,
    maxArrows: 15,
    torches: 0,
    maxTorches: MAX_TORCHES,
    equippedMelee: starterMelee,
    equippedBow: starterBow,
    inventory: [starterMelee, starterBow],
    tacticalItems: [],
    itemBag: {
      item_stamina_tonic: 2,
      item_whetstone: 1,
      item_enhance_stone_common: 2,
    },
    perks: [],
  };
}

const VALID_SAVED_WEAPON_TYPES = new Set<string>([
  'SWORD',
  'GREATSWORD',
  'BOW',
  'STAFF',
  'SPEAR',
  'DAGGER',
  'SHIELD',
  'CROSSBOW',
  'THROWING',
  'ORB',
  'GRIMOIRE',
]);

function sanitizeSavedWeapon(raw: unknown, fallback: WeaponData): WeaponData {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  const rawType = typeof r.type === 'string' ? r.type.toUpperCase().trim() : '';
  const type = VALID_SAVED_WEAPON_TYPES.has(rawType) ? (rawType as WeaponData['type']) : fallback.type;
  const rarity =
    r.rarity === 'COMMON' || r.rarity === 'RARE' || r.rarity === 'EPIC' || r.rarity === 'LEGENDARY'
      ? r.rarity
      : fallback.rarity;
  return {
    id: typeof r.id === 'string' && r.id ? r.id : fallback.id,
    name: typeof r.name === 'string' && r.name ? r.name : fallback.name,
    type,
    rarity,
    damageBonus: Number.isFinite(Number(r.damageBonus)) ? Number(r.damageBonus) : fallback.damageBonus,
    attackSpeedMultiplier: Number.isFinite(Number(r.attackSpeedMultiplier))
      ? Number(r.attackSpeedMultiplier)
      : fallback.attackSpeedMultiplier,
    critChanceBonus: Number.isFinite(Number(r.critChanceBonus))
      ? Number(r.critChanceBonus)
      : fallback.critChanceBonus,
    range: Number.isFinite(Number(r.range)) ? Number(r.range) : fallback.range,
    colorHex: typeof r.colorHex === 'string' && r.colorHex ? r.colorHex : fallback.colorHex,
    upgradeLevel: Number.isFinite(Number(r.upgradeLevel)) ? Number(r.upgradeLevel) : fallback.upgradeLevel ?? 0,
    baseDamageBonus: Number.isFinite(Number(r.baseDamageBonus))
      ? Number(r.baseDamageBonus)
      : fallback.baseDamageBonus,
    baseCritChanceBonus: Number.isFinite(Number(r.baseCritChanceBonus))
      ? Number(r.baseCritChanceBonus)
      : fallback.baseCritChanceBonus,
    baseMaxDurability: Number.isFinite(Number(r.baseMaxDurability))
      ? Number(r.baseMaxDurability)
      : fallback.baseMaxDurability,
    enhanceBonusAtk: Number.isFinite(Number(r.enhanceBonusAtk))
      ? Number(r.enhanceBonusAtk)
      : fallback.enhanceBonusAtk,
    enhanceBonusCrit: Number.isFinite(Number(r.enhanceBonusCrit))
      ? Number(r.enhanceBonusCrit)
      : fallback.enhanceBonusCrit,
    enhanceBonusDurability: Number.isFinite(Number(r.enhanceBonusDurability))
      ? Number(r.enhanceBonusDurability)
      : fallback.enhanceBonusDurability,
    itemDefId: typeof r.itemDefId === 'string' && r.itemDefId ? r.itemDefId : fallback.itemDefId,
    modelUrl: typeof r.modelUrl === 'string' && r.modelUrl ? r.modelUrl : fallback.modelUrl,
    iconUrl: typeof r.iconUrl === 'string' ? r.iconUrl : fallback.iconUrl,
    hasDurability: typeof r.hasDurability === 'boolean' ? r.hasDurability : fallback.hasDurability,
    currentDurability: Number.isFinite(Number(r.currentDurability)) ? Number(r.currentDurability) : fallback.currentDurability,
    maxDurability: Number.isFinite(Number(r.maxDurability)) ? Number(r.maxDurability) : fallback.maxDurability,
    durabilityLossPerHit: Number.isFinite(Number(r.durabilityLossPerHit)) ? Number(r.durabilityLossPerHit) : fallback.durabilityLossPerHit,
  };
}

function createBossForArena(
  arena: BossArena,
  totalArenas: number,
  partySize: number,
  difficulty: DifficultyConfig,
  mode: GameMode = 'SOLO'
): BossEntity {
  const stats = computeScaledBossStats(partySize, difficulty);
  const creatureDef = getLiveCreatureAssetById(arena.creatureId);
  const isOpenWorldTiered = totalArenas >= 4 && mode !== 'PVP';
  const meta = isOpenWorldTiered ? OPEN_WORLD_BOSS_META[arena.index] : undefined;
  const hpMult = arena.hpMult ?? meta?.hpTierMult ?? 1;
  const atkMult = arena.atkMult ?? meta?.atkTierMult ?? 1;
  const baseMaxHp = creatureDef
    ? Math.round(creatureDef.combat.maxHp * difficulty.bossHpMult * (1 + Math.max(0, partySize - 1) * 0.4))
    : stats.maxHp;
  const baseAttack = creatureDef
    ? Math.round(creatureDef.combat.attack * difficulty.bossAtkMult)
    : stats.attack;
  const scaledHp = Math.max(50, Math.round(baseMaxHp * hpMult));
  const scaledAtk = Math.max(4, Math.round(baseAttack * atkMult));
  const baseExp = creatureDef ? creatureDef.rewards.expReward : stats.expReward;
  const scaledExp = Math.round(baseExp * (0.9 + 0.15 * hpMult));
  const spawnX = arena.center[0];
  const spawnZ = arena.center[1] - 2.5;
  const resolvedName =
    arena.customName ||
    creatureDef?.name.vi ||
    meta?.bossName ||
    (totalArenas > 1
      ? `Ancient Forest Guardian ${arena.romanNumeral}`
      : 'Ancient Forest Guardian');
  return {
    id: arena.arenaId,
    arenaId: arena.arenaId,
    arenaIndex: arena.index,
    arenaCenter: [...arena.center] as [number, number],
    name: resolvedName,
    active: false,
    defeated: false,
    phase: 1,
    phase2Threshold: creatureDef ? creatureDef.skills.phase2HpThreshold : stats.phase2Threshold,
    hp: scaledHp,
    maxHp: scaledHp,
    attack: scaledAtk,
    defense: creatureDef ? creatureDef.combat.defense : stats.defense,
    expReward: scaledExp,
    position: [spawnX, 0, spawnZ],
    state: 'IDLE',
    currentSkill: 'NONE',
    telegraphPos: [arena.center[0], 0, arena.center[1]],
    telegraphTargets: [],
    telegraphRadius: 3.5,
    telegraphProgress: 0,
    summonedMinions: false,
    hurtFlashUntil: 0,
    creatureId: arena.creatureId,
    regionId: arena.regionId,
    modelUrl: creatureDef?.modelUrl,
    scale: creatureDef?.transform.defaultScale,
    tintHex: creatureDef?.transform.tintHex || undefined,
    respawnSec: arena.respawnSec ?? creatureDef?.rewards.respawnSec ?? 0,
    title: creatureDef?.title?.vi || undefined,
  };
}

function resetBossRuntimeMaps(bosses: BossEntity[]): void {
  gameRefs.bossPositions.clear();
  gameRefs.bossYaws.clear();
  gameRefs.bossTargetPositions.clear();
  gameRefs.bossTargetYaws.clear();
  gameRefs.bossNetTargets.clear();
  gameRefs.optimisticBossHitAt.clear();
  gameRefs.bossKnockbacks.clear();
  gameRefs.bossBurns.clear();
  gameRefs.lockedBossArenaId = null;
  gameRefs.isLockedInBossArena = false;
  gameRefs.bossBurn.until = 0;
  gameRefs.bossKnockback.set(0, 0, 0);

  for (const b of bosses) {
    const pos = new THREE.Vector3(b.position[0], b.position[1], b.position[2]);
    gameRefs.bossPositions.set(b.id, pos);
    gameRefs.bossTargetPositions.set(b.id, pos.clone());
    gameRefs.bossYaws.set(b.id, 0);
    gameRefs.bossTargetYaws.set(b.id, 0);
    gameRefs.bossKnockbacks.set(b.id, new THREE.Vector3());
  }
  const first = bosses[0];
  if (first) {
    gameRefs.bossPosition.set(first.position[0], first.position[1], first.position[2]);
    gameRefs.bossTargetPos.set(first.position[0], first.position[1], first.position[2]);
    gameRefs.bossYaw = 0;
    gameRefs.bossTargetYaw = 0;
  }
}

function createInitialBosses(
  arenas: BossArena[] = getActiveBossArenas(),
  partySize = 1,
  difficulty: DifficultyConfig = DIFFICULTY_PRESETS.NORMAL,
  mode: GameMode = 'SOLO'
): BossEntity[] {
  const list = arenas.map((a) => createBossForArena(a, arenas.length, partySize, difficulty, mode));
  resetBossRuntimeMaps(list);
  return list;
}

function createInitialBoss(difficulty: DifficultyConfig = DIFFICULTY_PRESETS.NORMAL): BossEntity {
  const firstArena = getActiveBossArenas()[0] ?? {
    arenaId: 'boss-1',
    index: 0,
    romanNumeral: 'I',
    center: [...SHRINE_CENTER] as [number, number],
    radius: 13.5,
    wallRadius: 14.8,
    isAwakened: false,
    isCleared: false,
  };
  return createBossForArena(firstArena, 1, 1, difficulty);
}

function createInitialFog(
  center: [number, number] = [0, 0],
  active = false,
  playerCount = 2,
  mode: GameMode = 'PVP'
): ToxicFogState {
  const maxR = Math.round(getWorldHalfSizeForPlayers(playerCount, mode) * 1.32);
  return {
    active,
    centerX: center[0],
    centerZ: center[1],
    radius: maxR,
    nextRadius: Math.round(maxR * 0.65),
    phase: 1,
    shrinking: false,
    elapsedSec: 0,
    damagePerSec: 4,
  };
}

function createInitialEnemies(
  difficulty: DifficultyConfig = DIFFICULTY_PRESETS.NORMAL,
  totalPlayerLevel = 1
): EnemyEntity[] {
  return INITIAL_ENEMY_SPAWNS.map((spawn) =>
    createEnemyFromSpawn(spawn, false, difficulty, undefined, totalPlayerLevel)
  );
}

function computeTotalPlayersLevel(state: {
  mode: GameMode;
  tutorialMode: boolean;
  myPlayerId: string | null;
  player: { level: number };
  roomPlayers: RoomPlayerMeta[];
}): number {
  if (state.tutorialMode || state.mode === 'SOLO') {
    return Math.max(1, state.player.level);
  }
  let sum = Math.max(1, state.player.level);
  let count = 1;
  const seen = new Set<string>();
  if (state.myPlayerId) seen.add(state.myPlayerId);

  for (let i = 0; i < state.roomPlayers.length; i++) {
    const member = state.roomPlayers[i];
    if (seen.has(member.id)) continue;
    seen.add(member.id);
    const live = gameRefs.remotePlayers.get(member.id);
    sum += Math.max(1, live?.level ?? member.level ?? 1);
    count += 1;
  }
  for (const [id, rp] of gameRefs.remotePlayers.entries()) {
    if (seen.has(id)) continue;
    seen.add(id);
    sum += Math.max(1, rp.level ?? 1);
    count += 1;
  }
  return Math.max(1, Math.round(sum / count));
}

let uidCounter = 1;
const nextUid = (prefix: string) => `${prefix}-${Date.now()}-${uidCounter++}`;
const DEFAULT_NICKNAME = `Warden-${Math.floor(100 + Math.random() * 900)}`;

export interface MultiplayerPatch {
  mode?: GameMode;
  roomMode?: RoomMode;
  connectionStatus?: ConnectionStatus;
  myPlayerId?: string | null;
  playerName?: string;
  cloakColor?: string;
  roomCode?: string | null;
  isHost?: boolean;
  roomPlayers?: RoomPlayerMeta[];
  publicRooms?: PublicRoomInfo[];
  roomError?: string | null;
  roomNotice?: string | null;
  pvpLeaderboard?: PlayerKdaEntry[];
  pvpMatchEnded?: boolean;
  pvpWinnerName?: string | null;
  difficultyConfig?: DifficultyConfig;
}

export interface RoomToast {
  id: string;
  kind: 'DISCONNECT' | 'LEAVE' | 'JOIN' | 'SELF_DISCONNECT';
  title: string;
  subtitle?: string;
  cloakColor?: string;
  createdAt: number;
  expiresAt: number;
}

export interface GameStoreState {
  // Dynamic Map Generation state
  mapSeed: number;
  worldVersion: number;
  mapGenerating: boolean;
  mapGenProgress: number;
  mapGenMessage: string;
  difficultyConfig: DifficultyConfig;

  // Core gameplay flags
  language: Language;
  tutorialMode: boolean;
  tutorialStep: number;
  tutorialCompleted: boolean;
  started: boolean;
  gameOver: boolean;
  victory: boolean;
  victoryDismissed: boolean;
  inventoryOpen: boolean;
  forgeOpen: boolean;
  pauseOpen: boolean;
  portalModalOpen: boolean;
  muted: boolean;
  graphicsQuality: GraphicsQuality;
  currentZone: ZoneId;
  chestOpened: boolean;
  levelUpBannerUntil: number;
  lastLevelReached: number;
  nearbyLootId: string | null;
  nearbyChest: boolean;
  nearbyForge: boolean;
  nearbyPortalId: string | null;
  nearbyAirdropId: string | null;
  nearbyDownedPlayerId: string | null;
  unlockedPortals: string[];
  lastSavedAt: string | null;
  isSavingProgress: boolean;
  holdActionLabel: string | null;
  holdActionProgress: number;
  eventBannerText: string | null;
  eventBannerUntil: number;
  pendingPerkChoices: PerkId[];
  perkFlashUntil: number;
  perkFlashColor: string;
  inStealthBush: boolean;
  isSwimming: boolean;
  isDrowning: boolean;
  swimWaterDepth: 'NONE' | 'SHALLOW' | 'DEEP';
  inMudSlow: boolean;
  inBossMud: boolean;
  stealthBrokenUntil: number;
  spawnProtectionUntil: number;
  rootedUntil: number;
  windBuffUntil: number;
  windStepUntil: number;
  downedUntil: number | null;
  shrineLit: boolean;
  isNight: boolean;
  dayNightRemainingSec: number;
  torchActiveUntil: number;
  torchDurationMs: number;
  resetCounter: number;

  // Multiplayer (Co-op & PvP Battle Royale, max 5 players/room)
  mode: GameMode;
  roomMode: RoomMode;
  connectionStatus: ConnectionStatus;
  myPlayerId: string | null;
  playerName: string;
  cloakColor: string;
  roomCode: string | null;
  isHost: boolean;
  maxPlayers: number;
  roomPlayers: RoomPlayerMeta[];
  publicRooms: PublicRoomInfo[];
  roomError: string | null;
  roomNotice: string | null;
  roomToasts: RoomToast[];
  chatMessages: ChatMessage[];
  coopRespawnAt: number | null;
  localInActiveBossFight: boolean;

  // PvP Toxic Fog, KDA & Spectator Mode
  pvpFog: ToxicFogState;
  fogExposureSec: number;
  pvpLeaderboard: PlayerKdaEntry[];
  pvpMatchEnded: boolean;
  pvpWinnerName: string | null;
  killFeed: KillFeedItem[];
  isSpectating: boolean;
  spectatingPlayerId: string | null;
  spectatorCameraMode: SpectatorCameraMode;

  // Player
  player: PlayerStats;
  localMatchStats: PlayerMatchStats;
  playerState: PlayerState;
  comboStep: number;
  dodgeCooldownUntil: number;
  dodgeCooldownDurationMs: number;
  attackCooldownUntil: number;
  attackCooldownDurationMs: number;
  bowCooldownUntil: number;
  bowCooldownDurationMs: number;
  weaponArtCooldownUntil: number;
  weaponArtCooldownDurationMs: number;
  arrowRegenStartedAt: number | null;
  arrowRegenDurationMs: number;

  // Entities
  enemies: EnemyEntity[];
  boss: BossEntity;
  bosses: BossEntity[];
  bossArenas: BossArena[];
  bossMudPuddles: BossMudPuddle[];
  explosivePods: ExplosivePodEntity[];
  windShrines: WindShrineEntity[];
  smokeClouds: SmokeCloudEntity[];
  bearTraps: BearTrapEntity[];
  airdropChests: AirdropChestEntity[];
  droppedItems: DroppedItem[];
  projectiles: (ProjectileEntity & { cosmeticOnly?: boolean })[];

  // VFX
  floatingDamages: FloatingDamage[];
  slashEffects: SlashVfx[];
  ringEffects: RingVfx[];
  meshEffects: MeshVfxEntity[];

  // Map Generation & Launch
  setDifficultyConfig: (cfg: DifficultyConfig) => void;
  launchWithGeneratedMap: (
    mode: GameMode,
    seed?: number,
    customSpawn?: [number, number, number],
    fogCenter?: [number, number],
    playerCount?: number,
    reservedSpawns?: [number, number, number][],
    difficultyOverride?: DifficultyConfig
  ) => Promise<void>;

  // Multiplayer & PvP Actions
  setMultiplayerPatch: (patch: MultiplayerPatch) => void;
  setPlayerProfile: (name: string, cloakColor: string) => void;
  leaveCoopRoom: () => void;
  respawnLocalCoopPlayer: () => void;
  addChatMessage: (msg: ChatMessage) => void;
  pushRoomToast: (toast: Omit<RoomToast, 'id' | 'createdAt' | 'expiresAt'> & { durationMs?: number }) => void;
  dismissRoomToast: (id: string) => void;
  setLocalInActiveBossFight: (inFight: boolean) => void;
  applyWorldSnapshot: (snapshot: WorldNetSnapshot) => void;
  applyInitialServerSim: (initialSim: Record<string, unknown>) => void;
  applyServerSimTick: (pkt: Record<string, unknown>) => void;
  applyRemoteEnemySync: (
    enemyId: string,
    hp: number,
    maxHp: number,
    state: EnemyState,
    hurtFlashUntil: number
  ) => void;
  applyRemoteBossSync: (
    hp: number,
    maxHp: number,
    active: boolean,
    defeated: boolean,
    phase: 1 | 2,
    hurtFlashUntil: number,
    shrineLit: boolean,
    bossId?: string,
    reset?: boolean
  ) => void;
  clearBossMudInArena: (arenaCenter: [number, number] | null, arenaRadius: number) => void;
  handleRemoteBossVictory: (bonusEmbers: number, bossId?: string, allCleared?: boolean) => void;
  mergeRemoteDroppedItems: (items: DroppedItem[]) => void;
  removeDroppedItemById: (itemId: string) => void;
  updatePvpFog: (fog: ToxicFogState) => void;
  setFogExposureSec: (sec: number) => void;
  applyFogTickDamage: (amount: number) => void;
  damageRemotePlayer: (
    targetId: string,
    weapon: WeaponData,
    comboMultiplier: number,
    knockbackDir?: [number, number]
  ) => void;
  applyIncomingPvpDamage: (rawDamage: number, isCrit: boolean, attackerId: string) => void;
  handlePvpKillEvent: (
    killText: string,
    leaderboard: PlayerKdaEntry[],
    roomPlayers: RoomPlayerMeta[],
    killerId: string | null,
    victimLevel: number,
    victimId: string
  ) => void;
  handlePvpMatchEnded: (
    winnerName: string,
    leaderboard: PlayerKdaEntry[],
    roomPlayers: RoomPlayerMeta[]
  ) => void;
  enterSpectatorMode: () => void;
  setSpectatingPlayer: (playerId: string) => void;
  cycleSpectator: (delta: 1 | -1) => void;
  setSpectatorCameraMode: (mode: SpectatorCameraMode) => void;

  // Core Actions
  setLanguage: (lang: Language) => void;
  startTutorial: () => void;
  setTutorialStep: (step: number) => void;
  exitTutorial: (markDone?: boolean) => void;
  startGame: () => void;
  resetGame: () => void;
  resetGameLocalOnly: () => void;
  continueAfterVictory: () => void;
  toggleInventory: (open?: boolean) => void;
  toggleForge: (open?: boolean, station?: NearbyShopStationInfo | null) => void;
  forgeStationServices: StationServiceKind[];
  forgeStationTitle: { vi: string; en: string } | null;
  syncStaminaHud: (stamina: number, maxStamina: number, isExhausted: boolean) => void;
  useStaminaItem: (itemId?: string) => boolean;
  degradeEquippedWeapon: (slot: 'MELEE' | 'BOW', hits?: number) => void;
  repairWeaponWithItem: (weaponId: string, repairItemId: string) => boolean;
  exchangeManaStone: (itemId: string, qty?: number) => boolean;
  exchangeAllManaStones: () => boolean;
  buyStoreItem: (itemId: string) => boolean;
  buyNpcOffer: (itemId: string, qty: number, totalCost: number) => { ok: boolean; message: string };
  barterNpcOffer: (itemId: string, qty: number, costs: NpcBarterCost[]) => { ok: boolean; message: string };
  applyNpcHealAndBlessing: (opts: {
    fee: number;
    hpPct: number;
    staminaPct: number;
    blessing: { stat: NpcBlessingStat; mult: number; durationSec: number };
  }) => { ok: boolean; message: string };
  claimNpcQuestRewards: (quest: NpcBountyQuest) => { ok: boolean; message: string };
  sellWeaponFromInventory: (weaponId: string) => { ok: boolean; earned: number; error?: string };
  togglePause: (open?: boolean) => void;
  quitToMainMenu: () => void;
  toggleMute: () => void;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  cycleGraphicsQualityMode: () => void;
  setZone: (zone: ZoneId) => void;
  setPlayerState: (state: PlayerState) => void;
  setComboStep: (step: number) => void;
  setDodgeCooldown: (until: number, durationMs: number) => void;
  setAttackCooldown: (until: number, durationMs: number) => void;
  setBowCooldown: (until: number, durationMs: number) => void;
  setWeaponArtCooldown: (until: number, durationMs: number) => void;
  setNearbyLootId: (id: string | null) => void;
  setNearbyChest: (near: boolean) => void;
  setNearbyForge: (near: boolean) => void;
  setNearbyPortalId: (id: string | null) => void;
  togglePortalModal: (open?: boolean) => void;
  teleportToPortal: (portalId: string) => void;
  buildLocalPlayerProgressSnapshot: () => SavedPlayerProgress;
  saveCurrentOpenWorldProgress: (silent?: boolean) => Promise<boolean>;
  resumeSavedOpenWorld: (save: OpenWorldSaveData) => Promise<void>;
  applyCoopResumedState: (
    savedPlayer: SavedPlayerProgress | null,
    resumedWorld?: {
      defeatedBossIds?: string[];
      unlockedPortals?: string[];
      chestOpened?: boolean;
      shrineLit?: boolean;
    } | null
  ) => void;
  setNearbyAirdropId: (id: string | null) => void;
  setNearbyDownedPlayerId: (id: string | null) => void;
  setHoldActionUi: (label: string | null, progress: number) => void;
  showEventBanner: (text: string, durationMs?: number) => void;
  setInStealthBush: (inBush: boolean) => void;
  setIsSwimming: (swimming: boolean) => void;
  setSwimmingState: (swimming: boolean, drowning: boolean, depth: 'NONE' | 'SHALLOW' | 'DEEP') => void;
  setMudStatus: (inMudSlow: boolean, inBossMud: boolean) => void;
  breakLocalStealth: () => void;
  openStarterChest: () => void;

  // Forge Altar, Tactical Shop, Perks, Status Effects & Co-op Revive
  upgradeWeaponById: (weaponId: string, stoneItemId?: string) => { ok: boolean; succeeded: boolean; downgraded?: boolean; reason?: string };
  upgradeEquippedWeapon: (slot: 'MELEE' | 'BOW', stoneItemId?: string) => boolean;
  buyShopPotion: () => boolean;
  buyShopArrows: () => boolean;
  buyShopTorch: () => boolean;
  useTorch: () => boolean;
  syncDayNightState: (isNight: boolean, remainingSec: number) => void;
  buyTacticalItem: (kind: TacticalItemKind) => boolean;
  useNextTacticalItem: () => boolean;
  spawnSmokeCloud: (cloud: Omit<SmokeCloudEntity, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) => SmokeCloudEntity;
  placeBearTrap: (trap: Omit<BearTrapEntity, 'id' | 'createdAt'> & { id?: string; createdAt?: number }) => BearTrapEntity;
  triggerBearTrap: (trapId: string, victimKind: 'LOCAL' | 'ENEMY' | 'REMOTE', victimId: string) => void;
  triggerExplosivePod: (podId: string) => void;
  completePodExplosion: (podId: string) => void;
  activateWindShrine: (shrineId: string) => void;
  spawnAirdropChest: (x: number, z: number, id?: string) => AirdropChestEntity;
  openAirdropChest: (airdropId: string) => void;
  selectPerk: (perkId: PerkId) => void;
  applyLocalRoot: (durationMs: number) => void;
  applyLocalWindBuff: (durationMs: number) => void;
  applyLocalWindStep: (durationMs: number) => void;
  applyLocalBurn: (durationMs: number) => void;
  applyEnemyRoot: (enemyId: string, durationMs: number) => void;
  applyEnemyBurn: (enemyId: string, durationMs: number, dps?: number) => void;
  applyEnemySlow: (enemyId: string, durationMs: number, slowPct: number) => void;
  applyEnemyVulnerable: (enemyId: string, durationMs: number, vulnerablePct: number) => void;
  applyBossSlow: (durationMs: number, slowPct: number, bossId?: string) => void;
  applyBossVulnerable: (durationMs: number, vulnerablePct: number, bossId?: string) => void;
  applyLocalAllyHeal: (healPct: number, worldPos?: [number, number, number]) => void;
  applyLocalAllyBuff: (params: {
    durationMs: number;
    buffStats: string[];
    speedMult?: number;
    atkMult?: number;
    damageReductionPct?: number;
    staminaRegenMult?: number;
  }) => void;
  applyLocalSkillSlow: (durationMs: number, slowPct: number) => void;
  applyBossBurn: (durationMs: number, dps?: number, bossId?: string) => void;
  bleedOutDownedPlayer: () => void;
  reviveLocalPlayer: (reviverName?: string) => void;
  completeReviveTeammate: (targetId: string) => void;

  // Boss temporary mud puddles (Mire Spit)
  spawnBossMudPuddle: (
    puddle: Omit<BossMudPuddle, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
  ) => BossMudPuddle;
  removeBossMudPuddle: (id: string) => void;
  applyBossMudDotDamage: (amount: number, kind?: 'BOSS_MUD' | 'BURN' | 'DROWN') => void;

  // Combat & Stats
  calculatePlayerDamage: (
    weapon: WeaponData,
    comboMultiplier: number,
    targetDefense: number
  ) => { damage: number; isCrit: boolean };
  damagePlayer: (rawAttack: number, knockbackDir?: [number, number], sourceLabel?: string) => void;
  healPlayerWithPotion: () => void;
  healPlayerAmount: (amount: number, pos?: [number, number, number]) => void;
  grantResourceHarvestReward: (gold: number, xp: number, label: string, pos: [number, number, number]) => void;
  consumeArrow: () => boolean;
  regenArrow: () => void;
  gainExp: (amount: number) => void;
  equipWeapon: (weaponId: string) => void;
  reconcileWeaponsForCharacter: (charDef?: CharacterDefinition | null) => void;
  dropWeapon: (weaponId: string) => boolean;
  dropEquippedWeapon: (slot?: 'MELEE' | 'BOW') => boolean;

  // Enemies & Boss
  damageEnemy: (
    enemyId: string,
    weapon: WeaponData,
    comboMultiplier: number,
    knockbackDir?: [number, number]
  ) => void;
  applyAuthoritativeEnemyDamage: (
    enemyId: string,
    damage: number,
    isCrit: boolean,
    knockbackDir?: [number, number],
    knockbackStrength?: number,
    attackerId?: string
  ) => void;
  updateEnemyState: (enemyId: string, state: EnemyState, pos?: [number, number, number]) => void;
  respawnEnemy: (enemyId: string) => void;
  syncEnemiesToTotalPlayerLevel: () => void;
  syncLiveGameConfig: (cfg?: GameBalanceConfig) => void;
  killEnemyByFog: (enemyId: string) => void;
  activateBoss: (bossId?: string) => void;
  updateBossTelemetry: (patch: Partial<BossEntity>, bossId?: string) => void;
  damageBoss: (
    weapon: WeaponData,
    comboMultiplier: number,
    knockbackDir?: [number, number],
    bossId?: string
  ) => void;
  applyAuthoritativeBossDamage: (
    damage: number,
    isCrit: boolean,
    knockbackDir?: [number, number],
    attackerId?: string,
    bossId?: string
  ) => void;
  summonBossMinions: (bossId?: string) => void;

  // Projectiles
  spawnProjectile: (
    proj: Omit<ProjectileEntity, 'id' | 'createdAt'> & { cosmeticOnly?: boolean }
  ) => void;
  removeProjectile: (id: string) => void;

  // Loot
  spawnMobLoot: (pos: [number, number, number], creatureId?: string, enemyKind?: EnemyKind) => void;
  spawnBossLoot: (pos: [number, number, number], creatureId?: string) => void;
  pickupItem: (itemId: string) => boolean;

  // VFX helpers
  addFloatingDamage: (item: Omit<FloatingDamage, 'id' | 'createdAt'>) => void;
  addSlashVfx: (item: Omit<SlashVfx, 'id' | 'createdAt'>) => void;
  addRingVfx: (item: Omit<RingVfx, 'id' | 'createdAt'>) => void;
  addMeshVfx: (item: Omit<MeshVfxEntity, 'id' | 'createdAt'>) => void;
  cleanupVfx: (now: number) => void;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  mapSeed: 42077,
  worldVersion: 1,
  mapGenerating: false,
  mapGenProgress: 0,
  mapGenMessage: '',
  difficultyConfig: loadSavedDifficulty(),

  language: loadSavedLanguage(),
  tutorialMode: false,
  tutorialStep: 0,
  tutorialCompleted: hasCompletedTutorial(),
  started: false,
  gameOver: false,
  victory: false,
  victoryDismissed: false,
  inventoryOpen: false,
  forgeOpen: false,
  forgeStationServices: ['SHOP', 'EXCHANGE', 'FORGE'] as StationServiceKind[],
  forgeStationTitle: null as { vi: string; en: string } | null,
  pauseOpen: false,
  portalModalOpen: false,
  muted: false,
  graphicsQuality: getDefaultGraphicsQuality(),
  currentZone: 'START_CLEARING',
  chestOpened: false,
  levelUpBannerUntil: 0,
  lastLevelReached: 1,
  nearbyLootId: null,
  nearbyChest: false,
  nearbyForge: false,
  nearbyPortalId: null,
  nearbyAirdropId: null,
  nearbyDownedPlayerId: null,
  unlockedPortals: [],
  lastSavedAt: null,
  isSavingProgress: false,
  holdActionLabel: null,
  holdActionProgress: 0,
  eventBannerText: null,
  eventBannerUntil: 0,
  pendingPerkChoices: [],
  perkFlashUntil: 0,
  perkFlashColor: '#facc15',
  inStealthBush: false,
  isSwimming: false,
  isDrowning: false,
  swimWaterDepth: 'NONE',
  inMudSlow: false,
  inBossMud: false,
  stealthBrokenUntil: 0,
  spawnProtectionUntil: 0,
  rootedUntil: 0,
  windBuffUntil: 0,
  windStepUntil: 0,
  downedUntil: null,
  shrineLit: false,
  isNight: false,
  dayNightRemainingSec: 180,
  torchActiveUntil: 0,
  torchDurationMs: TORCH_DURATION_MS,
  resetCounter: 0,

  mode: 'SOLO',
  roomMode: 'COOP',
  connectionStatus: 'DISCONNECTED',
  myPlayerId: null,
  playerName: DEFAULT_NICKNAME,
  cloakColor: '#b83227',
  roomCode: null,
  isHost: false,
  maxPlayers: 5,
  roomPlayers: [],
  publicRooms: [],
  roomError: null,
  roomNotice: null,
  roomToasts: [],
  chatMessages: [],
  coopRespawnAt: null,
  localInActiveBossFight: false,

  pvpFog: createInitialFog([0, 0], false),
  fogExposureSec: 0,
  pvpLeaderboard: [],
  pvpMatchEnded: false,
  pvpWinnerName: null,
  killFeed: [],
  isSpectating: false,
  spectatingPlayerId: null,
  spectatorCameraMode: 'ISOMETRIC',

  player: createInitialPlayerStats(),
  localMatchStats: createInitialMatchStats(),
  playerState: 'IDLE',
  comboStep: 0,
  dodgeCooldownUntil: 0,
  dodgeCooldownDurationMs: 1800,
  attackCooldownUntil: 0,
  attackCooldownDurationMs: 300,
  bowCooldownUntil: 0,
  bowCooldownDurationMs: 420,
  weaponArtCooldownUntil: 0,
  weaponArtCooldownDurationMs: 10500,
  arrowRegenStartedAt: null,
  arrowRegenDurationMs: 4000,

  enemies: createInitialEnemies(),
  boss: createInitialBoss(),
  bosses: createInitialBosses(),
  bossArenas: getActiveBossArenas(),
  bossMudPuddles: [],
  explosivePods: [],
  windShrines: [],
  smokeClouds: [],
  bearTraps: [],
  airdropChests: [],
  droppedItems: [],
  projectiles: [],

  floatingDamages: [],
  slashEffects: [],
  ringEffects: [],
  meshEffects: [],

  setDifficultyConfig: (cfg) => {
    const clean = sanitizeDifficultyConfig(cfg);
    saveDifficulty(clean);
    set({ difficultyConfig: clean });
    const s = get();
    if (s.roomCode && s.isHost && !s.started) {
      multiplayerClient.setRoomDifficulty(clean);
    }
  },

  launchWithGeneratedMap: async (
    mode,
    seedInput,
    customSpawn,
    fogCenter,
    providedPlayerCount,
    reservedSpawns = [],
    difficultyOverride
  ) => {
    soundEngine.unlock();
    const current = get();
    const activeDifficulty = difficultyOverride
      ? sanitizeDifficultyConfig(difficultyOverride)
      : current.difficultyConfig;
    let seed = seedInput ?? Math.floor(100000 + Math.random() * 899999);
    if (seedInput === undefined && seed === current.mapSeed) {
      seed = ((seed + 7919) % 899999) + 100000;
    }

    const playerCount =
      typeof providedPlayerCount === 'number'
        ? Math.max(1, Math.min(5, providedPlayerCount))
        : mode === 'SOLO'
          ? 1
          : Math.max(1, Math.min(5, current.roomPlayers.length || 1));

    gameRefs.tutorialForceNight = false;
    gameRefs.tutorialCameraFocusPos = null;
    gameRefs.tutorialWorldTargetPos = null;
    gameRefs.tutorialScreenTarget.visible = false;
    gameRefs.inForgeShop = false;
    gameRefs.inPerkChoice = false;
    gameRefs.aimPreview.active = false;
    resetAllVfxPools();
    if (mode === 'SOLO') {
      gameRefs.serverAuthoritativeSim = false;
    }

    set({
      mode,
      difficultyConfig: activeDifficulty,
      tutorialMode: false,
      tutorialStep: 0,
      mapSeed: seed,
      mapGenerating: true,
      mapGenProgress: 4,
      mapGenMessage:
        current.language === 'en'
          ? 'Initializing procedural map...'
          : 'Đang khởi tạo bản đồ ngẫu nhiên...',
      pvpMatchEnded: false,
      pvpWinnerName: null,
      gameOver: false,
      victory: false,
      victoryDismissed: false,
      isSpectating: false,
      spectatingPlayerId: null,
    });

    const bundle = await generateDynamicWorldAsync(
      seed,
      mode,
      playerCount,
      (pct, label) => {
        set({ mapGenProgress: pct, mapGenMessage: label });
      },
      reservedSpawns
    );

    const spawnPos: [number, number, number] = customSpawn ? [...customSpawn] : [...PLAYER_SPAWN];
    const now = performance.now();
    const spawnProtUntil = now + SPAWN_PROTECTION_MS;

    if (mode === 'SOLO') {
      gameRefs.serverAuthoritativeSim = false;
    }
    gameRefs.localSpawnPosition = spawnPos;
    gameRefs.playerPosition.set(...spawnPos);
    gameRefs.playerVisualPosition.set(...spawnPos);
    gameRefs.playerVelocity.set(0, 0, 0);
    gameRefs.playerYaw = Math.atan2(-spawnPos[0], -spawnPos[2]);
    gameRefs.isInvincible = false;
    gameRefs.isDodgingLocal = false;
    gameRefs.isAttackingLocal = false;
    gameRefs.usingBowLocal = false;
    gameRefs.isLockedInBossArena = false;
    gameRefs.lockedBossArenaId = null;
    gameRefs.localBushId = null;
    gameRefs.stealthBrokenUntil = 0;
    gameRefs.hitStopUntil = 0;
    gameRefs.playerHurtFlashUntil = 0;
    gameRefs.pvpHurtCooldownUntil = 0;
    gameRefs.optimisticEnemyHitAt.clear();
    gameRefs.spawnProtectionUntil = spawnProtUntil;
    gameRefs.mudSpeedMult = 1;
    gameRefs.inMudSlow = false;
    gameRefs.inBossMud = false;
    gameRefs.lastBossMudDotAt = 0;
    gameRefs.rootedUntil = 0;
    gameRefs.windBuffUntil = 0;
    gameRefs.windStepUntil = 0;
    gameRefs.burnUntil = 0;
    gameRefs.lastBurnTickAt = 0;
    gameRefs.downedUntil = 0;
    gameRefs.holdingInteractKey = false;
    gameRefs.revivingTargetId = null;
    gameRefs.reviveProgress = 0;
    gameRefs.airdropHoldId = null;
    gameRefs.airdropProgress = 0;
    gameRefs.activeSmokeClouds = [];
    setActiveSmokeCloudsForStealth([]);
    gameRefs.isNight = false;
    gameRefs.nightFactor = 0;
    gameRefs.dayNightRemainingSec = 180;
    gameRefs.torchUntil = 0;
    gameRefs.pvpInitialPlayerCount = playerCount;
    gameRefs.enemyRootUntil.clear();
    gameRefs.enemyBurn.clear();
    gameRefs.enemySlow.clear();
    gameRefs.enemyVulnerable.clear();
    gameRefs.bossSlow.clear();
    gameRefs.bossVulnerable.clear();
    gameRefs.activeSkillFields.length = 0;
    gameRefs.playerSkillBuff.untilMs = 0;
    gameRefs.playerSkillBuff.speedMult = 1.0;
    gameRefs.playerSkillBuff.atkMult = 1.0;
    gameRefs.playerSkillBuff.damageReductionPct = 0;
    gameRefs.playerSkillBuff.staminaRegenMult = 1.0;
    gameRefs.playerSkillBuff.activeStats = [];
    gameRefs.playerSkillSlow.untilMs = 0;
    gameRefs.playerSkillSlow.mult = 1.0;
    gameRefs.bossBurn.until = 0;
    gameRefs.lastAttackerId = null;
    gameRefs.lastAttackedAt = 0;
    gameRefs.fogExposureSec = 0;
    gameRefs.isSpectating = false;
    gameRefs.spectatingPlayerId = null;
    gameRefs.enemyKnockbacks.clear();
    gameRefs.enemyNetTargets.clear();
    gameRefs.enemyAiRuntime.clear();
    gameRefs.bossKnockback.set(0, 0, 0);

    const isPvp = mode === 'PVP';
    const initialTotalLevel = mode === 'SOLO' ? 1 : Math.max(1, playerCount);
    const enemies = isPvp
      ? createPvpInitialEnemies(
        seed,
        playerCount,
        activeDifficulty,
        initialTotalLevel,
        reservedSpawns
      )
      : createDistributedEnemies({
        mode,
        seed,
        playerCount,
        difficulty: activeDifficulty,
        totalPlayerLevel: initialTotalLevel,
      });
    const bosses = createInitialBosses(bundle.bossArenas, playerCount, activeDifficulty, mode);
    const bossArenas = bundle.bossArenas.map((a) => ({ ...a, isAwakened: false, isCleared: false }));
    const fog = createInitialFog(fogCenter ?? [0, 0], isPvp, playerCount, mode);
    const explosivePods: ExplosivePodEntity[] = getActiveExplosivePods().map((p) => ({
      id: p.id,
      x: p.x,
      z: p.z,
      exploded: false,
      detonatingAt: null,
    }));
    const windShrines: WindShrineEntity[] = getActiveWindShrines().map((ws) => ({
      id: ws.id,
      x: ws.x,
      z: ws.z,
      rotationY: ws.rotationY,
      cooldownUntil: 0,
    }));

    const freshMatchStats = resetLocalMatchStatsRefs();

    set((s) => ({
      mode,
      mapSeed: seed,
      worldVersion: s.worldVersion + 1,
      mapGenerating: false,
      mapGenProgress: 100,
      started: true,
      gameOver: false,
      victory: false,
      victoryDismissed: false,
      inventoryOpen: false,
      forgeOpen: false,
      pauseOpen: false,
      portalModalOpen: false,
      localMatchStats: freshMatchStats,
      chestOpened: isPvp,
      shrineLit: false,
      isNight: false,
      dayNightRemainingSec: 180,
      torchActiveUntil: 0,
      nearbyForge: false,
      nearbyPortalId: null,
      unlockedPortals: [],
      nearbyAirdropId: null,
      nearbyDownedPlayerId: null,
      holdActionLabel: null,
      holdActionProgress: 0,
      eventBannerText: null,
      eventBannerUntil: 0,
      pendingPerkChoices: [],
      perkFlashUntil: 0,
      perkFlashColor: '#facc15',
      inStealthBush: false,
      inMudSlow: false,
      inBossMud: false,
      stealthBrokenUntil: 0,
      spawnProtectionUntil: spawnProtUntil,
      rootedUntil: 0,
      windBuffUntil: 0,
      windStepUntil: 0,
      downedUntil: null,
      coopRespawnAt: null,
      localInActiveBossFight: false,
      pvpFog: fog,
      fogExposureSec: 0,
      pvpMatchEnded: false,
      pvpWinnerName: null,
      killFeed: [],
      isSpectating: false,
      spectatingPlayerId: null,
      resetCounter: s.resetCounter + 1,
      player: createInitialPlayerStats(),
      playerState: 'IDLE',
      comboStep: 0,
      dodgeCooldownUntil: 0,
      attackCooldownUntil: 0,
      bowCooldownUntil: 0,
      weaponArtCooldownUntil: 0,
      arrowRegenStartedAt: null,
      arrowRegenDurationMs: 4000,
      enemies,
      boss: bosses[0] ?? createInitialBoss(activeDifficulty),
      bosses,
      bossArenas,
      bossMudPuddles: [],
      explosivePods,
      windShrines,
      smokeClouds: [],
      bearTraps: [],
      airdropChests: [],
      droppedItems: [],
      projectiles: [],
      floatingDamages: [],
      slashEffects: [],
      ringEffects: [],
      meshEffects: [],
    }));
    pushImmediatePlayerState(get());
  },

  setMultiplayerPatch: (patch) => set((s) => ({ ...s, ...patch })),

  setPlayerProfile: (playerName, cloakColor) => set({ playerName, cloakColor }),

  addChatMessage: (msg) =>
    set((s) => {
      if (s.chatMessages.some((m) => m.id === msg.id)) return s;
      return { chatMessages: [...s.chatMessages.slice(-39), msg] };
    }),

  pushRoomToast: (toast) =>
    set((s) => {
      const now = Date.now();
      const durationMs = toast.durationMs ?? 5500;
      const entry: RoomToast = {
        id: `rtoast-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind: toast.kind,
        title: toast.title,
        subtitle: toast.subtitle,
        cloakColor: toast.cloakColor,
        createdAt: now,
        expiresAt: now + durationMs,
      };
      const alive = s.roomToasts.filter((t) => t.expiresAt > now);
      return { roomToasts: [...alive.slice(-3), entry] };
    }),

  dismissRoomToast: (id) =>
    set((s) => ({
      roomToasts: s.roomToasts.filter((t) => t.id !== id),
    })),

  setLocalInActiveBossFight: (inFight) => {
    if (get().localInActiveBossFight !== inFight) {
      set({ localInActiveBossFight: inFight });
    }
  },

  leaveCoopRoom: () => {
    gameRefs.serverAuthoritativeSim = false;
    resetAllVfxPools();
    gameRefs.remotePlayers.clear();
    gameRefs.enemyNetTargets.clear();
    gameRefs.bossNetTargets.clear();
    gameRefs.optimisticEnemyHitAt.clear();
    gameRefs.optimisticBossHitAt.clear();
    gameRefs.isSpectating = false;
    gameRefs.spectatingPlayerId = null;
    gameRefs.isNight = false;
    gameRefs.nightFactor = 0;
    gameRefs.dayNightRemainingSec = 180;
    gameRefs.torchUntil = 0;
    set({
      mode: 'SOLO',
      roomCode: null,
      isHost: false,
      roomPlayers: [],
      roomError: null,
      roomNotice: null,
      chatMessages: [],
      localInActiveBossFight: false,
      tutorialMode: false,
      tutorialStep: 0,
      started: false,
      gameOver: false,
      victory: false,
      victoryDismissed: false,
      inventoryOpen: false,
      forgeOpen: false,
      pauseOpen: false,
      portalModalOpen: false,
      nearbyPortalId: null,
      unlockedPortals: [],
      pendingPerkChoices: [],
      coopRespawnAt: null,
      isSpectating: false,
      spectatingPlayerId: null,
      pvpMatchEnded: false,
      pvpWinnerName: null,
      pvpLeaderboard: [],
      killFeed: [],
      inMudSlow: false,
      inBossMud: false,
      bossMudPuddles: [],
      pvpFog: createInitialFog([0, 0], false),
      isNight: false,
      dayNightRemainingSec: 180,
      torchActiveUntil: 0,
    });
  },

  respawnLocalCoopPlayer: () => {
    const s = get();
    const spawnProtUntil = performance.now() + SPAWN_PROTECTION_MS;
    gameRefs.localSpawnPosition = [...PLAYER_SPAWN];
    gameRefs.playerPosition.set(...PLAYER_SPAWN);
    gameRefs.playerVisualPosition.set(...PLAYER_SPAWN);
    gameRefs.playerVelocity.set(0, 0, 0);
    gameRefs.isInvincible = false;
    gameRefs.isDodgingLocal = false;
    gameRefs.isAttackingLocal = false;
    gameRefs.usingBowLocal = false;
    gameRefs.isLockedInBossArena = false;
    gameRefs.lockedBossArenaId = null;
    gameRefs.localBushId = null;
    gameRefs.stealthBrokenUntil = 0;
    gameRefs.hitStopUntil = 0;
    gameRefs.playerHurtFlashUntil = 0;
    gameRefs.pvpHurtCooldownUntil = 0;
    gameRefs.optimisticEnemyHitAt.clear();
    gameRefs.spawnProtectionUntil = spawnProtUntil;
    gameRefs.mudSpeedMult = 1;
    gameRefs.inMudSlow = false;
    gameRefs.inBossMud = false;
    gameRefs.lastBossMudDotAt = 0;
    gameRefs.rootedUntil = 0;
    gameRefs.burnUntil = 0;
    gameRefs.downedUntil = 0;
    gameRefs.torchUntil = 0;
    set({
      gameOver: false,
      coopRespawnAt: null,
      localInActiveBossFight: false,
      downedUntil: null,
      playerState: 'IDLE',
      comboStep: 0,
      dodgeCooldownUntil: 0,
      attackCooldownUntil: 0,
      bowCooldownUntil: 0,
      torchActiveUntil: 0,
      inStealthBush: false,
      inMudSlow: false,
      inBossMud: false,
      rootedUntil: 0,
      stealthBrokenUntil: 0,
      spawnProtectionUntil: spawnProtUntil,
      resetCounter: s.resetCounter + 1,
      player: {
        ...s.player,
        currentHp: s.player.maxHp,
      },
    });
    pushImmediatePlayerState(get());
  },

  applyWorldSnapshot: (snapshot) => {
    const current = get();
    const nowSnap = performance.now();
    // 1. Update high-frequency interpolation targets in mutable gameRefs (ZERO React re-render!)
    for (let i = 0; i < snapshot.enemies.length; i++) {
      const ne = snapshot.enemies[i];
      let target = gameRefs.enemyNetTargets.get(ne.id);
      if (!target) {
        target = {
          pos: new THREE.Vector3(...ne.position),
          vx: 0,
          vz: 0,
          yaw: ne.yaw,
          state: ne.state,
          receivedAt: nowSnap,
        };
        gameRefs.enemyNetTargets.set(ne.id, target);
      } else {
        target.pos.set(ne.position[0], ne.position[1], ne.position[2]);
        target.vx = 0;
        target.vz = 0;
        target.yaw = ne.yaw;
        target.state = ne.state;
        target.receivedAt = nowSnap;
      }
    }

    // Sync multi-boss interpolation targets into mutable gameRefs (ZERO React re-render!)
    const snapBosses =
      snapshot.bosses && snapshot.bosses.length > 0
        ? snapshot.bosses
        : snapshot.boss
          ? [snapshot.boss]
          : [];
    for (let i = 0; i < snapBosses.length; i++) {
      const nb = snapBosses[i];
      const bid = nb.id || `boss-${i + 1}`;
      let tPos = gameRefs.bossTargetPositions.get(bid);
      if (!tPos) {
        tPos = new THREE.Vector3(nb.position[0], nb.position[1], nb.position[2]);
        gameRefs.bossTargetPositions.set(bid, tPos);
      } else {
        tPos.set(nb.position[0], nb.position[1], nb.position[2]);
      }
      gameRefs.bossTargetYaws.set(bid, nb.yaw);
      if (i === 0) {
        gameRefs.bossTargetPos.set(nb.position[0], nb.position[1], nb.position[2]);
        gameRefs.bossTargetYaw = nb.yaw;
      }
    }

    const now = performance.now();

    // 2. Diff-check Zustand state: ONLY call set() when HP/state/roster/boss/loot/fog actually changed!
    // Never compare raw cross-machine `hurtFlashUntil` timestamps (causes 100% false re-renders & stuck flashes!)
    let enemiesChanged = snapshot.enemies.length !== current.enemies.length;
    if (!enemiesChanged) {
      for (let i = 0; i < snapshot.enemies.length; i++) {
        const ne = snapshot.enemies[i];
        const ce = current.enemies[i];
        const optHitAt = gameRefs.optimisticEnemyHitAt.get(ne.id);
        const withinOptimisticGrace = optHitAt !== undefined && now - optHitAt < 450;
        if (withinOptimisticGrace && ne.hp > ce.hp) {
          continue;
        }
        const neHurt = Boolean(ne.isHurt);
        const ceHurt = now < ce.hurtFlashUntil;
        if (
          ce.id !== ne.id ||
          ce.hp !== ne.hp ||
          ce.maxHp !== ne.maxHp ||
          (ce.level ?? 1) !== (ne.level ?? 1) ||
          (ce.state === 'DEAD') !== (ne.state === 'DEAD') ||
          (neHurt && !ceHurt)
        ) {
          enemiesChanged = true;
          break;
        }
      }
    }

    let bossesChanged = snapBosses.length > 0 && snapBosses.length !== current.bosses.length;
    if (!bossesChanged && snapBosses.length > 0) {
      for (let i = 0; i < snapBosses.length; i++) {
        const nb = snapBosses[i];
        const cb = current.bosses[i];
        const nbHurt = Boolean(nb.isHurt);
        const cbHurt = cb ? now < cb.hurtFlashUntil : false;
        if (
          !cb ||
          cb.id !== (nb.id || `boss-${i + 1}`) ||
          cb.active !== nb.active ||
          cb.defeated !== nb.defeated ||
          cb.phase !== nb.phase ||
          cb.hp !== nb.hp ||
          cb.maxHp !== nb.maxHp ||
          cb.currentSkill !== nb.currentSkill ||
          cb.telegraphRadius !== nb.telegraphRadius ||
          (nbHurt && !cbHurt) ||
          cb.telegraphPos[0] !== nb.telegraphPos[0] ||
          cb.telegraphPos[2] !== nb.telegraphPos[2] ||
          (cb.telegraphTargets?.length ?? 0) !== (nb.telegraphTargets?.length ?? 0)
        ) {
          bossesChanged = true;
          break;
        }
      }
    }

    const difficultyChanged = Boolean(
      snapshot.difficultyConfig &&
      (snapshot.difficultyConfig.preset !== current.difficultyConfig.preset ||
        snapshot.difficultyConfig.bossHpMult !== current.difficultyConfig.bossHpMult ||
        snapshot.difficultyConfig.bossAtkMult !== current.difficultyConfig.bossAtkMult ||
        snapshot.difficultyConfig.bossSpeedMult !== current.difficultyConfig.bossSpeedMult)
    );

    let lootChanged = Boolean(
      snapshot.droppedItems && snapshot.droppedItems.length !== current.droppedItems.length
    );
    if (!lootChanged && snapshot.droppedItems) {
      for (let i = 0; i < snapshot.droppedItems.length; i++) {
        if (snapshot.droppedItems[i].id !== current.droppedItems[i]?.id) {
          lootChanged = true;
          break;
        }
      }
    }

    const fogChanged = Boolean(
      snapshot.fog &&
      (Math.abs(snapshot.fog.radius - current.pvpFog.radius) >= 0.05 ||
        snapshot.fog.phase !== current.pvpFog.phase ||
        snapshot.fog.shrinking !== current.pvpFog.shrinking)
    );

    const flagsChanged =
      snapshot.shrineLit !== current.shrineLit || snapshot.chestOpened !== current.chestOpened;

    const podsChanged = Boolean(
      snapshot.explosivePods &&
      (snapshot.explosivePods.length !== current.explosivePods.length ||
        snapshot.explosivePods.some(
          (p, idx) =>
            p.exploded !== current.explosivePods[idx]?.exploded ||
            Boolean(p.detonatingAt) !== Boolean(current.explosivePods[idx]?.detonatingAt)
        ))
    );
    const shrinesChanged = Boolean(
      snapshot.windShrines &&
      (snapshot.windShrines.length !== current.windShrines.length ||
        snapshot.windShrines.some(
          (ws, idx) =>
            Math.abs((ws.cooldownUntil || 0) - (current.windShrines[idx]?.cooldownUntil || 0)) > 500
        ))
    );
    const airdropsChanged = Boolean(
      snapshot.airdropChests &&
      (snapshot.airdropChests.length !== current.airdropChests.length ||
        snapshot.airdropChests.some(
          (a, idx) =>
            a.id !== current.airdropChests[idx]?.id || a.opened !== current.airdropChests[idx]?.opened
        ))
    );
    const trapsChanged = Boolean(
      snapshot.bearTraps &&
      (snapshot.bearTraps.length !== current.bearTraps.length ||
        snapshot.bearTraps.some(
          (t, idx) =>
            t.id !== current.bearTraps[idx]?.id || t.triggered !== current.bearTraps[idx]?.triggered
        ))
    );
    const smokeChanged = Boolean(
      snapshot.smokeClouds &&
      (snapshot.smokeClouds.length !== current.smokeClouds.length ||
        snapshot.smokeClouds.some((c, idx) => c.id !== current.smokeClouds[idx]?.id))
    );

    const dayNightChanged = Boolean(
      snapshot.dayNight &&
      (snapshot.dayNight.isNight !== current.isNight ||
        Math.abs(snapshot.dayNight.remainingSec - current.dayNightRemainingSec) >= 1)
    );

    if (snapshot.dayNight) {
      gameRefs.isNight = snapshot.dayNight.isNight;
      gameRefs.dayNightRemainingSec = snapshot.dayNight.remainingSec;
    }

    if (
      !enemiesChanged &&
      !bossesChanged &&
      !difficultyChanged &&
      !lootChanged &&
      !fogChanged &&
      !flagsChanged &&
      !podsChanged &&
      !shrinesChanged &&
      !airdropsChanged &&
      !trapsChanged &&
      !smokeChanged &&
      !dayNightChanged
    ) {
      return;
    }

    const patch: Partial<GameStoreState> = {};

    if (difficultyChanged && snapshot.difficultyConfig) {
      patch.difficultyConfig = sanitizeDifficultyConfig(snapshot.difficultyConfig);
    }

    if (enemiesChanged) {
      const existingById = new Map(current.enemies.map((e) => [e.id, e]));
      const activeDiff = patch.difficultyConfig ?? current.difficultyConfig;
      patch.enemies = snapshot.enemies.map((ne) => {
        const prev = existingById.get(ne.id);
        const enemyLevel = ne.level ?? prev?.level ?? 1;
        // Guard against stale in-flight Host snapshot resurrecting a mob that Guest just damaged/killed!
        const optHitAt = gameRefs.optimisticEnemyHitAt.get(ne.id);
        if (prev && optHitAt !== undefined && now - optHitAt < 450 && ne.hp > prev.hp) {
          return prev;
        }
        const nextHurtUntil = ne.isHurt
          ? Math.max(prev?.hurtFlashUntil ?? 0, now + 150)
          : prev && now < prev.hurtFlashUntil
            ? prev.hurtFlashUntil
            : 0;
        // Preserve exact previous object reference when nothing render-relevant changed (enables React.memo!)
        if (
          prev &&
          !difficultyChanged &&
          prev.hp === ne.hp &&
          prev.maxHp === ne.maxHp &&
          (prev.level ?? 1) === enemyLevel &&
          prev.state === ne.state &&
          prev.hurtFlashUntil === nextHurtUntil
        ) {
          return prev;
        }
        const tpl = ENEMY_TEMPLATES[ne.kind];
        const scaled = computeScaledEnemyStats(ne.kind, enemyLevel, activeDiff);
        return {
          id: ne.id,
          kind: ne.kind,
          name: ne.name ?? prev?.name ?? tpl.name,
          level: enemyLevel,
          spawnPos: prev ? prev.spawnPos : ne.spawnPos ?? ne.position,
          position: ne.position,
          hp: ne.hp,
          maxHp: ne.maxHp,
          attack: scaled.attack,
          defense: scaled.defense,
          speed: tpl.speed,
          expReward: scaled.expReward,
          state: ne.state,
          respawnAt: null,
          hurtFlashUntil: nextHurtUntil,
          isMinion: ne.isMinion ?? prev?.isMinion,
          arenaId: ne.arenaId ?? prev?.arenaId,
        };
      });
    }

    if (bossesChanged) {
      const existingBossById = new Map(current.bosses.map((b) => [b.id, b]));
      const nextBosses: BossEntity[] = snapBosses.map((nb, idx) => {
        const bid = nb.id || `boss-${idx + 1}`;
        const prev = existingBossById.get(bid) ?? current.bosses[idx] ?? current.boss;
        const nextBossHurtUntil = nb.isHurt
          ? Math.max(prev.hurtFlashUntil, now + 150)
          : now < prev.hurtFlashUntil
            ? prev.hurtFlashUntil
            : 0;
        return {
          ...prev,
          id: bid,
          arenaId: nb.arenaId || bid,
          arenaIndex: typeof nb.arenaIndex === 'number' ? nb.arenaIndex : idx,
          arenaCenter: nb.arenaCenter ?? prev.arenaCenter ?? [...SHRINE_CENTER],
          name: nb.name || prev.name,
          active: nb.active,
          defeated: nb.defeated,
          phase: nb.phase,
          hp: nb.hp,
          maxHp: nb.maxHp,
          position: nb.position,
          state: nb.state,
          currentSkill: nb.currentSkill,
          telegraphPos: nb.telegraphPos,
          telegraphTargets: nb.telegraphTargets ?? [],
          telegraphRadius: nb.telegraphRadius,
          hurtFlashUntil: nextBossHurtUntil,
        };
      });
      patch.bosses = nextBosses;
      patch.boss = nextBosses[0] ?? current.boss;
      if (snapshot.bossArenas && snapshot.bossArenas.length > 0) {
        patch.bossArenas = snapshot.bossArenas;
      } else {
        patch.bossArenas = current.bossArenas.map((a) => {
          const matched = nextBosses.find((b) => b.id === a.arenaId);
          return matched ? { ...a, isAwakened: matched.active, isCleared: matched.defeated } : a;
        });
      }
    }

    if (flagsChanged) {
      patch.shrineLit = snapshot.shrineLit;
      patch.chestOpened = snapshot.chestOpened;
    }

    if (lootChanged && snapshot.droppedItems) {
      patch.droppedItems = snapshot.droppedItems;
    }

    if (fogChanged && snapshot.fog) {
      patch.pvpFog = snapshot.fog;
    }

    if (podsChanged && snapshot.explosivePods) {
      patch.explosivePods = snapshot.explosivePods;
    }
    if (shrinesChanged && snapshot.windShrines) {
      patch.windShrines = snapshot.windShrines;
    }
    if (airdropsChanged && snapshot.airdropChests) {
      patch.airdropChests = snapshot.airdropChests;
    }
    if (trapsChanged && snapshot.bearTraps) {
      patch.bearTraps = snapshot.bearTraps;
    }
    if (dayNightChanged && snapshot.dayNight) {
      patch.isNight = snapshot.dayNight.isNight;
      patch.dayNightRemainingSec = snapshot.dayNight.remainingSec;
      if (snapshot.dayNight.isNight && !current.isNight) {
        patch.eventBannerText = '🌙 Màn đêm buông xuống — Tầm nhìn bị thu hẹp & Quái vật mạnh hơn!';
        patch.eventBannerUntil = performance.now() + 5500;
      }
    }

    if (smokeChanged && snapshot.smokeClouds) {
      // Normalize createdAt against local clock for newly arrived smoke clouds
      const localNow = performance.now();
      const existingMap = new Map(current.smokeClouds.map((c) => [c.id, c]));
      const syncedClouds = snapshot.smokeClouds.map(
        (c) => existingMap.get(c.id) ?? { ...c, createdAt: localNow }
      );
      patch.smokeClouds = syncedClouds;
      gameRefs.activeSmokeClouds = syncedClouds;
      setActiveSmokeCloudsForStealth(syncedClouds);
    }

    set(patch);
  },

  applyInitialServerSim: (initialSim) => {
    const current = get();
    const now = performance.now();
    gameRefs.serverAuthoritativeSim = true;

    const rawEnemies = Array.isArray(initialSim.enemies)
      ? (initialSim.enemies as Array<Record<string, unknown>>)
      : [];
    const rawBosses = Array.isArray(initialSim.bosses)
      ? (initialSim.bosses as Array<Record<string, unknown>>)
      : [];
    const rawLoot = Array.isArray(initialSim.droppedItems)
      ? (initialSim.droppedItems as DroppedItem[])
      : [];

    const activeDiff = current.difficultyConfig;
    const nextEnemies: EnemyEntity[] = rawEnemies.map((ne) => {
      const kind = (String(ne.kind ?? 'SLIME') as EnemyKind);
      const tpl = ENEMY_TEMPLATES[kind] ?? ENEMY_TEMPLATES.SLIME;
      const lv = Number(ne.level ?? 1);
      const scaled = computeScaledEnemyStats(kind, lv, activeDiff);
      const posArr = (Array.isArray(ne.position) ? ne.position : [0, 0, 0]) as [number, number, number];
      const spawnArr = (Array.isArray(ne.spawnPos) ? ne.spawnPos : posArr) as [number, number, number];
      const id = String(ne.id ?? nextUid('mob'));
      const st = String(ne.state ?? 'PATROL') as EnemyState;
      const yaw = Number(ne.yaw ?? 0);

      gameRefs.enemyNetTargets.set(id, {
        pos: new THREE.Vector3(posArr[0], posArr[1], posArr[2]),
        vx: 0,
        vz: 0,
        yaw,
        state: st,
        receivedAt: now,
      });

      return {
        id,
        kind,
        name: String(ne.name ?? tpl.name),
        level: lv,
        spawnPos: [spawnArr[0], spawnArr[1], spawnArr[2]],
        position: [posArr[0], posArr[1], posArr[2]],
        hp: Number(ne.hp ?? scaled.maxHp),
        maxHp: Number(ne.maxHp ?? scaled.maxHp),
        attack: scaled.attack,
        defense: scaled.defense,
        speed: tpl.speed,
        expReward: scaled.expReward,
        state: st,
        respawnAt: null,
        hurtFlashUntil: 0,
        isMinion: Boolean(ne.isMinion),
        arenaId: ne.arenaId ? String(ne.arenaId) : undefined,
      };
    });

    const existingBossById = new Map(current.bosses.map((b) => [b.id, b]));
    const nextBosses: BossEntity[] =
      rawBosses.length > 0
        ? rawBosses.map((nb, idx) => {
          const bid = String(nb.id ?? `boss-${idx + 1}`);
          const prev = existingBossById.get(bid) ?? current.bosses[idx] ?? current.boss;
          const posArr = (Array.isArray(nb.position) ? nb.position : prev.position) as [
            number,
            number,
            number,
          ];
          const centerArr = (Array.isArray(nb.arenaCenter)
            ? nb.arenaCenter
            : prev.arenaCenter) as [number, number];
          const yaw = Number(nb.yaw ?? 0);
          const tPos = (Array.isArray(nb.telegraphPos)
            ? nb.telegraphPos
            : [centerArr[0], 0.14, centerArr[1]]) as [number, number, number];

          gameRefs.bossNetTargets.set(bid, {
            pos: new THREE.Vector3(posArr[0], posArr[1], posArr[2]),
            vx: 0,
            vz: 0,
            yaw,
            receivedAt: now,
          });
          gameRefs.bossTargetPositions.set(bid, new THREE.Vector3(posArr[0], posArr[1], posArr[2]));
          gameRefs.bossTargetYaws.set(bid, yaw);
          gameRefs.bossPositions.set(bid, new THREE.Vector3(posArr[0], posArr[1], posArr[2]));
          gameRefs.bossYaws.set(bid, yaw);
          if (idx === 0) {
            gameRefs.bossTargetPos.set(posArr[0], posArr[1], posArr[2]);
            gameRefs.bossPosition.set(posArr[0], posArr[1], posArr[2]);
            gameRefs.bossTargetYaw = yaw;
            gameRefs.bossYaw = yaw;
          }

          return {
            ...prev,
            id: bid,
            arenaId: String(nb.arenaId ?? bid),
            arenaIndex: typeof nb.arenaIndex === 'number' ? nb.arenaIndex : idx,
            arenaCenter: [centerArr[0], centerArr[1]],
            creatureId: typeof nb.creatureId === 'string' ? nb.creatureId : prev.creatureId,
            name: String(nb.name ?? prev.name),
            active: Boolean(nb.active),
            defeated: Boolean(nb.defeated),
            phase: (Number(nb.phase ?? 1) === 2 ? 2 : 1) as 1 | 2,
            hp: Number(nb.hp ?? prev.hp),
            maxHp: Number(nb.maxHp ?? prev.maxHp),
            position: [posArr[0], posArr[1], posArr[2]],
            state: String(nb.state ?? 'IDLE') as EnemyState,
            currentSkill: String(nb.currentSkill ?? 'NONE') as BossSkill,
            telegraphPos: tPos,
            telegraphTargets: Array.isArray(nb.telegraphTargets)
              ? (nb.telegraphTargets as [number, number, number][])
              : [],
            telegraphRadius: Number(nb.telegraphRadius ?? 3.5),
            hurtFlashUntil: 0,
          };
        })
        : current.bosses;

    const rawBossById = new Map(rawBosses.map((nb, idx) => [String(nb.id ?? `boss-${idx + 1}`), nb]));
    const nextArenas = current.bossArenas.map((a) => {
      const matched = nextBosses.find((b) => b.id === a.arenaId);
      const rawMatched = rawBossById.get(a.arenaId);
      if (!matched) return a;
      const srvRad = Number(rawMatched?.arenaRadius);
      const srvWall = Number(rawMatched?.wallRadius);
      return {
        ...a,
        center: [matched.arenaCenter[0], matched.arenaCenter[1]] as [number, number],
        radius: Number.isFinite(srvRad) && srvRad >= 10 ? srvRad : a.radius,
        wallRadius: Number.isFinite(srvWall) && srvWall >= 9 ? srvWall : a.wallRadius,
        isAwakened: matched.active,
        isCleared: matched.defeated,
      };
    });

    if (nextArenas.length > 0) {
      setActiveBossArenas(nextArenas);
    }

    const normalizedLoot = rawLoot.map((item) => ({ ...item, createdAt: now }));

    set({
      enemies: nextEnemies.length > 0 ? nextEnemies : current.enemies,
      bosses: nextBosses,
      boss: nextBosses[0] ?? current.boss,
      bossArenas: nextArenas,
      droppedItems: normalizedLoot.length > 0 ? normalizedLoot : current.droppedItems,
      shrineLit: Boolean(initialSim.shrineLit) || current.shrineLit,
      chestOpened: Boolean(initialSim.chestOpened) || current.chestOpened,
    });
  },

  applyServerSimTick: (pkt) => {
    const current = get();
    if (!current.started) return;
    gameRefs.serverAuthoritativeSim = true;

    const now = performance.now();

    const eTuples = Array.isArray(pkt.e) ? (pkt.e as unknown[][]) : [];
    const bTuples = Array.isArray(pkt.b) ? (pkt.b as unknown[][]) : [];
    const roster = Array.isArray(pkt.roster)
      ? (pkt.roster as Array<Record<string, unknown>>)
      : null;

    // 1. Update high-frequency Velocity Dead-Reckoning targets in mutable gameRefs (ZERO React re-render!)
    _simEnemyTupleById.clear();
    for (let i = 0; i < eTuples.length; i++) {
      const row = eTuples[i];
      const id = String(row[0]);
      const x = Number(row[1]);
      const z = Number(row[2]);
      const vx = Number(row[3]);
      const vz = Number(row[4]);
      const yaw = Number(row[5]);
      const st = SIM_ENEMY_STATES[Number(row[6])] ?? 'PATROL';
      _simEnemyTupleById.set(id, row);

      let target = gameRefs.enemyNetTargets.get(id);
      if (!target) {
        target = {
          pos: new THREE.Vector3(x, 0, z),
          vx,
          vz,
          yaw,
          state: st,
          receivedAt: now,
        };
        gameRefs.enemyNetTargets.set(id, target);
      } else {
        target.pos.set(x, 0, z);
        target.vx = vx;
        target.vz = vz;
        target.yaw = yaw;
        target.state = st;
        target.receivedAt = now;
      }
    }

    _simBossTupleById.clear();
    const firstBossId = current.bosses[0]?.id ?? current.boss?.id;
    for (let i = 0; i < bTuples.length; i++) {
      const row = bTuples[i];
      const bid = String(row[0]);
      const x = Number(row[1]);
      const z = Number(row[2]);
      const vx = Number(row[3]);
      const vz = Number(row[4]);
      const yaw = Number(row[5]);
      _simBossTupleById.set(bid, row);

      let bNet = gameRefs.bossNetTargets.get(bid);
      if (!bNet) {
        bNet = { pos: new THREE.Vector3(x, 0, z), vx, vz, yaw, receivedAt: now };
        gameRefs.bossNetTargets.set(bid, bNet);
      } else {
        bNet.pos.set(x, 0, z);
        bNet.vx = vx;
        bNet.vz = vz;
        bNet.yaw = yaw;
        bNet.receivedAt = now;
      }

      let tPos = gameRefs.bossTargetPositions.get(bid);
      if (!tPos) {
        tPos = new THREE.Vector3(x, 0, z);
        gameRefs.bossTargetPositions.set(bid, tPos);
      } else {
        tPos.set(x, 0, z);
      }
      gameRefs.bossTargetYaws.set(bid, yaw);
      if (bid === firstBossId || (!firstBossId && i === 0)) {
        gameRefs.bossTargetPos.set(x, 0, z);
        gameRefs.bossTargetYaw = yaw;
      }
    }

    // 2. Diff-check Zustand state: ONLY call set() when HP/state/roster/boss/dayNight/fog actually changed!
    let enemiesChanged = false;
    _simExistingEnemyById.clear();
    for (let i = 0; i < current.enemies.length; i++) {
      _simExistingEnemyById.set(current.enemies[i].id, current.enemies[i]);
    }

    if (roster && roster.length !== current.enemies.length) {
      enemiesChanged = true;
    } else if (roster) {
      for (let i = 0; i < roster.length; i++) {
        if (!_simExistingEnemyById.has(String(roster[i].id))) {
          enemiesChanged = true;
          break;
        }
      }
    }

    if (!enemiesChanged && _simEnemyTupleById.size > 0) {
      for (const [id, row] of _simEnemyTupleById.entries()) {
        const ce = _simExistingEnemyById.get(id);
        if (!ce) {
          enemiesChanged = true;
          break;
        }
        const st = SIM_ENEMY_STATES[Number(row[6])] ?? 'PATROL';
        const hp = Number(row[7]);
        const maxHp = Number(row[8]);
        const lv = Number(row[9]);
        const hurt = Number(row[10]) === 1;
        const optHitAt = gameRefs.optimisticEnemyHitAt.get(id);
        const withinOptimisticGrace = optHitAt !== undefined && now - optHitAt < 450;
        if (withinOptimisticGrace && hp > 0 && st !== 'DEAD' && hp > ce.hp) continue;
        const ceHurt = now < ce.hurtFlashUntil;
        if (
          ce.hp !== hp ||
          ce.maxHp !== maxHp ||
          (ce.level ?? 1) !== lv ||
          (ce.state === 'DEAD') !== (st === 'DEAD') ||
          (hurt && !ceHurt)
        ) {
          enemiesChanged = true;
          break;
        }
      }
    }

    // Delta-safe boss diff check: bTuples only contains bosses that changed since last tick
    _simExistingBossById.clear();
    for (let i = 0; i < current.bosses.length; i++) {
      _simExistingBossById.set(current.bosses[i].id, current.bosses[i]);
    }

    let bossesChanged = false;
    if (bTuples.length > 0) {
      for (let i = 0; i < bTuples.length; i++) {
        const row = bTuples[i];
        const bid = String(row[0]);
        const cb = _simExistingBossById.get(bid);
        const hp = Number(row[6]);
        const maxHp = Number(row[7]);
        const active = Number(row[8]) === 1;
        const defeated = Number(row[9]) === 1;
        const phase = Number(row[10]) === 2 ? 2 : 1;
        const skill = SIM_BOSS_SKILLS[Number(row[11])] ?? 'NONE';
        const tpx = Number(row[12]);
        const tpz = Number(row[13]);
        const tpr = Number(row[14]);
        const hurt = Number(row[15]) === 1;
        const mireTargets = Array.isArray(row[16]) ? (row[16] as [number, number, number][]) : [];

        const optBossAt = gameRefs.optimisticBossHitAt.get(bid);
        const withinBossGrace = optBossAt !== undefined && now - optBossAt < 450;
        const effectiveHp =
          cb && withinBossGrace && hp > 0 && !defeated && hp > cb.hp ? cb.hp : hp;
        const cbHurt = cb ? now < cb.hurtFlashUntil : false;

        if (
          !cb ||
          cb.active !== active ||
          cb.defeated !== defeated ||
          cb.phase !== phase ||
          cb.hp !== effectiveHp ||
          cb.maxHp !== maxHp ||
          cb.currentSkill !== skill ||
          Math.abs(cb.telegraphRadius - tpr) > 0.05 ||
          (hurt && !cbHurt) ||
          Math.abs(cb.telegraphPos[0] - tpx) > 0.08 ||
          Math.abs(cb.telegraphPos[2] - tpz) > 0.08 ||
          (cb.telegraphTargets?.length ?? 0) !== mireTargets.length
        ) {
          bossesChanged = true;
          break;
        }
      }
    }

    const dn = Array.isArray(pkt.dn) ? (pkt.dn as number[]) : null;
    let dayNightChanged = false;
    if (dn) {
      const nextNight = dn[0] === 1;
      const nextRem = dn[2];
      const nextShrineLit = dn[3] === 1;
      gameRefs.isNight = nextNight;
      gameRefs.dayNightRemainingSec = nextRem;
      if (
        nextNight !== current.isNight ||
        Math.abs(nextRem - current.dayNightRemainingSec) >= 1 ||
        (nextShrineLit && !current.shrineLit)
      ) {
        dayNightChanged = true;
      }
    }

    const fogTuple = Array.isArray(pkt.fog) ? (pkt.fog as number[]) : null;
    let fogChanged = false;
    if (fogTuple && current.mode === 'PVP') {
      const nextRadius = fogTuple[0];
      const nextPhase = fogTuple[2];
      const nextShrinking = fogTuple[3] === 1;
      if (
        Math.abs(nextRadius - current.pvpFog.radius) >= 0.05 ||
        nextPhase !== current.pvpFog.phase ||
        nextShrinking !== current.pvpFog.shrinking
      ) {
        fogChanged = true;
      }
    }

    if (!enemiesChanged && !bossesChanged && !dayNightChanged && !fogChanged) {
      return;
    }

    const patch: Partial<GameStoreState> = {};

    if (enemiesChanged) {
      const activeDiff = current.difficultyConfig;
      const baseList: EnemyEntity[] = roster
        ? roster.map((re) => {
          const id = String(re.id);
          const prev = _simExistingEnemyById.get(id);
          if (prev) return prev;
          const kind = String(re.kind ?? 'SLIME') as EnemyKind;
          const tpl = ENEMY_TEMPLATES[kind] ?? ENEMY_TEMPLATES.SLIME;
          const lv = Number(re.level ?? 1);
          const scaled = computeScaledEnemyStats(kind, lv, activeDiff);
          const posArr = (Array.isArray(re.position) ? re.position : [0, 0, 0]) as [
            number,
            number,
            number,
          ];
          const spawnArr = (Array.isArray(re.spawnPos) ? re.spawnPos : posArr) as [
            number,
            number,
            number,
          ];
          return {
            id,
            kind,
            name: String(re.name ?? tpl.name),
            level: lv,
            spawnPos: [spawnArr[0], spawnArr[1], spawnArr[2]],
            position: [posArr[0], posArr[1], posArr[2]],
            hp: Number(re.hp ?? scaled.maxHp),
            maxHp: Number(re.maxHp ?? scaled.maxHp),
            attack: scaled.attack,
            defense: scaled.defense,
            speed: tpl.speed,
            expReward: scaled.expReward,
            state: String(re.state ?? 'PATROL') as EnemyState,
            respawnAt: null,
            hurtFlashUntil: 0,
            isMinion: Boolean(re.isMinion),
            arenaId: re.arenaId ? String(re.arenaId) : undefined,
          };
        })
        : current.enemies;

      patch.enemies = baseList.map((prev) => {
        const row = _simEnemyTupleById.get(prev.id);
        if (!row) return prev;
        const st = SIM_ENEMY_STATES[Number(row[6])] ?? prev.state;
        const hp = Number(row[7]);
        const maxHp = Number(row[8]);
        const lv = Number(row[9]);
        const hurt = Number(row[10]) === 1;
        const optHitAt = gameRefs.optimisticEnemyHitAt.get(prev.id);
        if (optHitAt !== undefined && now - optHitAt < 450 && hp > 0 && st !== 'DEAD' && hp > prev.hp) {
          return prev;
        }
        const nextHurtUntil = hurt
          ? Math.max(prev.hurtFlashUntil, now + 150)
          : now < prev.hurtFlashUntil
            ? prev.hurtFlashUntil
            : 0;
        if (
          prev.hp === hp &&
          prev.maxHp === maxHp &&
          (prev.level ?? 1) === lv &&
          prev.state === st &&
          prev.hurtFlashUntil === nextHurtUntil
        ) {
          return prev;
        }
        const scaled = computeScaledEnemyStats(prev.kind, lv, activeDiff);
        return {
          ...prev,
          level: lv,
          hp,
          maxHp,
          attack: scaled.attack,
          defense: scaled.defense,
          expReward: scaled.expReward,
          state: st,
          position: [Number(row[1]), 0, Number(row[2])],
          hurtFlashUntil: nextHurtUntil,
        };
      });
    }

    if (bossesChanged) {
      const applyBossRow = (prev: BossEntity, row: unknown[]): BossEntity => {
        const bid = String(row[0]);
        const hp = Number(row[6]);
        const maxHp = Number(row[7]);
        const active = Number(row[8]) === 1;
        const defeated = Number(row[9]) === 1;
        const phase = (Number(row[10]) === 2 ? 2 : 1) as 1 | 2;
        const skill = SIM_BOSS_SKILLS[Number(row[11])] ?? 'NONE';
        const tpx = Number(row[12]);
        const tpz = Number(row[13]);
        const tpr = Number(row[14]);
        const hurt = Number(row[15]) === 1;
        const mireTargets = Array.isArray(row[16]) ? (row[16] as [number, number, number][]) : [];

        const optBossAt = gameRefs.optimisticBossHitAt.get(bid);
        const finalHp =
          optBossAt !== undefined && now - optBossAt < 450 && hp > 0 && !defeated && hp > prev.hp
            ? prev.hp
            : hp;
        const nextBossHurtUntil = hurt
          ? Math.max(prev.hurtFlashUntil, now + 150)
          : now < prev.hurtFlashUntil
            ? prev.hurtFlashUntil
            : 0;

        const sameTelegraphPos =
          prev.telegraphPos &&
          Math.abs(prev.telegraphPos[0] - tpx) <= 0.01 &&
          Math.abs(prev.telegraphPos[2] - tpz) <= 0.01;
        const sameTelegraphTargets =
          mireTargets.length === 0 && (prev.telegraphTargets?.length ?? 0) === 0;

        return {
          ...prev,
          id: bid,
          active,
          defeated,
          phase,
          hp: finalHp,
          maxHp,
          position: [Number(row[1]), 0, Number(row[2])],
          state: (defeated ? 'DEAD' : active ? 'CHASE' : 'IDLE') as EnemyState,
          currentSkill: skill,
          telegraphPos: sameTelegraphPos ? prev.telegraphPos : [tpx, 0.14, tpz],
          telegraphTargets: sameTelegraphTargets ? prev.telegraphTargets : mireTargets,
          telegraphRadius: tpr,
          hurtFlashUntil: nextBossHurtUntil,
        };
      };

      const nextBosses: BossEntity[] = current.bosses.map((prev) => {
        const row = _simBossTupleById.get(prev.id);
        return row ? applyBossRow(prev, row) : prev;
      });
      // Append any boss sent by server that wasn't in current.bosses yet
      for (const [bid, row] of _simBossTupleById.entries()) {
        if (!_simExistingBossById.has(bid)) {
          nextBosses.push(applyBossRow(current.boss, row));
        }
      }
      patch.bosses = nextBosses;
      patch.boss = nextBosses[0] ?? current.boss;
      patch.bossArenas = current.bossArenas.map((a) => {
        const matched = nextBosses.find((b) => b.id === a.arenaId);
        return matched ? { ...a, isAwakened: matched.active, isCleared: matched.defeated } : a;
      });
      if (current.mode !== 'PVP' && !current.tutorialMode) {
        const newlyDefeated = nextBosses.filter((b) => {
          if (!b.defeated) return false;
          const prev = _simExistingBossById.get(b.id);
          return !prev?.defeated || !current.unlockedPortals.includes(b.id);
        });
        if (newlyDefeated.length > 0) {
          const merged = Array.from(
            new Set([...current.unlockedPortals, ...newlyDefeated.map((b) => b.id)])
          );
          patch.unlockedPortals = merged;
          const clearedCount = nextBosses.filter((b) => b.defeated).length;
          const totalBosses = nextBosses.length;
          const lastDefeated = newlyDefeated[newlyDefeated.length - 1];
          const meta = OPEN_WORLD_BOSS_META[lastDefeated.arenaIndex ?? 0];
          const zoneLabel =
            current.language === 'en'
              ? meta?.zoneNameEn ?? lastDefeated.name
              : meta?.zoneNameVi ?? lastDefeated.name;
          patch.eventBannerText =
            current.language === 'en'
              ? `🌀 Teleport Portal unlocked at ${zoneLabel}! (${clearedCount}/${totalBosses} Bosses)`
              : `🌀 Cổng Dịch Chuyển tại ${zoneLabel} đã mở! (${clearedCount}/${totalBosses} Boss)`;
          patch.eventBannerUntil = now + 5200;
          setTimeout(() => {
            void get().saveCurrentOpenWorldProgress(true);
          }, 80);
        }
      }
    }

    if (dayNightChanged && dn) {
      const nextNight = dn[0] === 1;
      patch.isNight = nextNight;
      patch.dayNightRemainingSec = dn[2];
      if (dn[3] === 1 && !current.shrineLit) {
        patch.shrineLit = true;
      }
      if (nextNight && !current.isNight) {
        patch.eventBannerText = '🌙 Màn đêm buông xuống — Tầm nhìn bị thu hẹp & Quái vật mạnh hơn!';
        patch.eventBannerUntil = now + 5500;
      }
    }

    if (fogChanged && fogTuple) {
      const phase = fogTuple[2];
      const baseDps =
        phase <= 1 ? 5 : phase === 2 ? 7 : phase === 3 ? 10 : phase === 4 ? 14 : 18;
      const damagePerSec = Math.max(
        1,
        Math.round(baseDps * getLiveGameConfig().worldTimers.pvpFogDamageScale)
      );
      patch.pvpFog = {
        ...current.pvpFog,
        active: true,
        radius: fogTuple[0],
        nextRadius: fogTuple[1],
        phase,
        shrinking: fogTuple[3] === 1,
        elapsedSec: fogTuple[5] ?? current.pvpFog.elapsedSec,
        damagePerSec,
      };
    }

    set(patch);
  },

  applyRemoteEnemySync: (enemyId, hp, maxHp, enemyState, hurtFlashUntil) => {
    if (!enemyId) return;
    gameRefs.optimisticEnemyHitAt.delete(enemyId);
    const net = gameRefs.enemyNetTargets.get(enemyId);
    if (net) {
      net.state = enemyState;
    }
    set((s) => ({
      enemies: s.enemies.map((e) =>
        e.id === enemyId
          ? {
            ...e,
            hp,
            maxHp,
            state: enemyState,
            hurtFlashUntil,
          }
          : e
      ),
    }));
  },

  applyRemoteBossSync: (
    hp,
    maxHp,
    active,
    defeated,
    phase,
    hurtFlashUntil,
    shrineLit,
    bossId = 'boss-1',
    reset = false
  ) => {
    gameRefs.optimisticBossHitAt.delete(bossId);
    const isReset = reset || (!active && !defeated);
    if (isReset) {
      const existing = get().bosses.find((b) => b.id === bossId);
      if (existing) {
        const homePos = gameRefs.bossPositions.get(bossId);
        if (homePos) {
          homePos.set(existing.arenaCenter[0], 0, existing.arenaCenter[1] - 2.5);
        }
        gameRefs.bossYaws.set(bossId, 0);
      }
    }
    set((s) => {
      const nextBosses = s.bosses.map((b) =>
        b.id === bossId
          ? {
            ...b,
            hp,
            maxHp,
            active,
            defeated,
            phase,
            state: (defeated ? 'DEAD' : active ? 'CHASE' : 'IDLE') as EnemyState,
            ...(isReset
              ? {
                position: [b.arenaCenter[0], 0, b.arenaCenter[1] - 2.5] as [
                  number,
                  number,
                  number
                ],
                currentSkill: 'NONE' as BossSkill,
                telegraphPos: [b.arenaCenter[0], 0, b.arenaCenter[1]] as [
                  number,
                  number,
                  number
                ],
                telegraphTargets: [],
              }
              : {}),
            hurtFlashUntil,
          }
          : b
      );
      const nextArenas = s.bossArenas.map((a) =>
        a.arenaId === bossId ? { ...a, isAwakened: active, isCleared: defeated } : a
      );
      return {
        shrineLit: shrineLit || s.shrineLit,
        bosses: nextBosses,
        bossArenas: nextArenas,
        boss: nextBosses[0] ?? s.boss,
      };
    });
  },

  clearBossMudInArena: (arenaCenter, arenaRadius) => {
    set((s) => {
      if (!arenaCenter) {
        return { bossMudPuddles: [] };
      }
      const rSq = (arenaRadius + 4) * (arenaRadius + 4);
      const next = s.bossMudPuddles.filter((m) => {
        const dx = m.x - arenaCenter[0];
        const dz = m.z - arenaCenter[1];
        return dx * dx + dz * dz > rSq;
      });
      return next.length === s.bossMudPuddles.length ? s : { bossMudPuddles: next };
    });
  },

  updatePvpFog: (pvpFog) => set({ pvpFog }),

  setFogExposureSec: (fogExposureSec) => {
    gameRefs.fogExposureSec = fogExposureSec;
    if (Math.abs(get().fogExposureSec - fogExposureSec) >= 0.08 || fogExposureSec === 0) {
      set({ fogExposureSec });
    }
  },

  applyFogTickDamage: (amount) => {
    const state = get();
    const now = performance.now();
    if (
      state.gameOver ||
      state.isSpectating ||
      state.pvpMatchEnded ||
      now < gameRefs.spawnProtectionUntil
    ) {
      return;
    }

    const nextHp = Math.max(0, state.player.currentHp - amount);
    const actualLoss = Math.max(0, state.player.currentHp - nextHp);
    gameRefs.matchDamageTaken += actualLoss;
    gameRefs.lastDamageSource = 'Sương Mù Độc';
    const p = gameRefs.playerPosition;
    soundEngine.playPlayerHurt();
    state.addFloatingDamage({
      text: `-${amount} ☠`,
      position: [p.x, p.y + 1.65, p.z],
      color: '#86efac',
    });

    if (nextHp <= 0) {
      const recentKiller =
        gameRefs.lastAttackerId && now - gameRefs.lastAttackedAt <= 10000
          ? gameRefs.lastAttackerId
          : null;
      const killerName = recentKiller
        ? gameRefs.remotePlayers.get(recentKiller)?.name ??
        state.roomPlayers.find((rp) => rp.id === recentKiller)?.name ??
        null
        : null;
      const cause = killerName ? `Sương Mù Độc (${killerName})` : 'Sương Mù Độc';
      gameRefs.matchDeaths += 1;
      gameRefs.deathCause = cause;
      set((s) => ({
        player: { ...s.player, currentHp: 0 },
        playerState: 'DEAD',
        gameOver: true,
        localMatchStats: {
          damageDealt: gameRefs.matchDamageDealt,
          damageTaken: gameRefs.matchDamageTaken,
          healingDone: gameRefs.matchHealingDone,
          deaths: gameRefs.matchDeaths,
          deathCause: gameRefs.deathCause,
        },
      }));
      pushImmediatePlayerState(get());
      if (state.mode === 'PVP') {
        multiplayerClient.sendPvpEliminated(recentKiller, recentKiller ? 'COMBAT' : 'FOG', cause);
        get().enterSpectatorMode();
      }
    } else {
      set((s) => ({
        player: { ...s.player, currentHp: nextHp },
        localMatchStats: {
          ...s.localMatchStats,
          damageTaken: gameRefs.matchDamageTaken,
        },
      }));
      pushImmediatePlayerState(get());
    }
  },

  damageRemotePlayer: (targetId, weapon, comboMultiplier, knockbackDir) => {
    const state = get();
    if (state.mode !== 'PVP' || state.pvpMatchEnded) return;
    const rp = gameRefs.remotePlayers.get(targetId);
    // Check ONLY authoritative `alive` & `playerState !== 'DEAD'` so optimistic HP=0 never locks out finishing blows!
    if (!rp || !rp.alive || rp.playerState === 'DEAD') return;

    // 5-second Spawn Protection ("No-Touch"): target cannot take damage while blinking
    if (rp.isSpawnProtected) {
      state.addFloatingDamage({
        text: 'MIỄN ST',
        position: [rp.currentPos.x, rp.currentPos.y + 1.75, rp.currentPos.z],
        color: '#38bdf8',
      });
      return;
    }

    const { damage, isCrit } = state.calculatePlayerDamage(weapon, comboMultiplier, 2);
    gameRefs.matchDamageDealt += damage;
    state.breakLocalStealth();
    if (weapon.type !== 'BOW' && state.player.perks.includes('LIFESTEAL')) {
      const heal = Math.max(1, Math.round(damage * 0.08));
      const actualHeal = Math.max(
        0,
        Math.min(state.player.maxHp, state.player.currentHp + heal) - state.player.currentHp
      );
      gameRefs.matchHealingDone += actualHeal;
      set((s) => ({
        player: {
          ...s.player,
          currentHp: Math.min(s.player.maxHp, s.player.currentHp + heal),
        },
        localMatchStats: {
          ...s.localMatchStats,
          damageDealt: gameRefs.matchDamageDealt,
          healingDone: gameRefs.matchHealingDone,
        },
      }));
    } else {
      set((s) => ({
        localMatchStats: {
          ...s.localMatchStats,
          damageDealt: gameRefs.matchDamageDealt,
        },
      }));
    }
    soundEngine.playHit(isCrit);
    triggerHitStop(45);
    if (isCrit) triggerCameraShake(0.22, 140);

    state.addFloatingDamage({
      text: isCrit ? `${damage}!` : `${damage}`,
      position: [rp.currentPos.x, rp.currentPos.y + 1.6, rp.currentPos.z],
      color: isCrit ? '#facc15' : '#ff6b6b',
      isCrit,
    });

    // Optimistically reflect hit immediately on target's HP bar (clamp to >=1 so finishing hits always send until victim confirms DEAD!)
    rp.hp = Math.max(1, rp.hp - Math.max(1, damage - 1));
    rp.optimisticHpUntil = performance.now() + 380;
    rp.hurtFlash = true;

    multiplayerClient.sendGameEvent(
      'PVP_HIT_PLAYER',
      { damage, isCrit, knockbackDir },
      'PLAYER',
      targetId
    );
  },

  applyIncomingPvpDamage: (rawDamage, isCrit, attackerId) => {
    const state = get();
    const now = performance.now();
    if (
      state.mode !== 'PVP' ||
      state.gameOver ||
      state.isSpectating ||
      now < gameRefs.spawnProtectionUntil
    ) {
      return;
    }

    // Dedicated short 90ms PvP duplicate guard (independent from mob hurt flash so combos & kills ALWAYS register!)
    if (now < gameRefs.pvpHurtCooldownUntil) return;
    gameRefs.pvpHurtCooldownUntil = now + 90;

    const dmg = Math.max(1, Math.floor(rawDamage - state.player.defense * 0.5));
    const nextHp = Math.max(0, state.player.currentHp - dmg);
    const actualLoss = Math.max(0, state.player.currentHp - nextHp);
    const attackerName =
      gameRefs.remotePlayers.get(attackerId)?.name ??
      state.roomPlayers.find((rp) => rp.id === attackerId)?.name ??
      'Đối thủ PvP';
    gameRefs.matchDamageTaken += actualLoss;
    gameRefs.lastDamageSource = `Bị ${attackerName} hạ gục`;
    gameRefs.playerHurtFlashUntil = now + 240;
    gameRefs.lastAttackerId = attackerId;
    gameRefs.lastAttackedAt = now;

    soundEngine.playPlayerHurt();
    triggerCameraShake(isCrit ? 0.42 : 0.28, 190);

    const p = gameRefs.playerPosition;
    state.addFloatingDamage({
      text: isCrit ? `-${dmg}!` : `-${dmg}`,
      position: [p.x, p.y + 1.65, p.z],
      color: '#ff4757',
      isCrit,
    });

    if (nextHp <= 0) {
      const cause = `Bị ${attackerName} hạ gục`;
      gameRefs.matchDeaths += 1;
      gameRefs.deathCause = cause;
      set((s) => ({
        player: { ...s.player, currentHp: 0 },
        playerState: 'DEAD',
        gameOver: true,
        localMatchStats: {
          damageDealt: gameRefs.matchDamageDealt,
          damageTaken: gameRefs.matchDamageTaken,
          healingDone: gameRefs.matchHealingDone,
          deaths: gameRefs.matchDeaths,
          deathCause: gameRefs.deathCause,
        },
      }));
      pushImmediatePlayerState(get());
      multiplayerClient.sendPvpEliminated(attackerId, 'COMBAT', cause);
      get().enterSpectatorMode();
    } else {
      set((s) => ({
        player: { ...s.player, currentHp: nextHp },
        localMatchStats: {
          ...s.localMatchStats,
          damageTaken: gameRefs.matchDamageTaken,
        },
      }));
      // Immediately push updated HP so attacker sees live HP drop without waiting for next tick!
      pushImmediatePlayerState(get());
    }
  },

  handlePvpKillEvent: (killText, leaderboard, roomPlayers, killerId, victimLevel, victimId) => {
    const state = get();
    const feedEntry: KillFeedItem = {
      id: nextUid('kf'),
      text: killText,
      createdAt: performance.now(),
    };

    set((s) => ({
      pvpLeaderboard: leaderboard,
      roomPlayers,
      killFeed: [...s.killFeed.slice(-5), feedEntry],
    }));

    // Reward the killer with bonus EXP & Embers!
    if (killerId && killerId === state.myPlayerId) {
      const expBonus = 80 + victimLevel * 25;
      get().gainExp(expBonus);
      set((s) => ({
        player: { ...s.player, embers: s.player.embers + 35 },
      }));
    }

    // If we were spectating the player who just died, switch to another living player!
    if (state.isSpectating && state.spectatingPlayerId === victimId) {
      get().cycleSpectator(1);
    }
  },

  handlePvpMatchEnded: (winnerName, leaderboard, roomPlayers) => {
    soundEngine.playVictory();
    set({
      pvpMatchEnded: true,
      pvpWinnerName: winnerName,
      pvpLeaderboard: leaderboard,
      roomPlayers,
      pauseOpen: false,
      forgeOpen: false,
      inventoryOpen: false,
    });
  },

  enterSpectatorMode: () => {
    const state = get();
    const livingRemotes = state.roomPlayers.filter(
      (p) => p.id !== state.myPlayerId && p.alive !== false
    );
    const firstTarget = livingRemotes[0]?.id ?? null;
    gameRefs.isSpectating = true;
    gameRefs.spectatingPlayerId = firstTarget;
    gameRefs.inForgeShop = false;
    gameRefs.inPerkChoice = false;
    gameRefs.aimPreview.active = false;
    set({
      isSpectating: true,
      spectatingPlayerId: firstTarget,
      localInActiveBossFight: false,
      forgeOpen: false,
      inventoryOpen: false,
      pauseOpen: false,
    });
  },

  setSpectatingPlayer: (playerId) => {
    gameRefs.spectatingPlayerId = playerId;
    set({ spectatingPlayerId: playerId });
  },

  cycleSpectator: (delta) => {
    const state = get();
    const candidates = state.roomPlayers.filter(
      (p) => p.id !== state.myPlayerId && p.alive !== false
    );
    if (candidates.length === 0) {
      gameRefs.spectatingPlayerId = null;
      set({ spectatingPlayerId: null });
      return;
    }
    const curIdx = candidates.findIndex((c) => c.id === state.spectatingPlayerId);
    const nextIdx =
      curIdx === -1
        ? 0
        : (curIdx + delta + candidates.length) % candidates.length;
    const nextId = candidates[nextIdx].id;
    gameRefs.spectatingPlayerId = nextId;
    set({ spectatingPlayerId: nextId });
  },

  setSpectatorCameraMode: (spectatorCameraMode) => {
    gameRefs.spectatorCameraMode = spectatorCameraMode;
    set({ spectatorCameraMode });
  },

  handleRemoteBossVictory: (bonusEmbers, bossId = 'boss-1', allCleared = true) => {
    soundEngine.playVictory();
    triggerCameraShake(0.55, 500);
    set((s) => {
      const nextBosses = s.bosses.map((b) =>
        b.id === bossId
          ? {
            ...b,
            hp: 0,
            active: false,
            defeated: true,
            state: 'DEAD' as EnemyState,
            currentSkill: 'NONE' as BossSkill,
          }
          : b
      );
      const nextArenas = s.bossArenas.map((a) =>
        a.arenaId === bossId ? { ...a, isAwakened: false, isCleared: true } : a
      );
      const everyDefeated = allCleared || nextBosses.every((b) => b.defeated);
      const nextUnlocked =
        s.mode !== 'PVP' && !s.tutorialMode && !s.unlockedPortals.includes(bossId)
          ? [...s.unlockedPortals, bossId]
          : s.unlockedPortals;
      return {
        shrineLit: everyDefeated || s.shrineLit,
        victory: s.mode === 'PVP' ? false : everyDefeated,
        unlockedPortals: nextUnlocked,
        player: {
          ...s.player,
          embers: s.player.embers + bonusEmbers,
        },
        bosses: nextBosses,
        bossArenas: nextArenas,
        boss: nextBosses[0] ?? s.boss,
      };
    });
    const after = get();
    if (after.mode !== 'PVP' && !after.tutorialMode) {
      void after.saveCurrentOpenWorldProgress(true);
    }
  },

  mergeRemoteDroppedItems: (items) => {
    const now = performance.now();
    set((s) => {
      const existing = new Set(s.droppedItems.map((i) => i.id));
      const fresh = items
        .filter((i) => !existing.has(i.id))
        .map((i) => ({ ...i, createdAt: now }));
      if (fresh.length === 0) return s;
      return { droppedItems: [...s.droppedItems, ...fresh] };
    });
  },

  removeDroppedItemById: (itemId) => {
    set((s) => ({
      droppedItems: s.droppedItems.filter((i) => i.id !== itemId),
      nearbyLootId: s.nearbyLootId === itemId ? null : s.nearbyLootId,
    }));
  },

  setLanguage: (lang) => {
    saveLanguage(lang);
    set({ language: lang });
  },

  startTutorial: () => {
    soundEngine.unlock();
    const bundle = generateTutorialWorldBundle();
    const spawnPos: [number, number, number] = [...TUTORIAL_LANDMARKS.SPAWN];
    const now = performance.now();

    gameRefs.serverAuthoritativeSim = false;
    gameRefs.localSpawnPosition = spawnPos;
    gameRefs.playerPosition.set(...spawnPos);
    gameRefs.playerVisualPosition.set(...spawnPos);
    gameRefs.playerVelocity.set(0, 0, 0);
    gameRefs.playerYaw = Math.PI;
    gameRefs.isInvincible = false;
    gameRefs.isDodgingLocal = false;
    gameRefs.isAttackingLocal = false;
    gameRefs.usingBowLocal = false;
    gameRefs.isLockedInBossArena = false;
    gameRefs.localBushId = null;
    gameRefs.stealthBrokenUntil = 0;
    gameRefs.hitStopUntil = 0;
    gameRefs.playerHurtFlashUntil = 0;
    gameRefs.spawnProtectionUntil = now + 2000;
    gameRefs.mudSpeedMult = 1;
    gameRefs.inMudSlow = false;
    gameRefs.inBossMud = false;
    gameRefs.lastBossMudDotAt = 0;
    gameRefs.rootedUntil = 0;
    gameRefs.windBuffUntil = 0;
    gameRefs.windStepUntil = 0;
    gameRefs.burnUntil = 0;
    gameRefs.downedUntil = 0;
    gameRefs.isNight = false;
    gameRefs.nightFactor = 0;
    gameRefs.dayNightRemainingSec = 180;
    gameRefs.torchUntil = 0;
    gameRefs.activeSmokeClouds = [];
    setActiveSmokeCloudsForStealth([]);
    gameRefs.enemyKnockbacks.clear();
    gameRefs.enemyAiRuntime.clear();
    gameRefs.enemyRootUntil.clear();
    gameRefs.enemyBurn.clear();
    gameRefs.enemySlow.clear();
    gameRefs.enemyVulnerable.clear();
    gameRefs.bossSlow.clear();
    gameRefs.bossVulnerable.clear();
    gameRefs.activeSkillFields.length = 0;
    gameRefs.playerSkillBuff.untilMs = 0;
    gameRefs.playerSkillBuff.speedMult = 1.0;
    gameRefs.playerSkillBuff.atkMult = 1.0;
    gameRefs.playerSkillBuff.damageReductionPct = 0;
    gameRefs.playerSkillBuff.staminaRegenMult = 1.0;
    gameRefs.playerSkillBuff.activeStats = [];
    gameRefs.playerSkillSlow.untilMs = 0;
    gameRefs.playerSkillSlow.mult = 1.0;
    gameRefs.bossBurn.until = 0;
    gameRefs.bossKnockback.set(0, 0, 0);
    gameRefs.bossPosition.set(SHRINE_CENTER[0], 0, SHRINE_CENTER[1] - 2.5);
    gameRefs.bossTargetPos.set(SHRINE_CENTER[0], 0, SHRINE_CENTER[1] - 2.5);
    gameRefs.bossYaw = 0;

    const firstStep = TUTORIAL_STEPS[0];
    gameRefs.tutorialForceNight = Boolean(firstStep?.forceNight);
    gameRefs.tutorialCameraFocusPos = firstStep?.cameraFocusPos ?? null;
    gameRefs.tutorialWorldTargetPos = firstStep?.worldPos ?? null;
    gameRefs.tutorialScreenTarget.visible = false;

    // Equip class-appropriate starter weapons for the active character in Tutorial
    const tutDefaults = createInitialPlayerStats();
    const tutPlayer: PlayerStats = {
      ...tutDefaults,
      maxHp: 300,
      currentHp: 300,
      baseAttack: 22,
      embers: 150,
      potions: 3,
      arrows: 15,
      maxArrows: 15,
      torches: 3,
      maxTorches: MAX_TORCHES,
      tacticalItems: ['SMOKE_BOMB', 'BEAR_TRAP'],
    };

    const tutEnemies: EnemyEntity[] = [
      createEnemyFromSpawn({
        id: 'tut-slime',
        kind: 'SLIME',
        position: [TUTORIAL_LANDMARKS.SLIME[0], 0, TUTORIAL_LANDMARKS.SLIME[2]],
      }),
      createEnemyFromSpawn({
        id: 'tut-wisp',
        kind: 'WISP',
        position: [TUTORIAL_LANDMARKS.WISP[0], 0, TUTORIAL_LANDMARKS.WISP[2]],
      }),
      createEnemyFromSpawn({
        id: 'tut-wolf',
        kind: 'WOLF',
        position: [TUTORIAL_LANDMARKS.WOLF[0], 0, TUTORIAL_LANDMARKS.WOLF[2]],
      }),
    ];

    set((s) => ({
      mode: 'SOLO',
      roomCode: null,
      isHost: true,
      tutorialMode: true,
      tutorialStep: 0,
      mapSeed: bundle.seed,
      worldVersion: s.worldVersion + 1,
      mapGenerating: false,
      started: true,
      gameOver: false,
      victory: false,
      victoryDismissed: false,
      inventoryOpen: false,
      forgeOpen: false,
      pauseOpen: false,
      currentZone: 'START_CLEARING',
      chestOpened: false,
      levelUpBannerUntil: 0,
      lastLevelReached: 1,
      nearbyLootId: null,
      nearbyChest: false,
      nearbyForge: false,
      nearbyAirdropId: null,
      nearbyDownedPlayerId: null,
      holdActionLabel: null,
      holdActionProgress: 0,
      eventBannerText: null,
      eventBannerUntil: 0,
      pendingPerkChoices: [],
      perkFlashUntil: 0,
      perkFlashColor: '#facc15',
      inStealthBush: false,
      inMudSlow: false,
      inBossMud: false,
      stealthBrokenUntil: 0,
      spawnProtectionUntil: now + 2000,
      rootedUntil: 0,
      windBuffUntil: 0,
      windStepUntil: 0,
      downedUntil: null,
      shrineLit: false,
      isNight: false,
      dayNightRemainingSec: 180,
      torchActiveUntil: 0,
      pvpMatchEnded: false,
      pvpWinnerName: null,
      isSpectating: false,
      spectatingPlayerId: null,
      pvpFog: createInitialFog([0, 0], false),
      resetCounter: s.resetCounter + 1,
      player: tutPlayer,
      playerState: 'IDLE',
      comboStep: 0,
      dodgeCooldownUntil: 0,
      attackCooldownUntil: 0,
      bowCooldownUntil: 0,
      weaponArtCooldownUntil: 0,
      arrowRegenStartedAt: null,
      enemies: tutEnemies,
      boss: createInitialBoss(DIFFICULTY_PRESETS.EASY),
      bosses: createInitialBosses(bundle.bossArenas, 1, DIFFICULTY_PRESETS.EASY),
      bossArenas: bundle.bossArenas.map((a) => ({ ...a, isAwakened: false, isCleared: false })),
      bossMudPuddles: [],
      explosivePods: bundle.explosivePods.map((p) => ({
        id: p.id,
        x: p.x,
        z: p.z,
        exploded: false,
        detonatingAt: null,
      })),
      windShrines: bundle.windShrines.map((w) => ({
        id: w.id,
        x: w.x,
        z: w.z,
        rotationY: w.rotationY,
        cooldownUntil: 0,
      })),
      smokeClouds: [],
      bearTraps: [],
      airdropChests: [],
      droppedItems: [],
      projectiles: [],
      floatingDamages: [],
      slashEffects: [],
      ringEffects: [],
      meshEffects: [],
    }));
  },

  setTutorialStep: (stepIndex) => {
    const clamped = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, stepIndex));
    const step = TUTORIAL_STEPS[clamped];
    gameRefs.tutorialForceNight = Boolean(step?.forceNight);
    gameRefs.tutorialCameraFocusPos = step?.cameraFocusPos ?? null;
    gameRefs.tutorialWorldTargetPos = step?.worldPos ?? null;
    if (!step?.worldPos) {
      gameRefs.tutorialScreenTarget.visible = false;
    }
    set({
      tutorialStep: clamped,
      // Keep tutorial night state synced right away when toggling night preview step
      ...(step?.forceNight ? { isNight: true } : { isNight: false }),
    });
  },

  exitTutorial: (markDone = true) => {
    if (markDone) {
      markTutorialCompleted();
    }
    gameRefs.tutorialForceNight = false;
    gameRefs.tutorialCameraFocusPos = null;
    gameRefs.tutorialWorldTargetPos = null;
    gameRefs.tutorialScreenTarget.visible = false;
    gameRefs.inForgeShop = false;
    gameRefs.inPerkChoice = false;
    gameRefs.aimPreview.active = false;
    gameRefs.serverAuthoritativeSim = false;
    gameRefs.isNight = false;
    gameRefs.nightFactor = 0;
    gameRefs.torchUntil = 0;
    set({
      tutorialMode: false,
      tutorialStep: 0,
      tutorialCompleted: markDone ? true : get().tutorialCompleted,
      started: false,
      inventoryOpen: false,
      forgeOpen: false,
      portalModalOpen: false,
      nearbyPortalId: null,
      unlockedPortals: [],
      isNight: false,
      torchActiveUntil: 0,
    });
  },

  startGame: () => {
    void get().launchWithGeneratedMap('SOLO');
  },

  resetGameLocalOnly: () => {
    void get().launchWithGeneratedMap(get().mode);
  },

  resetGame: () => {
    const s = get();
    if ((s.mode === 'COOP' || s.mode === 'PVP') && s.isHost && s.roomCode) {
      multiplayerClient.startRoomGame();
      return;
    }
    void s.launchWithGeneratedMap(s.mode);
  },

  continueAfterVictory: () => set({ victoryDismissed: true }),

  toggleInventory: (open) => {
    set((s) => {
      const next = open !== undefined ? open : !s.inventoryOpen;
      const nextForge = next ? false : s.forgeOpen;
      gameRefs.inForgeShop = nextForge;
      if (next) gameRefs.aimPreview.active = false;
      return {
        inventoryOpen: next,
        forgeOpen: nextForge,
        pauseOpen: next ? false : s.pauseOpen,
        portalModalOpen: next ? false : s.portalModalOpen,
      };
    });
    pushImmediatePlayerState(get());
  },

  toggleForge: (open, station) => {
    const s = get();
    const next = open !== undefined ? open : !s.forgeOpen;

    // World Rule (All Modes): Store/Forge can ONLY be opened when standing next to an Ancient Forge Altar / Shop or Blacksmith NPC!
    if (next && !s.nearbyForge && !station) {
      s.showEventBanner(
        s.language === 'en'
          ? '⚒️ Walk up to an Ancient Forge Altar or Shop in the world and press [F] to open!'
          : '⚒️ Hãy lại gần Bàn Rèn Cổ hoặc Cửa hàng trên bản đồ và nhấn [F] để mở!',
        2800
      );
      return;
    }

    gameRefs.inForgeShop = next;
    if (next) gameRefs.aimPreview.active = false;
    set({
      forgeOpen: next,
      forgeStationServices: next
        ? (station?.services && station.services.length > 0 ? station.services : ['SHOP', 'EXCHANGE', 'FORGE'])
        : s.forgeStationServices,
      forgeStationTitle: next
        ? (station ? { vi: station.nameVi, en: station.nameEn } : null)
        : s.forgeStationTitle,
      inventoryOpen: next ? false : s.inventoryOpen,
      pauseOpen: next ? false : s.pauseOpen,
      portalModalOpen: next ? false : s.portalModalOpen,
    });
    pushImmediatePlayerState(get());
  },

  syncStaminaHud: (stamina, maxStamina, isExhausted) => {
    const nextMax = Math.round(maxStamina);
    const curPlayer = get().player;
    // Only commit to Zustand on discrete changes (exhausted state or maxStamina change).
    // Continuous stamina bar fill is driven at 60fps directly from gameRefs.staminaState (zero React re-renders!).
    if (curPlayer.maxStamina === nextMax && curPlayer.isExhausted === isExhausted) {
      return;
    }
    const nextStam = Math.round(stamina);
    set((s) => ({
      player: {
        ...s.player,
        stamina: nextStam,
        maxStamina: nextMax,
        isExhausted,
      },
    }));
  },

  useStaminaItem: (explicitItemId) => {
    const s = get();
    if (s.gameOver || s.isSpectating) return false;
    const bag = s.player.itemBag ?? {};
    const catalog = getLiveItemCatalog();
    let targetId = explicitItemId;
    if (!targetId) {
      const owned = catalog.staminaItems.find((it) => (bag[it.id] ?? 0) > 0);
      targetId = owned?.id;
    }
    if (!targetId || (bag[targetId] ?? 0) <= 0) {
      s.showEventBanner(
        s.language === 'en'
          ? 'No Stamina recovery item in bag!'
          : 'Không có vật phẩm hồi Thể Lực trong túi!',
        1800
      );
      return false;
    }
    const def = getLiveItemAssetById(targetId);
    const now = performance.now();
    const gain = applyStaminaRestore(
      gameRefs.staminaState,
      {
        flat: def?.stats?.staminaRestoreFlat ?? 45,
        pct: def?.stats?.staminaRestorePct ?? 0,
        regenBuffMult: def?.stats?.staminaRegenBuffMult ?? 1.3,
        regenBuffSec: def?.stats?.staminaRegenBuffSec ?? 8,
        clearsExhausted: def?.stats?.clearsExhausted ?? false,
      },
      now
    );
    soundEngine.playPickup(false);
    const p = gameRefs.playerPosition;
    s.addFloatingDamage({
      text: `+${gain} ${s.language === 'en' ? 'STA' : 'TL'}`,
      position: [p.x, p.y + 1.6, p.z],
      color: '#38bdf8',
      isHeal: true,
    });
    const nextBag = { ...bag };
    nextBag[targetId] = Math.max(0, (nextBag[targetId] ?? 0) - 1);
    if (nextBag[targetId] === 0) delete nextBag[targetId];
    set((st) => ({
      player: {
        ...st.player,
        stamina: Math.round(gameRefs.staminaState.current),
        maxStamina: Math.round(gameRefs.staminaState.max),
        isExhausted: gameRefs.staminaState.isExhausted,
        itemBag: nextBag,
      },
    }));
    return true;
  },

  degradeEquippedWeapon: (slot, hits = 1) => {
    const s = get();
    const dCfg = getLiveGameConfig().durability;
    if (!dCfg.enabled) return;
    const w = slot === 'BOW' ? s.player.equippedBow : s.player.equippedMelee;
    if (!w || w.isUnarmed || w.hasDurability === false) return;
    const ensured = ensureWeaponDurability(w);
    const maxDur = ensured.maxDurability ?? 60;
    const prevDur = ensured.currentDurability ?? maxDur;
    const loss = Math.max(0, (ensured.durabilityLossPerHit ?? dCfg.defaultLossPerHit) * hits);
    if (loss <= 0) return;
    const nextDur = Math.max(0, prevDur - loss);

    if (nextDur <= 0) {
      soundEngine.playPlayerHurt();
      const remainingInv = s.player.inventory.filter((it) => it.id !== w.id);
      const isBow = slot === 'BOW';
      const replacement = remainingInv
        .filter((it) => (isBow ? it.type === 'BOW' : it.type !== 'BOW'))
        .sort((a, b) => b.damageBonus - a.damageBonus)[0];
      const nextEquipped = replacement ?? (isBow ? createEmptyBowFallback() : createUnarmedMeleeFallback());

      const brokenName = w.name;
      s.showEventBanner(
        s.language === 'en'
          ? `💔 ${brokenName} shattered! ${replacement ? `Auto-equipped ${replacement.name}.` : isBow ? 'No bow left.' : 'Switched to Unarmed Fists.'}`
          : `💔 ${brokenName} đã vỡ nát! ${replacement ? `Tự trang bị ${replacement.name}.` : isBow ? 'Hết cung dự phòng.' : 'Chuyển sang đánh Tay Không.'}`,
        4200
      );

      set((st) => ({
        player: {
          ...st.player,
          inventory: remainingInv,
          equippedBow: isBow ? nextEquipped : st.player.equippedBow,
          equippedMelee: !isBow ? nextEquipped : st.player.equippedMelee,
        },
      }));
      return;
    }

    const warnThreshold = Math.ceil((maxDur * dCfg.lowDurabilityWarnPct) / 100);
    if (prevDur > warnThreshold && nextDur <= warnThreshold) {
      s.showEventBanner(
        s.language === 'en'
          ? `⚠️ ${w.name} durability is low (${nextDur}/${maxDur})! Repair it soon.`
          : `⚠️ Độ bền ${w.name} sắp hết (${nextDur}/${maxDur})! Hãy dùng Đá Mài để sửa.`,
        3000
      );
    }

    const updatedW: WeaponData = { ...ensured, currentDurability: nextDur };
    set((st) => ({
      player: {
        ...st.player,
        equippedMelee: slot === 'MELEE' ? updatedW : st.player.equippedMelee,
        equippedBow: slot === 'BOW' ? updatedW : st.player.equippedBow,
        inventory: st.player.inventory.map((it) => (it.id === w.id ? updatedW : it)),
      },
    }));
  },

  repairWeaponWithItem: (weaponId, repairItemId) => {
    const s = get();
    const canRepairHere =
      s.forgeOpen &&
      (s.forgeStationServices.includes('FORGE') || s.forgeStationServices.includes('REPAIR'));
    if (!canRepairHere) {
      s.showEventBanner(
        s.language === 'en'
          ? '🔧 Visit a Forge / Repair Station to repair weapon durability!'
          : '🔧 Hãy đến Bàn Rèn hoặc Trạm Sửa Độ Bền để sửa vũ khí!',
        2600
      );
      return false;
    }
    const bag = s.player.itemBag ?? {};
    if ((bag[repairItemId] ?? 0) <= 0) return false;
    const repairDef = getLiveItemAssetById(repairItemId);
    const target = s.player.inventory.find((w) => w.id === weaponId);
    if (!target || target.isUnarmed || target.hasDurability === false) return false;
    const ensured = ensureWeaponDurability(target);
    const maxDur = ensured.maxDurability ?? 60;
    const curDur = ensured.currentDurability ?? maxDur;
    if (curDur >= maxDur) return false;

    const flat = repairDef?.stats?.repairFlat ?? 40;
    const pct = repairDef?.stats?.repairPct ?? 0;
    const restored = Math.max(1, Math.round(flat + maxDur * pct));
    const nextDur = Math.min(maxDur, curDur + restored);
    const updatedW: WeaponData = { ...ensured, currentDurability: nextDur };

    const nextBag = { ...bag };
    nextBag[repairItemId] = Math.max(0, (nextBag[repairItemId] ?? 0) - 1);
    if (nextBag[repairItemId] === 0) delete nextBag[repairItemId];

    soundEngine.playPickup(true);
    s.showEventBanner(
      s.language === 'en'
        ? `🔧 Repaired ${target.name} (+${nextDur - curDur} durability → ${nextDur}/${maxDur})`
        : `🔧 Đã sửa ${target.name} (+${nextDur - curDur} độ bền → ${nextDur}/${maxDur})`,
      2600
    );

    set((st) => ({
      player: {
        ...st.player,
        itemBag: nextBag,
        inventory: st.player.inventory.map((w) => (w.id === weaponId ? updatedW : w)),
        equippedMelee: st.player.equippedMelee.id === weaponId ? updatedW : st.player.equippedMelee,
        equippedBow: st.player.equippedBow.id === weaponId ? updatedW : st.player.equippedBow,
      },
    }));
    return true;
  },

  exchangeManaStone: (itemId, qty) => {
    const s = get();
    const bag = s.player.itemBag ?? {};
    const owned = bag[itemId] ?? 0;
    if (owned <= 0) return false;
    const def = getLiveItemAssetById(itemId);
    if (!def || def.itemType !== 'MANA_STONE') return false;
    const count = Math.max(1, Math.min(owned, qty ?? owned));
    const rate = Math.max(1, def.stats.exchangeValue ?? def.sellPrice ?? 10);
    const totalGain = count * rate;
    const nextBag = { ...bag };
    nextBag[itemId] = owned - count;
    if (nextBag[itemId] <= 0) delete nextBag[itemId];

    const cur = getLivePrimaryCurrency();
    const curName = s.language === 'en' ? cur.name.en : cur.name.vi;
    soundEngine.playPickup(true);
    s.showEventBanner(
      s.language === 'en'
        ? `✦ Exchanged ${count}× ${def.name.en} → +${totalGain} ${curName}`
        : `✦ Đã đổi ${count}× ${def.name.vi} → +${totalGain} ${curName}`,
      2600
    );
    set((st) => ({
      player: {
        ...st.player,
        embers: st.player.embers + totalGain,
        itemBag: nextBag,
      },
    }));
    return true;
  },

  exchangeAllManaStones: () => {
    const s = get();
    const bag = s.player.itemBag ?? {};
    const manaStones = getLiveItemCatalog().manaStones;
    let totalGain = 0;
    let totalCount = 0;
    const nextBag = { ...bag };
    for (const ms of manaStones) {
      const owned = nextBag[ms.id] ?? 0;
      if (owned <= 0) continue;
      const rate = Math.max(1, ms.stats.exchangeValue ?? ms.sellPrice ?? 10);
      totalGain += owned * rate;
      totalCount += owned;
      delete nextBag[ms.id];
    }
    if (totalCount <= 0) return false;
    const cur = getLivePrimaryCurrency();
    const curName = s.language === 'en' ? cur.name.en : cur.name.vi;
    soundEngine.playPickup(true);
    s.showEventBanner(
      s.language === 'en'
        ? `✦ Exchanged ${totalCount} Mana Stones → +${totalGain} ${curName}!`
        : `✦ Đã đổi toàn bộ ${totalCount} Ma Thạch → +${totalGain} ${curName}!`,
      3000
    );
    set((st) => ({
      player: {
        ...st.player,
        embers: st.player.embers + totalGain,
        itemBag: nextBag,
      },
    }));
    return true;
  },

  sellWeaponFromInventory: (weaponId) => {
    const s = get();
    const sellCfg = getLiveGameConfig().weaponSell;
    if (!sellCfg.enabled) {
      return {
        ok: false,
        earned: 0,
        error:
          s.language === 'en'
            ? 'Weapon selling is currently disabled by Admin.'
            : 'Tính năng bán vũ khí hiện đang tạm tắt trong cài đặt Admin.',
      };
    }
    const weapon = s.player.inventory.find((w) => w.id === weaponId);
    if (!weapon || weapon.isUnarmed) {
      return {
        ok: false,
        earned: 0,
        error: s.language === 'en' ? 'Weapon not found in bag.' : 'Không tìm thấy vũ khí trong kho đồ.',
      };
    }
    if (weapon.id === s.player.equippedMelee.id || weapon.id === s.player.equippedBow.id) {
      return {
        ok: false,
        earned: 0,
        error:
          s.language === 'en'
            ? 'Unequip this weapon first before selling.'
            : 'Vũ khí đang trang bị — hãy đổi món khác trước khi bán.',
      };
    }
    const itemDef = resolveItemDefForWeapon(weapon);
    const breakdown = computeWeaponSellPrice(weapon, itemDef, sellCfg);
    const earned = Math.max(1, breakdown.price);
    const cur = getLivePrimaryCurrency();
    const curName = s.language === 'en' ? cur.name.en : cur.name.vi;
    const weaponName = getWeaponDisplayName(weapon, s.language);

    soundEngine.playPickup(false);
    s.showEventBanner(
      s.language === 'en'
        ? `💰 Sold ${weaponName} (${breakdown.durabilityPct}% DUR) → +${earned} ${curName}`
        : `💰 Đã bán ${weaponName} (Độ bền ${breakdown.durabilityPct}%) → +${earned} ${curName}`,
      2600
    );
    set((st) => ({
      player: {
        ...st.player,
        embers: st.player.embers + earned,
        inventory: st.player.inventory.filter((w) => w.id !== weaponId),
      },
    }));
    pushImmediatePlayerState(get());
    return { ok: true, earned };
  },

  buyNpcOffer: (itemId, qty, totalCost) => {
    const s = get();
    const isEn = s.language === 'en';
    const def = getLiveItemAssetById(itemId);
    if (!def) {
      return { ok: false, message: isEn ? 'Item not found in catalog.' : 'Không tìm thấy vật phẩm.' };
    }
    const price = Math.max(0, Math.round(totalCost));
    if (s.player.embers < price) {
      return { ok: false, message: isEn ? 'Not enough currency!' : 'Không đủ tiền tệ!' };
    }
    const maxSlots = getMaxInventorySlots(s.player.level);
    const usedSlots = getUsedInventorySlots(s.player);
    const count = Math.max(1, Math.round(qty || 1));

    if (def.itemType === 'CONSUMABLE_HP') {
      if (s.player.potions <= 0 && usedSlots >= maxSlots) {
        return { ok: false, message: isEn ? 'Inventory full!' : 'Túi đồ đã đầy!' };
      }
      soundEngine.playPickup(false);
      set((st) => ({
        player: { ...st.player, embers: st.player.embers - price, potions: st.player.potions + count },
      }));
    } else if (def.itemType === 'AMMO') {
      soundEngine.playPickup(false);
      set((st) => ({
        player: { ...st.player, embers: st.player.embers - price, arrows: Math.min(st.player.maxArrows, st.player.arrows + count * 10) },
      }));
    } else if (def.itemType === 'WEAPON') {
      if (usedSlots >= maxSlots) {
        return { ok: false, message: isEn ? 'Inventory full!' : 'Túi đồ đã đầy!' };
      }
      const wData = buildWeaponDataFromItemDef(def);
      soundEngine.playPickup(true);
      set((st) => ({
        player: { ...st.player, embers: st.player.embers - price, inventory: [...st.player.inventory, wData] },
      }));
    } else {
      const curBag = s.player.itemBag ?? {};
      if ((curBag[itemId] ?? 0) <= 0 && usedSlots >= maxSlots) {
        return { ok: false, message: isEn ? 'Inventory full!' : 'Túi đồ đã đầy!' };
      }
      soundEngine.playPickup(false);
      set((st) => ({
        player: {
          ...st.player,
          embers: st.player.embers - price,
          itemBag: { ...(st.player.itemBag ?? {}), [itemId]: ((st.player.itemBag ?? {})[itemId] ?? 0) + count },
        },
      }));
    }
    emitGameplayEvent('ITEM_COLLECTED', { itemId, qty: count, source: 'BUY' });
    return {
      ok: true,
      message: isEn
        ? `Purchased ${def.name.en} ×${count}!`
        : `Đã mua ${def.name.vi} ×${count}!`,
    };
  },

  barterNpcOffer: (itemId, qty, costs) => {
    const s = get();
    const isEn = s.language === 'en';
    const def = getLiveItemAssetById(itemId);
    if (!def) {
      return { ok: false, message: isEn ? 'Reward item not found.' : 'Không tìm thấy vật phẩm đổi.' };
    }
    const curBag = { ...(s.player.itemBag ?? {}) };
    for (const c of costs) {
      if ((curBag[c.itemId] ?? 0) < c.qty) {
        return { ok: false, message: isEn ? 'Not enough materials to barter.' : 'Không đủ nguyên liệu trao đổi.' };
      }
    }
    for (const c of costs) {
      curBag[c.itemId] = Math.max(0, (curBag[c.itemId] ?? 0) - c.qty);
    }
    const count = Math.max(1, Math.round(qty || 1));
    soundEngine.playPickup(true);

    if (def.itemType === 'WEAPON') {
      const wData = buildWeaponDataFromItemDef(def);
      set((st) => ({
        player: { ...st.player, itemBag: curBag, inventory: [...st.player.inventory, wData] },
      }));
    } else if (def.itemType === 'CONSUMABLE_HP') {
      set((st) => ({
        player: { ...st.player, itemBag: curBag, potions: st.player.potions + count },
      }));
    } else {
      curBag[itemId] = (curBag[itemId] ?? 0) + count;
      set((st) => ({
        player: { ...st.player, itemBag: curBag },
      }));
    }
    emitGameplayEvent('ITEM_COLLECTED', { itemId, qty: count, source: 'BARTER' });
    return {
      ok: true,
      message: isEn ? `Exchanged for ${def.name.en} ×${count}!` : `Đã trao đổi nhận ${def.name.vi} ×${count}!`,
    };
  },

  applyNpcHealAndBlessing: ({ fee, hpPct, staminaPct, blessing }) => {
    const s = get();
    const isEn = s.language === 'en';
    const cost = Math.max(0, Math.round(fee || 0));
    if (s.player.embers < cost) {
      return { ok: false, message: isEn ? 'Not enough currency!' : 'Không đủ tiền tệ!' };
    }
    const now = performance.now();
    const nextHp = Math.min(s.player.maxHp, Math.round(s.player.currentHp + s.player.maxHp * Math.max(0, hpPct)));
    applyStaminaRestore(
      gameRefs.staminaState,
      { pct: Math.max(0, staminaPct), clearsExhausted: true },
      now
    );

    if (blessing && blessing.stat !== 'NONE' && blessing.durationSec > 0) {
      const until = now + blessing.durationSec * 1000;
      gameRefs.playerSkillBuff.untilMs = Math.max(gameRefs.playerSkillBuff.untilMs, until);
      if (blessing.stat === 'SPEED') gameRefs.playerSkillBuff.speedMult = Math.max(gameRefs.playerSkillBuff.speedMult, blessing.mult);
      if (blessing.stat === 'ATK') gameRefs.playerSkillBuff.atkMult = Math.max(gameRefs.playerSkillBuff.atkMult, blessing.mult);
      if (blessing.stat === 'STAMINA_REGEN') {
        gameRefs.playerSkillBuff.staminaRegenMult = Math.max(gameRefs.playerSkillBuff.staminaRegenMult, blessing.mult);
      }
    }

    soundEngine.playPotion();
    set((st) => ({
      player: {
        ...st.player,
        embers: st.player.embers - cost,
        currentHp: nextHp,
        stamina: gameRefs.staminaState.current,
      },
    }));
    return {
      ok: true,
      message: isEn ? 'HP, Stamina & Blessing restored!' : 'Đã hồi phục HP, Thể Lực và nhận Ban Phước!',
    };
  },

  claimNpcQuestRewards: (quest) => {
    const s = get();
    const isEn = s.language === 'en';
    const curBag = { ...(s.player.itemBag ?? {}) };
    let extraPotions = 0;
    const extraWeapons: WeaponData[] = [];
    for (const ri of quest.rewardItems || []) {
      const def = getLiveItemAssetById(ri.itemId);
      if (def?.itemType === 'CONSUMABLE_HP') {
        extraPotions += ri.qty;
      } else if (def?.itemType === 'WEAPON') {
        extraWeapons.push(buildWeaponDataFromItemDef(def));
      } else {
        curBag[ri.itemId] = (curBag[ri.itemId] ?? 0) + ri.qty;
      }
      emitGameplayEvent('ITEM_COLLECTED', { itemId: ri.itemId, qty: ri.qty, source: 'QUEST' });
    }
    soundEngine.playPickup(true);
    set((st) => ({
      player: {
        ...st.player,
        embers: st.player.embers + Math.max(0, quest.rewardCurrency || 0),
        potions: st.player.potions + extraPotions,
        itemBag: curBag,
        inventory: extraWeapons.length > 0 ? [...st.player.inventory, ...extraWeapons] : st.player.inventory,
      },
    }));
    if (quest.rewardExp > 0) {
      get().gainExp(quest.rewardExp);
    }
    return {
      ok: true,
      message: isEn ? `Quest "${quest.title.en}" reward claimed!` : `Đã nhận thưởng nhiệm vụ "${quest.title.vi}"!`,
    };
  },

  buyStoreItem: (itemId) => {
    const s = get();
    const def = getLiveItemAssetById(itemId);
    if (!def || !def.shopEnabled) return false;
    const price = Math.max(0, def.buyPrice ?? 0);
    if (s.player.embers < price) return false;

    const maxSlots = getMaxInventorySlots(s.player.level);
    const usedSlots = getUsedInventorySlots(s.player);
    const notifyFullBag = () => {
      s.showEventBanner(
        s.language === 'en'
          ? `🎒 Inventory full (${usedSlots}/${maxSlots})! Drop a weapon [X] or in Bag [I] to buy.`
          : `🎒 Túi đồ đã đầy (${usedSlots}/${maxSlots})! Hãy thả bớt vũ khí [X] hoặc trong Túi [I] để mua.`,
        2600
      );
    };

    if (def.itemType === 'CONSUMABLE_HP') {
      if (s.player.potions <= 0 && usedSlots >= maxSlots) {
        notifyFullBag();
        return false;
      }
      soundEngine.playPickup(false);
      set((st) => ({
        player: { ...st.player, embers: st.player.embers - price, potions: st.player.potions + 1 },
      }));
      return true;
    }
    if (def.itemType === 'TORCH') {
      if (s.player.torches >= s.player.maxTorches) return false;
      if (s.player.torches <= 0 && usedSlots >= maxSlots) {
        notifyFullBag();
        return false;
      }
      soundEngine.playPickup(false);
      set((st) => ({
        player: { ...st.player, embers: st.player.embers - price, torches: Math.min(st.player.maxTorches, st.player.torches + 1) },
      }));
      return true;
    }
    if (def.itemType === 'AMMO') {
      if (s.player.arrows >= s.player.maxArrows) return false;
      soundEngine.playPickup(false);
      set((st) => ({
        player: { ...st.player, embers: st.player.embers - price, arrows: st.player.maxArrows },
      }));
      return true;
    }
    if (def.itemType === 'TACTICAL') {
      if (s.player.tacticalItems.length >= 2) return false;
      const kind = def.stats.tacticalKind === 'BEAR_TRAP' ? 'BEAR_TRAP' : 'SMOKE_BOMB';
      const hasKind = s.player.tacticalItems.includes(kind);
      if (!hasKind && usedSlots >= maxSlots) {
        notifyFullBag();
        return false;
      }
      soundEngine.playPickup(false);
      set((st) => ({
        player: { ...st.player, embers: st.player.embers - price, tacticalItems: [...st.player.tacticalItems, kind] },
      }));
      return true;
    }
    if (def.itemType === 'WEAPON') {
      if (usedSlots >= maxSlots) {
        notifyFullBag();
        return false;
      }
      const wType = def.weaponClass === 'BOW' ? 'BOW' : def.weaponClass === 'GREATSWORD' ? 'GREATSWORD' : 'SWORD';
      const maxDur = def.stats.maxDurability ?? 80;
      const baseDmg = def.stats.damageBonus ?? 10;
      const baseCrit = def.stats.critChanceBonus ?? 0;
      const newW: WeaponData = ensureWeaponDurability({
        id: `${def.id}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        itemDefId: def.id,
        name: s.language === 'en' ? def.name.en : def.name.vi,
        type: wType,
        rarity: def.rarity,
        damageBonus: baseDmg,
        baseDamageBonus: baseDmg,
        attackSpeedMultiplier: def.stats.attackSpeedMultiplier ?? 1.0,
        critChanceBonus: baseCrit,
        baseCritChanceBonus: baseCrit,
        range: def.stats.range ?? (wType === 'BOW' ? 14 : 2.2),
        colorHex: def.colorHex || '#f59e0b',
        modelUrl: def.modelUrl || undefined,
        iconUrl: def.iconUrl ?? null,
        hasDurability: def.stats.hasDurability !== false,
        currentDurability: maxDur,
        maxDurability: maxDur,
        baseMaxDurability: maxDur,
        durabilityLossPerHit: def.stats.durabilityLossPerHit ?? 1,
        staminaCostSkill: def.stats.staminaCostSkill ?? 30,
      });
      const isBow = newW.type === 'BOW';
      const curEq = isBow ? s.player.equippedBow : s.player.equippedMelee;
      const autoEquip = Boolean(curEq.isUnarmed || newW.damageBonus > curEq.damageBonus);
      soundEngine.playPickup(true);
      set((st) => ({
        player: {
          ...st.player,
          embers: st.player.embers - price,
          inventory: [...st.player.inventory, newW],
          equippedBow: isBow && autoEquip ? newW : st.player.equippedBow,
          equippedMelee: !isBow && autoEquip ? newW : st.player.equippedMelee,
        },
      }));
      return true;
    }

    // CONSUMABLE_STAMINA, REPAIR_ITEM, ENHANCE_STONE, etc. -> itemBag
    const existingQty = (s.player.itemBag ?? {})[def.id] ?? 0;
    if (existingQty <= 0 && usedSlots >= maxSlots) {
      notifyFullBag();
      return false;
    }
    const bag = { ...(s.player.itemBag ?? {}) };
    bag[def.id] = existingQty + 1;
    soundEngine.playPickup(false);
    set((st) => ({
      player: { ...st.player, embers: st.player.embers - price, itemBag: bag },
    }));
    return true;
  },

  togglePause: (open) => {
    const s = get();
    if (!s.started || s.mapGenerating || s.pvpMatchEnded) return;
    const next = open !== undefined ? open : !s.pauseOpen;
    if (next) {
      gameRefs.inForgeShop = false;
      gameRefs.aimPreview.active = false;
    }
    set({
      pauseOpen: next,
      inventoryOpen: next ? false : s.inventoryOpen,
      forgeOpen: next ? false : s.forgeOpen,
      portalModalOpen: next ? false : s.portalModalOpen,
    });
    pushImmediatePlayerState(get());
  },

  quitToMainMenu: () => {
    const s = get();
    if (s.tutorialMode) {
      s.exitTutorial(false);
      set({ pauseOpen: false });
      return;
    }
    if ((s.mode === 'SOLO' || s.mode === 'COOP') && !s.gameOver) {
      void s.saveCurrentOpenWorldProgress(true);
    }
    if ((s.mode === 'COOP' || s.mode === 'PVP') && s.roomCode) {
      multiplayerClient.leaveRoom();
      return;
    }
    gameRefs.serverAuthoritativeSim = false;
    resetAllVfxPools();
    gameRefs.remotePlayers.clear();
    gameRefs.enemyNetTargets.clear();
    gameRefs.bossNetTargets.clear();
    gameRefs.optimisticEnemyHitAt.clear();
    gameRefs.optimisticBossHitAt.clear();
    gameRefs.enemyAiRuntime.clear();
    gameRefs.inForgeShop = false;
    gameRefs.inPerkChoice = false;
    gameRefs.aimPreview.active = false;
    gameRefs.isSpectating = false;
    gameRefs.spectatingPlayerId = null;
    gameRefs.isLockedInBossArena = false;
    gameRefs.lockedBossArenaId = null;
    gameRefs.downedUntil = 0;
    gameRefs.isNight = false;
    gameRefs.nightFactor = 0;
    gameRefs.dayNightRemainingSec = 180;
    gameRefs.torchUntil = 0;
    set({
      started: false,
      pauseOpen: false,
      inventoryOpen: false,
      forgeOpen: false,
      portalModalOpen: false,
      nearbyPortalId: null,
      unlockedPortals: [],
      localInActiveBossFight: false,
      chatMessages: [],
      pendingPerkChoices: [],
      gameOver: false,
      victory: false,
      victoryDismissed: false,
      tutorialMode: false,
      tutorialStep: 0,
      coopRespawnAt: null,
      isSpectating: false,
      spectatingPlayerId: null,
      pvpMatchEnded: false,
      pvpWinnerName: null,
      inMudSlow: false,
      inBossMud: false,
      isNight: false,
      dayNightRemainingSec: 180,
      torchActiveUntil: 0,
      holdActionLabel: null,
      holdActionProgress: 0,
    });
  },

  toggleMute: () =>
    set((s) => {
      const next = !s.muted;
      soundEngine.setMuted(next);
      return { muted: next };
    }),

  setGraphicsQuality: (graphicsQuality) => {
    saveGraphicsQuality(graphicsQuality);
    set({ graphicsQuality });
  },

  cycleGraphicsQualityMode: () => {
    const next = cycleGraphicsQuality(get().graphicsQuality);
    saveGraphicsQuality(next);
    set({ graphicsQuality: next });
  },

  setZone: (zone) => {
    if (get().currentZone !== zone) {
      set({ currentZone: zone });
    }
  },

  setPlayerState: (playerState) => {
    if (get().playerState !== playerState) {
      set({ playerState });
    }
  },

  setComboStep: (comboStep) => set({ comboStep }),
  setDodgeCooldown: (dodgeCooldownUntil, dodgeCooldownDurationMs) =>
    set({ dodgeCooldownUntil, dodgeCooldownDurationMs }),
  setAttackCooldown: (attackCooldownUntil, attackCooldownDurationMs) =>
    set({ attackCooldownUntil, attackCooldownDurationMs }),
  setBowCooldown: (bowCooldownUntil, bowCooldownDurationMs) =>
    set({ bowCooldownUntil, bowCooldownDurationMs }),
  setWeaponArtCooldown: (weaponArtCooldownUntil, weaponArtCooldownDurationMs) =>
    set({ weaponArtCooldownUntil, weaponArtCooldownDurationMs }),

  setNearbyLootId: (nearbyLootId) => {
    if (get().nearbyLootId !== nearbyLootId) {
      set({ nearbyLootId });
    }
  },

  setNearbyChest: (nearbyChest) => {
    if (get().nearbyChest !== nearbyChest) {
      set({ nearbyChest });
    }
  },

  setNearbyForge: (nearbyForge) => {
    if (get().nearbyForge !== nearbyForge) {
      set({ nearbyForge });
    }
  },

  setNearbyPortalId: (nearbyPortalId) => {
    if (get().nearbyPortalId !== nearbyPortalId) {
      set({ nearbyPortalId });
    }
  },

  togglePortalModal: (open) => {
    const s = get();
    if (s.mode === 'PVP' || s.tutorialMode || !s.started) return;
    const next = open !== undefined ? open : !s.portalModalOpen;
    if (next) {
      gameRefs.inForgeShop = false;
      gameRefs.aimPreview.active = false;
    }
    set({
      portalModalOpen: next,
      inventoryOpen: next ? false : s.inventoryOpen,
      forgeOpen: next ? false : s.forgeOpen,
      pauseOpen: next ? false : s.pauseOpen,
    });
    pushImmediatePlayerState(get());
  },

  teleportToPortal: (portalId) => {
    const s = get();
    if (s.mode === 'PVP' || s.tutorialMode || !s.started) return;
    const portals = buildOpenWorldPortals(
      s.mode,
      s.tutorialMode,
      s.bossArenas,
      s.bosses,
      s.unlockedPortals
    );
    const dest = portals.find((p) => p.id === portalId);
    if (!dest || !dest.unlocked) return;

    const targetPos: [number, number, number] = [dest.arriveX, 1.35, dest.arriveZ];
    gameRefs.pendingTeleportPos = targetPos;
    gameRefs.playerPosition.set(dest.arriveX, 1.0, dest.arriveZ);
    gameRefs.playerVisualPosition.set(dest.arriveX, 1.0, dest.arriveZ);
    gameRefs.playerVelocity.set(0, 0, 0);
    gameRefs.isLockedInBossArena = false;
    gameRefs.lockedBossArenaId = null;

    soundEngine.playLevelUp();
    s.addRingVfx({
      position: [dest.arriveX, 0.25, dest.arriveZ],
      maxRadius: 5.5,
      color: dest.accentColor || '#38bdf8',
      durationMs: 750,
    });
    const destTitle = s.language === 'en' ? dest.nameEn : dest.nameVi;
    set({
      portalModalOpen: false,
      nearbyPortalId: dest.id,
      eventBannerText:
        s.language === 'en'
          ? `🌀 Teleported to ${destTitle}`
          : `🌀 Đã dịch chuyển tới ${destTitle}`,
      eventBannerUntil: performance.now() + 2800,
    });
    pushImmediatePlayerState(get());
    void get().saveCurrentOpenWorldProgress(true);
  },

  buildLocalPlayerProgressSnapshot: () => {
    const s = get();
    const lp = gameRefs.playerPosition;
    const authUser = getActiveAuthUser();
    return {
      profileId: authUser?.profileId || getOrCreateProfileId(),
      name: s.playerName || 'Warden',
      cloakColor: s.cloakColor || '#b83227',
      playerPos: [Number(lp.x.toFixed(2)), 1.35, Number(lp.z.toFixed(2))],
      yaw: Number(gameRefs.playerYaw.toFixed(3)),
      level: s.player.level,
      exp: s.player.exp,
      maxHp: s.player.maxHp,
      currentHp: Math.max(1, Math.round(s.player.currentHp)),
      baseAttack: s.player.baseAttack,
      defense: s.player.defense,
      moveSpeed: s.player.moveSpeed,
      critChance: s.player.critChance,
      critMultiplier: s.player.critMultiplier,
      embers: s.player.embers,
      potions: s.player.potions,
      arrows: s.player.arrows,
      maxArrows: s.player.maxArrows,
      torches: s.player.torches,
      tacticalItems: [...s.player.tacticalItems],
      perks: [...s.player.perks],
      equippedMelee: { ...s.player.equippedMelee } as unknown as Record<string, unknown>,
      equippedBow: { ...s.player.equippedBow } as unknown as Record<string, unknown>,
      inventory: s.player.inventory.map((w) => ({ ...w } as unknown as Record<string, unknown>)),
      isDowned: s.playerState === 'DOWNED',
    };
  },

  saveCurrentOpenWorldProgress: async (silent = false) => {
    const s = get();
    if (!s.started || s.tutorialMode || s.mode === 'PVP' || s.gameOver) return false;
    const authUser = getActiveAuthUser();
    if (!authUser?.isRegistered) {
      if (!silent) {
        s.showEventBanner(
          s.language === 'en'
            ? '🔒 Sign in with a registered account to save Open World progress!'
            : '🔒 Hãy đăng nhập tài khoản đã đăng ký để lưu tiến trình Thế Giới Mở!',
          3200
        );
      }
      return false;
    }
    if (s.isSavingProgress) return false;
    set({ isSavingProgress: true });
    try {
      const mySnapshot = s.buildLocalPlayerProgressSnapshot();
      const defeatedBossIds = s.bosses.filter((b) => b.defeated).map((b) => b.id);
      const unlockedPortals = Array.from(new Set([...s.unlockedPortals, ...defeatedBossIds]));

      // CO-OP MODE: Ask server to gather ALL teammates' live info & positions and save to COOP slot!
      if (s.mode === 'COOP' && s.roomCode) {
        multiplayerClient.requestCoopSave({
          snapshot: mySnapshot,
          unlockedPortals,
          chestOpened: s.chestOpened,
          silent,
        });
        // Safety fallback unlock in case WS drops before ack
        window.setTimeout(() => {
          if (useGameStore.getState().isSavingProgress) {
            useGameStore.setState({ isSavingProgress: false });
          }
        }, 5000);
        return true;
      }

      // SOLO MODE: Save directly to the dedicated SOLO slot
      const payload: OpenWorldSaveData = {
        version: 2,
        mode: 'SOLO',
        worldSeed: s.mapSeed,
        worldHalfSize: getActiveWorldHalfSize(),
        bossCount: s.bosses.length,
        difficultyPreset: s.difficultyConfig.preset,
        playerPos: mySnapshot.playerPos,
        yaw: mySnapshot.yaw,
        level: mySnapshot.level,
        exp: mySnapshot.exp,
        maxHp: mySnapshot.maxHp,
        currentHp: mySnapshot.currentHp,
        baseAttack: mySnapshot.baseAttack,
        defense: mySnapshot.defense,
        moveSpeed: mySnapshot.moveSpeed,
        critChance: mySnapshot.critChance,
        critMultiplier: mySnapshot.critMultiplier,
        embers: mySnapshot.embers,
        potions: mySnapshot.potions,
        arrows: mySnapshot.arrows,
        maxArrows: mySnapshot.maxArrows,
        torches: mySnapshot.torches,
        tacticalItems: mySnapshot.tacticalItems,
        perks: mySnapshot.perks,
        equippedMelee: mySnapshot.equippedMelee,
        equippedBow: mySnapshot.equippedBow,
        inventory: mySnapshot.inventory,
        defeatedBossIds,
        unlockedPortals,
        chestOpened: s.chestOpened,
        shrineLit: s.shrineLit,
        isNight: s.isNight,
      };
      const res = await saveOpenWorldProgress(payload, 'SOLO');
      if (res.ok) {
        const savedAt = res.savedAt ?? new Date().toISOString();
        set({ lastSavedAt: savedAt, isSavingProgress: false });
        if (!silent) {
          get().showEventBanner(
            get().language === 'en'
              ? '💾 Solo Open World progress saved!'
              : '💾 Đã lưu tiến trình Chơi Đơn (Solo)!',
            2600
          );
        }
        return true;
      }
      set({ isSavingProgress: false });
      if (!silent) {
        get().showEventBanner(
          res.error ??
          (get().language === 'en'
            ? '⚠️ Failed to save progress'
            : '⚠️ Lưu tiến trình thất bại'),
          3000
        );
      }
      return false;
    } catch {
      set({ isSavingProgress: false });
      return false;
    }
  },

  resumeSavedOpenWorld: async (save) => {
    const current = get();
    const presetKey = save.difficultyPreset as keyof typeof DIFFICULTY_PRESETS;
    const restoredDiff = DIFFICULTY_PRESETS[presetKey] ?? current.difficultyConfig;
    const safePos: [number, number, number] =
      Array.isArray(save.playerPos) && save.playerPos.length >= 3
        ? [
          Number.isFinite(Number(save.playerPos[0])) ? Number(save.playerPos[0]) : PLAYER_SPAWN[0],
          1.35,
          Number.isFinite(Number(save.playerPos[2])) ? Number(save.playerPos[2]) : PLAYER_SPAWN[2],
        ]
        : [...PLAYER_SPAWN];

    await get().launchWithGeneratedMap(
      'SOLO',
      Number.isFinite(Number(save.worldSeed)) ? Number(save.worldSeed) : undefined,
      safePos,
      undefined,
      1,
      undefined,
      restoredDiff
    );

    const defaults = createInitialPlayerStats();
    const equippedMelee = withLiveWeaponConfig(sanitizeSavedWeapon(save.equippedMelee, defaults.equippedMelee));
    const equippedBow = withLiveWeaponConfig(sanitizeSavedWeapon(save.equippedBow, defaults.equippedBow));
    const rawInv = Array.isArray(save.inventory) ? save.inventory : [];
    const restoredInv: WeaponData[] = rawInv
      .map((item, i) => withLiveWeaponConfig(sanitizeSavedWeapon(item, i === 0 ? equippedMelee : equippedBow)))
      .slice(0, 32);
    if (!restoredInv.some((w) => w.id === equippedMelee.id)) restoredInv.unshift(equippedMelee);
    if (!restoredInv.some((w) => w.id === equippedBow.id)) restoredInv.push(equippedBow);

    const restoredLevel = Math.max(1, Math.min(99, Math.round(Number(save.level) || 1)));
    const validTacticals = (Array.isArray(save.tacticalItems) ? save.tacticalItems : []).filter(
      (t): t is TacticalItemKind => t === 'SMOKE_BOMB' || t === 'BEAR_TRAP'
    );
    const validPerks = Array.from(
      new Set(
        (Array.isArray(save.perks) ? save.perks : []).filter((p): p is PerkId =>
          PERK_CATALOG.some((entry) => entry.id === p)
        )
      )
    );
    const liveStats = computeLivePlayerBaseStats(restoredLevel, validPerks);
    const savedMaxHp = Math.max(1, Math.round(Number(save.maxHp) || liveStats.maxHp));
    const savedHp = Math.max(1, Math.round(Number(save.currentHp) || savedMaxHp));
    const hpRatio = Math.max(0, Math.min(1, savedHp / savedMaxHp));
    const restoredMaxHp = liveStats.maxHp;
    const restoredHp = Math.max(1, Math.min(restoredMaxHp, Math.round(restoredMaxHp * hpRatio)));
    const defeatedSet = new Set(Array.isArray(save.defeatedBossIds) ? save.defeatedBossIds : []);
    const unlockedSet = new Set([
      ...(Array.isArray(save.unlockedPortals) ? save.unlockedPortals : []),
      ...defeatedSet,
    ]);

    gameRefs.pendingTeleportPos = safePos;
    gameRefs.playerPosition.set(safePos[0], 1.0, safePos[2]);
    gameRefs.playerVisualPosition.set(safePos[0], 1.0, safePos[2]);

    set((s) => {
      const nextBosses = s.bosses.map((b) =>
        defeatedSet.has(b.id)
          ? {
            ...b,
            hp: 0,
            active: false,
            defeated: true,
            state: 'DEAD' as EnemyState,
            currentSkill: 'NONE' as BossSkill,
          }
          : b
      );
      const nextArenas = s.bossArenas.map((a) =>
        defeatedSet.has(a.arenaId) ? { ...a, isAwakened: false, isCleared: true } : a
      );
      const allCleared = nextBosses.length > 0 && nextBosses.every((b) => b.defeated);
      return {
        chestOpened: Boolean(save.chestOpened),
        shrineLit: allCleared,
        unlockedPortals: Array.from(unlockedSet),
        lastSavedAt: save.savedAt ?? null,
        lastLevelReached: restoredLevel,
        bosses: nextBosses,
        bossArenas: nextArenas,
        boss: nextBosses[0] ?? s.boss,
        player: {
          ...s.player,
          level: restoredLevel,
          exp: Math.max(0, Math.round(Number(save.exp) || 0)),
          expToNextLevel: calcExpToNextLevel(restoredLevel),
          maxHp: restoredMaxHp,
          currentHp: restoredHp,
          baseAttack: liveStats.baseAttack,
          defense: liveStats.defense,
          moveSpeed: liveStats.moveSpeed,
          critChance: liveStats.critChance,
          critMultiplier: liveStats.critMultiplier,
          embers: Math.max(0, Math.round(Number(save.embers) || 0)),
          potions: Math.max(0, Math.round(Number(save.potions) || 0)),
          arrows: Math.max(0, Math.round(Number(save.arrows) || 0)),
          maxArrows: Math.max(10, Math.round(Number(save.maxArrows) || defaults.maxArrows)),
          torches: Math.max(0, Math.min(MAX_TORCHES, Math.round(Number(save.torches) || 0))),
          tacticalItems: validTacticals.slice(0, 2),
          perks: validPerks,
          equippedMelee,
          equippedBow,
          inventory: restoredInv,
        },
        eventBannerText:
          s.language === 'en'
            ? `🗺️ Resumed Open World (Lv.${restoredLevel} • ${defeatedSet.size}/${nextBosses.length} Bosses)`
            : `🗺️ Đã khôi phục hành trình (Lv.${restoredLevel} • ${defeatedSet.size}/${nextBosses.length} Boss)`,
        eventBannerUntil: performance.now() + 4200,
      };
    });
    get().reconcileWeaponsForCharacter();
    get().syncEnemiesToTotalPlayerLevel();
  },

  applyCoopResumedState: (savedPlayer, resumedWorld) => {
    const defaults = createInitialPlayerStats();
    const defeatedSet = new Set(
      Array.isArray(resumedWorld?.defeatedBossIds) ? resumedWorld.defeatedBossIds : []
    );
    const unlockedSet = new Set([
      ...(Array.isArray(resumedWorld?.unlockedPortals) ? resumedWorld.unlockedPortals : []),
      ...defeatedSet,
    ]);

    let nextPlayerPatch: Partial<PlayerStats> | null = null;
    let restoredLevel = get().player.level;

    if (savedPlayer) {
      const equippedMelee = withLiveWeaponConfig(
        sanitizeSavedWeapon(savedPlayer.equippedMelee, defaults.equippedMelee)
      );
      const equippedBow = withLiveWeaponConfig(
        sanitizeSavedWeapon(savedPlayer.equippedBow, defaults.equippedBow)
      );
      const rawInv = Array.isArray(savedPlayer.inventory) ? savedPlayer.inventory : [];
      const restoredInv: WeaponData[] = rawInv
        .map((item, i) =>
          withLiveWeaponConfig(sanitizeSavedWeapon(item, i === 0 ? equippedMelee : equippedBow))
        )
        .slice(0, 32);
      if (!restoredInv.some((w) => w.id === equippedMelee.id)) restoredInv.unshift(equippedMelee);
      if (!restoredInv.some((w) => w.id === equippedBow.id)) restoredInv.push(equippedBow);

      restoredLevel = Math.max(1, Math.min(99, Math.round(Number(savedPlayer.level) || 1)));
      const validTacticals = (
        Array.isArray(savedPlayer.tacticalItems) ? savedPlayer.tacticalItems : []
      ).filter((t): t is TacticalItemKind => t === 'SMOKE_BOMB' || t === 'BEAR_TRAP');
      const validPerks = Array.from(
        new Set(
          (Array.isArray(savedPlayer.perks) ? savedPlayer.perks : []).filter((p): p is PerkId =>
            PERK_CATALOG.some((entry) => entry.id === p)
          )
        )
      );
      const liveStats = computeLivePlayerBaseStats(restoredLevel, validPerks);
      const savedMaxHp = Math.max(1, Math.round(Number(savedPlayer.maxHp) || liveStats.maxHp));
      const savedHp = Math.max(1, Math.round(Number(savedPlayer.currentHp) || savedMaxHp));
      const hpRatio = Math.max(0, Math.min(1, savedHp / savedMaxHp));
      const restoredMaxHp = liveStats.maxHp;
      const restoredHp = Math.max(1, Math.min(restoredMaxHp, Math.round(restoredMaxHp * hpRatio)));

      if (Array.isArray(savedPlayer.playerPos) && savedPlayer.playerPos.length >= 3) {
        const sx = Number.isFinite(Number(savedPlayer.playerPos[0]))
          ? Number(savedPlayer.playerPos[0])
          : PLAYER_SPAWN[0];
        const sz = Number.isFinite(Number(savedPlayer.playerPos[2]))
          ? Number(savedPlayer.playerPos[2])
          : PLAYER_SPAWN[2];
        const safePos: [number, number, number] = [sx, 1.35, sz];
        gameRefs.pendingTeleportPos = safePos;
        gameRefs.playerPosition.set(sx, 1.0, sz);
        gameRefs.playerVisualPosition.set(sx, 1.0, sz);
      }
      if (Number.isFinite(Number(savedPlayer.yaw))) {
        gameRefs.playerYaw = Number(savedPlayer.yaw);
      }

      nextPlayerPatch = {
        level: restoredLevel,
        exp: Math.max(0, Math.round(Number(savedPlayer.exp) || 0)),
        expToNextLevel: calcExpToNextLevel(restoredLevel),
        maxHp: restoredMaxHp,
        currentHp: restoredHp,
        baseAttack: liveStats.baseAttack,
        defense: liveStats.defense,
        moveSpeed: liveStats.moveSpeed,
        critChance: liveStats.critChance,
        critMultiplier: liveStats.critMultiplier,
        embers: Math.max(0, Math.round(Number(savedPlayer.embers) || 0)),
        potions: Math.max(0, Math.round(Number(savedPlayer.potions) || 0)),
        arrows: Math.max(0, Math.round(Number(savedPlayer.arrows) || 0)),
        maxArrows: Math.max(10, Math.round(Number(savedPlayer.maxArrows) || defaults.maxArrows)),
        torches: Math.max(0, Math.min(MAX_TORCHES, Math.round(Number(savedPlayer.torches) || 0))),
        tacticalItems: validTacticals.slice(0, 2),
        perks: validPerks,
        equippedMelee,
        equippedBow,
        inventory: restoredInv,
      };
    }

    set((s) => {
      const nextBosses = s.bosses.map((b) =>
        defeatedSet.has(b.id)
          ? {
            ...b,
            hp: 0,
            active: false,
            defeated: true,
            state: 'DEAD' as EnemyState,
            currentSkill: 'NONE' as BossSkill,
          }
          : b
      );
      const nextArenas = s.bossArenas.map((a) =>
        defeatedSet.has(a.arenaId) ? { ...a, isAwakened: false, isCleared: true } : a
      );
      return {
        chestOpened: Boolean(resumedWorld?.chestOpened) || s.chestOpened,
        shrineLit: Boolean(resumedWorld?.shrineLit) || s.shrineLit,
        unlockedPortals: Array.from(new Set([...s.unlockedPortals, ...unlockedSet])),
        lastLevelReached: restoredLevel,
        bosses: nextBosses,
        bossArenas: nextArenas,
        boss: nextBosses[0] ?? s.boss,
        player: nextPlayerPatch ? { ...s.player, ...nextPlayerPatch } : s.player,
        eventBannerText:
          s.language === 'en'
            ? `🗺️ Resumed Co-op Journey (Lv.${restoredLevel} • ${defeatedSet.size}/${nextBosses.length} Bosses)`
            : `🗺️ Đã khôi phục tiến trình Co-op (Lv.${restoredLevel} • ${defeatedSet.size}/${nextBosses.length} Boss)`,
        eventBannerUntil: performance.now() + 4500,
      };
    });

    // Reconcile restored weapons against active character class & broadcast to teammates
    get().reconcileWeaponsForCharacter();
    pushImmediatePlayerState(get());
    multiplayerClient.sendPlayerProgressSnapshot(get().buildLocalPlayerProgressSnapshot());
  },

  setNearbyAirdropId: (nearbyAirdropId) => {
    if (get().nearbyAirdropId !== nearbyAirdropId) {
      set({ nearbyAirdropId });
    }
  },

  setNearbyDownedPlayerId: (nearbyDownedPlayerId) => {
    if (get().nearbyDownedPlayerId !== nearbyDownedPlayerId) {
      set({ nearbyDownedPlayerId });
    }
  },

  setHoldActionUi: (holdActionLabel, holdActionProgress) => {
    const s = get();
    if (
      s.holdActionLabel !== holdActionLabel ||
      Math.abs(s.holdActionProgress - holdActionProgress) >= 0.02
    ) {
      set({ holdActionLabel, holdActionProgress });
    }
  },

  showEventBanner: (text, durationMs = 4500) => {
    set({ eventBannerText: text, eventBannerUntil: performance.now() + durationMs });
  },

  setInStealthBush: (inStealthBush) => {
    if (get().inStealthBush !== inStealthBush) {
      set({ inStealthBush });
      // Immediately notify Server so 20Hz monster AI drops/regains aggro with 0ms delay!
      pushImmediatePlayerState(get());
    }
  },

  setMudStatus: (inMudSlow, inBossMud) => {
    const s = get();
    if (s.inMudSlow !== inMudSlow || s.inBossMud !== inBossMud) {
      set({ inMudSlow, inBossMud });
    }
  },

  setIsSwimming: (isSwimming) => {
    const cur = get();
    if (cur.isSwimming !== isSwimming || (!isSwimming && (cur.isDrowning || cur.swimWaterDepth !== 'NONE'))) {
      set({
        isSwimming,
        isDrowning: isSwimming ? cur.isDrowning : false,
        swimWaterDepth: isSwimming ? cur.swimWaterDepth : 'NONE',
      });
    }
  },

  setSwimmingState: (isSwimming, isDrowning, swimWaterDepth) => {
    const cur = get();
    if (
      cur.isSwimming !== isSwimming ||
      cur.isDrowning !== isDrowning ||
      cur.swimWaterDepth !== swimWaterDepth
    ) {
      set({ isSwimming, isDrowning, swimWaterDepth });
    }
  },

  spawnBossMudPuddle: (puddle) => {
    const entry: BossMudPuddle = {
      id: puddle.id ?? nextUid('boss-mud'),
      x: puddle.x,
      y: puddle.y,
      z: puddle.z,
      scale: puddle.scale,
      rotationY: puddle.rotationY,
      radius: puddle.radius,
      createdAt: puddle.createdAt ?? performance.now(),
      durationMs: puddle.durationMs,
    };
    set((s) => {
      if (s.bossMudPuddles.some((m) => m.id === entry.id)) return s;
      return { bossMudPuddles: [...s.bossMudPuddles.slice(-10), entry] };
    });
    return entry;
  },

  removeBossMudPuddle: (id) => {
    set((s) => {
      if (!s.bossMudPuddles.some((m) => m.id === id)) return s;
      return { bossMudPuddles: s.bossMudPuddles.filter((m) => m.id !== id) };
    });
  },

  applyBossMudDotDamage: (amount, kind = 'BOSS_MUD') => {
    const state = get();
    const now = performance.now();
    if (
      state.gameOver ||
      state.isSpectating ||
      state.pvpMatchEnded ||
      state.playerState === 'DEAD' ||
      (state.forgeOpen && (kind === 'BOSS_MUD' || state.mode !== 'PVP')) ||
      now < gameRefs.spawnProtectionUntil
    ) {
      return;
    }

    const dmg = Math.max(1, Math.round(amount));
    const nextHp = Math.max(0, state.player.currentHp - dmg);
    const actualLoss = Math.max(0, state.player.currentHp - nextHp);
    const sourceLabel =
      kind === 'DROWN'
        ? state.language === 'en'
          ? 'Drowning (Out of Stamina)'
          : 'Đuối nước (Cạn Thể Lực)'
        : kind === 'BURN'
          ? 'Thiêu đốt (Solar Whirlwind)'
          : 'Bùn Độc của Boss';
    gameRefs.matchDamageTaken += actualLoss;
    gameRefs.lastDamageSource = sourceLabel;
    const p = gameRefs.playerPosition;
    state.addFloatingDamage({
      text:
        kind === 'DROWN'
          ? state.language === 'en'
            ? `-${dmg} Drowning`
            : `-${dmg} Chìm`
          : kind === 'BURN'
            ? `-${dmg} Thiêu Đốt`
            : `-${dmg} Bùn Độc`,
      position: [p.x, p.y + 1.55, p.z],
      color: kind === 'DROWN' ? '#38bdf8' : kind === 'BURN' ? '#fb923c' : '#c084fc',
    });

    if (nextHp <= 0) {
      soundEngine.playPlayerHurt();
      gameRefs.matchDeaths += 1;
      if (state.mode === 'PVP') {
        const recentKiller =
          gameRefs.lastAttackerId && now - gameRefs.lastAttackedAt < 10000
            ? gameRefs.lastAttackerId
            : null;
        const killerName = recentKiller
          ? gameRefs.remotePlayers.get(recentKiller)?.name ??
          state.roomPlayers.find((rp) => rp.id === recentKiller)?.name ??
          null
          : null;
        const cause = killerName ? `${sourceLabel} (${killerName})` : sourceLabel;
        gameRefs.deathCause = cause;
        set((s) => ({
          player: { ...s.player, currentHp: 0 },
          playerState: 'DEAD',
          gameOver: true,
          localMatchStats: {
            damageDealt: gameRefs.matchDamageDealt,
            damageTaken: gameRefs.matchDamageTaken,
            healingDone: gameRefs.matchHealingDone,
            deaths: gameRefs.matchDeaths,
            deathCause: gameRefs.deathCause,
          },
        }));
        pushImmediatePlayerState(get());
        multiplayerClient.sendPvpEliminated(recentKiller, recentKiller ? 'COMBAT' : 'MOB', cause);
        get().enterSpectatorMode();
      } else {
        gameRefs.deathCause = sourceLabel;
        const respawnAt = state.mode === 'COOP' ? now + 5000 : null;
        set((s) => ({
          player: { ...s.player, currentHp: 0 },
          playerState: 'DEAD',
          gameOver: true,
          coopRespawnAt: respawnAt,
          localMatchStats: {
            damageDealt: gameRefs.matchDamageDealt,
            damageTaken: gameRefs.matchDamageTaken,
            healingDone: gameRefs.matchHealingDone,
            deaths: gameRefs.matchDeaths,
            deathCause: gameRefs.deathCause,
          },
        }));
        pushImmediatePlayerState(get());
      }
      return;
    }

    set((s) => ({
      player: { ...s.player, currentHp: nextHp },
      localMatchStats: {
        ...s.localMatchStats,
        damageTaken: gameRefs.matchDamageTaken,
      },
    }));
    pushImmediatePlayerState(get());
  },

  breakLocalStealth: () => {
    if (!gameRefs.localBushId) return;
    const until = performance.now() + STEALTH_BREAK_DURATION_MS;
    gameRefs.stealthBrokenUntil = until;
    set({ inStealthBush: false, stealthBrokenUntil: until });
    pushImmediatePlayerState(get());
  },

  openStarterChest: () => {
    const state = get();
    if (state.chestOpened || state.mode === 'PVP') return;

    if (state.mode === 'COOP' && !state.isHost) {
      multiplayerClient.sendGameEvent('OPEN_CHEST', {}, 'HOST');
      return;
    }

    soundEngine.playPickup(true);
    const now = performance.now();
    const partyCount = state.mode === 'COOP' ? Math.max(1, state.roomPlayers.length) : 1;
    const potionDef = getLiveItemAssetById('item_health_potion');
    const chestStoneDef = getLiveItemAssetById('mana_stone_forest') ?? getLiveItemAssetById('mana_stone_fragment');
    const chestItems: DroppedItem[] = [
      {
        id: nextUid('loot'),
        type: 'POTION',
        itemId: potionDef?.id || 'item_health_potion',
        amount: 2 * partyCount,
        modelUrl: potionDef?.modelUrl || undefined,
        colorHex: potionDef?.colorHex || '#ef4444',
        spawnOrigin: [5.2, 0.8, 26.5],
        position: [4.2, 0, 26.0],
        createdAt: now,
      },
      {
        id: nextUid('loot'),
        type: 'MANA_STONE',
        itemId: chestStoneDef?.id || 'mana_stone_fragment',
        amount: 2 * partyCount,
        modelUrl: chestStoneDef?.modelUrl || undefined,
        colorHex: chestStoneDef?.colorHex || '#34d399',
        spawnOrigin: [5.2, 0.8, 26.5],
        position: [5.8, 0, 25.4],
        createdAt: now,
      },
    ];
    set((s) => ({
      chestOpened: true,
      droppedItems: [...s.droppedItems, ...chestItems],
    }));
    get().addRingVfx({
      position: [5.2, 0.2, 26.5],
      maxRadius: 2.5,
      color: '#facc15',
      durationMs: 550,
    });
    if (state.mode === 'COOP') {
      multiplayerClient.sendGameEvent('LOOT_SPAWN', { items: chestItems }, 'OTHERS');
    }
  },

  calculatePlayerDamage: (weapon, comboMultiplier, targetDefense) => {
    const state = get();
    const { player } = state;
    const weaponDmg = getEffectiveWeaponDamageBonus(weapon);
    const rawDamage = (player.baseAttack + weaponDmg) * comboMultiplier;
    // Perk: Bush Assassin -> 100% Crit on first strike launched from Stealth (bush or smoke cloud)
    const bushAssassinCrit =
      state.inStealthBush && player.perks.includes('BUSH_ASSASSIN');
    const isCrit = bushAssassinCrit || Math.random() < player.critChance + weapon.critChanceBonus;
    const critMult = isCrit ? player.critMultiplier : 1.0;
    const finalDamage = Math.max(1, Math.floor(rawDamage * critMult - targetDefense));
    return { damage: finalDamage, isCrit };
  },

  damagePlayer: (rawAttack, _knockbackDir, sourceLabel) => {
    const state = get();
    const now = performance.now();
    if (
      state.gameOver ||
      state.isSpectating ||
      state.forgeOpen ||
      state.pendingPerkChoices.length > 0 ||
      state.playerState === 'DEAD' ||
      state.playerState === 'DOWNED' ||
      now < gameRefs.spawnProtectionUntil
    ) {
      return;
    }

    if (now < gameRefs.playerHurtFlashUntil + 220) return;

    const buffDr =
      now < gameRefs.playerSkillBuff.untilMs
        ? Math.max(0, Math.min(0.65, gameRefs.playerSkillBuff.damageReductionPct || 0))
        : 0;
    const rawDmg = Math.max(1, Math.floor(rawAttack - state.player.defense));
    const dmg = Math.max(1, Math.round(rawDmg * (1 - buffDr)));
    const minHp = state.tutorialMode ? Math.min(60, Math.floor(state.player.maxHp * 0.3)) : 0;
    const nextHp = Math.max(minHp, state.player.currentHp - dmg);
    const actualLoss = Math.max(0, state.player.currentHp - nextHp);
    const resolvedSource = sourceLabel || 'Quái vật';
    gameRefs.matchDamageTaken += actualLoss;
    gameRefs.lastDamageSource = resolvedSource;
    gameRefs.playerHurtFlashUntil = now + 260;

    soundEngine.playPlayerHurt();
    triggerCameraShake(0.32, 200);

    const p = gameRefs.playerPosition;
    state.addFloatingDamage({
      text: `-${dmg}`,
      position: [p.x, p.y + 1.6, p.z],
      color: '#ff5252',
    });

    if (nextHp <= 0) {
      // Co-op Revive Rule: enter 15s DOWNED crawl state if at least 1 other living non-downed teammate exists!
      if (state.mode === 'COOP') {
        let hasStandingTeammate = false;
        for (const rp of gameRefs.remotePlayers.values()) {
          if (rp.alive && rp.hp > 0 && rp.playerState !== 'DEAD' && !rp.isDowned && rp.playerState !== 'DOWNED') {
            hasStandingTeammate = true;
            break;
          }
        }
        if (hasStandingTeammate) {
          const until = now + 15000;
          gameRefs.downedUntil = until;
          set((s) => ({
            player: { ...s.player, currentHp: 0 },
            playerState: 'DOWNED',
            downedUntil: until,
            forgeOpen: false,
            inventoryOpen: false,
            localMatchStats: {
              ...s.localMatchStats,
              damageTaken: gameRefs.matchDamageTaken,
            },
          }));
          state.showEventBanner('BẠN ĐÃ GỤC NGÃ! Bò tìm đồng đội để được cứu (15s)', 3500);
          pushImmediatePlayerState(get());
          return;
        }
      }

      gameRefs.downedUntil = 0;
      gameRefs.matchDeaths += 1;
      const recentKiller =
        state.mode === 'PVP' && gameRefs.lastAttackerId && now - gameRefs.lastAttackedAt <= 10000
          ? gameRefs.lastAttackerId
          : null;
      const killerName = recentKiller
        ? gameRefs.remotePlayers.get(recentKiller)?.name ??
        state.roomPlayers.find((rp) => rp.id === recentKiller)?.name ??
        null
        : null;
      const cause = killerName ? `${resolvedSource} (${killerName})` : resolvedSource;
      gameRefs.deathCause = cause;
      set((s) => ({
        player: { ...s.player, currentHp: 0 },
        playerState: 'DEAD',
        downedUntil: null,
        gameOver: true,
        coopRespawnAt: s.mode === 'COOP' ? now + 5000 : null,
        localMatchStats: {
          damageDealt: gameRefs.matchDamageDealt,
          damageTaken: gameRefs.matchDamageTaken,
          healingDone: gameRefs.matchHealingDone,
          deaths: gameRefs.matchDeaths,
          deathCause: gameRefs.deathCause,
        },
      }));
      pushImmediatePlayerState(get());
      if (state.mode === 'PVP') {
        multiplayerClient.sendPvpEliminated(recentKiller, recentKiller ? 'COMBAT' : 'MOB', cause);
        get().enterSpectatorMode();
      }
    } else {
      set((s) => ({
        player: { ...s.player, currentHp: nextHp },
        localMatchStats: {
          ...s.localMatchStats,
          damageTaken: gameRefs.matchDamageTaken,
        },
      }));
      pushImmediatePlayerState(get());
    }
  },

  healPlayerAmount: (amount, pos) => {
    const state = get();
    if (state.gameOver || state.isSpectating || state.playerState === 'DOWNED') return;
    if (amount <= 0 || state.player.currentHp >= state.player.maxHp) return;
    const heal = Math.max(1, Math.round(amount));
    const nextHp = Math.min(state.player.maxHp, state.player.currentHp + heal);
    const actualHeal = Math.max(0, nextHp - state.player.currentHp);
    if (actualHeal <= 0) return;
    gameRefs.matchHealingDone += actualHeal;
    const p = pos ?? [gameRefs.playerPosition.x, gameRefs.playerPosition.y + 1.8, gameRefs.playerPosition.z];
    state.addFloatingDamage({
      text: `+${actualHeal} HP`,
      position: p,
      color: '#34d399',
      isHeal: true,
    });
    set((s) => ({
      player: {
        ...s.player,
        currentHp: nextHp,
      },
    }));
  },

  grantResourceHarvestReward: (gold, xp, label, pos) => {
    const state = get();
    if (state.gameOver || state.isSpectating || state.playerState === 'DOWNED') return;
    const g = Math.max(0, Math.round(gold));
    const x = Math.max(0, Math.round(xp));
    if (g > 0) {
      set((s) => ({
        player: {
          ...s.player,
          embers: s.player.embers + g,
        },
      }));
    }
    if (x > 0) {
      state.gainExp(x);
    }
    soundEngine.playLevelUp();
    state.addFloatingDamage({
      text: `${g > 0 ? `+${g}G ` : ''}${x > 0 ? `+${x} XP` : ''}`.trim() || label,
      position: [pos[0], pos[1] + 1.8, pos[2]],
      color: '#facc15',
      isHeal: false,
    });
    state.addRingVfx({
      position: [pos[0], 0.15, pos[2]],
      maxRadius: 2.4,
      color: '#facc15',
      durationMs: 460,
    });
  },

  healPlayerWithPotion: () => {
    const state = get();
    if (state.gameOver || state.isSpectating || state.player.potions <= 0) return;
    if (state.player.currentHp >= state.player.maxHp) return;

    const healAmount = Math.floor(state.player.maxHp * 0.4);
    const nextHp = Math.min(state.player.maxHp, state.player.currentHp + healAmount);
    const actualHeal = Math.max(0, nextHp - state.player.currentHp);
    gameRefs.matchHealingDone += actualHeal;
    soundEngine.playPotion();

    const p = gameRefs.playerPosition;
    state.addFloatingDamage({
      text: `+${healAmount} HP`,
      position: [p.x, p.y + 1.8, p.z],
      color: '#4ade80',
      isHeal: true,
    });
    state.addRingVfx({
      position: [p.x, 0.12, p.z],
      maxRadius: 2.2,
      color: '#4ade80',
      durationMs: 520,
    });

    if (state.mode === 'COOP' || state.mode === 'PVP') {
      multiplayerClient.sendGameEvent(
        'RING_VFX',
        { position: [p.x, 0.12, p.z], maxRadius: 2.2, color: '#4ade80', durationMs: 520 },
        'OTHERS'
      );
    }

    set((s) => ({
      player: {
        ...s.player,
        currentHp: nextHp,
        potions: s.player.potions - 1,
      },
      localMatchStats: {
        ...s.localMatchStats,
        healingDone: gameRefs.matchHealingDone,
      },
    }));
    pushImmediatePlayerState(get());
  },

  consumeArrow: () => {
    const { player, arrowRegenStartedAt } = get();
    if (player.arrows <= 0) return false;
    const now = performance.now();
    set((s) => ({
      player: { ...s.player, arrows: Math.max(0, s.player.arrows - 1) },
      arrowRegenStartedAt: arrowRegenStartedAt ?? now,
    }));
    return true;
  },

  regenArrow: () => {
    const { player, gameOver } = get();
    if (gameOver || player.arrows >= player.maxArrows) {
      if (get().arrowRegenStartedAt !== null) {
        set({ arrowRegenStartedAt: null });
      }
      return;
    }
    const nextArrows = Math.min(player.maxArrows, player.arrows + 1);
    set((s) => ({
      player: { ...s.player, arrows: nextArrows },
      arrowRegenStartedAt: nextArrows < player.maxArrows ? performance.now() : null,
    }));
  },

  gainExp: (amount) => {
    const state = get();
    const maxLevel = state.mode === 'PVP' ? PVP_MAX_LEVEL : Infinity;
    let { level, exp, expToNextLevel, maxHp, currentHp, baseAttack, defense } = state.player;

    if (level >= maxLevel) {
      if (exp !== expToNextLevel) {
        set((s) => ({ player: { ...s.player, exp: expToNextLevel } }));
      }
      return;
    }

    const prevLevel = level;
    const prevHp = currentHp;
    exp += amount;
    let leveledUp = false;

    while (exp >= expToNextLevel && level < maxLevel) {
      exp -= expToNextLevel;
      level += 1;
      maxHp += 15;
      currentHp = Math.min(maxHp, Math.round(currentHp + maxHp * 0.5));
      baseAttack += 3;
      defense += 1;
      expToNextLevel = calcExpToNextLevel(level);
      leveledUp = true;
    }

    if (leveledUp) {
      const levelHeal = Math.max(0, currentHp - prevHp);
      gameRefs.matchHealingDone += levelHeal;
    }

    const liveCfg = getLiveGameConfig();
    const prevMaxStamina = getEffectiveMaxStamina(prevLevel, liveCfg);
    const nextMaxStamina = getEffectiveMaxStamina(level, liveCfg);
    const gainedStamina = Math.max(0, nextMaxStamina - prevMaxStamina);
    const prevMaxSlots = getMaxInventorySlots(prevLevel, liveCfg);
    const nextMaxSlots = getMaxInventorySlots(level, liveCfg);
    const gainedSlots = Math.max(0, nextMaxSlots - prevMaxSlots);

    if (leveledUp) {
      gameRefs.staminaState.max = nextMaxStamina;
      gameRefs.staminaState.current = nextMaxStamina;
      gameRefs.staminaState.isExhausted = false;
      gameRefs.staminaState.exhaustedUntil = 0;
    }

    if (level >= maxLevel) {
      exp = expToNextLevel;
    }

    // Trigger pausing Roguelike 3-Perk Selector upon reaching LV.3, LV.6, LV.9, or LV.12
    const hitPerkMilestone = PERK_LEVEL_MILESTONES.some(
      (milestone) => prevLevel < milestone && level >= milestone
    );
    const nextPerkChoices =
      hitPerkMilestone && state.pendingPerkChoices.length === 0
        ? rollPerkChoices(state.player.perks, 3)
        : state.pendingPerkChoices;
    if (nextPerkChoices.length > 0) {
      gameRefs.inPerkChoice = true;
      gameRefs.aimPreview.active = false;
    }

    set((s) => ({
      player: {
        ...s.player,
        level,
        exp,
        expToNextLevel,
        maxHp,
        currentHp,
        maxStamina: nextMaxStamina,
        stamina: leveledUp ? nextMaxStamina : s.player.stamina,
        isExhausted: leveledUp ? false : s.player.isExhausted,
        baseAttack,
        defense,
      },
      localMatchStats: {
        ...s.localMatchStats,
        healingDone: gameRefs.matchHealingDone,
      },
      pendingPerkChoices: nextPerkChoices,
      ...(leveledUp
        ? {
          levelUpBannerUntil: performance.now() + 2400,
          lastLevelReached: level,
        }
        : {}),
    }));

    if (leveledUp) {
      pushImmediatePlayerState(get());
      get().syncEnemiesToTotalPlayerLevel();
      soundEngine.playLevelUp();
      const p = gameRefs.playerPosition;
      const bonusParts: string[] = [];
      if (gainedStamina > 0) {
        bonusParts.push(state.language === 'en' ? `+${gainedStamina} Max STA` : `+${gainedStamina} Thể lực`);
      }
      if (gainedSlots > 0) {
        bonusParts.push(state.language === 'en' ? `+${gainedSlots} Bag Slot${gainedSlots > 1 ? 's' : ''}` : `+${gainedSlots} Ô túi đồ`);
      }
      if (bonusParts.length > 0) {
        get().showEventBanner(
          state.language === 'en'
            ? `✨ Level ${level}! ${bonusParts.join(' • ')}`
            : `✨ Đạt Cấp ${level}! ${bonusParts.join(' • ')}`,
          2800
        );
      }
      get().addFloatingDamage({
        text:
          level >= maxLevel
            ? state.language === 'en'
              ? 'MAX LEVEL 15!'
              : 'CẤP TỐI ĐA 15!'
            : state.language === 'en'
              ? 'LEVEL UP!'
              : 'LÊN CẤP!',
        position: [p.x, p.y + 2.3, p.z],
        color: '#facc15',
        isLevelUp: true,
      });
      get().addRingVfx({
        position: [p.x, 0.15, p.z],
        maxRadius: 4.5,
        color: '#facc15',
        durationMs: 850,
      });
      if (state.mode === 'COOP' || state.mode === 'PVP') {
        multiplayerClient.sendGameEvent(
          'RING_VFX',
          { position: [p.x, 0.15, p.z], maxRadius: 4.5, color: '#facc15', durationMs: 850 },
          'OTHERS'
        );
      }
      if ((state.mode === 'SOLO' || state.mode === 'COOP') && !state.tutorialMode) {
        void get().saveCurrentOpenWorldProgress(true);
      }
    }
  },

  reconcileWeaponsForCharacter: (explicitCharDef) => {
    const activeChar = explicitCharDef ?? getActiveCharacterDef();
    if (!activeChar) return;
    set((s) => {
      const inv = [...s.player.inventory];
      let nextPrimary = s.player.equippedMelee;
      let nextSecondary = s.player.equippedBow;
      const starters = getStarterWeaponsForCharacter(activeChar);

      // Build catalog-enriched starter weapons if item catalog is loaded
      const primDef = getLiveItemAssetById(starters.primary.itemDefId || starters.primary.id);
      const secDef = getLiveItemAssetById(starters.secondary.itemDefId || starters.secondary.id);
      const starterPrimary = primDef ? withLiveWeaponConfig(buildWeaponDataFromItemDef(primDef)) : starters.primary;
      const starterSecondary = secDef ? withLiveWeaponConfig(buildWeaponDataFromItemDef(secDef)) : starters.secondary;

      const primaryValid = !nextPrimary.isUnarmed && canCharacterUseWeapon(activeChar, nextPrimary.type, 'PRIMARY');
      if (!primaryValid) {
        if (!nextPrimary.isUnarmed && !inv.some((w) => w.id === nextPrimary.id)) {
          inv.push(nextPrimary);
        }
        const bestInvPrimary = inv
          .filter((w) => !w.isUnarmed && canCharacterUseWeapon(activeChar, w.type, 'PRIMARY'))
          .sort((a, b) => b.damageBonus - a.damageBonus)[0];
        if (bestInvPrimary) {
          nextPrimary = bestInvPrimary;
        } else {
          nextPrimary = starterPrimary;
          if (!inv.some((w) => w.id === nextPrimary.id)) inv.unshift(nextPrimary);
        }
      }

      const secondaryValid = !nextSecondary.isUnarmed && canCharacterUseWeapon(activeChar, nextSecondary.type, 'SECONDARY');
      if (!secondaryValid) {
        if (!nextSecondary.isUnarmed && !inv.some((w) => w.id === nextSecondary.id)) {
          inv.push(nextSecondary);
        }
        const bestInvSecondary = inv
          .filter((w) => !w.isUnarmed && w.id !== nextPrimary.id && canCharacterUseWeapon(activeChar, w.type, 'SECONDARY'))
          .sort((a, b) => b.damageBonus - a.damageBonus)[0];
        if (bestInvSecondary) {
          nextSecondary = bestInvSecondary;
        } else {
          nextSecondary = starterSecondary;
          if (!inv.some((w) => w.id === nextSecondary.id)) inv.push(nextSecondary);
        }
      }

      // Also sync character baseStats (Max HP, Base ATK, Defense, Move Speed, Max Stamina)
      const cfg = getLiveGameConfig();
      const liveStats = computeLivePlayerBaseStats(s.player.level, s.player.perks, cfg, activeChar);
      const hpRatio =
        s.player.maxHp > 0 ? Math.max(0, Math.min(1, s.player.currentHp / s.player.maxHp)) : 1;
      const nextCurrentHp = s.tutorialMode
        ? s.player.currentHp
        : s.player.currentHp > 0
          ? Math.max(1, Math.min(liveStats.maxHp, Math.round(liveStats.maxHp * hpRatio)))
          : 0;
      const stamRatio =
        s.player.maxStamina > 0 ? Math.max(0, Math.min(1, gameRefs.staminaState.current / s.player.maxStamina)) : 1;
      const nextStamina = Math.max(0, Math.min(liveStats.maxStamina, Math.round(liveStats.maxStamina * stamRatio)));
      gameRefs.staminaState.max = liveStats.maxStamina;
      gameRefs.staminaState.current = nextStamina;

      return {
        player: {
          ...s.player,
          maxHp: s.tutorialMode ? s.player.maxHp : liveStats.maxHp,
          currentHp: nextCurrentHp,
          baseAttack: s.tutorialMode ? s.player.baseAttack : liveStats.baseAttack,
          defense: s.tutorialMode ? s.player.defense : liveStats.defense,
          moveSpeed: liveStats.moveSpeed,
          maxStamina: liveStats.maxStamina,
          stamina: nextStamina,
          equippedMelee: nextPrimary,
          equippedBow: nextSecondary,
          inventory: inv,
        },
      };
    });
    pushImmediatePlayerState(get());
  },

  equipWeapon: (weaponId) => {
    const state = get();
    const found = state.player.inventory.find((w) => w.id === weaponId);
    if (!found) return;
    const activeChar = getActiveCharacterDef();
    if (activeChar && !canCharacterUseWeapon(activeChar, found.type, 'ANY')) {
      const lang = state.language;
      const charName = activeChar.name[lang] || activeChar.name.vi;
      const weaponTypeLabel = WEAPON_CLASS_META[found.type as ItemWeaponClass]?.label?.[lang] || found.type;
      const allowedList = [...new Set([
        ...(activeChar.weaponConfig?.allowedPrimaryWeapons || []),
        ...(activeChar.weaponConfig?.allowedSecondaryWeapons || []),
      ])]
        .map((wc) => WEAPON_CLASS_META[wc as ItemWeaponClass]?.label?.[lang] || wc)
        .join(', ');
      state.showEventBanner(
        lang === 'en'
          ? `🚫 ${charName} cannot equip ${weaponTypeLabel} (Allowed: ${allowedList})`
          : `🚫 ${charName} không thể dùng ${weaponTypeLabel} (Chỉ dùng: ${allowedList})`,
        2600
      );
      return;
    }
    const targetSlot = activeChar
      ? resolveWeaponSlotForCharacter(activeChar, found.type)
      : found.type === 'BOW'
        ? 'SECONDARY'
        : 'PRIMARY';
    soundEngine.playPickup(true);
    set((s) => {
      if (targetSlot === 'SECONDARY') {
        return { player: { ...s.player, equippedBow: found } };
      }
      return { player: { ...s.player, equippedMelee: found } };
    });
  },

  dropWeapon: (weaponId) => {
    const state = get();
    if (state.gameOver || state.isSpectating || state.playerState === 'DOWNED') return false;
    const weapon = state.player.inventory.find((w) => w.id === weaponId);
    if (!weapon || weapon.isUnarmed) return false;

    const remainingInventory = state.player.inventory.filter((w) => w.id !== weaponId);
    let nextMelee = state.player.equippedMelee;
    let nextBow = state.player.equippedBow;

    const activeChar = getActiveCharacterDef();
    if (nextMelee.id === weaponId) {
      const fallbackMelee = remainingInventory
        .filter((w) => !w.isUnarmed && (activeChar ? canCharacterUseWeapon(activeChar, w.type, 'PRIMARY') : w.type !== 'BOW'))
        .sort((a, b) => b.damageBonus - a.damageBonus)[0];
      nextMelee = fallbackMelee ?? createUnarmedMeleeFallback();
    }
    if (nextBow.id === weaponId) {
      const fallbackBow = remainingInventory
        .filter((w) => !w.isUnarmed && w.id !== nextMelee.id && (activeChar ? canCharacterUseWeapon(activeChar, w.type, 'SECONDARY') : w.type === 'BOW'))
        .sort((a, b) => b.damageBonus - a.damageBonus)[0];
      nextBow = fallbackBow ?? createEmptyBowFallback();
    }

    const p = gameRefs.playerPosition;
    const yaw = gameRefs.playerYaw || 0;
    const dropDist = 1.35;
    const targetX = p.x + Math.sin(yaw) * dropDist;
    const targetZ = p.z + Math.cos(yaw) * dropDist;
    const safePos = resolveLiveDryShoreLootPosition(targetX, targetZ, p.x, p.z);
    const dropped: DroppedItem = {
      id: nextUid('drop-weapon'),
      type: 'WEAPON',
      weapon: { ...weapon },
      itemId: weapon.itemDefId,
      modelUrl: weapon.modelUrl,
      colorHex: weapon.colorHex,
      spawnOrigin: [p.x, 0.4, p.z],
      position: safePos,
      createdAt: performance.now(),
    };

    soundEngine.playPickup(false);
    const upSuffix = (weapon.upgradeLevel ?? 0) > 0 ? ` +${weapon.upgradeLevel}` : '';
    state.addFloatingDamage({
      text: state.language === 'en' ? `Dropped ${weapon.name}${upSuffix}` : `Đã thả ${weapon.name}${upSuffix}`,
      position: [p.x, p.y + 1.85, p.z],
      color: '#fbbf24',
    });

    set((s) => ({
      player: {
        ...s.player,
        inventory: remainingInventory,
        equippedMelee: nextMelee,
        equippedBow: nextBow,
      },
      droppedItems: [...s.droppedItems, dropped],
    }));

    if (state.mode === 'COOP' || state.mode === 'PVP') {
      multiplayerClient.sendGameEvent('LOOT_SPAWN', { items: [dropped] }, 'OTHERS');
    }
    pushImmediatePlayerState(get());
    return true;
  },

  dropEquippedWeapon: (slot) => {
    const state = get();
    if (slot === 'MELEE') {
      if (state.player.equippedMelee.isUnarmed) return false;
      return state.dropWeapon(state.player.equippedMelee.id);
    }
    if (slot === 'BOW') {
      if (state.player.equippedBow.isUnarmed) return false;
      return state.dropWeapon(state.player.equippedBow.id);
    }
    if (!state.player.equippedMelee.isUnarmed) {
      return state.dropWeapon(state.player.equippedMelee.id);
    }
    if (!state.player.equippedBow.isUnarmed) {
      return state.dropWeapon(state.player.equippedBow.id);
    }
    state.showEventBanner(
      state.language === 'en'
        ? 'No equipped weapon to drop.'
        : 'Không có vũ khí đang cầm để thả.',
      1800
    );
    return false;
  },

  damageEnemy: (enemyId, weapon, comboMultiplier, knockbackDir) => {
    const state = get();
    const target = state.enemies.find((e) => e.id === enemyId);
    if (!target || target.state === 'DEAD') return;

    const vulnNow = performance.now();
    const eVuln = gameRefs.enemyVulnerable.get(enemyId);
    const vulnMult = eVuln && vulnNow < eVuln.until ? 1 + eVuln.bonusMult : 1.0;
    if (eVuln && vulnNow >= eVuln.until) gameRefs.enemyVulnerable.delete(enemyId);
    const { damage, isCrit } = state.calculatePlayerDamage(weapon, comboMultiplier * vulnMult, target.defense);
    gameRefs.matchDamageDealt += damage;
    state.breakLocalStealth();
    state.degradeEquippedWeapon(weapon.type === 'BOW' ? 'BOW' : 'MELEE', 1);
    if (weapon.type !== 'BOW' && state.player.perks.includes('LIFESTEAL')) {
      const heal = Math.max(1, Math.round(damage * 0.08));
      const actualHeal = Math.max(
        0,
        Math.min(state.player.maxHp, state.player.currentHp + heal) - state.player.currentHp
      );
      gameRefs.matchHealingDone += actualHeal;
      set((s) => ({
        player: {
          ...s.player,
          currentHp: Math.min(s.player.maxHp, s.player.currentHp + heal),
        },
        localMatchStats: {
          ...s.localMatchStats,
          damageDealt: gameRefs.matchDamageDealt,
          healingDone: gameRefs.matchHealingDone,
        },
      }));
    } else {
      set((s) => ({
        localMatchStats: {
          ...s.localMatchStats,
          damageDealt: gameRefs.matchDamageDealt,
        },
      }));
    }
    const kbStrength = weapon.type === 'GREATSWORD' ? 9.5 : 6.2;

    soundEngine.playHit(isCrit);
    triggerHitStop(45);
    if (isCrit) triggerCameraShake(0.22, 140);

    if ((state.mode === 'COOP' || state.mode === 'PVP') && (gameRefs.serverAuthoritativeSim || !state.isHost)) {
      // Equal client path (both Host & Guest in Server-Authoritative Sim): optimistic local feedback + 1x RTT to Server!
      const livePos = gameRefs.enemyPositions.get(enemyId);
      const fxPos: [number, number, number] = livePos
        ? [livePos.x, livePos.y + 1.5, livePos.z]
        : [target.position[0], target.position[1] + 1.5, target.position[2]];
      state.addFloatingDamage({
        text: isCrit ? `${damage}!` : `${damage}`,
        position: fxPos,
        color: isCrit ? '#facc15' : '#ffffff',
        isCrit,
      });
      const optimisticHp = Math.max(1, target.hp - damage);
      const optimisticNow = performance.now();
      gameRefs.optimisticEnemyHitAt.set(enemyId, optimisticNow);
      set((s) => ({
        enemies: s.enemies.map((e) =>
          e.id === enemyId
            ? {
              ...e,
              hp: optimisticHp,
              hurtFlashUntil: optimisticNow + 150,
            }
            : e
        ),
      }));
      multiplayerClient.sendGameEvent(
        'HIT_ENEMY',
        { enemyId, damage, isCrit, knockbackDir, knockbackStrength: kbStrength },
        'HOST'
      );
      return;
    }

    state.applyAuthoritativeEnemyDamage(
      enemyId,
      damage,
      isCrit,
      knockbackDir,
      kbStrength,
      state.myPlayerId ?? 'LOCAL'
    );
  },

  applyAuthoritativeEnemyDamage: (
    enemyId,
    damage,
    isCrit,
    knockbackDir,
    knockbackStrength = 6.2,
    attackerId
  ) => {
    const state = get();
    const target = state.enemies.find((e) => e.id === enemyId);
    if (!target || target.state === 'DEAD') return;

    const nextHp = Math.max(0, target.hp - damage);
    const now = performance.now();

    const livePos = gameRefs.enemyPositions.get(enemyId);
    const fxPos: [number, number, number] = livePos
      ? [livePos.x, livePos.y + 1.5, livePos.z]
      : [target.position[0], target.position[1] + 1.5, target.position[2]];

    if (knockbackDir) {
      const existing = gameRefs.enemyKnockbacks.get(enemyId);
      if (existing) {
        existing.set(knockbackDir[0] * knockbackStrength, 0, knockbackDir[1] * knockbackStrength);
      } else {
        gameRefs.enemyKnockbacks.set(
          enemyId,
          new THREE.Vector3(
            knockbackDir[0] * knockbackStrength,
            0,
            knockbackDir[1] * knockbackStrength
          )
        );
      }
    }

    const dmgPayload = {
      text: isCrit ? `${damage}!` : `${damage}`,
      position: fxPos,
      color: isCrit ? '#facc15' : '#ffffff',
      isCrit,
    };
    state.addFloatingDamage(dmgPayload);
    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';
    if (isMultiplayer) {
      // Send floating damage to OTHER observers (avoid duplicating for Guest who already displayed optimistic text)
      const killerIsHost = !attackerId || attackerId === 'LOCAL' || attackerId === state.myPlayerId;
      if (killerIsHost) {
        multiplayerClient.sendGameEvent('FLOATING_TEXT', dmgPayload, 'OTHERS');
      }
    }

    if (nextHp <= 0) {
      const dropOrigin: [number, number, number] = livePos
        ? [livePos.x, 0.5, livePos.z]
        : [target.position[0], 0.5, target.position[2]];

      set((s) => ({
        enemies: s.enemies.map((e) =>
          e.id === enemyId
            ? {
              ...e,
              hp: 0,
              state: 'DEAD',
              respawnAt: e.isMinion ? null : now + (s.mode === 'PVP' ? 22000 : 30000),
              hurtFlashUntil: now + 180,
            }
            : e
        ),
      }));

      // Immediately push authoritative DEAD state to all Guests so dead mobs vanish at 0ms even if Host tab is throttled!
      if (isMultiplayer) {
        multiplayerClient.sendGameEvent(
          'ENEMY_HP_SYNC',
          {
            enemyId,
            hp: 0,
            maxHp: target.maxHp,
            state: 'DEAD',
            isHurt: true,
          },
          'OTHERS'
        );
      }

      const ringPayload = {
        position: [dropOrigin[0], 0.15, dropOrigin[2]] as [number, number, number],
        maxRadius: 2.0,
        color: '#a855f7',
        durationMs: 420,
      };
      state.addRingVfx(ringPayload);

      if (state.mode === 'COOP') {
        const killerIsHost = !attackerId || attackerId === 'LOCAL' || attackerId === state.myPlayerId;
        const resolvedKillerId = killerIsHost ? state.myPlayerId ?? undefined : attackerId;
        multiplayerClient.sendPvpMobKill(resolvedKillerId);
        multiplayerClient.sendGameEvent('RING_VFX', ringPayload, 'OTHERS');
        multiplayerClient.sendGameEvent('PARTY_EXP', { amount: target.expReward }, 'OTHERS');
        state.gainExp(target.expReward);
      } else if (state.mode === 'PVP') {
        multiplayerClient.sendGameEvent('RING_VFX', ringPayload, 'OTHERS');
        const killerIsHost = !attackerId || attackerId === 'LOCAL' || attackerId === state.myPlayerId;
        const resolvedKillerId = killerIsHost ? state.myPlayerId ?? undefined : attackerId;
        // Track mob kill count for post-match KDA & Mob Kills leaderboard!
        multiplayerClient.sendPvpMobKill(resolvedKillerId);
        if (killerIsHost) {
          state.gainExp(target.expReward);
        } else {
          multiplayerClient.sendGameEvent(
            'PARTY_EXP',
            { amount: target.expReward },
            'PLAYER',
            attackerId
          );
        }
      } else {
        state.gainExp(target.expReward);
      }

      state.spawnMobLoot(dropOrigin, target.creatureId, target.kind);
      emitGameplayEvent('MOB_KILLED', {
        mobId: target.id,
        creatureAssetId: target.creatureId,
        kind: target.kind,
        isBoss: false,
      });
    } else {
      // Immediately provoke monster so attacks from outside aggroRange trigger instant detection & pursuit
      provokeEnemyRuntime(target, now, attackerId, state.enemies);
      set((s) => ({
        enemies: s.enemies.map((e) =>
          e.id === enemyId
            ? {
              ...e,
              hp: nextHp,
              hurtFlashUntil: now + 150,
            }
            : e
        ),
      }));

      // Immediately push authoritative HP update to Guests!
      if (isMultiplayer) {
        multiplayerClient.sendGameEvent(
          'ENEMY_HP_SYNC',
          {
            enemyId,
            hp: nextHp,
            maxHp: target.maxHp,
            state: target.state,
            hurtFlashUntil: now + 150,
          },
          'OTHERS'
        );
      }
    }
  },

  updateEnemyState: (enemyId, enemyState, pos) => {
    set((s) => ({
      enemies: s.enemies.map((e) =>
        e.id === enemyId
          ? {
            ...e,
            state: enemyState,
            position: pos ?? e.position,
          }
          : e
      ),
    }));
  },

  respawnEnemy: (enemyId) => {
    const state = get();
    const target = state.enemies.find((e) => e.id === enemyId);
    const totalLevel = computeTotalPlayersLevel(state);
    const scaled = target
      ? computeScaledEnemyStats(target.kind, totalLevel, state.difficultyConfig)
      : null;
    set((s) => ({
      enemies: s.enemies.map((e) =>
        e.id === enemyId && scaled
          ? {
            ...e,
            level: scaled.level,
            hp: scaled.maxHp,
            maxHp: scaled.maxHp,
            attack: scaled.attack,
            defense: scaled.defense,
            expReward: scaled.expReward,
            state: 'PATROL',
            position: [...e.spawnPos],
            respawnAt: null,
            hurtFlashUntil: 0,
          }
          : e
      ),
    }));
    if ((state.mode === 'COOP' || state.mode === 'PVP') && state.isHost && target && scaled) {
      multiplayerClient.sendGameEvent(
        'ENEMY_HP_SYNC',
        { enemyId, hp: scaled.maxHp, maxHp: scaled.maxHp, state: 'PATROL', hurtFlashUntil: 0 },
        'OTHERS'
      );
    }
  },

  syncEnemiesToTotalPlayerLevel: () => {
    const state = get();
    if (!state.started || state.tutorialMode) return;
    if ((state.mode === 'COOP' || state.mode === 'PVP') && (gameRefs.serverAuthoritativeSim || !state.isHost)) return;

    const targetLevel = computeTotalPlayersLevel(state);
    const needsUpdate = state.enemies.some(
      (e) => e.state !== 'DEAD' && (e.level ?? 1) !== targetLevel
    );
    if (!needsUpdate) return;

    set((s) => ({
      enemies: s.enemies.map((e) => {
        if (e.state === 'DEAD' || (e.level ?? 1) === targetLevel) return e;
        const scaled = computeScaledEnemyStats(e.kind, targetLevel, s.difficultyConfig);
        const hpRatio = e.maxHp > 0 ? Math.max(0, Math.min(1, e.hp / e.maxHp)) : 1;
        const nextHp = Math.max(1, Math.round(scaled.maxHp * hpRatio));
        return {
          ...e,
          level: scaled.level,
          hp: nextHp,
          maxHp: scaled.maxHp,
          attack: scaled.attack,
          defense: scaled.defense,
          expReward: scaled.expReward,
        };
      }),
    }));
  },

  syncLiveGameConfig: (cfg = getLiveGameConfig()) => {
    const now = performance.now();
    set((s) => {
      const liveStats = computeLivePlayerBaseStats(s.player.level, s.player.perks, cfg);
      const nextEquippedMelee = withLiveWeaponConfig(s.player.equippedMelee);
      const nextEquippedBow = withLiveWeaponConfig(s.player.equippedBow);
      const nextInventory = s.player.inventory.map((w) => withLiveWeaponConfig(w));
      const nextDroppedItems = s.droppedItems.map((d) =>
        d.weapon ? { ...d, weapon: withLiveWeaponConfig(d.weapon) } : d
      );

      const nextMaxStam = liveStats.maxStamina;
      gameRefs.staminaState.max = nextMaxStam;
      if (gameRefs.staminaState.current > nextMaxStam) {
        gameRefs.staminaState.current = nextMaxStam;
      }

      let nextPlayer: PlayerStats;
      if (s.tutorialMode) {
        nextPlayer = {
          ...s.player,
          maxStamina: nextMaxStam,
          stamina: Math.min(s.player.stamina, nextMaxStam),
          moveSpeed: liveStats.moveSpeed,
          critChance: liveStats.critChance,
          critMultiplier: liveStats.critMultiplier,
          equippedMelee: nextEquippedMelee,
          equippedBow: nextEquippedBow,
          inventory: nextInventory,
        };
      } else {
        const hpRatio =
          s.player.maxHp > 0 ? Math.max(0, Math.min(1, s.player.currentHp / s.player.maxHp)) : 1;
        const nextHp =
          s.player.currentHp > 0
            ? Math.max(1, Math.min(liveStats.maxHp, Math.round(liveStats.maxHp * hpRatio)))
            : 0;
        nextPlayer = {
          ...s.player,
          maxHp: liveStats.maxHp,
          currentHp: nextHp,
          maxStamina: nextMaxStam,
          stamina: Math.min(s.player.stamina, nextMaxStam),
          baseAttack: liveStats.baseAttack,
          defense: liveStats.defense,
          moveSpeed: liveStats.moveSpeed,
          critChance: liveStats.critChance,
          critMultiplier: liveStats.critMultiplier,
          equippedMelee: nextEquippedMelee,
          equippedBow: nextEquippedBow,
          inventory: nextInventory,
        };
      }

      // Clamp active dodge & weapon art cooldowns immediately if Admin reduced them
      const activePlayerCount =
        s.mode === 'PVP'
          ? Math.max(1, s.roomPlayers.filter((rp) => rp.alive !== false).length || s.roomPlayers.length || 1)
          : s.mode === 'COOP'
            ? Math.max(1, s.roomPlayers.length || 1)
            : 1;
      const newDodgeCdMs = getScaledDodgeCooldownMs(s.mode, activePlayerCount);
      const nextDodgeUntil =
        s.dodgeCooldownUntil > now
          ? Math.min(s.dodgeCooldownUntil, now + newDodgeCdMs)
          : s.dodgeCooldownUntil;
      const resolvedArt = getActivePlayerWeaponArt(nextEquippedMelee, nextEquippedBow);
      const newArtCdMs = resolvedArt
        ? getScaledWeaponArtCooldownMs(resolvedArt.art.cooldownMs, s.mode, activePlayerCount)
        : s.weaponArtCooldownDurationMs;
      const nextArtUntil =
        resolvedArt && s.weaponArtCooldownUntil > now
          ? Math.min(s.weaponArtCooldownUntil, now + newArtCdMs)
          : s.weaponArtCooldownUntil;

      // Rescale live enemies & bosses immediately in Solo (or host-driven matches)
      const isLocalSimAuthority =
        s.started &&
        !s.tutorialMode &&
        (s.mode === 'SOLO' || (!gameRefs.serverAuthoritativeSim && s.isHost));

      let nextEnemies = s.enemies;
      let nextBosses = s.bosses;
      if (isLocalSimAuthority) {
        const targetLevel = computeTotalPlayersLevel({ ...s, player: nextPlayer });
        nextEnemies = s.enemies.map((e) => {
          if (e.state === 'DEAD') return e;
          const scaled = computeScaledEnemyStats(e.kind, e.level ?? targetLevel, s.difficultyConfig);
          const hpRatio = e.maxHp > 0 ? Math.max(0, Math.min(1, e.hp / e.maxHp)) : 1;
          return {
            ...e,
            hp: Math.max(1, Math.min(scaled.maxHp, Math.round(scaled.maxHp * hpRatio))),
            maxHp: scaled.maxHp,
            attack: scaled.attack,
            defense: scaled.defense,
            expReward: scaled.expReward,
          };
        });

        const partySize = s.mode === 'COOP' || s.mode === 'PVP' ? Math.max(1, s.roomPlayers.length) : 1;
        const bossStats = computeScaledBossStats(partySize, s.difficultyConfig);
        nextBosses = s.bosses.map((b) => {
          if (b.defeated) return b;
          const hpRatio = b.maxHp > 0 ? Math.max(0, Math.min(1, b.hp / b.maxHp)) : 1;
          return {
            ...b,
            hp: Math.max(1, Math.min(bossStats.maxHp, Math.round(bossStats.maxHp * hpRatio))),
            maxHp: bossStats.maxHp,
            attack: bossStats.attack,
            defense: bossStats.defense,
            expReward: bossStats.expReward,
            phase2Threshold: bossStats.phase2Threshold,
          };
        });
      }

      return {
        player: nextPlayer,
        droppedItems: nextDroppedItems,
        dodgeCooldownUntil: nextDodgeUntil,
        dodgeCooldownDurationMs: newDodgeCdMs,
        weaponArtCooldownUntil: nextArtUntil,
        weaponArtCooldownDurationMs: newArtCdMs,
        enemies: nextEnemies,
        bosses: nextBosses,
        boss: nextBosses[0] ?? s.boss,
      };
    });

    const latest = get();
    if (latest.started && (latest.mode === 'COOP' || latest.mode === 'PVP')) {
      pushImmediatePlayerState(latest);
    }
  },

  killEnemyByFog: (enemyId) => {
    const state = get();
    const target = state.enemies.find((e) => e.id === enemyId);
    set((s) => ({
      enemies: s.enemies.map((e) =>
        e.id === enemyId ? { ...e, hp: 0, state: 'DEAD', respawnAt: null } : e
      ),
    }));
    if (state.mode === 'PVP' && state.isHost && target) {
      multiplayerClient.sendGameEvent(
        'ENEMY_HP_SYNC',
        { enemyId, hp: 0, maxHp: target.maxHp, state: 'DEAD', hurtFlashUntil: 0 },
        'OTHERS'
      );
    }
  },

  activateBoss: (bossId = 'boss-1') => {
    const state = get();
    const targetBoss = state.bosses.find((b) => b.id === bossId) ?? state.bosses[0];
    if (!targetBoss || targetBoss.active || targetBoss.defeated) return;

    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';
    if (isMultiplayer && (gameRefs.serverAuthoritativeSim || !state.isHost)) {
      multiplayerClient.sendGameEvent('BOSS_ACTIVATE', { bossId: targetBoss.id }, 'HOST');
      return;
    }

    const partySize = isMultiplayer ? Math.max(1, state.roomPlayers.length) : 1;
    const stats = computeScaledBossStats(partySize, state.difficultyConfig);

    soundEngine.playBossSlam();
    triggerCameraShake(0.42, 350);
    set((s) => {
      const nextBosses = s.bosses.map((b) =>
        b.id === targetBoss.id
          ? {
            ...b,
            active: true,
            state: 'CHASE' as EnemyState,
            hp: stats.maxHp,
            maxHp: stats.maxHp,
            attack: stats.attack,
            defense: stats.defense,
            expReward: stats.expReward,
            phase2Threshold: stats.phase2Threshold,
          }
          : b
      );
      const nextArenas = s.bossArenas.map((a) =>
        a.arenaId === targetBoss.id ? { ...a, isAwakened: true } : a
      );
      return {
        bosses: nextBosses,
        bossArenas: nextArenas,
        boss: nextBosses[0] ?? s.boss,
      };
    });
    const ringPayload = {
      position: [targetBoss.arenaCenter[0], 0.2, targetBoss.arenaCenter[1]] as [
        number,
        number,
        number,
      ],
      maxRadius: 14,
      color: '#ff6b6b',
      durationMs: 900,
    };
    get().addRingVfx(ringPayload);
    if (isMultiplayer) {
      multiplayerClient.sendGameEvent('RING_VFX', ringPayload, 'OTHERS');
      multiplayerClient.sendGameEvent(
        'BOSS_HP_SYNC',
        {
          bossId: targetBoss.id,
          hp: stats.maxHp,
          maxHp: stats.maxHp,
          active: true,
          defeated: false,
          phase: 1,
          hurtFlashUntil: 0,
          shrineLit: false,
        },
        'OTHERS'
      );
    }
  },

  updateBossTelemetry: (patch, bossId = 'boss-1') => {
    set((s) => {
      const nextBosses = s.bosses.map((b) => (b.id === bossId ? { ...b, ...patch } : b));
      return {
        bosses: nextBosses,
        boss: nextBosses[0] ?? s.boss,
      };
    });
  },

  damageBoss: (weapon, comboMultiplier, knockbackDir, bossId = 'boss-1') => {
    const state = get();
    const boss = state.bosses.find((b) => b.id === bossId) ?? state.bosses[0];
    if (!boss || !boss.active || boss.defeated) return;

    const bVulnNow = performance.now();
    const bVuln = gameRefs.bossVulnerable.get(bossId);
    const bVulnMult = bVuln && bVulnNow < bVuln.until ? 1 + bVuln.bonusMult : 1.0;
    if (bVuln && bVulnNow >= bVuln.until) gameRefs.bossVulnerable.delete(bossId);
    const { damage, isCrit } = state.calculatePlayerDamage(weapon, comboMultiplier * bVulnMult, boss.defense);
    gameRefs.matchDamageDealt += damage;
    state.breakLocalStealth();
    state.degradeEquippedWeapon(weapon.type === 'BOW' ? 'BOW' : 'MELEE', 1);
    if (weapon.type !== 'BOW' && state.player.perks.includes('LIFESTEAL')) {
      const heal = Math.max(1, Math.round(damage * 0.08));
      const actualHeal = Math.max(
        0,
        Math.min(state.player.maxHp, state.player.currentHp + heal) - state.player.currentHp
      );
      gameRefs.matchHealingDone += actualHeal;
      set((s) => ({
        player: {
          ...s.player,
          currentHp: Math.min(s.player.maxHp, s.player.currentHp + heal),
        },
        localMatchStats: {
          ...s.localMatchStats,
          damageDealt: gameRefs.matchDamageDealt,
          healingDone: gameRefs.matchHealingDone,
        },
      }));
    } else {
      set((s) => ({
        localMatchStats: {
          ...s.localMatchStats,
          damageDealt: gameRefs.matchDamageDealt,
        },
      }));
    }
    soundEngine.playHit(isCrit);
    triggerHitStop(45);
    if (isCrit) triggerCameraShake(0.24, 150);

    if ((state.mode === 'COOP' || state.mode === 'PVP') && (gameRefs.serverAuthoritativeSim || !state.isHost)) {
      // Equal client path (both Host & Guest in Server-Authoritative Sim): optimistic local feedback + 1x RTT to Server!
      const bp = gameRefs.bossPositions.get(boss.id) ?? gameRefs.bossPosition;
      const optNow = performance.now();
      gameRefs.optimisticBossHitAt.set(boss.id, optNow);
      state.addFloatingDamage({
        text: isCrit ? `${damage}!` : `${damage}`,
        position: [bp.x, 3.2, bp.z],
        color: isCrit ? '#facc15' : '#ffffff',
        isCrit,
      });
      set((s) => {
        const nextBosses = s.bosses.map((b) =>
          b.id === boss.id
            ? {
              ...b,
              hp: Math.max(1, b.hp - damage),
              hurtFlashUntil: optNow + 150,
            }
            : b
        );
        return {
          bosses: nextBosses,
          boss: nextBosses[0] ?? s.boss,
        };
      });
      multiplayerClient.sendGameEvent(
        'HIT_BOSS',
        { bossId: boss.id, damage, isCrit, knockbackDir },
        'HOST'
      );
      return;
    }

    state.applyAuthoritativeBossDamage(
      damage,
      isCrit,
      knockbackDir,
      state.myPlayerId ?? 'LOCAL',
      boss.id
    );
  },

  applyAuthoritativeBossDamage: (damage, isCrit, knockbackDir, attackerId, bossId = 'boss-1') => {
    const state = get();
    const boss = state.bosses.find((b) => b.id === bossId) ?? state.bosses[0];
    if (!boss || !boss.active || boss.defeated) return;

    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';
    const nextHp = Math.max(0, boss.hp - damage);
    const now = performance.now();

    if (knockbackDir) {
      let kb = gameRefs.bossKnockbacks.get(boss.id);
      if (!kb) {
        kb = new THREE.Vector3();
        gameRefs.bossKnockbacks.set(boss.id, kb);
      }
      kb.set(knockbackDir[0] * 1.4, 0, knockbackDir[1] * 1.4);
      if (boss.id === 'boss-1') {
        gameRefs.bossKnockback.set(knockbackDir[0] * 1.4, 0, knockbackDir[1] * 1.4);
      }
    }

    const bp = gameRefs.bossPositions.get(boss.id) ?? gameRefs.bossPosition;
    const dmgPayload = {
      text: isCrit ? `${damage}!` : `${damage}`,
      position: [bp.x, 3.2, bp.z] as [number, number, number],
      color: isCrit ? '#facc15' : '#ffffff',
      isCrit,
    };
    state.addFloatingDamage(dmgPayload);
    const killerIsHost = !attackerId || attackerId === 'LOCAL' || attackerId === state.myPlayerId;
    if (isMultiplayer && killerIsHost) {
      multiplayerClient.sendGameEvent('FLOATING_TEXT', dmgPayload, 'OTHERS');
    }

    if (nextHp <= 0) {
      soundEngine.playVictory();
      triggerCameraShake(0.55, 500);
      const nextBosses = state.bosses.map((b) =>
        b.id === boss.id
          ? {
            ...b,
            hp: 0,
            active: false,
            defeated: true,
            state: 'DEAD' as EnemyState,
            currentSkill: 'NONE' as BossSkill,
            telegraphProgress: 0,
          }
          : b
      );
      const nextArenas = state.bossArenas.map((a) =>
        a.arenaId === boss.id ? { ...a, isAwakened: false, isCleared: true } : a
      );
      const clearedCount = nextBosses.filter((b) => b.defeated).length;
      const totalBosses = nextBosses.length;
      const allBossesCleared = clearedCount >= totalBosses;

      if (gameRefs.lockedBossArenaId === boss.id) {
        gameRefs.lockedBossArenaId = null;
        gameRefs.isLockedInBossArena = false;
      }

      const bonusEmbers = Math.round(100 * state.difficultyConfig.rewardMult);

      set((s) => {
        const nextUnlocked =
          s.mode !== 'PVP' && !s.tutorialMode && !s.unlockedPortals.includes(boss.id)
            ? [...s.unlockedPortals, boss.id]
            : s.unlockedPortals;
        return {
          bosses: nextBosses,
          bossArenas: nextArenas,
          boss: nextBosses[0] ?? s.boss,
          unlockedPortals: nextUnlocked,
          shrineLit: s.mode === 'PVP' ? s.shrineLit : allBossesCleared,
          // Co-op / Solo: Victory triggers ONLY once ALL Boss Arenas are cleared! PvP never ends early.
          victory: s.mode === 'PVP' ? false : allBossesCleared,
        };
      });

      if (state.mode !== 'PVP' && !state.tutorialMode) {
        const meta = OPEN_WORLD_BOSS_META[boss.arenaIndex ?? 0];
        const zoneLabel =
          state.language === 'en'
            ? meta?.zoneNameEn ?? boss.name
            : meta?.zoneNameVi ?? boss.name;
        const bannerMsg =
          state.language === 'en'
            ? `🌀 Teleport Portal unlocked at ${zoneLabel}! (${clearedCount}/${totalBosses} Bosses)`
            : `🌀 Cổng Dịch Chuyển tại ${zoneLabel} đã mở! (${clearedCount}/${totalBosses} Boss)`;
        state.showEventBanner(bannerMsg, 5200);
        void get().saveCurrentOpenWorldProgress(true);
      }

      const victoryRing = {
        position: [boss.arenaCenter[0], 0.25, boss.arenaCenter[1]] as [number, number, number],
        maxRadius: 16,
        color: '#facc15',
        durationMs: 1200,
      };
      state.addRingVfx(victoryRing);
      if (state.mode === 'COOP') {
        multiplayerClient.sendGameEvent('RING_VFX', victoryRing, 'OTHERS');
        multiplayerClient.sendGameEvent('PARTY_EXP', { amount: boss.expReward }, 'OTHERS');
        multiplayerClient.sendGameEvent(
          'BOSS_HP_SYNC',
          {
            bossId: boss.id,
            hp: 0,
            maxHp: boss.maxHp,
            active: false,
            defeated: true,
            phase: 2,
            hurtFlashUntil: now + 180,
            shrineLit: allBossesCleared,
          },
          'OTHERS'
        );
        if (allBossesCleared) {
          multiplayerClient.sendGameEvent(
            'BOSS_VICTORY',
            { bossId: boss.id, embers: bonusEmbers, allCleared: true },
            'OTHERS'
          );
        }
        state.gainExp(boss.expReward);
      } else if (state.mode === 'PVP') {
        multiplayerClient.sendGameEvent('RING_VFX', victoryRing, 'OTHERS');
        multiplayerClient.sendGameEvent(
          'BOSS_HP_SYNC',
          {
            bossId: boss.id,
            hp: 0,
            maxHp: boss.maxHp,
            active: false,
            defeated: true,
            phase: 2,
            hurtFlashUntil: now + 180,
            shrineLit: false,
          },
          'OTHERS'
        );
        const resolvedKillerId = killerIsHost ? state.myPlayerId ?? undefined : attackerId;
        multiplayerClient.sendPvpMobKill(resolvedKillerId);
        if (killerIsHost) {
          state.gainExp(boss.expReward);
        } else if (attackerId) {
          multiplayerClient.sendGameEvent('PARTY_EXP', { amount: boss.expReward }, 'PLAYER', attackerId);
        }
      } else {
        state.gainExp(boss.expReward);
      }
      state.spawnBossLoot([bp.x, 0.8, bp.z], boss.creatureId);
      emitGameplayEvent('BOSS_DEFEATED', {
        bossId: boss.id,
        creatureAssetId: boss.creatureId,
      });
    } else {
      const threshold = boss.phase2Threshold ?? 0.5;
      const enteringPhase2 = boss.phase === 1 && nextHp <= boss.maxHp * threshold;
      const nextPhase: number = enteringPhase2 ? 2 : boss.phase;
      set((s) => {
        const nextBosses = s.bosses.map((b) =>
          b.id === boss.id
            ? {
              ...b,
              hp: nextHp,
              phase: nextPhase,
              hurtFlashUntil: now + 150,
            }
            : b
        );
        return {
          bosses: nextBosses,
          boss: nextBosses[0] ?? s.boss,
        };
      });
      if (isMultiplayer) {
        multiplayerClient.sendGameEvent(
          'BOSS_HP_SYNC',
          {
            bossId: boss.id,
            hp: nextHp,
            maxHp: boss.maxHp,
            active: true,
            defeated: false,
            phase: nextPhase,
            hurtFlashUntil: now + 150,
            shrineLit: false,
          },
          'OTHERS'
        );
      }
      if (enteringPhase2) {
        soundEngine.playBossSlam();
        triggerCameraShake(0.45, 380);
        const enrageText = {
          text: state.language === 'en' ? 'ENRAGED!' : 'CUỒNG NỘ!',
          position: [bp.x, 4.0, bp.z] as [number, number, number],
          color: '#ef4444',
          isCrit: true,
        };
        const enrageRing = {
          position: [bp.x, 0.2, bp.z] as [number, number, number],
          maxRadius: 8,
          color: '#ef4444',
          durationMs: 700,
        };
        state.addFloatingDamage(enrageText);
        state.addRingVfx(enrageRing);
        if (isMultiplayer) {
          multiplayerClient.sendGameEvent('FLOATING_TEXT', enrageText, 'OTHERS');
          multiplayerClient.sendGameEvent('RING_VFX', enrageRing, 'OTHERS');
        }
      }
    }
  },

  summonBossMinions: (bossId = 'boss-1') => {
    const state = get();
    const boss = state.bosses.find((b) => b.id === bossId) ?? state.bosses[0];
    if (!boss || boss.summonedMinions) return;

    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';
    const partySize = isMultiplayer ? Math.max(1, state.roomPlayers.length) : 1;
    const stats = computeScaledBossStats(partySize, state.difficultyConfig);
    const bp = gameRefs.bossPositions.get(boss.id) ?? gameRefs.bossPosition;
    const minions: EnemyEntity[] = [];

    const totalLevel = computeTotalPlayersLevel(state);
    for (let i = 0; i < stats.minionCount; i++) {
      const angle = (i / stats.minionCount) * Math.PI * 2 + 0.4;
      const mx = Number((bp.x + Math.cos(angle) * 3.6).toFixed(2));
      const mz = Number((bp.z + Math.sin(angle) * 3.6).toFixed(2));
      minions.push(
        createEnemyFromSpawn(
          {
            id: nextUid(`minion-${boss.id}-slime`),
            kind: 'SLIME',
            position: [mx, 0, mz],
          },
          true,
          state.difficultyConfig,
          boss.id,
          totalLevel
        )
      );
    }

    set((s) => {
      const nextBosses = s.bosses.map((b) =>
        b.id === boss.id ? { ...b, summonedMinions: true } : b
      );
      return {
        bosses: nextBosses,
        boss: nextBosses[0] ?? s.boss,
        enemies: [...s.enemies, ...minions],
      };
    });

    for (const m of minions) {
      get().addRingVfx({
        position: [m.position[0], 0.15, m.position[2]],
        maxRadius: 2.2,
        color: '#a855f7',
        durationMs: 500,
      });
    }
  },

  spawnProjectile: (proj) => {
    spawnPooledProjectile(proj);
  },

  removeProjectile: (id) => {
    removePooledProjectile(id);
  },

  spawnMobLoot: (pos, creatureId, enemyKind) => {
    const state = get();
    const now = performance.now();
    const items: DroppedItem[] = [];
    const baseLand = resolveLiveDryShoreLootPosition(
      pos[0],
      pos[2],
      gameRefs.playerPosition.x,
      gameRefs.playerPosition.z
    );
    const scatter = (radius: number): [number, number, number] => {
      const a = Math.random() * Math.PI * 2;
      const r = 0.6 + Math.random() * radius;
      return resolveLiveDryShoreLootPosition(
        baseLand[0] + Math.cos(a) * r,
        baseLand[2] + Math.sin(a) * r,
        baseLand[0],
        baseLand[2]
      );
    };

    const resolvedCreatureId =
      creatureId ||
      (enemyKind === 'WISP'
        ? 'builtin_stone_wisp'
        : enemyKind === 'WOLF'
          ? 'builtin_blight_wolf'
          : 'builtin_shadow_slime');
    const creatureDef = getLiveCreatureAssetById(resolvedCreatureId);
    const lootDrops = creatureDef?.rewards?.lootDrops;

    if (Array.isArray(lootDrops) && lootDrops.length > 0) {
      for (const drop of lootDrops) {
        if (Math.random() > drop.dropChance) continue;
        const qty =
          drop.minQty >= drop.maxQty
            ? drop.minQty
            : drop.minQty + Math.floor(Math.random() * (drop.maxQty - drop.minQty + 1));
        const itemDef = getLiveItemAssetById(drop.itemId);
        if (itemDef?.itemType === 'WEAPON') {
          const wType = itemDef.weaponClass === 'BOW' ? 'BOW' : itemDef.weaponClass === 'GREATSWORD' ? 'GREATSWORD' : 'SWORD';
          const maxDur = itemDef.stats.maxDurability ?? 80;
          items.push({
            id: nextUid('weapon'),
            type: 'WEAPON',
            weapon: ensureWeaponDurability({
              id: `${itemDef.id}-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
              itemDefId: itemDef.id,
              name: state.language === 'en' ? itemDef.name.en : itemDef.name.vi,
              type: wType,
              rarity: itemDef.rarity,
              damageBonus: itemDef.stats.damageBonus ?? 10,
              attackSpeedMultiplier: itemDef.stats.attackSpeedMultiplier ?? 1.0,
              critChanceBonus: itemDef.stats.critChanceBonus ?? 0,
              range: itemDef.stats.range ?? (wType === 'BOW' ? 14 : 2.2),
              colorHex: itemDef.colorHex || '#f59e0b',
              modelUrl: itemDef.modelUrl || undefined,
              iconUrl: itemDef.iconUrl ?? null,
              hasDurability: itemDef.stats.hasDurability !== false,
              currentDurability: maxDur,
              maxDurability: maxDur,
              durabilityLossPerHit: itemDef.stats.durabilityLossPerHit ?? 1,
            }),
            spawnOrigin: [...pos],
            position: scatter(1.6),
            createdAt: now,
          });
        } else if (itemDef?.itemType === 'CONSUMABLE_HP') {
          items.push({
            id: nextUid('potion'),
            type: 'POTION',
            itemId: itemDef.id,
            amount: qty,
            modelUrl: itemDef.modelUrl || undefined,
            colorHex: itemDef.colorHex,
            spawnOrigin: [...pos],
            position: scatter(1.4),
            createdAt: now,
          });
        } else {
          items.push({
            id: nextUid(itemDef?.itemType === 'MANA_STONE' ? 'manastone' : 'item'),
            type: itemDef?.itemType === 'MANA_STONE' ? 'MANA_STONE' : 'ITEM',
            itemId: drop.itemId,
            amount: qty,
            modelUrl: itemDef?.modelUrl || undefined,
            colorHex: itemDef?.colorHex || '#c084fc',
            spawnOrigin: [...pos],
            position: scatter(1.35),
            createdAt: now,
          });
        }
      }
    } else {
      // Fallback: always drop a Mana Stone instead of legacy raw Embers
      const fallbackStoneId =
        enemyKind === 'WOLF'
          ? 'mana_stone_ember'
          : enemyKind === 'WISP'
            ? 'mana_stone_forest'
            : 'mana_stone_fragment';
      const stoneDef = getLiveItemAssetById(fallbackStoneId);
      items.push({
        id: nextUid('manastone'),
        type: 'MANA_STONE',
        itemId: fallbackStoneId,
        amount: Math.max(1, Math.round((1 + Math.floor(Math.random() * 2)) * state.difficultyConfig.rewardMult)),
        modelUrl: stoneDef?.modelUrl || undefined,
        colorHex: stoneDef?.colorHex || '#a855f7',
        spawnOrigin: [...pos],
        position: scatter(1.2),
        createdAt: now,
      });
    }

    const alreadyDroppedWeapon = items.some((it) => it.type === 'WEAPON');
    const weaponChance = state.mode === 'PVP' ? 0.42 : (creatureDef?.rewards?.weaponDropChance ?? 0.22);
    if (!alreadyDroppedWeapon && Math.random() < weaponChance) {
      const minRarity =
        state.mode === 'PVP' && Math.random() < 0.08
          ? 'LEGENDARY'
          : (creatureDef?.rewards?.minWeaponRarity ?? 'COMMON');
      const catalogWeapon = rollCatalogWeaponDrop(minRarity, state.language);
      if (catalogWeapon) {
        items.push({
          id: nextUid('weapon'),
          type: 'WEAPON',
          weapon: ensureWeaponDurability(catalogWeapon),
          spawnOrigin: [...pos],
          position: scatter(1.6),
          createdAt: now,
        });
      }
    }

    set((s) => ({ droppedItems: [...s.droppedItems, ...items] }));
    if ((state.mode === 'COOP' || state.mode === 'PVP') && state.isHost) {
      multiplayerClient.sendGameEvent('LOOT_SPAWN', { items }, 'OTHERS');
    }
  },

  spawnBossLoot: (pos, creatureId) => {
    const state = get();
    const now = performance.now();
    const partySize = state.mode === 'COOP' ? Math.max(1, state.roomPlayers.length) : 1;
    const items: DroppedItem[] = [];

    const bossDef = getLiveCreatureAssetById(creatureId || 'builtin_forest_guardian');
    const bossMinRarity = bossDef?.rewards?.minWeaponRarity ?? 'LEGENDARY';
    for (let i = 0; i < partySize; i++) {
      const angle = (i / partySize) * Math.PI * 2;
      const r = partySize === 1 ? 1.8 : 2.2;
      const bossWeapon = rollCatalogWeaponDrop(bossMinRarity, state.language);
      if (bossWeapon) {
        items.push({
          id: nextUid(`legendary-${i}`),
          type: 'WEAPON',
          weapon: ensureWeaponDurability(bossWeapon),
          spawnOrigin: [...pos],
          position: [pos[0] + Math.sin(angle) * r, 0, pos[2] + Math.cos(angle) * r],
          createdAt: now,
        });
      }
    }

    const bossDrops = bossDef?.rewards?.lootDrops;
    if (Array.isArray(bossDrops) && bossDrops.length > 0) {
      bossDrops.forEach((drop, idx) => {
        if (Math.random() > drop.dropChance) return;
        const qty =
          (drop.minQty >= drop.maxQty
            ? drop.minQty
            : drop.minQty + Math.floor(Math.random() * (drop.maxQty - drop.minQty + 1))) * partySize;
        const itemDef = getLiveItemAssetById(drop.itemId);
        const ang = (idx / Math.max(1, bossDrops.length)) * Math.PI * 2 + 0.5;
        if (itemDef?.itemType === 'WEAPON') {
          items.push({
            id: nextUid('boss-weapon'),
            type: 'WEAPON',
            weapon: ensureWeaponDurability(buildWeaponDataFromItemDef(itemDef, state.language)),
            spawnOrigin: [...pos],
            position: [pos[0] + Math.cos(ang) * 2.4, 0, pos[2] + Math.sin(ang) * 2.4],
            createdAt: now,
          });
        } else {
          items.push({
            id: nextUid('boss-drop'),
            type: itemDef?.itemType === 'MANA_STONE' ? 'MANA_STONE' : itemDef?.itemType === 'CONSUMABLE_HP' ? 'POTION' : 'ITEM',
            itemId: drop.itemId,
            amount: qty,
            modelUrl: itemDef?.modelUrl || undefined,
            colorHex: itemDef?.colorHex || '#facc15',
            spawnOrigin: [...pos],
            position: [pos[0] + Math.cos(ang) * 2.4, 0, pos[2] + Math.sin(ang) * 2.4],
            createdAt: now,
          });
        }
      });
    } else {
      const ancientDef = getLiveItemAssetById('mana_stone_ancient');
      const potionDef = getLiveItemAssetById('item_health_potion');
      const enhRoll = Math.random();
      const enhStoneId =
        enhRoll < 0.15
          ? 'item_enhance_stone_legendary'
          : enhRoll < 0.45
            ? 'item_enhance_stone_epic'
            : 'item_enhance_stone_rare';
      const enhStoneDef = getLiveItemAssetById(enhStoneId) ?? getLiveItemAssetById('item_enhance_stone_common');
      items.push(
        {
          id: nextUid('boss-potion'),
          type: 'POTION',
          itemId: potionDef?.id || 'item_health_potion',
          amount: 2 * partySize,
          modelUrl: potionDef?.modelUrl || undefined,
          colorHex: potionDef?.colorHex || '#ef4444',
          spawnOrigin: [...pos],
          position: [pos[0] - 2.4, 0, pos[2] + 1.0],
          createdAt: now,
        },
        {
          id: nextUid('boss-manastone'),
          type: 'MANA_STONE',
          itemId: 'mana_stone_ancient',
          amount: Math.max(2, Math.round(3 * state.difficultyConfig.rewardMult)) * partySize,
          modelUrl: ancientDef?.modelUrl || undefined,
          colorHex: ancientDef?.colorHex || '#facc15',
          spawnOrigin: [...pos],
          position: [pos[0] + 2.4, 0, pos[2] + 1.0],
          createdAt: now,
        }
      );
      if (enhStoneDef) {
        items.push({
          id: nextUid('boss-enhance-stone'),
          type: 'ITEM',
          itemId: enhStoneDef.id,
          amount: Math.max(1, partySize),
          modelUrl: enhStoneDef.modelUrl || undefined,
          colorHex: enhStoneDef.colorHex || '#f97316',
          spawnOrigin: [...pos],
          position: [pos[0], 0, pos[2] - 2.2],
          createdAt: now,
        });
      }
    }

    set((s) => ({ droppedItems: [...s.droppedItems, ...items] }));
    if ((state.mode === 'COOP' || state.mode === 'PVP') && state.isHost) {
      multiplayerClient.sendGameEvent('LOOT_SPAWN', { items }, 'OTHERS');
    }
  },

  pickupItem: (itemId) => {
    const state = get();
    if (state.isSpectating || state.gameOver) return false;
    const item = state.droppedItems.find((i) => i.id === itemId);
    if (!item) return false;

    const p = gameRefs.playerPosition;
    const cur = getLivePrimaryCurrency();
    const curName = state.language === 'en' ? cur.name.en : cur.name.vi;
    const maxSlots = getMaxInventorySlots(state.player.level);
    const usedSlots = getUsedInventorySlots(state.player);

    const rejectFullBag = () => {
      state.addFloatingDamage({
        text:
          state.language === 'en'
            ? `Bag Full (${usedSlots}/${maxSlots})!`
            : `Túi Đầy (${usedSlots}/${maxSlots})!`,
        position: [p.x, p.y + 1.85, p.z],
        color: '#fb7185',
      });
      state.showEventBanner(
        state.language === 'en'
          ? `🎒 Inventory full (${usedSlots}/${maxSlots})! Drop a weapon [X] or in Bag [I] to pick up.`
          : `🎒 Túi đồ đã đầy (${usedSlots}/${maxSlots})! Hãy thả bớt vũ khí [X] hoặc trong Túi [I] để nhặt.`,
        2600
      );
    };

    if (item.type === 'EMBER' || item.type === 'CURRENCY') {
      const amt = item.amount ?? 10;
      soundEngine.playPickup(false);
      state.addFloatingDamage({
        text: `+${amt} ${curName}`,
        position: [p.x, p.y + 1.5, p.z],
        color: cur.colorHex || '#facc15',
      });
      set((s) => ({
        player: { ...s.player, embers: s.player.embers + amt },
        droppedItems: s.droppedItems.filter((i) => i.id !== itemId),
      }));
    } else if (item.type === 'POTION') {
      if (state.player.potions <= 0 && usedSlots >= maxSlots) {
        rejectFullBag();
        return false;
      }
      const amt = item.amount ?? 1;
      soundEngine.playPickup(false);
      state.addFloatingDamage({
        text: `+${amt} ${state.language === 'en' ? 'Potion' : 'Bình Máu'}`,
        position: [p.x, p.y + 1.5, p.z],
        color: '#4ade80',
      });
      set((s) => ({
        player: { ...s.player, potions: s.player.potions + amt },
        droppedItems: s.droppedItems.filter((i) => i.id !== itemId),
      }));
    } else if (item.type === 'MANA_STONE' || item.type === 'ITEM') {
      const amt = item.amount ?? 1;
      const def = getLiveItemAssetById(item.itemId);
      const key = item.itemId || 'mana_stone_fragment';
      if (def?.itemType === 'TORCH') {
        if (state.player.torches <= 0 && usedSlots >= maxSlots) {
          rejectFullBag();
          return false;
        }
      } else if (def?.itemType !== 'AMMO') {
        const existingQty = (state.player.itemBag ?? {})[key] ?? 0;
        if (existingQty <= 0 && usedSlots >= maxSlots) {
          rejectFullBag();
          return false;
        }
      }
      const label = def
        ? (state.language === 'en' ? def.name.en : def.name.vi)
        : (state.language === 'en' ? 'Mana Stone' : 'Ma Thạch');
      soundEngine.playPickup(item.type === 'MANA_STONE');
      state.addFloatingDamage({
        text: `+${amt} ${label}`,
        position: [p.x, p.y + 1.6, p.z],
        color: def?.colorHex || item.colorHex || '#c084fc',
      });
      if (def?.itemType === 'TORCH') {
        set((s) => ({
          player: { ...s.player, torches: Math.min(s.player.maxTorches, s.player.torches + amt) },
          droppedItems: s.droppedItems.filter((i) => i.id !== itemId),
        }));
      } else if (def?.itemType === 'AMMO') {
        set((s) => ({
          player: { ...s.player, arrows: Math.min(s.player.maxArrows, s.player.arrows + amt) },
          droppedItems: s.droppedItems.filter((i) => i.id !== itemId),
        }));
      } else {
        set((s) => {
          const nextBag = { ...(s.player.itemBag ?? {}) };
          nextBag[key] = (nextBag[key] ?? 0) + amt;
          return {
            player: { ...s.player, itemBag: nextBag },
            droppedItems: s.droppedItems.filter((i) => i.id !== itemId),
          };
        });
      }
    } else if (item.type === 'WEAPON' && item.weapon) {
      if (usedSlots >= maxSlots) {
        rejectFullBag();
        return false;
      }
      const newWeapon = withLiveWeaponConfig(item.weapon);
      soundEngine.playPickup(true);
      const isBow = newWeapon.type === 'BOW';
      const currentEquipped = isBow ? state.player.equippedBow : state.player.equippedMelee;
      const shouldAutoEquip = Boolean(currentEquipped.isUnarmed || newWeapon.damageBonus > currentEquipped.damageBonus);

      state.addFloatingDamage({
        text: shouldAutoEquip
          ? state.language === 'en'
            ? `Equipped ${newWeapon.name}!`
            : `Trang bị ${newWeapon.name}!`
          : state.language === 'en'
            ? `Looted ${newWeapon.name}`
            : `Nhặt ${newWeapon.name}`,
        position: [p.x, p.y + 1.9, p.z],
        color: newWeapon.colorHex,
      });

      set((s) => ({
        player: {
          ...s.player,
          inventory: [...s.player.inventory, newWeapon],
          equippedBow: isBow && shouldAutoEquip ? newWeapon : s.player.equippedBow,
          equippedMelee: !isBow && shouldAutoEquip ? newWeapon : s.player.equippedMelee,
        },
        droppedItems: s.droppedItems.filter((i) => i.id !== itemId),
        nearbyLootId: s.nearbyLootId === itemId ? null : s.nearbyLootId,
      }));
    }

    if (state.mode === 'COOP' || state.mode === 'PVP') {
      multiplayerClient.sendGameEvent('LOOT_PICKUP', { itemId }, 'OTHERS');
    }
    return true;
  },

  addFloatingDamage: (item) => {
    spawnPooledFloatingDamage(item);
  },

  addSlashVfx: (item) => {
    spawnPooledSlash(item);
  },

  addRingVfx: (item) => {
    spawnPooledRing(item);
  },

  addMeshVfx: (item) => {
    spawnPooledMeshVfx(item);
  },

  upgradeWeaponById: (weaponId, stoneItemId) => {
    const state = get();
    if (state.gameOver || state.isSpectating || state.playerState === 'DOWNED') {
      return { ok: false, succeeded: false, reason: 'UNAVAILABLE' };
    }
    const weapon = state.player.inventory.find((w) => w.id === weaponId);
    if (!weapon || weapon.isUnarmed) {
      return { ok: false, succeeded: false, reason: 'INVALID_WEAPON' };
    }

    const forgeCfg = getLiveGameConfig().forge;
    const currentLv = Math.max(0, Math.round(weapon.upgradeLevel ?? 0));
    if (currentLv >= forgeCfg.maxLevel) {
      return { ok: false, succeeded: false, reason: 'MAX_LEVEL' };
    }

    const nextLv = currentLv + 1;
    const emberCost = getForgeUpgradeCost(weapon, forgeCfg);
    const stoneCost = getForgeStoneCost(weapon, forgeCfg);
    if (state.player.embers < emberCost) {
      return { ok: false, succeeded: false, reason: 'NOT_ENOUGH_CURRENCY' };
    }

    const catalog = getLiveItemCatalog();
    const itemBag = state.player.itemBag ?? {};
    const resolvedStoneId =
      stoneItemId ||
      catalog.enhanceStones.find((st) => (itemBag[st.id] ?? 0) >= stoneCost)?.id ||
      catalog.enhanceStones[0]?.id;
    const stoneDef = resolvedStoneId ? catalog.byId[resolvedStoneId] : undefined;

    if (stoneCost > 0) {
      if (!resolvedStoneId || !stoneDef || stoneDef.itemType !== 'ENHANCE_STONE') {
        return { ok: false, succeeded: false, reason: 'NO_STONE_SELECTED' };
      }
      if ((itemBag[resolvedStoneId] ?? 0) < stoneCost) {
        return { ok: false, succeeded: false, reason: 'NOT_ENOUGH_STONES' };
      }
      const maxTargetLv = Math.max(0, Math.round(stoneDef.stats.enhanceMaxTargetLevel ?? 0));
      if (maxTargetLv > 0 && nextLv > maxTargetLv) {
        return { ok: false, succeeded: false, reason: 'STONE_LEVEL_CAP' };
      }
    }

    const stoneSuccessBonus = stoneDef?.stats.enhanceSuccessBonus ?? 0;
    const stonePowerMult = stoneDef?.stats.enhancePowerMult ?? 1.0;
    const stoneProtects = Boolean(stoneDef?.stats.enhanceProtectLevel);
    const successRate = getForgeSuccessRate(nextLv, stoneSuccessBonus, forgeCfg);
    const succeeded = Math.random() < successRate;

    // ALWAYS deduct BOTH Lumina Shards AND Enhancement Stones (even on failure!)
    const nextBag = { ...itemBag };
    if (stoneCost > 0 && resolvedStoneId) {
      const rem = (nextBag[resolvedStoneId] ?? 0) - stoneCost;
      if (rem > 0) nextBag[resolvedStoneId] = rem;
      else delete nextBag[resolvedStoneId];
    }

    const p = gameRefs.playerPosition;
    const baseDmg = getWeaponBaseDamage(weapon);
    const baseCrit =
      typeof weapon.baseCritChanceBonus === 'number' && Number.isFinite(weapon.baseCritChanceBonus)
        ? weapon.baseCritChanceBonus
        : weapon.critChanceBonus;
    const baseDur =
      typeof weapon.baseMaxDurability === 'number' && Number.isFinite(weapon.baseMaxDurability)
        ? weapon.baseMaxDurability
        : weapon.maxDurability ?? 60;

    let updatedWeapon: WeaponData = weapon;
    let downgraded = false;

    if (succeeded) {
      const prevBonusAtk =
        typeof weapon.enhanceBonusAtk === 'number' && Number.isFinite(weapon.enhanceBonusAtk)
          ? weapon.enhanceBonusAtk
          : currentLv > 0
            ? Math.max(0, getEffectiveWeaponDamageBonus(weapon, forgeCfg) - baseDmg)
            : 0;
      const prevBonusCrit =
        typeof weapon.enhanceBonusCrit === 'number' && Number.isFinite(weapon.enhanceBonusCrit)
          ? weapon.enhanceBonusCrit
          : currentLv > 0
            ? Math.max(0, getEffectiveWeaponCritBonus(weapon, forgeCfg) - baseCrit)
            : 0;
      const prevBonusDur =
        typeof weapon.enhanceBonusDurability === 'number' && Number.isFinite(weapon.enhanceBonusDurability)
          ? weapon.enhanceBonusDurability
          : currentLv > 0
            ? Math.max(0, getEffectiveWeaponMaxDurability(weapon, forgeCfg) - baseDur)
            : 0;

      const delta = computeSingleLevelEnhanceDelta(baseDmg, stonePowerMult, forgeCfg);
      const nextBonusAtk = prevBonusAtk + delta.atkDelta;
      const nextBonusCrit = Math.round((prevBonusCrit + delta.critDelta) * 1000) / 1000;
      const nextBonusDur = prevBonusDur + delta.durDelta;
      const nextMaxDur = baseDur + nextBonusDur;
      const nextCurDur =
        weapon.hasDurability === false
          ? weapon.currentDurability
          : Math.min(nextMaxDur, (weapon.currentDurability ?? baseDur) + delta.durDelta);

      updatedWeapon = withLiveWeaponConfig({
        ...weapon,
        upgradeLevel: nextLv,
        baseDamageBonus: baseDmg,
        baseCritChanceBonus: baseCrit,
        baseMaxDurability: baseDur,
        enhanceBonusAtk: nextBonusAtk,
        enhanceBonusCrit: nextBonusCrit,
        enhanceBonusDurability: nextBonusDur,
        maxDurability: weapon.hasDurability === false ? weapon.maxDurability : nextMaxDur,
        currentDurability: nextCurDur,
      });

      soundEngine.playLevelUp();
      const vfx = {
        kind: 'FORGE_UPGRADE' as const,
        position: [p.x, 0.05, p.z] as [number, number, number],
        yaw: gameRefs.playerYaw,
        scale: 1.0,
        durationMs: 1100,
      };
      state.addMeshVfx(vfx);
      state.addFloatingDamage({
        text: `${weapon.name} +${nextLv}!`,
        position: [p.x, p.y + 2.1, p.z],
        color: '#fbbf24',
        isLevelUp: true,
      });
      if (state.mode === 'COOP' || state.mode === 'PVP') {
        multiplayerClient.sendGameEvent('MESH_VFX', vfx, 'OTHERS');
      }
    } else {
      // Failed enhancement: both currency and stones are consumed!
      if (forgeCfg.downgradeOnFail && !stoneProtects && currentLv > forgeCfg.safeLevel) {
        downgraded = true;
        const downLv = Math.max(0, currentLv - 1);
        const ratio = currentLv > 0 ? downLv / currentLv : 0;
        const prevBonusAtk = Math.max(0, getEffectiveWeaponDamageBonus(weapon, forgeCfg) - baseDmg);
        const prevBonusCrit = Math.max(0, getEffectiveWeaponCritBonus(weapon, forgeCfg) - baseCrit);
        const prevBonusDur = Math.max(0, getEffectiveWeaponMaxDurability(weapon, forgeCfg) - baseDur);
        updatedWeapon = withLiveWeaponConfig({
          ...weapon,
          upgradeLevel: downLv,
          baseDamageBonus: baseDmg,
          baseCritChanceBonus: baseCrit,
          baseMaxDurability: baseDur,
          enhanceBonusAtk: Math.round(prevBonusAtk * ratio),
          enhanceBonusCrit: Math.round(prevBonusCrit * ratio * 1000) / 1000,
          enhanceBonusDurability: Math.round(prevBonusDur * ratio),
        });
      }
      soundEngine.playHit(false);
      state.addFloatingDamage({
        text:
          state.language === 'en'
            ? downgraded
              ? `Forge Failed! Dropped to +${updatedWeapon.upgradeLevel}`
              : 'Forge Failed! Materials Lost'
            : downgraded
              ? `Cường hóa xịt! Giảm xuống +${updatedWeapon.upgradeLevel}`
              : 'Cường hóa xịt! Mất Quang Thạch & Đá',
        position: [p.x, p.y + 2.0, p.z],
        color: '#fb7185',
      });
    }

    set((s) => ({
      player: {
        ...s.player,
        embers: s.player.embers - emberCost,
        itemBag: nextBag,
        equippedMelee: s.player.equippedMelee.id === weapon.id ? updatedWeapon : s.player.equippedMelee,
        equippedBow: s.player.equippedBow.id === weapon.id ? updatedWeapon : s.player.equippedBow,
        inventory: s.player.inventory.map((w) => (w.id === weapon.id ? updatedWeapon : w)),
      },
    }));

    return { ok: true, succeeded, downgraded };
  },

  upgradeEquippedWeapon: (slot, stoneItemId) => {
    const state = get();
    const weapon = slot === 'MELEE' ? state.player.equippedMelee : state.player.equippedBow;
    return state.upgradeWeaponById(weapon.id, stoneItemId).succeeded;
  },

  buyShopPotion: () => {
    const state = get();
    if (state.player.embers < SHOP_PRICES.POTION) return false;
    soundEngine.playPickup(false);
    set((s) => ({
      player: {
        ...s.player,
        embers: s.player.embers - SHOP_PRICES.POTION,
        potions: s.player.potions + 1,
      },
    }));
    return true;
  },

  buyShopArrows: () => {
    const state = get();
    if (state.player.embers < SHOP_PRICES.ARROWS || state.player.arrows >= state.player.maxArrows) {
      return false;
    }
    soundEngine.playPickup(false);
    set((s) => ({
      player: {
        ...s.player,
        embers: s.player.embers - SHOP_PRICES.ARROWS,
        arrows: s.player.maxArrows,
      },
      arrowRegenStartedAt: null,
    }));
    return true;
  },

  buyShopTorch: () => {
    const state = get();
    if (
      state.player.embers < SHOP_PRICES.TORCH ||
      state.player.torches >= state.player.maxTorches
    ) {
      return false;
    }
    soundEngine.playPickup(false);
    set((s) => ({
      player: {
        ...s.player,
        embers: s.player.embers - SHOP_PRICES.TORCH,
        torches: Math.min(s.player.maxTorches, s.player.torches + 1),
      },
    }));
    return true;
  },

  useTorch: () => {
    const state = get();
    if (
      !state.started ||
      state.gameOver ||
      state.isSpectating ||
      state.pvpMatchEnded ||
      state.playerState === 'DOWNED' ||
      state.player.torches <= 0
    ) {
      return false;
    }
    const now = performance.now();
    // Allow lighting when unlit, or extending when <= 5s left to avoid accidental double-burn!
    if (gameRefs.torchUntil > now + 5000) return false;

    const until = now + TORCH_DURATION_MS;
    gameRefs.torchUntil = until;
    soundEngine.playPickup(true);

    const p = gameRefs.playerPosition;
    state.addFloatingDamage({
      text: '🔥 ĐÃ THẮP ĐUỐC (20s)',
      position: [p.x, p.y + 1.9, p.z],
      color: '#fb923c',
    });
    state.addRingVfx({
      position: [p.x, 0.16, p.z],
      maxRadius: 2.2,
      color: '#f97316',
      durationMs: 420,
    });

    set((s) => ({
      torchActiveUntil: until,
      player: {
        ...s.player,
        torches: Math.max(0, s.player.torches - 1),
      },
    }));
    pushImmediatePlayerState(get());
    return true;
  },

  syncDayNightState: (isNight, remainingSec) => {
    const s = get();
    const rounded = Math.max(0, Math.round(remainingSec));
    const enteringNight = isNight && !s.isNight;
    const enteringDay = !isNight && s.isNight && s.started && !s.tutorialMode;
    if (s.isNight === isNight && s.dayNightRemainingSec === rounded) return;
    set({
      isNight,
      dayNightRemainingSec: rounded,
      ...(enteringNight
        ? {
          eventBannerText:
            s.language === 'en'
              ? '🌙 Night has fallen — Vision reduced & Monsters deal +25% DMG!'
              : '🌙 Màn đêm buông xuống — Tầm nhìn bị thu hẹp & Quái vật mạnh hơn!',
          eventBannerUntil: performance.now() + 5500,
        }
        : enteringDay
          ? {
            eventBannerText:
              s.language === 'en'
                ? '☀️ Dawn breaks — Full vision restored across the meadow!'
                : '☀️ Bình minh ló rạng — Tầm nhìn toàn bản đồ đã được khôi phục!',
            eventBannerUntil: performance.now() + 4500,
          }
          : {}),
    });
  },

  buyTacticalItem: (kind) => {
    const state = get();
    const cost = kind === 'SMOKE_BOMB' ? SHOP_PRICES.SMOKE_BOMB : SHOP_PRICES.BEAR_TRAP;
    if (state.player.embers < cost || state.player.tacticalItems.length >= 2) return false;
    soundEngine.playPickup(false);
    set((s) => ({
      player: {
        ...s.player,
        embers: s.player.embers - cost,
        tacticalItems: [...s.player.tacticalItems, kind],
      },
    }));
    return true;
  },

  useNextTacticalItem: () => {
    const state = get();
    if (
      !state.started ||
      state.gameOver ||
      state.isSpectating ||
      state.pvpMatchEnded ||
      state.playerState === 'DOWNED' ||
      state.player.tacticalItems.length === 0
    ) {
      return false;
    }

    const [item, ...rest] = state.player.tacticalItems;
    set((s) => ({
      player: { ...s.player, tacticalItems: rest },
    }));

    const p = gameRefs.playerPosition;
    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';

    if (item === 'SMOKE_BOMB') {
      soundEngine.playSmokeBomb();
      const cloud = state.spawnSmokeCloud({
        x: Number(p.x.toFixed(2)),
        z: Number(p.z.toFixed(2)),
        radius: 3.2,
        durationMs: 5000,
      });
      if (isMultiplayer) {
        multiplayerClient.sendGameEvent(
          'USE_SMOKE_BOMB',
          { id: cloud.id, x: cloud.x, z: cloud.z, radius: cloud.radius, durationMs: cloud.durationMs },
          'OTHERS'
        );
      }
      return true;
    }

    if (item === 'BEAR_TRAP') {
      soundEngine.playObstacleImpact();
      const tx = Number((p.x + Math.sin(gameRefs.playerYaw) * 1.1).toFixed(2));
      const tz = Number((p.z + Math.cos(gameRefs.playerYaw) * 1.1).toFixed(2));
      const inBush = Boolean(getBushIdAt(tx, tz, 0.25));
      const trap = state.placeBearTrap({
        ownerId: state.myPlayerId ?? 'LOCAL',
        x: tx,
        z: tz,
        triggered: false,
        triggeredAt: null,
        inBush,
      });
      if (isMultiplayer) {
        multiplayerClient.sendGameEvent(
          'PLACE_BEAR_TRAP',
          {
            id: trap.id,
            ownerId: trap.ownerId,
            x: trap.x,
            z: trap.z,
            inBush: trap.inBush,
          },
          'OTHERS'
        );
      }
      return true;
    }

    return false;
  },

  spawnSmokeCloud: (cloud) => {
    const entry: SmokeCloudEntity = {
      id: cloud.id ?? nextUid('smoke'),
      x: cloud.x,
      z: cloud.z,
      radius: cloud.radius,
      createdAt: cloud.createdAt ?? performance.now(),
      durationMs: cloud.durationMs,
    };
    set((s) => {
      if (s.smokeClouds.some((c) => c.id === entry.id)) return s;
      const next = [...s.smokeClouds.slice(-8), entry];
      gameRefs.activeSmokeClouds = next;
      setActiveSmokeCloudsForStealth(next);
      return { smokeClouds: next };
    });
    return entry;
  },

  placeBearTrap: (trap) => {
    const entry: BearTrapEntity = {
      id: trap.id ?? nextUid('trap'),
      ownerId: trap.ownerId,
      x: trap.x,
      z: trap.z,
      triggered: trap.triggered,
      triggeredAt: trap.triggeredAt,
      inBush: trap.inBush,
      createdAt: trap.createdAt ?? performance.now(),
    };
    set((s) => {
      if (s.bearTraps.some((t) => t.id === entry.id)) return s;
      return { bearTraps: [...s.bearTraps.slice(-12), entry] };
    });
    return entry;
  },

  triggerBearTrap: (trapId, victimKind, victimId) => {
    const state = get();
    const trap = state.bearTraps.find((t) => t.id === trapId);
    if (!trap || trap.triggered) return;
    const now = performance.now();

    const lp = gameRefs.playerPosition;
    if (
      victimKind === 'LOCAL' ||
      victimId === state.myPlayerId ||
      Math.hypot(lp.x - trap.x, lp.z - trap.z) <= 28
    ) {
      soundEngine.playBearTrapSnap();
    }
    set((s) => ({
      bearTraps: s.bearTraps.map((t) =>
        t.id === trapId ? { ...t, triggered: true, triggeredAt: now } : t
      ),
    }));

    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';
    const trapDmg = getLiveGameConfig().skills.bearTrapDamage;

    if (victimKind === 'LOCAL') {
      state.applyLocalRoot(2000);
      if (trapDmg > 0) state.damagePlayer(trapDmg, undefined, 'Bẫy Gấu');
      if (isMultiplayer) {
        multiplayerClient.sendGameEvent(
          'TRIGGER_BEAR_TRAP',
          { trapId, victimKind: 'REMOTE', victimId: state.myPlayerId ?? 'LOCAL' },
          'OTHERS'
        );
      }
    } else if (victimKind === 'ENEMY') {
      state.applyEnemyRoot(victimId, 2000);
      if (trapDmg > 0) {
        state.applyAuthoritativeEnemyDamage(victimId, trapDmg, true, undefined, 0, trap.ownerId);
      }
      if (isMultiplayer) {
        multiplayerClient.sendGameEvent(
          'TRIGGER_BEAR_TRAP',
          { trapId, victimKind: 'ENEMY', victimId },
          'OTHERS'
        );
      }
    } else if (victimKind === 'REMOTE') {
      // Guest notification: update visual jaw snap & root on enemy if Host triggered
      if (victimId === state.myPlayerId) {
        state.applyLocalRoot(2000);
        if (trapDmg > 0) state.damagePlayer(trapDmg, undefined, 'Bẫy Gấu');
      }
    }
  },

  triggerExplosivePod: (podId) => {
    const state = get();
    const pod = state.explosivePods.find((p) => p.id === podId);
    if (!pod || pod.exploded || pod.detonatingAt !== null) return;

    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';
    if (isMultiplayer && !state.isHost) {
      multiplayerClient.sendGameEvent('DETONATE_POD', { podId }, 'HOST');
      return;
    }

    const detonatingAt = performance.now() + 150;
    set((s) => ({
      explosivePods: s.explosivePods.map((p) =>
        p.id === podId ? { ...p, detonatingAt } : p
      ),
    }));
  },

  completePodExplosion: (podId) => {
    const state = get();
    const pod = state.explosivePods.find((p) => p.id === podId);
    if (!pod || pod.exploded) return;

    set((s) => ({
      explosivePods: s.explosivePods.map((p) =>
        p.id === podId ? { ...p, exploded: true, detonatingAt: null } : p
      ),
    }));

    const vfx = {
      kind: 'BLIGHT_EXPLOSION' as const,
      position: [pod.x, 0.05, pod.z] as [number, number, number],
      yaw: Math.random() * Math.PI * 2,
      scale: 1.0,
      durationMs: 700,
    };
    state.addMeshVfx(vfx);
    soundEngine.playBombExplode();
    triggerCameraShake(0.42, 280);

    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';
    const podDmg = getLiveGameConfig().skills.explosivePodDamage;
    if (isMultiplayer && state.isHost) {
      multiplayerClient.sendGameEvent('MESH_VFX', vfx, 'OTHERS');
      if (podDmg > 0) {
        multiplayerClient.sendGameEvent(
          'DAMAGE_PLAYER_AOE',
          { x: pod.x, z: pod.z, radius: 3.5, damage: podDmg, sourceLabel: 'Bình Blight Nổ' },
          'OTHERS'
        );
      }
    }

    // AoE damage + knockback to local player if within 3.5m
    const lp = gameRefs.playerPosition;
    if (podDmg > 0 && Math.hypot(lp.x - pod.x, lp.z - pod.z) <= 3.5) {
      state.damagePlayer(podDmg, undefined, 'Bình Blight Nổ');
    }

    // AoE damage + knockback to all mobs within 3.5m (Host/Solo authoritative)
    if (!isMultiplayer || state.isHost) {
      for (const enemy of state.enemies) {
        if (enemy.state === 'DEAD') continue;
        const ep = gameRefs.enemyPositions.get(enemy.id);
        if (!ep) continue;
        const dx = ep.x - pod.x;
        const dz = ep.z - pod.z;
        const d = Math.hypot(dx, dz);
        if (d <= 3.5 && podDmg > 0) {
          const nx = d > 0.01 ? dx / d : 0;
          const nz = d > 0.01 ? dz / d : 1;
          state.applyAuthoritativeEnemyDamage(enemy.id, podDmg, true, [nx, nz], 9.5);
        }
      }

      // Chain-reaction detonation on neighboring Explosive Pods within 4.2m!
      for (const other of state.explosivePods) {
        if (other.id === podId || other.exploded || other.detonatingAt !== null) continue;
        if (Math.hypot(other.x - pod.x, other.z - pod.z) <= 4.2) {
          state.triggerExplosivePod(other.id);
        }
      }
    }
  },

  activateWindShrine: (shrineId) => {
    const state = get();
    const now = performance.now();
    const shrine = state.windShrines.find((w) => w.id === shrineId);
    if (!shrine || now < shrine.cooldownUntil) return;

    const cooldownUntil = now + 25000;
    set((s) => ({
      windShrines: s.windShrines.map((w) =>
        w.id === shrineId ? { ...w, cooldownUntil } : w
      ),
    }));

    state.applyLocalWindBuff(6000);
    soundEngine.playLevelUp();
    const ring = {
      position: [shrine.x, 0.2, shrine.z] as [number, number, number],
      maxRadius: 3.4,
      color: '#38bdf8',
      durationMs: 520,
    };
    state.addRingVfx(ring);

    if (state.mode === 'COOP' || state.mode === 'PVP') {
      multiplayerClient.sendGameEvent('USE_WIND_SHRINE', { shrineId }, 'OTHERS');
      multiplayerClient.sendGameEvent('RING_VFX', ring, 'OTHERS');
    }
  },

  spawnAirdropChest: (x, z, idInput) => {
    const entry: AirdropChestEntity = {
      id: idInput ?? nextUid('airdrop'),
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      opened: false,
      spawnedAt: performance.now(),
    };
    set((s) => {
      if (s.airdropChests.some((a) => a.id === entry.id)) return s;
      return { airdropChests: [...s.airdropChests, entry] };
    });
    soundEngine.playBossSlam();
    get().showEventBanner('☄️ RƯƠNG THIÊN THẠCH VỪA RƠI! Xem ngôi sao trên Minimap!', 5500);
    return entry;
  },

  openAirdropChest: (airdropId) => {
    const state = get();
    const chest = state.airdropChests.find((a) => a.id === airdropId);
    if (!chest || chest.opened) return;

    const isMultiplayer = state.mode === 'COOP' || state.mode === 'PVP';
    if (isMultiplayer && !state.isHost) {
      multiplayerClient.sendGameEvent('OPEN_AIRDROP', { airdropId }, 'HOST');
      return;
    }

    const now = performance.now();
    soundEngine.playVictory();
    const origin: [number, number, number] = [chest.x, 0.9, chest.z];
    const airdropPotionDef = getLiveItemAssetById('item_health_potion');
    const airdropStoneDef = getLiveItemAssetById('mana_stone_ember') ?? getLiveItemAssetById('mana_stone_fragment');
    const airdropWeapon = rollCatalogWeaponDrop('RARE', state.language);
    const lootItems: DroppedItem[] = [
      ...(airdropWeapon
        ? [
          {
            id: nextUid('airdrop-weapon'),
            type: 'WEAPON' as const,
            weapon: ensureWeaponDurability(airdropWeapon),
            spawnOrigin: origin,
            position: [chest.x, 0, chest.z + 1.4] as [number, number, number],
            createdAt: now,
          },
        ]
        : []),
      {
        id: nextUid('airdrop-potion'),
        type: 'POTION',
        itemId: airdropPotionDef?.id || 'item_health_potion',
        amount: 2,
        modelUrl: airdropPotionDef?.modelUrl || undefined,
        colorHex: airdropPotionDef?.colorHex || '#ef4444',
        spawnOrigin: origin,
        position: [chest.x - 1.35, 0, chest.z - 0.85],
        createdAt: now,
      },
      {
        id: nextUid('airdrop-manastone'),
        type: 'MANA_STONE',
        itemId: airdropStoneDef?.id || 'mana_stone_fragment',
        amount: 3,
        modelUrl: airdropStoneDef?.modelUrl || undefined,
        colorHex: airdropStoneDef?.colorHex || '#f97316',
        spawnOrigin: origin,
        position: [chest.x + 1.35, 0, chest.z - 0.85],
        createdAt: now,
      },
    ];

    set((s) => ({
      airdropChests: s.airdropChests.map((a) =>
        a.id === airdropId ? { ...a, opened: true } : a
      ),
      droppedItems: [...s.droppedItems, ...lootItems],
      nearbyAirdropId: s.nearbyAirdropId === airdropId ? null : s.nearbyAirdropId,
    }));

    const ring = {
      position: [chest.x, 0.22, chest.z] as [number, number, number],
      maxRadius: 4.8,
      color: '#c084fc',
      durationMs: 700,
    };
    state.addRingVfx(ring);
    if (isMultiplayer) {
      multiplayerClient.sendGameEvent('LOOT_SPAWN', { items: lootItems }, 'OTHERS');
      multiplayerClient.sendGameEvent('RING_VFX', ring, 'OTHERS');
    }
  },

  selectPerk: (perkId) => {
    const state = get();
    if (!state.pendingPerkChoices.includes(perkId)) return;

    const now = performance.now();
    const p = gameRefs.playerPosition;
    const def = PERK_CATALOG.find((item) => item.id === perkId);
    const perkColor = def?.accentColor ?? '#facc15';
    const perkName = PERK_TEXT_I18N[state.language][perkId]?.name ?? def?.name ?? 'PERK';

    let nextMaxHp = state.player.maxHp;
    let nextHp = state.player.currentHp;
    let nextDef = state.player.defense;
    let nextArrowRegenMs = state.arrowRegenDurationMs;

    if (perkId === 'LIGHT_ARMOR') {
      const bonusHp = Math.max(15, Math.round(state.player.maxHp * 0.15));
      nextMaxHp += bonusHp;
      nextHp = Math.min(nextMaxHp, nextHp + bonusHp);
      nextDef += 3;
    } else if (perkId === 'BOW_MASTER') {
      nextArrowRegenMs = Math.round(4000 * 0.7); // -30% regen time
    }

    // Resume game IMMEDIATELY + unleash golden/accent enhancement VFX burst!
    gameRefs.inPerkChoice = false;
    soundEngine.playLevelUp();
    triggerCameraShake(0.22, 180);

    const upgradeVfx = {
      kind: 'FORGE_UPGRADE' as const,
      position: [p.x, 0.05, p.z] as [number, number, number],
      yaw: gameRefs.playerYaw,
      scale: 1.28,
      durationMs: 1150,
    };
    state.addMeshVfx(upgradeVfx);
    if (state.mode === 'COOP' || state.mode === 'PVP') {
      multiplayerClient.sendGameEvent('MESH_VFX', upgradeVfx, 'OTHERS');
    }

    state.addRingVfx({
      position: [p.x, 0.14, p.z],
      maxRadius: 3.9,
      color: perkColor,
      durationMs: 620,
    });
    state.addRingVfx({
      position: [p.x, 0.18, p.z],
      maxRadius: 2.5,
      color: '#fde047',
      durationMs: 440,
    });

    state.addFloatingDamage({
      text: `✦ ${perkName.toUpperCase()}!`,
      position: [p.x, p.y + 2.3, p.z],
      color: perkColor,
      isLevelUp: true,
    });

    set((s) => ({
      pendingPerkChoices: [],
      perkFlashUntil: now + 560,
      perkFlashColor: perkColor,
      arrowRegenDurationMs: nextArrowRegenMs,
      player: {
        ...s.player,
        maxHp: nextMaxHp,
        currentHp: nextHp,
        defense: nextDef,
        perks: s.player.perks.includes(perkId) ? s.player.perks : [...s.player.perks, perkId],
      },
    }));
    pushImmediatePlayerState(get());
  },

  applyLocalRoot: (durationMs) => {
    const until = performance.now() + durationMs;
    gameRefs.rootedUntil = Math.max(gameRefs.rootedUntil, until);
    set({ rootedUntil: gameRefs.rootedUntil });
    const p = gameRefs.playerPosition;
    get().addFloatingDamage({
      text: 'BỊ TRÓI CHÂN!',
      position: [p.x, p.y + 1.9, p.z],
      color: '#ef4444',
    });
  },

  applyLocalWindBuff: (durationMs) => {
    const until = performance.now() + durationMs;
    gameRefs.windBuffUntil = Math.max(gameRefs.windBuffUntil, until);
    set({ windBuffUntil: gameRefs.windBuffUntil });
    const p = gameRefs.playerPosition;
    get().addFloatingDamage({
      text: '+35% TỐC CHẠY!',
      position: [p.x, p.y + 1.9, p.z],
      color: '#38bdf8',
    });
  },

  applyLocalWindStep: (durationMs) => {
    const until = performance.now() + durationMs;
    gameRefs.windStepUntil = Math.max(gameRefs.windStepUntil, until);
    set({ windStepUntil: gameRefs.windStepUntil });
  },

  applyLocalBurn: (durationMs) => {
    const until = performance.now() + durationMs;
    gameRefs.burnUntil = Math.max(gameRefs.burnUntil, until);
    const p = gameRefs.playerPosition;
    get().addFloatingDamage({
      text: 'CHÁY!',
      position: [p.x, p.y + 1.85, p.z],
      color: '#f97316',
    });
  },

  applyEnemyRoot: (enemyId, durationMs) => {
    const until = performance.now() + durationMs;
    const prev = gameRefs.enemyRootUntil.get(enemyId) ?? 0;
    gameRefs.enemyRootUntil.set(enemyId, Math.max(prev, until));
  },

  applyEnemyBurn: (enemyId, durationMs, dps = 6) => {
    const now = performance.now();
    const state = get();
    if ((state.mode === 'COOP' || state.mode === 'PVP') && (gameRefs.serverAuthoritativeSim || !state.isHost)) {
      multiplayerClient.sendGameEvent('WEAPON_ART_BURN', { targetKind: 'ENEMY', targetId: enemyId, durationMs, dps }, 'HOST');
      return;
    }
    const prev = gameRefs.enemyBurn.get(enemyId);
    gameRefs.enemyBurn.set(enemyId, {
      until: Math.max(prev?.until ?? 0, now + durationMs),
      lastTickAt: prev?.lastTickAt ?? now,
      dps,
    });
  },

  applyBossBurn: (durationMs, dps = 6, bossId = 'boss-1') => {
    const now = performance.now();
    const state = get();
    if ((state.mode === 'COOP' || state.mode === 'PVP') && (gameRefs.serverAuthoritativeSim || !state.isHost)) {
      multiplayerClient.sendGameEvent(
        'WEAPON_ART_BURN',
        { targetKind: 'BOSS', targetId: bossId, durationMs, dps },
        'HOST'
      );
      return;
    }
    const prev = gameRefs.bossBurns.get(bossId);
    gameRefs.bossBurns.set(bossId, {
      until: Math.max(prev?.until ?? 0, now + durationMs),
      lastTickAt: prev?.lastTickAt ?? now,
      dps,
    });
    if (bossId === 'boss-1') {
      gameRefs.bossBurn.until = Math.max(gameRefs.bossBurn.until, now + durationMs);
      gameRefs.bossBurn.dps = dps;
      if (gameRefs.bossBurn.lastTickAt === 0) gameRefs.bossBurn.lastTickAt = now;
    }
  },

  applyEnemySlow: (enemyId, durationMs, slowPct) => {
    const now = performance.now();
    const clampedPct = Math.max(0.05, Math.min(0.85, slowPct || 0.35));
    const nextMult = Math.max(0.15, 1 - clampedPct);
    const prev = gameRefs.enemySlow.get(enemyId);
    gameRefs.enemySlow.set(enemyId, {
      until: Math.max(prev?.until ?? 0, now + Math.max(300, durationMs)),
      mult: prev && now < prev.until ? Math.min(prev.mult, nextMult) : nextMult,
    });
  },

  applyEnemyVulnerable: (enemyId, durationMs, vulnerablePct) => {
    const now = performance.now();
    const bonus = Math.max(0.05, Math.min(0.85, vulnerablePct || 0.25));
    const prev = gameRefs.enemyVulnerable.get(enemyId);
    gameRefs.enemyVulnerable.set(enemyId, {
      until: Math.max(prev?.until ?? 0, now + Math.max(400, durationMs)),
      bonusMult: prev && now < prev.until ? Math.max(prev.bonusMult, bonus) : bonus,
    });
  },

  applyBossSlow: (durationMs, slowPct, bossId = 'boss-1') => {
    const now = performance.now();
    const clampedPct = Math.max(0.05, Math.min(0.5, slowPct || 0.3));
    const nextMult = Math.max(0.5, 1 - clampedPct);
    const prev = gameRefs.bossSlow.get(bossId);
    gameRefs.bossSlow.set(bossId, {
      until: Math.max(prev?.until ?? 0, now + Math.max(300, durationMs)),
      mult: prev && now < prev.until ? Math.min(prev.mult, nextMult) : nextMult,
    });
  },

  applyBossVulnerable: (durationMs, vulnerablePct, bossId = 'boss-1') => {
    const now = performance.now();
    const bonus = Math.max(0.05, Math.min(0.65, vulnerablePct || 0.25));
    const prev = gameRefs.bossVulnerable.get(bossId);
    gameRefs.bossVulnerable.set(bossId, {
      until: Math.max(prev?.until ?? 0, now + Math.max(400, durationMs)),
      bonusMult: prev && now < prev.until ? Math.max(prev.bonusMult, bonus) : bonus,
    });
  },

  applyLocalAllyHeal: (healPct, worldPos) => {
    const state = get();
    if (state.gameOver || state.playerState === 'DEAD' || state.playerState === 'DOWNED') return;
    const clamped = Math.max(0.01, Math.min(0.6, healPct || 0));
    const healAmt = Math.max(3, Math.round(state.player.maxHp * clamped));
    const actualHeal = Math.max(
      0,
      Math.min(state.player.maxHp, state.player.currentHp + healAmt) - state.player.currentHp
    );
    if (actualHeal <= 0) return;
    gameRefs.matchHealingDone += actualHeal;
    set((st) => ({
      player: { ...st.player, currentHp: Math.min(st.player.maxHp, st.player.currentHp + actualHeal) },
      localMatchStats: { ...st.localMatchStats, healingDone: gameRefs.matchHealingDone },
    }));
    const p = worldPos || [gameRefs.playerPosition.x, gameRefs.playerPosition.y + 1.85, gameRefs.playerPosition.z];
    state.addFloatingDamage({
      text: `+${actualHeal}`,
      position: p,
      color: '#4ade80',
      isHeal: true,
    });
  },

  applyLocalAllyBuff: ({ durationMs, buffStats, speedMult = 1, atkMult = 1, damageReductionPct = 0, staminaRegenMult = 1 }) => {
    const now = performance.now();
    const stats = Array.isArray(buffStats) ? buffStats : [];
    const cur = gameRefs.playerSkillBuff;
    const isActive = now < cur.untilMs;
    const nextStats = new Set<string>(isActive ? cur.activeStats : []);
    let nextSpeed = isActive ? cur.speedMult : 1.0;
    let nextAtk = isActive ? cur.atkMult : 1.0;
    let nextDr = isActive ? cur.damageReductionPct : 0;
    let nextStam = isActive ? cur.staminaRegenMult : 1.0;

    if (stats.includes('SPEED') && speedMult > 1.01) {
      nextSpeed = Math.max(nextSpeed, speedMult);
      nextStats.add('SPEED');
    }
    if (stats.includes('ATK') && atkMult > 1.01) {
      nextAtk = Math.max(nextAtk, atkMult);
      nextStats.add('ATK');
    }
    if (stats.includes('DAMAGE_REDUCTION') && damageReductionPct > 0.01) {
      nextDr = Math.max(nextDr, Math.min(0.65, damageReductionPct));
      nextStats.add('DAMAGE_REDUCTION');
    }
    if (stats.includes('STAMINA_REGEN') && staminaRegenMult > 1.01) {
      nextStam = Math.max(nextStam, staminaRegenMult);
      nextStats.add('STAMINA_REGEN');
    }

    if (nextStats.size === 0) return;
    cur.untilMs = Math.max(cur.untilMs, now + Math.max(400, durationMs));
    cur.speedMult = nextSpeed;
    cur.atkMult = nextAtk;
    cur.damageReductionPct = nextDr;
    cur.staminaRegenMult = nextStam;
    cur.activeStats = Array.from(nextStats);
  },

  applyLocalSkillSlow: (durationMs, slowPct) => {
    const now = performance.now();
    const nextMult = Math.max(0.25, 1 - Math.max(0.05, Math.min(0.75, slowPct || 0.35)));
    const cur = gameRefs.playerSkillSlow;
    cur.mult = now < cur.untilMs ? Math.min(cur.mult, nextMult) : nextMult;
    cur.untilMs = Math.max(cur.untilMs, now + Math.max(300, durationMs));
  },

  bleedOutDownedPlayer: () => {
    const state = get();
    if (state.playerState !== 'DOWNED') return;
    const now = performance.now();
    gameRefs.downedUntil = 0;
    gameRefs.matchDeaths += 1;
    gameRefs.deathCause = gameRefs.lastDamageSource
      ? `Mất máu (${gameRefs.lastDamageSource})`
      : 'Mất máu khi gục ngã';
    set((s) => ({
      player: { ...s.player, currentHp: 0 },
      playerState: 'DEAD',
      downedUntil: null,
      gameOver: true,
      localInActiveBossFight: false,
      coopRespawnAt: s.mode === 'COOP' ? now + 5000 : null,
      localMatchStats: {
        damageDealt: gameRefs.matchDamageDealt,
        damageTaken: gameRefs.matchDamageTaken,
        healingDone: gameRefs.matchHealingDone,
        deaths: gameRefs.matchDeaths,
        deathCause: gameRefs.deathCause,
      },
    }));
    pushImmediatePlayerState(get());
  },

  reviveLocalPlayer: (reviverName) => {
    const state = get();
    if (state.playerState !== 'DOWNED' && !state.gameOver) return;
    const now = performance.now();
    const revivedHp = Math.max(10, Math.round(state.player.maxHp * 0.4));
    const actualHeal = Math.max(0, revivedHp - state.player.currentHp);
    gameRefs.matchHealingDone += actualHeal;
    const protUntil = now + 2000;
    gameRefs.downedUntil = 0;
    gameRefs.spawnProtectionUntil = protUntil;
    soundEngine.playLevelUp();

    const p = gameRefs.playerPosition;
    state.addFloatingDamage({
      text: reviverName ? `${reviverName} ĐÃ CỨU BẠN!` : 'ĐÃ HỒI SINH!',
      position: [p.x, p.y + 2.0, p.z],
      color: '#4ade80',
      isHeal: true,
    });
    const ring = {
      position: [p.x, 0.16, p.z] as [number, number, number],
      maxRadius: 3.0,
      color: '#4ade80',
      durationMs: 620,
    };
    state.addRingVfx(ring);
    if (state.mode === 'COOP') {
      multiplayerClient.sendGameEvent('RING_VFX', ring, 'OTHERS');
    }

    set((s) => ({
      gameOver: false,
      coopRespawnAt: null,
      localInActiveBossFight: false,
      downedUntil: null,
      playerState: 'IDLE',
      spawnProtectionUntil: protUntil,
      player: {
        ...s.player,
        currentHp: revivedHp,
      },
      localMatchStats: {
        ...s.localMatchStats,
        healingDone: gameRefs.matchHealingDone,
      },
    }));
    pushImmediatePlayerState(get());
  },

  completeReviveTeammate: (targetId) => {
    const state = get();
    soundEngine.playPotion();
    multiplayerClient.sendGameEvent(
      'COMPLETE_REVIVE',
      { reviverName: state.playerName },
      'PLAYER',
      targetId
    );
    state.showEventBanner('💚 Bạn vừa cứu đồng đội thành công!', 2800);
  },

  cleanupVfx: (now) => {
    const s = get();
    const dropDespawnSec = getLiveGameConfig().inventory.dropDespawnSec;
    const dropDespawnMs = dropDespawnSec > 0 ? dropDespawnSec * 1000 : 0;
    const hasExpiredFeed = s.killFeed.some((k) => now - k.createdAt > 6500);
    const hasExpiredBossMud = s.bossMudPuddles.some((m) => now - m.createdAt > m.durationMs + 450);
    const hasExpiredSmoke = s.smokeClouds.some((c) => now - c.createdAt > c.durationMs + 350);
    const hasExpiredTrap = s.bearTraps.some(
      (t) => t.triggered && t.triggeredAt !== null && now - t.triggeredAt > 2800
    );
    const hasExpiredLoot =
      dropDespawnMs > 0 && s.droppedItems.some((item) => now - item.createdAt >= dropDespawnMs);
    if (!hasExpiredFeed && !hasExpiredBossMud && !hasExpiredSmoke && !hasExpiredTrap && !hasExpiredLoot) {
      return;
    }

    const nextSmoke = s.smokeClouds.filter((c) => now - c.createdAt <= c.durationMs + 350);
    if (hasExpiredSmoke) {
      gameRefs.activeSmokeClouds = nextSmoke;
      setActiveSmokeCloudsForStealth(nextSmoke);
    }

    set((state) => {
      const next: Partial<GameStoreState> = {};
      if (hasExpiredFeed) {
        next.killFeed = state.killFeed.filter((k) => now - k.createdAt <= 6500);
      }
      if (hasExpiredBossMud) {
        next.bossMudPuddles = state.bossMudPuddles.filter((m) => now - m.createdAt <= m.durationMs + 450);
      }
      if (hasExpiredSmoke) {
        next.smokeClouds = nextSmoke;
      }
      if (hasExpiredTrap) {
        next.bearTraps = state.bearTraps.filter(
          (t) => !(t.triggered && t.triggeredAt !== null && now - t.triggeredAt > 2800)
        );
      }
      if (hasExpiredLoot && dropDespawnMs > 0) {
        const remainingLoot = state.droppedItems.filter((item) => now - item.createdAt < dropDespawnMs);
        next.droppedItems = remainingLoot;
        if (state.nearbyLootId && !remainingLoot.some((i) => i.id === state.nearbyLootId)) {
          next.nearbyLootId = null;
        }
      }
      return next;
    });
  },
}));

// Keep live player stats, weapons, cooldowns, enemies, and bosses immediately in sync whenever GameConfig changes
subscribeGameConfig((cfg) => {
  useGameStore.getState().syncLiveGameConfig(cfg);
});
