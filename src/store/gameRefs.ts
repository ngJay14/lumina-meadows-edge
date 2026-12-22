import * as THREE from 'three';
import { createInitialStaminaState } from '../../shared/staminaEngine.mjs';
import {
  EnemyState,
  PlayerState,
  Rarity,
  SmokeCloudEntity,
  SpectatorCameraMode,
  WeaponArtKind,
  WeaponType,
} from '../types/game';
import {
  canObserverSeeTarget,
  getStealthCoverIdAt,
  isPointInBossArena,
  PLAYER_BODY_RADIUS,
  PLAYER_SPAWN,
  SHRINE_CENTER,
} from '../data/worldLayout';
import type { EnemyAiRuntime } from '../utils/enemyAi';
import type {
  PlayerEffectBodyAnim,
  PlayerEffectPreset,
  PlayerInteractionEffectConfig,
} from '../../shared/mapAssetTypes.mjs';
import type {
  DamageZoneShape,
  SkillEffectDefinition,
  SkillFieldVfxStyle,
} from '../../shared/characterTypes.mjs';

export interface ActiveSkillFieldRuntime {
  id: string;
  casterId: string;
  isLocalCaster: boolean;
  isFromAlly: boolean;
  casterX: number;
  casterZ: number;
  casterYaw: number;
  vfxColorHex: string;
  vfxStyle: Exclude<SkillFieldVfxStyle, 'AUTO'>;
  effect: SkillEffectDefinition;
  createdAt: number;
  expiresAt: number;
  lastTickAt: number;
  atkBuffAtCast: number;
}

export interface RemotePlayerSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  t: number;
}

export interface RemotePlayerRuntime {
  id: string;
  name: string;
  cloakColor: string;
  targetPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  velX: number;
  velZ: number;
  receivedAt: number;
  /** Fixed 6-slot snapshot ring buffer for 85ms jitter-proof Entity Interpolation (zero allocs!) */
  snapshots: RemotePlayerSnapshot[];
  snapHead: number;
  snapCount: number;
  targetYaw: number;
  currentYaw: number;
  playerState: PlayerState;
  hp: number;
  maxHp: number;
  level: number;
  alive: boolean;
  meleeColor: string;
  meleeType: WeaponType;
  meleeRarity: Rarity;
  meleeItemDefId?: string;
  meleeModelUrl?: string;
  bowColor: string;
  bowItemDefId?: string;
  bowModelUrl?: string;
  isAttacking: boolean;
  usingBow: boolean;
  isDodging: boolean;
  comboStep: number;
  hurtFlash: boolean;
  stealthBroken: boolean;
  inStealth?: boolean;
  isSpawnProtected: boolean;
  isDowned: boolean;
  downedRemainingSec: number;
  isRooted: boolean;
  hasWindBuff: boolean;
  torchActive: boolean;
  inForge: boolean;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  deaths: number;
  deathCause: string | null;
  optimisticHpUntil?: number;
  lastUpdated: number;
}

export interface EnemyNetTarget {
  pos: THREE.Vector3;
  vx: number;
  vz: number;
  yaw: number;
  state: EnemyState;
  receivedAt: number;
}

export interface BossNetTarget {
  pos: THREE.Vector3;
  vx: number;
  vz: number;
  yaw: number;
  receivedAt: number;
}

/**
 * High-frequency mutable runtime references updated inside useFrame
 * to avoid React re-renders and GC allocations at 60-120 FPS.
 */
export const gameRefs = {
  playerPosition: new THREE.Vector3(...PLAYER_SPAWN),
  /** Smoothed visual position decoupled from Rapier fixed-step physics */
  playerVisualPosition: new THREE.Vector3(...PLAYER_SPAWN),
  localSpawnPosition: [...PLAYER_SPAWN] as [number, number, number],
  /** One-shot warp target set by Open World Boss Teleport Portals / Save Resume */
  pendingTeleportPos: null as [number, number, number] | null,
  playerVelocity: new THREE.Vector3(),
  playerYaw: Math.PI,
  mouseWorldPos: new THREE.Vector3(0, 0, 24),
  isInvincible: false,
  isDodgingLocal: false,
  isAttackingLocal: false,
  isSprintingLocal: false,
  staminaState: createInitialStaminaState(),
  usingBowLocal: false,
  comboStepLocal: 0,
  attackCooldownUntil: 0,
  attackCooldownDurationMs: 300,
  lastHitStopAt: 0,
  isLockedInBossArena: false,
  lockedBossArenaId: null as string | null,
  localBushId: null as string | null,
  stealthBrokenUntil: 0,
  hitStopUntil: 0,
  cameraShakeIntensity: 0,
  cameraShakeUntil: 0,
  playerHurtFlashUntil: 0,
  pvpHurtCooldownUntil: 0,
  spawnProtectionUntil: 0,
  mudSpeedMult: 1,
  inMudSlow: false,
  inBossMud: false,
  isSwimmingLocal: false,
  isDrowningLocal: false,
  waterDepthLocal: 'NONE' as 'NONE' | 'SHALLOW' | 'DEEP',
  lastDrownDotAt: 0,
  lastBossMudDotAt: 0,
  rootedUntil: 0,
  windBuffUntil: 0,
  windStepUntil: 0,
  burnUntil: 0,
  lastBurnTickAt: 0,
  downedUntil: 0,
  holdingInteractKey: false,
  revivingTargetId: null as string | null,
  reviveProgress: 0,
  airdropHoldId: null as string | null,
  airdropProgress: 0,
  activeSmokeClouds: [] as SmokeCloudEntity[],

  // Day/Night cycle & Torch runtime refs (read directly in useFrame, zero allocations!)
  isNight: false,
  nightFactor: 0, // 0 = Day, 1 = Night (smoothly damped in LightingAndSky)
  dayNightRemainingSec: 180,
  torchUntil: 0,
  pvpInitialPlayerCount: 2,
  inForgeShop: false,
  inPerkChoice: false,

  // Hold-to-Aim Range & Direction Telegraph (PC mouse/key hold & Mobile drag-aim; zero React setState!)
  aimPreview: {
    active: false,
    kind: 'MELEE' as 'MELEE' | 'BOW' | 'ART' | 'SKILL',
    yaw: Math.PI,
    range: 2.5,
    arcRad: Math.PI * 0.65,
    artKind: null as WeaponArtKind | null,
    colorHex: '#facc15',
    hasManualDir: false,
    // Dynamic Character Skill (1..4) telegraph geometry params
    skillShape: 'CIRCLE' as DamageZoneShape,
    skillWidth: 1.6,
    skillAngleRad: Math.PI * 0.5,
    skillOffsetX: 0,
    skillOffsetZ: 0,
    skillProjectileCount: 1,
    skillDashDistance: 0,
  },

  // Tutorial simulation runtime refs (zero React re-renders in useFrame!)
  tutorialForceNight: false,
  tutorialCameraFocusPos: null as [number, number, number] | null,
  tutorialWorldTargetPos: null as [number, number, number] | null,
  tutorialScreenTarget: {
    visible: false,
    x: 0,
    y: 0,
    clamped: false,
  },

  // Status effects on mobs & Boss (Host-authoritative, zero React re-renders!)
  enemyRootUntil: new Map<string, number>(),
  enemyBurn: new Map<string, { until: number; lastTickAt: number; dps: number }>(),
  enemySlow: new Map<string, { until: number; mult: number }>(),
  enemyVulnerable: new Map<string, { until: number; bonusMult: number }>(),
  bossBurn: { until: 0, lastTickAt: 0, dps: 6 },
  bossSlow: new Map<string, { until: number; mult: number }>(),
  bossVulnerable: new Map<string, { until: number; bonusMult: number }>(),

  // Active character skill buffs & debuffs on local player (zero allocations!)
  playerSkillBuff: {
    untilMs: 0,
    speedMult: 1.0,
    atkMult: 1.0,
    damageReductionPct: 0,
    staminaRegenMult: 1.0,
    activeStats: [] as string[],
  },
  playerSkillSlow: {
    untilMs: 0,
    mult: 1.0,
  },
  activeSkillFields: [] as ActiveSkillFieldRuntime[],

  // PvP combat, Match Stats & Spectator runtime refs
  lastAttackerId: null as string | null,
  lastAttackedAt: 0,
  matchDamageDealt: 0,
  matchDamageTaken: 0,
  matchHealingDone: 0,
  matchDeaths: 0,
  lastDamageSource: null as string | null,
  deathCause: null as string | null,
  fogExposureSec: 0,
  isSpectating: false,
  spectatingPlayerId: null as string | null,
  spectatorCameraMode: 'ISOMETRIC' as SpectatorCameraMode,

  // Primary boss refs (kept mirrored to boss-1 for backwards compatibility) + multi-boss runtime maps
  bossPosition: new THREE.Vector3(SHRINE_CENTER[0], 0, SHRINE_CENTER[1] - 2.5),
  bossYaw: 0,
  bossTargetPos: new THREE.Vector3(SHRINE_CENTER[0], 0, SHRINE_CENTER[1] - 2.5),
  bossTargetYaw: 0,
  bossKnockback: new THREE.Vector3(),
  bossPositions: new Map<string, THREE.Vector3>(),
  bossYaws: new Map<string, number>(),
  bossTargetPositions: new Map<string, THREE.Vector3>(),
  bossTargetYaws: new Map<string, number>(),
  bossNetTargets: new Map<string, BossNetTarget>(),
  bossKnockbacks: new Map<string, THREE.Vector3>(),
  bossBurns: new Map<string, { until: number; lastTickAt: number; dps: number }>(),

  serverAuthoritativeSim: false,
  enemyPositions: new Map<string, THREE.Vector3>(),
  enemyYaws: new Map<string, number>(),
  npcPositions: new Map<
    string,
    { x: number; z: number; npcId: string; role: string; colorHex: string; nameVi: string; nameEn: string }
  >(),
  enemyStates: new Map<string, EnemyState>(),
  enemyNetTargets: new Map<string, EnemyNetTarget>(),
  enemyKnockbacks: new Map<string, THREE.Vector3>(),
  enemyAiRuntime: new Map<string, EnemyAiRuntime>(),
  optimisticEnemyHitAt: new Map<string, number>(),
  optimisticBossHitAt: new Map<string, number>(),
  lastHostAiFrameAt: 0,

  // Live telemetry for HUD FPS & Network Ping badge (zero React re-renders per frame!)
  renderedFrameCount: 0,
  networkPingMs: null as number | null,
  lastPongAt: 0,

  // Dynamic Map Asset runtime impulse & animation trigger timestamps (zero React re-renders!)
  dynamicAssetBounceImpulse: new THREE.Vector3(),
  dynamicAssetTriggerAt: new Map<string, number>(),
  dynamicAssetCooldownUntil: new Map<string, number>(),

  // Active 3D interaction effect triggered on the local Player by a Dynamic Map Asset (zero allocations!)
  playerAssetEffect: {
    preset: 'NONE' as PlayerEffectPreset,
    color: '#34d399',
    startedAt: 0,
    untilAt: 0,
    intensity: 1.0,
    bodyAnim: 'NONE' as PlayerEffectBodyAnim,
  },

  // Live interpolated active Weather modifiers (updated in WeatherSystem3D, zero React re-renders!)
  activeWeather: {
    id: 'weather_clear',
    moveSpeedMult: 1.0,
    staminaDrainMult: 1.0,
    staminaRegenMult: 1.0,
    windPushX: 0.0,
    windPushZ: 0.0,
    fogDensityMult: 1.0,
    fogTint: '#ffffff',
    fogTintStrength: 0.0,
    sunIntensityMult: 1.0,
  },
  weatherLightningFlash: 0,

  remotePlayers: new Map<string, RemotePlayerRuntime>(),

  /** Trigger local player's 4-skill character kit (slot 0..3) from HUD or Mobile controls with optional aimed yaw */
  triggerCharacterSkill: null as ((slotIndex: number, overrideYaw?: number) => void) | null,
  /** Check if a character skill slot (0..3) is currently ready to begin aiming/casting */
  isCharacterSkillReady: null as ((slotIndex: number, warnStamina?: boolean) => boolean) | null,
};

export function triggerPlayerAssetEffect(
  cfg: Partial<PlayerInteractionEffectConfig> | null | undefined,
  refreshOnly = false
): void {
  if (!cfg || !cfg.preset || cfg.preset === 'NONE') return;
  const now = performance.now();
  const durMs = Math.max(300, Math.min(12000, Number(cfg.durationSec ?? 1.2) * 1000));
  const eff = gameRefs.playerAssetEffect;
  const sameActive = eff.preset === cfg.preset && now < eff.untilAt;
  if (!refreshOnly || !sameActive) {
    eff.startedAt = now;
  }
  eff.preset = cfg.preset;
  eff.color = typeof cfg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(cfg.color) ? cfg.color : '#34d399';
  eff.untilAt = Math.max(sameActive ? eff.untilAt : 0, now + durMs);
  eff.intensity = Math.max(0.2, Math.min(2.5, Number(cfg.intensity ?? 1.0)));
  eff.bodyAnim = cfg.bodyAnim || 'NONE';
}

export function triggerHitStop(durationMs = 24): void {
  const now = performance.now();
  // Throttle hit-stop (min 360ms cooldown & max 26ms pause) so rapid melee combos NEVER feel like FPS drop!
  if (now - gameRefs.lastHitStopAt < 360) return;
  gameRefs.lastHitStopAt = now;
  const clamped = Math.min(26, Math.max(12, durationMs));
  gameRefs.hitStopUntil = Math.max(gameRefs.hitStopUntil, now + clamped);
}

export function triggerCameraShake(intensity: number, durationMs: number): void {
  const now = performance.now();
  gameRefs.cameraShakeIntensity = Math.max(gameRefs.cameraShakeIntensity, intensity);
  gameRefs.cameraShakeUntil = Math.max(gameRefs.cameraShakeUntil, now + durationMs);
}

export interface TargetQueryOptions {
  enforceArenaIsolation?: boolean;
  observerInBossArena?: boolean;
  /** Optional specific Boss Arena center (when checking isolation for one of multiple Boss Arenas) */
  arenaCenter?: [number, number];
  arenaWallRadius?: number;
  respectBushStealth?: boolean;
  ignoreShoppingPlayers?: boolean;
}

export function getNearestLivingPlayer(
  originX: number,
  originZ: number,
  localDead: boolean,
  options: TargetQueryOptions = {}
): { x: number; z: number; dist: number; playerId: string | null } {
  const {
    enforceArenaIsolation = false,
    observerInBossArena = false,
    arenaCenter,
    arenaWallRadius = 14.8,
    respectBushStealth = false,
    ignoreShoppingPlayers = true,
  } = options;

  let bestX = originX;
  let bestZ = originZ;
  let bestDist = Infinity;
  let bestId: string | null = null;

  const consider = (
    px: number,
    pz: number,
    id: string,
    stealthBroken: boolean,
    explicitStealth = false
  ) => {
    if (enforceArenaIsolation) {
      if (arenaCenter) {
        const dxA = px - arenaCenter[0];
        const dzA = pz - arenaCenter[1];
        const inSpecificArena = dxA * dxA + dzA * dzA <= arenaWallRadius * arenaWallRadius;
        if (inSpecificArena !== observerInBossArena) return;
      } else {
        const playerInArena = isPointInBossArena(px, pz);
        if (playerInArena !== observerInBossArena) return;
      }
    }
    if (respectBushStealth) {
      // AI monsters & Bosses ALWAYS lose sight of any player hidden inside a bush or smoke cloud
      // (unless stealth was explicitly broken by attacking), even if the mob drifted into the bush edge!
      if (!stealthBroken && (explicitStealth || getStealthCoverIdAt(px, pz, PLAYER_BODY_RADIUS) !== null)) {
        return;
      }
      if (!canObserverSeeTarget(originX, originZ, px, pz, stealthBroken)) {
        return;
      }
    }
    const d = Math.hypot(px - originX, pz - originZ);
    if (d < bestDist) {
      bestDist = d;
      bestX = px;
      bestZ = pz;
      bestId = id;
    }
  };

  if (
    !localDead &&
    gameRefs.downedUntil <= 0 &&
    !(ignoreShoppingPlayers && (gameRefs.inForgeShop || gameRefs.inPerkChoice))
  ) {
    const localBroken = performance.now() < gameRefs.stealthBrokenUntil;
    const localHidden = Boolean(gameRefs.localBushId) && !localBroken;
    consider(gameRefs.playerPosition.x, gameRefs.playerPosition.z, 'LOCAL', localBroken, localHidden);
  }

  for (const rp of gameRefs.remotePlayers.values()) {
    if (
      !rp.alive ||
      rp.hp <= 0 ||
      rp.playerState === 'DEAD' ||
      rp.isDowned ||
      rp.playerState === 'DOWNED' ||
      (ignoreShoppingPlayers && rp.inForge)
    ) {
      continue;
    }
    // Always use latest live network position (targetPos) so Host AI never uses stale/throttled visual currentPos!
    consider(rp.targetPos.x, rp.targetPos.z, rp.id, rp.stealthBroken, Boolean(rp.inStealth));
  }

  return { x: bestX, z: bestZ, dist: bestDist, playerId: bestId };
}
