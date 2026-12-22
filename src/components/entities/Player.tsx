import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { clientCollisionWorld } from '../../utils/clientCollisionWorld';
import { useGameStore } from '../../store/useGameStore';
import { resolveItemDefForWeapon, useItemAssetStore } from '../../store/useItemAssetStore';
import { evaluateLiveWorldSurface, sampleLiveBiomeAt } from '../../data/worldRegionsStore';
import { gameRefs } from '../../store/gameRefs';
import { mobileInput } from '../../store/mobileInput';
import { multiplayerClient } from '../../net/multiplayerClient';
import {
  canObserverSeeTarget,
  getActiveForgeAltars,
  getBossArenaAtPoint,
  getStealthCoverIdAt,
  getZoneForPosition,
  isPointBlockedBySolidObstacle,
  isPointInNaturalMud,
  isPointInSpecificBossArena,
  PLAYER_BODY_RADIUS,
  PLAYER_SPAWN,
  SHRINE_RADIUS,
  SHRINE_WALL_RADIUS,
  START_CHEST_POS,
} from '../../data/worldLayout';
import {
  getActivePlayerWeaponArt,
  getScaledDodgeCooldownMs,
  getScaledWeaponArtCooldownMs,
  TORCH_FADE_MS,
} from '../../data/perks';
import { getLiveGameConfig } from '../../data/gameConfig';
import { buildOpenWorldPortals } from '../../data/portals';
import {
  findDynamicStealthCoverAt,
  findNearbyDynamicShopForge,
  isNearDynamicPortal,
  isNearDynamicShopForge,
  sampleDynamicSlowZoneAt,
} from '../../data/dynamicMapAssets';
import { stepStaminaState, tryConsumeInstantStamina } from '../../../shared/staminaEngine.mjs';
import { matchesKeybind } from '../../../shared/keybindsConfig.mjs';
import { testTargetInDamageZone } from '../../../shared/characterSkillEngine.mjs';
import {
  canCharacterUseWeapon,
  resolveFieldVfxStyle,
  resolveSkillVfxPreset,
  resolveSkinModelUrlForGender,
} from '../../../shared/characterTypes.mjs';
import { getWeaponCombatStyle } from '../../../shared/itemAssetTypes.mjs';
import {
  getActiveCharacterDef,
  getActiveGender,
  getActiveSkinDef,
  useCharacterStore,
} from '../../store/useCharacterStore';
import { useNpcStore } from '../../store/useNpcStore';
import { emitGameplayEvent } from '../../systems/gameplayEventBus';
import { CharacterSkillVfx3D } from '../shared/CharacterSkillVfx3D';
import { soundEngine } from '../../utils/audio';
import { slerpYaw } from '../../utils/animationMixer';
import { detectTouchDevice } from '../../utils/mobile';
import { WardenAnimInput, WardenModel } from './WardenModel';

const KEYS = {
  up: false,
  down: false,
  left: false,
  right: false,
  shift: false,
};

// Pre-allocated module-level vectors (zero per-frame GC allocations)
const _dodgeDir = new THREE.Vector3(0, 0, -1);
const _staminaStepInput = {
  wantsSprint: false,
  isMoving: false,
  isSwimming: false,
  waterDepth: 'NONE' as 'NONE' | 'SHALLOW' | 'DEEP',
  isStunned: false,
  isDead: false,
  isDowned: false,
  isDodging: false,
  isAttacking: false,
};
const _smoothedVel = new THREE.Vector2(0, 0);
const _resolvedPos2D = { x: 0, z: 0 };
const IS_MOBILE_TOUCH = detectTouchDevice();

export function Player() {
  const posRef = useRef({ x: PLAYER_SPAWN[0], y: PLAYER_SPAWN[1], z: PLAYER_SPAWN[2] });
  const skillDashRef = useRef<{
    active: boolean;
    startX: number;
    startZ: number;
    endX: number;
    endZ: number;
    startedAt: number;
    durationMs: number;
  }>({ active: false, startX: 0, startZ: 0, endX: 0, endZ: 0, startedAt: 0, durationMs: 160 });
  const skillBuffRef = useRef<{ untilMs: number; speedMult: number; atkMult: number }>({
    untilMs: 0,
    speedMult: 1,
    atkMult: 1,
  });
  const lastIsSwimmingRef = useRef(false);
  const lastIsDrowningRef = useRef(false);
  const lastWaterDepthRef = useRef<'NONE' | 'SHALLOW' | 'DEEP'>('NONE');
  const visualGroupRef = useRef<THREE.Group>(null);

  // Zero-re-render DOM refs for local player's overhead Level, HP & Stamina bar
  const overheadWrapRef = useRef<HTMLDivElement>(null);
  const overheadLvRef = useRef<HTMLSpanElement>(null);
  const overheadHpTrackRef = useRef<HTMLDivElement>(null);
  const overheadHpBarRef = useRef<HTMLDivElement>(null);
  const overheadHpTextRef = useRef<HTMLSpanElement>(null);
  const overheadLowHpWarnRef = useRef<HTMLDivElement>(null);
  const overheadStaminaTrackRef = useRef<HTMLDivElement>(null);
  const overheadStaminaBarRef = useRef<HTMLDivElement>(null);
  const lastOverheadVisibleRef = useRef<boolean | null>(null);
  const lastOverheadLvRef = useRef(-1);
  const lastOverheadHpPctRef = useRef(-1);
  const lastOverheadHpTextRef = useRef('');
  const lastOverheadHpToneRef = useRef('');
  const lastOverheadLowHpRef = useRef<boolean | null>(null);
  const lastOverheadStaminaPctRef = useRef(-1);
  const lastOverheadStaminaExhaustedRef = useRef<boolean | null>(null);

  const equippedMelee = useGameStore((s) => s.player.equippedMelee);
  const equippedBow = useGameStore((s) => s.player.equippedBow);
  const cloakColor = useGameStore((s) => s.cloakColor);
  const resetCounter = useGameStore((s) => s.resetCounter);
  const itemCatalogVersion = useItemAssetStore((s) => s.version);

  const meleeDef = useMemo(
    () => resolveItemDefForWeapon(equippedMelee),
    [equippedMelee, itemCatalogVersion]
  );
  const bowDef = useMemo(
    () => resolveItemDefForWeapon(equippedBow),
    [equippedBow, itemCatalogVersion]
  );
  const meleeModelUrl = equippedMelee.isUnarmed
    ? null
    : equippedMelee.modelUrl || meleeDef?.modelUrl || meleeDef?.defaultModelPath || null;
  const bowModelUrl = equippedBow.isUnarmed
    ? null
    : equippedBow.modelUrl || bowDef?.modelUrl || bowDef?.defaultModelPath || null;

  // Mutable animation input fed to WardenModel's articulated procedural joint animator
  const animInputRef = useRef<WardenAnimInput>({
    state: 'IDLE',
    speedRatio: 0,
    attackProgress: 0,
    comboStep: 1,
    usingBow: false,
    dodgeProgress: 0,
    hurtFlash: false,
    isStealthed: false,
    isSwimming: false,
  });

  const surfaceOffsetYRef = useRef(0);

  // Local high-frequency combat timers (all refs — zero React setState inside useFrame)
  const attackActiveRef = useRef(false);
  const attackStartRef = useRef(0);
  const attackDurationRef = useRef(0.32);
  const attackStepRef = useRef(1);
  const attackHitAppliedRef = useRef(false);
  const attackYawRef = useRef(Math.PI);
  const comboResetAtRef = useRef(0);
  const targetYawRef = useRef(Math.PI);

  const bowVisualUntilRef = useRef(0);
  const bowAimStartRef = useRef(0);
  const bowReleaseAtRef = useRef(0);
  const bowCooldownUntilRef = useRef(0);
  const castLockUntilRef = useRef(0);
  const skillMoveRotLockUntilRef = useRef(0);
  const dodgeStartRef = useRef(0);
  const dodgeUntilRef = useRef(0);
  const lastCleanupRef = useRef(0);
  const lastBasicStamWarnRef = useRef(0);
  const lastRegionIdRef = useRef<string>('');
  const appliedResetCounterRef = useRef(resetCounter);
  const pcAimKindRef = useRef<'MELEE' | 'BOW' | 'ART' | 'SKILL' | null>(null);
  const pcAimSourceRef = useRef<
    'LMB' | 'RMB' | 'KEY_E' | 'KEY_R' | 'KEY_SKILL_0' | 'KEY_SKILL_1' | 'KEY_SKILL_2' | 'KEY_SKILL_3' | null
  >(null);
  const pcAimSkillSlotRef = useRef<number>(0);

  // Reset physics position, decoupled visual position & all combat timers on Retry / Co-op Respawn / PvP Launch
  useEffect(() => {
    appliedResetCounterRef.current = resetCounter;
    const spawn = gameRefs.localSpawnPosition;
    posRef.current.x = spawn[0];
    posRef.current.y = spawn[1];
    posRef.current.z = spawn[2];
    if (visualGroupRef.current) {
      visualGroupRef.current.visible = true;
      visualGroupRef.current.position.set(spawn[0], spawn[1] - 0.86, spawn[2]);
    }
    gameRefs.playerPosition.set(spawn[0], spawn[1], spawn[2]);
    gameRefs.playerVisualPosition.set(spawn[0], spawn[1], spawn[2]);
    gameRefs.playerVelocity.set(0, 0, 0);
    _smoothedVel.set(0, 0);
    targetYawRef.current = Math.atan2(-spawn[0], -spawn[2]);
    gameRefs.playerYaw = targetYawRef.current;
    attackActiveRef.current = false;
    attackHitAppliedRef.current = false;
    comboResetAtRef.current = 0;
    attackStepRef.current = 1;
    bowVisualUntilRef.current = 0;
    bowAimStartRef.current = 0;
    bowReleaseAtRef.current = 0;
    bowCooldownUntilRef.current = 0;
    dodgeStartRef.current = 0;
    dodgeUntilRef.current = 0;
    gameRefs.isInvincible = false;
    gameRefs.isDodgingLocal = false;
    gameRefs.comboStepLocal = 0;
    gameRefs.attackCooldownUntil = 0;
    gameRefs.isAttackingLocal = false;
    gameRefs.usingBowLocal = false;
    gameRefs.isLockedInBossArena = false;
    gameRefs.lockedBossArenaId = null;
    gameRefs.localBushId = null;
    gameRefs.mudSpeedMult = 1;
    gameRefs.inMudSlow = false;
    gameRefs.inBossMud = false;
    gameRefs.isSwimmingLocal = false;
    gameRefs.isDrowningLocal = false;
    gameRefs.waterDepthLocal = 'NONE';
    gameRefs.lastDrownDotAt = 0;
    lastIsSwimmingRef.current = false;
    lastIsDrowningRef.current = false;
    lastWaterDepthRef.current = 'NONE';
    surfaceOffsetYRef.current = 0;
    useGameStore.getState().setSwimmingState(false, false, 'NONE');
    gameRefs.lastBossMudDotAt = 0;
  }, [resetCounter]);

  /**
   * Smart Auto-Aim for mobile touch controls: locks onto the nearest visible living enemy,
   * Boss, or rival PvP player within `maxRange`, falling back to current facing direction.
   */
  const resolveTouchAimDir = (maxRange: number): { dirX: number; dirZ: number; yaw: number } => {
    const store = useGameStore.getState();
    const p = gameRefs.playerPosition;
    const getDomain = (x: number, z: number): string | null => {
      const a = getBossArenaAtPoint(x, z);
      if (!a) return null;
      const b = store.bosses.find((entry) => entry.id === a.arenaId);
      return b && b.active && !b.defeated ? a.arenaId : null;
    };
    const localDomain = getDomain(p.x, p.z);

    let bestDist = maxRange;
    let bestDx = Math.sin(targetYawRef.current);
    let bestDz = Math.cos(targetYawRef.current);

    // 1. Rival PvP players (highest priority in PvP)
    if (store.mode === 'PVP') {
      for (const rp of gameRefs.remotePlayers.values()) {
        if (!rp.alive || rp.hp <= 0 || rp.playerState === 'DEAD') continue;
        if (getDomain(rp.currentPos.x, rp.currentPos.z) !== localDomain) {
          continue;
        }
        if (!canObserverSeeTarget(p.x, p.z, rp.currentPos.x, rp.currentPos.z, rp.stealthBroken)) {
          continue;
        }
        const dx = rp.currentPos.x - p.x;
        const dz = rp.currentPos.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.01 && d < bestDist) {
          bestDist = d;
          bestDx = dx / d;
          bestDz = dz / d;
        }
      }
    }

    // 2. Any active Boss in the same arena
    for (const b of store.bosses) {
      if (!b.active || b.defeated || localDomain !== b.id) continue;
      const bp = gameRefs.bossPositions.get(b.id);
      const bx = bp ? bp.x : b.position[0];
      const bz = bp ? bp.z : b.position[2];
      const dx = bx - p.x;
      const dz = bz - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.01 && d < bestDist) {
        bestDist = d;
        bestDx = dx / d;
        bestDz = dz / d;
      }
    }

    // 3. Living visible mobs
    for (const enemy of store.enemies) {
      if (enemy.state === 'DEAD') continue;
      const ePos = gameRefs.enemyPositions.get(enemy.id);
      if (!ePos) continue;
      if (getDomain(ePos.x, ePos.z) !== localDomain) continue;
      if (!canObserverSeeTarget(p.x, p.z, ePos.x, ePos.z)) continue;
      const dx = ePos.x - p.x;
      const dz = ePos.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.01 && d < bestDist) {
        bestDist = d;
        bestDx = dx / d;
        bestDz = dz / d;
      }
    }

    return { dirX: bestDx, dirZ: bestDz, yaw: Math.atan2(bestDx, bestDz) };
  };

  const performMeleeAttack = (useTouchAutoAim = false, overrideYaw?: number) => {
    if (gameRefs.isSwimmingLocal) return;
    const store = useGameStore.getState();
    if (
      !store.started ||
      store.gameOver ||
      store.isSpectating ||
      store.pvpMatchEnded ||
      store.inventoryOpen ||
      store.forgeOpen ||
      Boolean(useNpcStore.getState().activeModal) ||
      store.portalModalOpen ||
      store.pauseOpen ||
      store.playerState === 'DOWNED'
    ) {
      return;
    }

    const now = performance.now();
    if (
      now < dodgeUntilRef.current ||
      now < castLockUntilRef.current ||
      now < gameRefs.attackCooldownUntil
    ) {
      return;
    }

    const weapon = store.player.equippedMelee;
    const activeChar = getActiveCharacterDef();
    if (activeChar && !weapon.isUnarmed && !canCharacterUseWeapon(activeChar, weapon.type, 'PRIMARY')) {
      store.reconcileWeaponsForCharacter(activeChar);
      return;
    }

    // Dynamic per-character basic attack stamina/mana cost
    const basicStamCost = activeChar?.baseStats?.basicAttackUsesStamina
      ? Math.max(0, Number(activeChar.baseStats.basicAttackStaminaCost) || 0)
      : 0;
    if (basicStamCost > 0) {
      const stamCfg = getLiveGameConfig().stamina;
      const stamRes = tryConsumeInstantStamina(gameRefs.staminaState, basicStamCost, stamCfg, now);
      if (!stamRes.ok) {
        if (now - lastBasicStamWarnRef.current > 700) {
          lastBasicStamWarnRef.current = now;
          store.showEventBanner(
            store.language === 'en'
              ? stamRes.reason === 'EXHAUSTED'
                ? '⚡ Exhausted! Recover Stamina/Mana before attacking.'
                : `⚡ Not enough Stamina/Mana (need ${basicStamCost})!`
              : stamRes.reason === 'EXHAUSTED'
                ? '⚡ Đang kiệt sức! Chờ hồi Thể Lực/Mana trước khi đánh.'
                : `⚡ Không đủ Thể Lực/Mana để đánh thường (cần ${basicStamCost})!`,
            1400
          );
        }
        return;
      }
      store.syncStaminaHud(
        gameRefs.staminaState.current,
        gameRefs.staminaState.max,
        gameRefs.staminaState.isExhausted
      );
    }
    const speedMult = weapon.attackSpeedMultiplier;
    const combatStyle = getWeaponCombatStyle(weapon.type);
    const activeSkin = getActiveSkinDef();
    const skinWeaponTint = activeSkin?.skinVfx?.weaponGlowHex || weapon.colorHex;

    const p = gameRefs.playerPosition;
    const aimYaw =
      typeof overrideYaw === 'number'
        ? overrideYaw
        : useTouchAutoAim
          ? resolveTouchAimDir(weapon.range + 6.5).yaw
          : Math.atan2(gameRefs.mouseWorldPos.x - p.x, gameRefs.mouseWorldPos.z - p.z);
    attackYawRef.current = aimYaw;
    targetYawRef.current = aimYaw;
    gameRefs.playerYaw = aimYaw;

    // Ranged Primary Weapons (Ranger's Bow, Mage's Staff, Throwing) fire projectiles on LMB!
    if (combatStyle === 'RANGED_ARROW' || combatStyle === 'RANGED_MAGIC' || combatStyle === 'RANGED_THROWN') {
      if (combatStyle === 'RANGED_ARROW' && weapon.type === 'BOW') {
        if (!store.consumeArrow()) return;
      }
      const dirX = Math.sin(aimYaw);
      const dirZ = Math.cos(aimYaw);
      const projSpeed =
        combatStyle === 'RANGED_ARROW'
          ? (store.player.perks.includes('BOW_MASTER') ? 24 * 1.15 : 24)
          : combatStyle === 'RANGED_MAGIC'
            ? 20
            : 22;
      const { damage, isCrit } = store.calculatePlayerDamage(weapon, 1.0, 0);
      store.breakLocalStealth();
      const cdMs = Math.round(390 / Math.max(0.5, speedMult));
      gameRefs.attackCooldownUntil = now + cdMs;
      gameRefs.attackCooldownDurationMs = cdMs;
      castLockUntilRef.current = now + Math.min(200, Math.round(cdMs * 0.55));
      if (combatStyle === 'RANGED_ARROW') {
        bowVisualUntilRef.current = now + 340;
        bowReleaseAtRef.current = now;
        soundEngine.playBowRelease();
      } else {
        attackDurationRef.current = 0.28 / Math.max(0.5, speedMult);
        attackStartRef.current = now;
        attackActiveRef.current = true;
        attackHitAppliedRef.current = true; // Damage handled by projectile
        soundEngine.playSwordSwing(1);
      }
      const projKind =
        combatStyle === 'RANGED_MAGIC'
          ? ('ARCANE_BOLT' as const)
          : combatStyle === 'RANGED_THROWN'
            ? ('SHURIKEN' as const)
            : ('ARROW' as const);
      const payload = {
        owner: 'PLAYER' as const,
        kind: projKind,
        position: [p.x + dirX * 0.85, 1.0, p.z + dirZ * 0.85] as [number, number, number],
        velocity: [dirX * projSpeed, 0, dirZ * projSpeed] as [number, number, number],
        damage,
        isCrit,
        radius: combatStyle === 'RANGED_MAGIC' ? 0.52 : 0.42,
        color: skinWeaponTint,
        maxLifeMs: (Math.max(8, weapon.range) / projSpeed) * 1000,
      };
      store.spawnProjectile(payload);
      if (store.mode === 'COOP' || store.mode === 'PVP') {
        multiplayerClient.sendGameEvent('PROJECTILE_SPAWN', payload, 'OTHERS');
      }
      return;
    }

    const nextStep = now <= comboResetAtRef.current ? (attackStepRef.current % 3) + 1 : 1;
    attackStepRef.current = nextStep;
    comboResetAtRef.current = now + 1100;

    const swingDuration = (nextStep === 3 ? 0.38 : 0.3) / speedMult;
    attackDurationRef.current = swingDuration;
    attackStartRef.current = now;
    attackActiveRef.current = true;
    attackHitAppliedRef.current = false;

    const meleeCdMs = Math.round(swingDuration * 1000 * 0.92);
    castLockUntilRef.current = now + Math.round(swingDuration * 1000 * 0.72);
    // Keep high-frequency melee cooldown & combo in mutable gameRefs -> ZERO React/HUD re-renders on sword spam!
    gameRefs.comboStepLocal = nextStep;
    gameRefs.attackCooldownUntil = now + meleeCdMs;
    gameRefs.attackCooldownDurationMs = meleeCdMs;

    soundEngine.playSwordSwing(nextStep);
    const slashPayload = {
      position: [p.x, 0.95, p.z] as [number, number, number],
      yaw: aimYaw,
      range: weapon.range,
      color: skinWeaponTint,
      comboStep: nextStep,
    };
    store.addSlashVfx(slashPayload);
    if (store.mode === 'COOP' || store.mode === 'PVP') {
      multiplayerClient.sendGameEvent('PLAYER_SLASH', slashPayload, 'OTHERS');
    }
  };

  const performBowAttack = (useTouchAutoAim = false, overrideYaw?: number) => {
    if (gameRefs.isSwimmingLocal) return;
    const store = useGameStore.getState();
    if (
      !store.started ||
      store.gameOver ||
      store.isSpectating ||
      store.pvpMatchEnded ||
      store.inventoryOpen ||
      store.forgeOpen ||
      Boolean(useNpcStore.getState().activeModal) ||
      store.portalModalOpen ||
      store.pauseOpen ||
      store.playerState === 'DOWNED'
    ) {
      return;
    }

    const now = performance.now();
    if (
      now < dodgeUntilRef.current ||
      now < castLockUntilRef.current ||
      now < bowCooldownUntilRef.current ||
      now < store.bowCooldownUntil
    ) {
      return;
    }
    const bow = store.player.equippedBow;
    if (bow.isUnarmed) {
      store.showEventBanner(
        store.language === 'en' ? '⚔️ No Secondary Weapon equipped!' : '⚔️ Chưa trang bị Vũ Khí Phụ!',
        1600
      );
      return;
    }
    const activeChar = getActiveCharacterDef();
    if (activeChar && !canCharacterUseWeapon(activeChar, bow.type, 'SECONDARY')) {
      store.reconcileWeaponsForCharacter(activeChar);
      store.showEventBanner(
        store.language === 'en'
          ? `🚫 ${activeChar.name.en} cannot use this secondary weapon!`
          : `🚫 ${activeChar.name.vi} không thể sử dụng vũ khí phụ này!`,
        2000
      );
      return;
    }
    const secStyle = getWeaponCombatStyle(bow.type);
    // Dynamic per-character secondary attack stamina/mana cost
    const secStamCost = activeChar?.baseStats?.secondaryAttackUsesStamina
      ? Math.max(0, Number(activeChar.baseStats.secondaryAttackStaminaCost) || 0)
      : 0;
    if (secStamCost > 0) {
      const stamCfg = getLiveGameConfig().stamina;
      const stamRes = tryConsumeInstantStamina(gameRefs.staminaState, secStamCost, stamCfg, now);
      if (!stamRes.ok) {
        if (now - lastBasicStamWarnRef.current > 700) {
          lastBasicStamWarnRef.current = now;
          store.showEventBanner(
            store.language === 'en'
              ? stamRes.reason === 'EXHAUSTED'
                ? '⚡ Exhausted! Recover Stamina/Mana first.'
                : `⚡ Not enough Stamina/Mana (need ${secStamCost})!`
              : stamRes.reason === 'EXHAUSTED'
                ? '⚡ Đang kiệt sức! Chờ hồi Thể Lực/Mana.'
                : `⚡ Không đủ Thể Lực/Mana cho đòn đánh phụ (cần ${secStamCost})!`,
            1400
          );
        }
        return;
      }
      store.syncStaminaHud(
        gameRefs.staminaState.current,
        gameRefs.staminaState.max,
        gameRefs.staminaState.isExhausted
      );
    }
    if (secStyle === 'RANGED_ARROW' && bow.type === 'BOW') {
      if (!store.consumeArrow()) return;
    }
    const activeSkin = getActiveSkinDef();
    const secTint = activeSkin?.skinVfx?.weaponGlowHex || bow.colorHex;
    const p = gameRefs.playerPosition;
    let dirX: number;
    let dirZ: number;
    let aimYaw: number;

    if (typeof overrideYaw === 'number') {
      aimYaw = overrideYaw;
      dirX = Math.sin(aimYaw);
      dirZ = Math.cos(aimYaw);
    } else if (useTouchAutoAim) {
      const auto = resolveTouchAimDir(Math.min(18, Math.max(4, bow.range)));
      dirX = auto.dirX;
      dirZ = auto.dirZ;
      aimYaw = auto.yaw;
    } else {
      const m = gameRefs.mouseWorldPos;
      const dx = m.x - p.x;
      const dz = m.z - p.z;
      const len = Math.hypot(dx, dz) || 1;
      dirX = dx / len;
      dirZ = dz / len;
      aimYaw = Math.atan2(dirX, dirZ);
    }

    targetYawRef.current = aimYaw;
    gameRefs.playerYaw = aimYaw;
    store.breakLocalStealth();

    // Shield Bash (SHIELD on RMB) or Off-hand Melee (SWORD/DAGGER on RMB)
    if (secStyle === 'SHIELD_BASH' || secStyle === 'MELEE') {
      const secCdMs = Math.round((secStyle === 'SHIELD_BASH' ? 680 : 340) / Math.max(0.5, bow.attackSpeedMultiplier));
      bowCooldownUntilRef.current = now + secCdMs;
      castLockUntilRef.current = now + 220;
      store.setBowCooldown(now + secCdMs, secCdMs);
      soundEngine.playSwordSwing(secStyle === 'SHIELD_BASH' ? 3 : 2);
      const bashRange = Math.max(2.3, bow.range + 0.55);
      const mult = secStyle === 'SHIELD_BASH' ? 1.15 : 0.95;
      const kbPower = secStyle === 'SHIELD_BASH' ? 2.6 : 1.0;

      if (secStyle === 'SHIELD_BASH') {
        const ringPayload = {
          position: [p.x + dirX * 1.1, 0.2, p.z + dirZ * 1.1] as [number, number, number],
          maxRadius: bashRange,
          color: secTint,
          durationMs: 360,
        };
        store.addRingVfx(ringPayload);
        if (store.mode === 'COOP' || store.mode === 'PVP') {
          multiplayerClient.sendGameEvent('RING_VFX', ringPayload, 'OTHERS');
        }
      } else {
        const slashPayload = {
          position: [p.x, 0.92, p.z] as [number, number, number],
          yaw: aimYaw,
          range: bashRange,
          color: secTint,
          comboStep: 2,
        };
        store.addSlashVfx(slashPayload);
        if (store.mode === 'COOP' || store.mode === 'PVP') {
          multiplayerClient.sendGameEvent('PLAYER_SLASH', slashPayload, 'OTHERS');
        }
      }

      const getDomain = (x: number, z: number): string | null => {
        const a = getBossArenaAtPoint(x, z);
        if (!a) return null;
        const b = store.bosses.find((entry) => entry.id === a.arenaId);
        return b && b.active && !b.defeated ? a.arenaId : null;
      };
      const localDomain = getDomain(p.x, p.z);
      for (const enemy of store.enemies) {
        if (enemy.state === 'DEAD') continue;
        const ep = gameRefs.enemyPositions.get(enemy.id);
        if (!ep || getDomain(ep.x, ep.z) !== localDomain) continue;
        const dx = ep.x - p.x;
        const dz = ep.z - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= bashRange) {
          const dot = (dx * dirX + dz * dirZ) / (dist || 1);
          if (dot >= 0.15 || dist <= 1.2) {
            store.damageEnemy(enemy.id, bow, mult, [dirX * kbPower, dirZ * kbPower]);
          }
        }
      }
      for (const b of store.bosses) {
        if (!b.active || b.defeated || localDomain !== b.id) continue;
        const bp = gameRefs.bossPositions.get(b.id);
        const bx = bp ? bp.x : b.position[0];
        const bz = bp ? bp.z : b.position[2];
        if (Math.hypot(bx - p.x, bz - p.z) <= bashRange + 1.0) {
          store.damageBoss(bow, mult, [dirX * kbPower, dirZ * kbPower], b.id);
        }
      }
      if (store.mode === 'PVP') {
        for (const rp of gameRefs.remotePlayers.values()) {
          if (!rp.alive || rp.hp <= 0 || rp.playerState === 'DEAD') continue;
          const dx = rp.currentPos.x - p.x;
          const dz = rp.currentPos.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= bashRange && ((dx * dirX + dz * dirZ) / (dist || 1) >= 0.15 || dist <= 1.2)) {
            store.damageRemotePlayer(rp.id, bow, mult, [dirX * kbPower, dirZ * kbPower]);
          }
        }
      }
      return;
    }

    const arrowSpeed =
      secStyle === 'RANGED_ARROW'
        ? (store.player.perks.includes('BOW_MASTER') ? 24 * 1.15 : 24)
        : secStyle === 'RANGED_MAGIC'
          ? 20
          : 23;
    const { damage, isCrit } = store.calculatePlayerDamage(bow, 1.0, 0);

    const bowCdMs = Math.round(420 / Math.max(0.5, bow.attackSpeedMultiplier));
    bowCooldownUntilRef.current = now + bowCdMs;
    bowVisualUntilRef.current = now + 360;
    bowReleaseAtRef.current = now;
    bowAimStartRef.current = 0;
    castLockUntilRef.current = now + 200;
    store.setBowCooldown(now + bowCdMs, bowCdMs);
    store.setPlayerState('ATTACK_BOW');
    soundEngine.playBowRelease();

    const projKind =
      secStyle === 'RANGED_MAGIC'
        ? ('ARCANE_BOLT' as const)
        : secStyle === 'RANGED_THROWN'
          ? ('SHURIKEN' as const)
          : ('ARROW' as const);

    const arrowPayload = {
      owner: 'PLAYER' as const,
      kind: projKind,
      position: [p.x + dirX * 0.85, 1.02, p.z + dirZ * 0.85] as [number, number, number],
      velocity: [dirX * arrowSpeed, 0, dirZ * arrowSpeed] as [number, number, number],
      damage,
      isCrit,
      radius: secStyle === 'RANGED_MAGIC' ? 0.54 : 0.42,
      color: secTint,
      maxLifeMs: (Math.max(8, bow.range) / arrowSpeed) * 1000,
    };
    store.spawnProjectile(arrowPayload);
    if (store.mode === 'COOP' || store.mode === 'PVP') {
      multiplayerClient.sendGameEvent(
        'SPAWN_PROJECTILE',
        { projectile: { ...arrowPayload, cosmeticOnly: true } },
        'OTHERS'
      );
    }
  };

  const performWeaponArt = (useTouchAutoAim = false, overrideYaw?: number) => {
    if (gameRefs.isSwimmingLocal) return;
    const store = useGameStore.getState();
    if (
      !store.started ||
      store.gameOver ||
      store.isSpectating ||
      store.pvpMatchEnded ||
      store.inventoryOpen ||
      store.forgeOpen ||
      Boolean(useNpcStore.getState().activeModal) ||
      store.portalModalOpen ||
      store.pauseOpen ||
      store.playerState === 'DOWNED'
    ) {
      return;
    }

    const now = performance.now();
    if (
      now < store.weaponArtCooldownUntil ||
      now < castLockUntilRef.current ||
      now < dodgeUntilRef.current
    ) {
      return;
    }
    castLockUntilRef.current = now + 280;

    const resolved = getActivePlayerWeaponArt(store.player.equippedMelee, store.player.equippedBow);
    if (!resolved) return;

    const { art, weapon } = resolved;
    const stamCfg = getLiveGameConfig().stamina;
    const skillStamCost = weapon.staminaCostSkill ?? stamCfg.skillCostDefault;
    const stamRes = tryConsumeInstantStamina(gameRefs.staminaState, skillStamCost, stamCfg, now);
    if (!stamRes.ok) {
      store.showEventBanner(
        store.language === 'en'
          ? stamRes.reason === 'EXHAUSTED' ? '⚡ Exhausted! Recover Stamina first.' : `⚡ Not enough Stamina (${skillStamCost})!`
          : stamRes.reason === 'EXHAUSTED' ? '⚡ Đang kiệt sức! Chờ hồi Thể Lực hoặc dùng Bình Thể Lực [C].' : `⚡ Không đủ Thể Lực (cần ${skillStamCost})!`,
        1600
      );
      return;
    }
    store.syncStaminaHud(gameRefs.staminaState.current, gameRefs.staminaState.max, gameRefs.staminaState.isExhausted);
    const activePlayerCount =
      store.mode === 'PVP'
        ? Math.max(
          1,
          store.roomPlayers.filter((rp) => rp.alive !== false).length ||
          store.roomPlayers.length ||
          1
        )
        : store.mode === 'COOP'
          ? Math.max(1, store.roomPlayers.length || 1)
          : 1;
    const scaledArtCdMs = getScaledWeaponArtCooldownMs(
      art.cooldownMs,
      store.mode,
      activePlayerCount
    );
    const p = gameRefs.playerPosition;
    const aimYaw =
      typeof overrideYaw === 'number'
        ? overrideYaw
        : useTouchAutoAim
          ? resolveTouchAimDir(art.kind === 'STARLIGHT_VOLLEY' ? 18 : 12).yaw
          : Math.atan2(gameRefs.mouseWorldPos.x - p.x, gameRefs.mouseWorldPos.z - p.z);
    const dirX = Math.sin(aimYaw);
    const dirZ = Math.cos(aimYaw);
    targetYawRef.current = aimYaw;
    gameRefs.playerYaw = aimYaw;
    const artLockMs =
      art.kind === 'DASH_SLASH' ? 280 : art.kind === 'SOLAR_WHIRLWIND' ? 420 : 360;
    castLockUntilRef.current = now + artLockMs;
    skillMoveRotLockUntilRef.current = now + artLockMs;

    const isMultiplayer = store.mode === 'COOP' || store.mode === 'PVP';
    const getDomain = (x: number, z: number): string | null => {
      const a = getBossArenaAtPoint(x, z);
      if (!a) return null;
      const b = store.bosses.find((entry) => entry.id === a.arenaId);
      return b && b.active && !b.defeated ? a.arenaId : null;
    };
    const localDomain = getDomain(p.x, p.z);
    const lockedBoss = gameRefs.lockedBossArenaId
      ? store.bosses.find((entry) => entry.id === gameRefs.lockedBossArenaId)
      : undefined;

    const skillCfg = getLiveGameConfig().skills;

    if (art.kind === 'DASH_SLASH') {
      // Dash forward up to 4.5m stopping cleanly before solid obstacles; configured melee dmg along path
      if (now < gameRefs.rootedUntil) return;
      const dashMult = skillCfg.dashSlashMult;
      store.setWeaponArtCooldown(now + scaledArtCdMs, scaledArtCdMs);
      soundEngine.playSwordSwing(3);

      const startX = p.x;
      const startZ = p.z;
      let endX = startX;
      let endZ = startZ;
      const steps = 12;
      for (let s = 1; s <= steps; s++) {
        const dist = (s / steps) * 4.5;
        const cx = startX + dirX * dist;
        const cz = startZ + dirZ * dist;
        if (isPointBlockedBySolidObstacle(cx, cz, 0.55)) break;
        if (
          gameRefs.isLockedInBossArena &&
          lockedBoss &&
          lockedBoss.active &&
          !lockedBoss.defeated &&
          !isPointInSpecificBossArena(cx, cz, lockedBoss.arenaCenter)
        ) {
          break;
        }
        endX = cx;
        endZ = cz;
      }

      posRef.current.x = endX;
      posRef.current.y = p.y;
      posRef.current.z = endZ;
      _smoothedVel.set(0, 0);
      gameRefs.playerVelocity.set(0, 0, 0);
      gameRefs.playerPosition.set(endX, p.y, endZ);

      const vfx = {
        kind: 'DASH_SLASH' as const,
        position: [(startX + endX) * 0.5, 0.08, (startZ + endZ) * 0.5] as [number, number, number],
        yaw: aimYaw,
        scale: 1.0,
        durationMs: 420,
      };
      store.addMeshVfx(vfx);
      if (isMultiplayer) multiplayerClient.sendGameEvent('MESH_VFX', vfx, 'OTHERS');

      // Segment distance check for every target along the dash line
      const pointToSegDist = (qx: number, qz: number) => {
        const vx = endX - startX;
        const vz = endZ - startZ;
        const l2 = vx * vx + vz * vz;
        const t = l2 > 0.0001 ? Math.max(0, Math.min(1, ((qx - startX) * vx + (qz - startZ) * vz) / l2)) : 0;
        return Math.hypot(qx - (startX + t * vx), qz - (startZ + t * vz));
      };

      for (const pod of store.explosivePods) {
        if (!pod.exploded && pod.detonatingAt === null && pointToSegDist(pod.x, pod.z) <= 1.35) {
          store.triggerExplosivePod(pod.id);
        }
      }
      for (const enemy of store.enemies) {
        if (enemy.state === 'DEAD') continue;
        const ep = gameRefs.enemyPositions.get(enemy.id);
        if (!ep) continue;
        if (getDomain(ep.x, ep.z) !== localDomain) continue;
        if (pointToSegDist(ep.x, ep.z) <= 1.55) {
          store.damageEnemy(enemy.id, weapon, dashMult, [dirX, dirZ]);
        }
      }
      if (store.mode === 'PVP') {
        for (const rp of gameRefs.remotePlayers.values()) {
          if (!rp.alive || rp.hp <= 0 || rp.playerState === 'DEAD') continue;
          if (pointToSegDist(rp.currentPos.x, rp.currentPos.z) <= 1.5) {
            store.damageRemotePlayer(rp.id, weapon, dashMult, [dirX, dirZ]);
          }
        }
      }
      for (const b of store.bosses) {
        if (!b.active || b.defeated || localDomain !== b.id) continue;
        const bp = gameRefs.bossPositions.get(b.id);
        const bx = bp ? bp.x : b.position[0];
        const bz = bp ? bp.z : b.position[2];
        if (pointToSegDist(bx, bz) <= 2.3) {
          store.damageBoss(weapon, dashMult, [dirX, dirZ], b.id);
        }
      }
      return;
    }

    if (art.kind === 'SOLAR_WHIRLWIND') {
      // 360-deg AoE radius 3.2m, configured melee dmg, strong knockback + Burn
      const whirlMult = skillCfg.solarWhirlwindMult;
      const burnDps = skillCfg.solarWhirlwindBurnDps;
      store.setWeaponArtCooldown(now + scaledArtCdMs, scaledArtCdMs);
      soundEngine.playBossSlam();
      const vfx = {
        kind: 'SOLAR_WHIRLWIND' as const,
        position: [p.x, 0.08, p.z] as [number, number, number],
        yaw: aimYaw,
        scale: 1.0,
        durationMs: 520,
      };
      store.addMeshVfx(vfx);
      if (isMultiplayer) multiplayerClient.sendGameEvent('MESH_VFX', vfx, 'OTHERS');

      for (const pod of store.explosivePods) {
        if (!pod.exploded && pod.detonatingAt === null && Math.hypot(pod.x - p.x, pod.z - p.z) <= 3.35) {
          store.triggerExplosivePod(pod.id);
        }
      }
      for (const enemy of store.enemies) {
        if (enemy.state === 'DEAD') continue;
        const ep = gameRefs.enemyPositions.get(enemy.id);
        if (!ep) continue;
        if (getDomain(ep.x, ep.z) !== localDomain) continue;
        const dx = ep.x - p.x;
        const dz = ep.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d <= 3.4) {
          const nx = d > 0.01 ? dx / d : dirX;
          const nz = d > 0.01 ? dz / d : dirZ;
          store.damageEnemy(enemy.id, weapon, whirlMult, [nx * 1.45, nz * 1.45]);
          if (burnDps > 0) store.applyEnemyBurn(enemy.id, 3000, burnDps);
        }
      }
      if (store.mode === 'PVP') {
        for (const rp of gameRefs.remotePlayers.values()) {
          if (!rp.alive || rp.hp <= 0 || rp.playerState === 'DEAD') continue;
          const dx = rp.currentPos.x - p.x;
          const dz = rp.currentPos.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d <= 3.35) {
            const nx = d > 0.01 ? dx / d : dirX;
            const nz = d > 0.01 ? dz / d : dirZ;
            store.damageRemotePlayer(rp.id, weapon, whirlMult, [nx * 1.45, nz * 1.45]);
            if (burnDps > 0) {
              multiplayerClient.sendGameEvent(
                'WEAPON_ART_BURN',
                { targetKind: 'PLAYER', durationMs: 3000, dps: burnDps },
                'PLAYER',
                rp.id
              );
            }
          }
        }
      }
      for (const b of store.bosses) {
        if (!b.active || b.defeated || localDomain !== b.id) continue;
        const bp = gameRefs.bossPositions.get(b.id);
        const bx = bp ? bp.x : b.position[0];
        const bz = bp ? bp.z : b.position[2];
        const dx = bx - p.x;
        const dz = bz - p.z;
        const d = Math.hypot(dx, dz);
        if (d <= 4.1) {
          store.damageBoss(weapon, whirlMult, [dx / (d || 1), dz / (d || 1)], b.id);
          if (burnDps > 0) store.applyBossBurn(3000, burnDps, b.id);
        }
      }
      return;
    }

    if (art.kind === 'RADIANT_WAVE') {
      // Fires piercing 3D crescent wave 12m (passes through solid obstacles!), configured melee dmg
      const waveMult = skillCfg.radiantWaveMult;
      store.setWeaponArtCooldown(now + scaledArtCdMs, scaledArtCdMs);
      soundEngine.playSwordSwing(3);
      const speed = 18;
      const { damage, isCrit } = store.calculatePlayerDamage(weapon, waveMult, 0);
      store.breakLocalStealth();
      const wave = {
        owner: 'PLAYER' as const,
        kind: 'RADIANT_WAVE' as const,
        position: [p.x + dirX * 1.0, 1.0, p.z + dirZ * 1.0] as [number, number, number],
        velocity: [dirX * speed, 0, dirZ * speed] as [number, number, number],
        damage,
        isCrit,
        radius: 1.2,
        color: '#fde047',
        maxLifeMs: Math.round((12 / speed) * 1000),
        pierceObstacles: true,
        pierceTargets: true,
        damageMultiplier: waveMult,
      };
      store.spawnProjectile(wave);
      if (isMultiplayer) {
        multiplayerClient.sendGameEvent(
          'SPAWN_PROJECTILE',
          { projectile: { ...wave, cosmeticOnly: true } },
          'OTHERS'
        );
      }
      return;
    }

    if (art.kind === 'STARLIGHT_VOLLEY') {
      // Fires 3 crystal arrows (-15 / 0 / +15 deg), configured bow dmg each, costs only 1 arrow!
      if (!store.consumeArrow()) return;
      const volleyMult = skillCfg.starlightVolleyMult;
      store.setWeaponArtCooldown(now + scaledArtCdMs, scaledArtCdMs);
      soundEngine.playBowRelease();
      bowVisualUntilRef.current = now + 380;
      bowReleaseAtRef.current = now;
      bowAimStartRef.current = 0;
      const arrowSpeed = store.player.perks.includes('BOW_MASTER') ? 25 * 1.15 : 25;
      const { damage, isCrit } = store.calculatePlayerDamage(weapon, volleyMult, 0);
      store.breakLocalStealth();

      for (const deg of [-15, 0, 15]) {
        const a = aimYaw + (deg * Math.PI) / 180;
        const ax = Math.sin(a);
        const az = Math.cos(a);
        const proj = {
          owner: 'PLAYER' as const,
          kind: 'STARLIGHT_ARROW' as const,
          position: [p.x + ax * 0.9, 1.05, p.z + az * 0.9] as [number, number, number],
          velocity: [ax * arrowSpeed, 0, az * arrowSpeed] as [number, number, number],
          damage,
          isCrit,
          radius: 0.45,
          color: '#c084fc',
          maxLifeMs: Math.round((weapon.range / arrowSpeed) * 1000),
          damageMultiplier: 0.85,
        };
        store.spawnProjectile(proj);
        if (isMultiplayer) {
          multiplayerClient.sendGameEvent(
            'SPAWN_PROJECTILE',
            { projectile: { ...proj, cosmeticOnly: true } },
            'OTHERS'
          );
        }
      }
    }
  };

  const performDodge = () => {
    if (gameRefs.isSwimmingLocal) return;
    const store = useGameStore.getState();
    if (
      !store.started ||
      store.gameOver ||
      store.isSpectating ||
      store.pvpMatchEnded ||
      store.inventoryOpen ||
      store.forgeOpen ||
      Boolean(useNpcStore.getState().activeModal) ||
      store.portalModalOpen ||
      store.pauseOpen ||
      store.playerState === 'DOWNED'
    ) {
      return;
    }

    const now = performance.now();
    if (now < store.dodgeCooldownUntil || now < gameRefs.rootedUntil) return;

    const stamCfg = getLiveGameConfig().stamina;
    const stamRes = tryConsumeInstantStamina(gameRefs.staminaState, stamCfg.dodgeCost, stamCfg, now);
    if (!stamRes.ok) {
      store.showEventBanner(
        store.language === 'en'
          ? stamRes.reason === 'EXHAUSTED' ? '⚡ Exhausted! Cannot dodge.' : `⚡ Not enough Stamina to dodge (${stamCfg.dodgeCost})!`
          : stamRes.reason === 'EXHAUSTED' ? '⚡ Đang kiệt sức! Không thể né.' : `⚡ Không đủ Thể Lực để né (cần ${stamCfg.dodgeCost})!`,
        1500
      );
      return;
    }
    store.syncStaminaHud(gameRefs.staminaState.current, gameRefs.staminaState.max, gameRefs.staminaState.isExhausted);

    const inX = ((KEYS.right ? 1 : 0) - (KEYS.left ? 1 : 0)) + mobileInput.moveX;
    const inZ = ((KEYS.up ? 1 : 0) - (KEYS.down ? 1 : 0)) + mobileInput.moveY;
    if (Math.hypot(inX, inZ) > 0.08) {
      const wx = (inX - inZ) * Math.SQRT1_2;
      const wz = (-inX - inZ) * Math.SQRT1_2;
      _dodgeDir.set(wx, 0, wz).normalize();
      targetYawRef.current = Math.atan2(wx, wz);
      gameRefs.playerYaw = targetYawRef.current;
    } else {
      _dodgeDir
        .set(Math.sin(targetYawRef.current), 0, Math.cos(targetYawRef.current))
        .normalize();
    }

    dodgeStartRef.current = now;
    dodgeUntilRef.current = now + 250;
    gameRefs.isDodgingLocal = true;
    gameRefs.isInvincible = false;
    attackActiveRef.current = false;
    const activePlayerCount =
      store.mode === 'PVP'
        ? Math.max(
          1,
          store.roomPlayers.filter((rp) => rp.alive !== false).length ||
          store.roomPlayers.length ||
          1
        )
        : store.mode === 'COOP'
          ? Math.max(1, store.roomPlayers.length || 1)
          : 1;
    const scaledDodgeCdMs = getScaledDodgeCooldownMs(store.mode, activePlayerCount);
    store.setDodgeCooldown(now + scaledDodgeCdMs, scaledDodgeCdMs);
    store.setPlayerState('DODGE');
    soundEngine.playDodge();

    // Perk: Wind Step -> +25% moveSpeed for 2.0s after dodging!
    if (store.player.perks.includes('WIND_STEP')) {
      store.applyLocalWindStep(2000);
    }

    const p = gameRefs.playerPosition;
    store.addRingVfx({
      position: [p.x, 0.14, p.z],
      maxRadius: 1.5,
      color: '#e2e8f0',
      durationMs: 280,
    });
  };

  useEffect(() => {
    const canBeginAim = (): boolean => {
      if (gameRefs.isSwimmingLocal) return false;
      const s = useGameStore.getState();
      return (
        s.started &&
        !s.gameOver &&
        !s.isSpectating &&
        !s.pvpMatchEnded &&
        !s.inventoryOpen &&
        !s.forgeOpen &&
        !s.pauseOpen &&
        s.pendingPerkChoices.length === 0 &&
        s.playerState !== 'DOWNED'
      );
    };

    const syncSkillAimPreview = (slotIndex: number, yaw: number, hasManualDir: boolean): boolean => {
      const charStore = useCharacterStore.getState();
      const charDef = getActiveCharacterDef(charStore);
      const skill = charDef?.skills?.[slotIndex];
      if (!skill) {
        gameRefs.aimPreview.active = false;
        return false;
      }
      const primaryEff = Array.isArray(skill.effects) && skill.effects.length > 0 ? skill.effects[0] : null;
      const primaryZone =
        Array.isArray(skill.damageZones) && skill.damageZones.length > 0 ? skill.damageZones[0] : null;
      const shape = primaryEff?.shape ?? primaryZone?.shape ?? 'CIRCLE';
      const radius = primaryEff?.radius ?? primaryZone?.radius ?? 3.2;
      const length = primaryEff?.length ?? primaryZone?.length ?? 6.0;
      const width = primaryEff?.width ?? primaryZone?.width ?? 1.8;
      const angleDeg = primaryEff?.angleDeg ?? primaryZone?.angleDeg ?? 50;
      const offsetX = primaryEff?.offsetX ?? primaryZone?.offsetX ?? 0;
      const offsetZ = primaryEff?.offsetZ ?? primaryZone?.offsetZ ?? 0;
      const projCount = primaryEff?.projectileCount ?? primaryZone?.projectileCount ?? 1;
      const dashDist = skill.dashDistance || 0;

      let range = radius;
      if (shape === 'PROJECTILE') {
        range = Math.max(4.5, length);
      } else if (shape === 'BOX') {
        range = Math.max(2.6, length + Math.max(0, offsetZ), Math.abs(dashDist));
      } else if (Math.abs(dashDist) > 0.6 && shape !== 'CONE') {
        range = Math.max(2.6, Math.abs(dashDist) + radius * 0.5);
      } else if (shape === 'CONE') {
        range = Math.max(2.2, length > radius * 1.3 ? length : radius);
      } else {
        range = Math.max(1.8, radius);
      }

      const ap = gameRefs.aimPreview;
      ap.active = true;
      ap.kind = 'SKILL';
      ap.yaw = yaw;
      ap.range = range;
      ap.artKind = null;
      ap.colorHex = skill.vfxColorHex || '#38bdf8';
      ap.hasManualDir = hasManualDir;
      ap.skillShape = shape;
      ap.skillWidth = width;
      ap.skillAngleRad = (Math.max(5, Math.min(360, angleDeg)) * Math.PI) / 180;
      ap.skillOffsetX = offsetX;
      ap.skillOffsetZ = offsetZ;
      ap.skillProjectileCount = Math.max(1, Math.min(7, Math.round(projCount)));
      ap.skillDashDistance = dashDist;
      return true;
    };

    const syncAimVisualForKind = (kind: 'MELEE' | 'BOW' | 'ART', yaw: number, hasManualDir: boolean) => {
      const s = useGameStore.getState();
      const ap = gameRefs.aimPreview;
      if (kind === 'MELEE') {
        ap.active = true;
        ap.kind = 'MELEE';
        ap.yaw = yaw;
        ap.range = s.player.equippedMelee.range + 0.85;
        ap.artKind = null;
        ap.colorHex = s.player.equippedMelee.colorHex === '#bdc3c7' ? '#facc15' : s.player.equippedMelee.colorHex;
        ap.hasManualDir = hasManualDir;
      } else if (kind === 'BOW') {
        ap.active = true;
        ap.kind = 'BOW';
        ap.yaw = yaw;
        ap.range = s.player.equippedBow.range;
        ap.artKind = null;
        ap.colorHex = '#c084fc';
        ap.hasManualDir = hasManualDir;
      } else {
        const resolved = getActivePlayerWeaponArt(s.player.equippedMelee, s.player.equippedBow);
        if (!resolved) {
          ap.active = false;
          return;
        }
        ap.active = true;
        ap.kind = 'ART';
        ap.yaw = yaw;
        ap.artKind = resolved.art.kind;
        ap.colorHex = resolved.art.colorHex;
        ap.range =
          resolved.art.kind === 'DASH_SLASH'
            ? 4.6
            : resolved.art.kind === 'SOLAR_WHIRLWIND'
              ? 3.35
              : resolved.art.kind === 'RADIANT_WAVE'
                ? 12.0
                : s.player.equippedBow.range;
        ap.hasManualDir = hasManualDir;
      }
    };

    const cancelPcAim = () => {
      pcAimKindRef.current = null;
      pcAimSourceRef.current = null;
      if (!mobileInput.aimActive) {
        gameRefs.aimPreview.active = false;
      }
    };

    const isSkillReady = (kind: 'MELEE' | 'BOW' | 'ART'): boolean => {
      const s = useGameStore.getState();
      const nowTs = performance.now();
      if (nowTs < dodgeUntilRef.current || nowTs < castLockUntilRef.current) return false;
      if (kind === 'MELEE') return nowTs >= gameRefs.attackCooldownUntil;
      if (kind === 'BOW') {
        const sec = s.player.equippedBow;
        if (sec.isUnarmed) return false;
        const needsArrows = sec.type === 'BOW';
        return (
          nowTs >= bowCooldownUntilRef.current &&
          nowTs >= s.bowCooldownUntil &&
          (!needsArrows || s.player.arrows > 0)
        );
      }
      return nowTs >= s.weaponArtCooldownUntil;
    };

    const resetAllInputs = () => {
      const wasMoving = KEYS.up || KEYS.down || KEYS.left || KEYS.right;
      KEYS.up = false;
      KEYS.down = false;
      KEYS.left = false;
      KEYS.right = false;
      gameRefs.holdingInteractKey = false;
      cancelPcAim();
      if (wasMoving) {
        const st = useGameStore.getState();
        if ((st.mode === 'COOP' || st.mode === 'PVP') && st.roomCode) {
          const p = gameRefs.playerPosition;
          multiplayerClient.sendPlayerState(
            {
              position: [Number(p.x.toFixed(2)), Number(p.y.toFixed(2)), Number(p.z.toFixed(2))],
              velocity: [0, 0],
              yaw: Number(gameRefs.playerYaw.toFixed(3)),
              playerState: st.playerState,
              hp: st.player.currentHp,
              maxHp: st.player.maxHp,
              level: st.player.level,
              meleeColor: st.player.equippedMelee.colorHex,
              meleeType: st.player.equippedMelee.type,
              meleeRarity: st.player.equippedMelee.rarity,
              bowColor: st.player.equippedBow.colorHex,
              isAttacking: false,
              usingBow: false,
              isDodging: false,
              comboStep: st.comboStep,
              hurtFlash: performance.now() < gameRefs.playerHurtFlashUntil,
              stealthBroken: performance.now() < gameRefs.stealthBrokenUntil,
              inStealth: Boolean(gameRefs.localBushId) && performance.now() >= gameRefs.stealthBrokenUntil,
            },
            true
          );
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) {
        return;
      }

      // macOS/Windows modifier chords (Cmd+Tab, Ctrl+C, etc.) swallow letter keyup events -> clear movement!
      if (e.metaKey || e.ctrlKey || e.altKey) {
        KEYS.up = false;
        KEYS.down = false;
        KEYS.left = false;
        KEYS.right = false;
        return;
      }

      const code = e.code;
      const kb = getLiveGameConfig().keybinds;
      const storeNow = useGameStore.getState();
      if (storeNow.isSpectating && !storeNow.pvpMatchEnded) {
        if (matchesKeybind(code, 'moveLeft', kb) || code === 'ArrowLeft') {
          if (!e.repeat) storeNow.cycleSpectator(-1);
          return;
        }
        if (matchesKeybind(code, 'moveRight', kb) || code === 'ArrowRight') {
          if (!e.repeat) storeNow.cycleSpectator(1);
          return;
        }
      }

      if (matchesKeybind(code, 'moveUp', kb)) KEYS.up = true;
      if (matchesKeybind(code, 'moveDown', kb)) KEYS.down = true;
      if (matchesKeybind(code, 'moveLeft', kb)) KEYS.left = true;
      if (matchesKeybind(code, 'moveRight', kb)) KEYS.right = true;
      if (matchesKeybind(code, 'sprint', kb)) KEYS.shift = true;

      // Block OS key-repeat spam on ALL skill/action keys!
      if (e.repeat) return;

      const swimmingNow = gameRefs.isSwimmingLocal;

      if (code === 'Escape') {
        resetAllInputs();
        if (storeNow.forgeOpen) {
          storeNow.toggleForge(false);
        } else if (storeNow.inventoryOpen) {
          storeNow.toggleInventory(false);
        } else if (
          storeNow.started &&
          !storeNow.gameOver &&
          !storeNow.pvpMatchEnded &&
          !storeNow.mapGenerating &&
          storeNow.pendingPerkChoices.length === 0
        ) {
          storeNow.togglePause();
        }
        return;
      }

      if (storeNow.pauseOpen) return;

      if (matchesKeybind(code, 'muteAudio', kb)) {
        if (storeNow.started) storeNow.toggleMute();
        return;
      }

      // Stamina Potion is explicitly allowed even while swimming / drowning!
      if (matchesKeybind(code, 'staminaItem', kb)) {
        if (!storeNow.isSpectating && !storeNow.pvpMatchEnded && storeNow.playerState !== 'DOWNED') {
          storeNow.useStaminaItem();
        }
        return;
      }

      // While swimming, lock ALL other combat, skills, dodge, items, and modal actions (swim + stamina potion only!)
      if (swimmingNow) {
        if (matchesKeybind(code, 'dodge', kb) || matchesKeybind(code, 'inventory', kb)) {
          e.preventDefault();
        }
        return;
      }

      if (matchesKeybind(code, 'dodge', kb)) {
        e.preventDefault();
        cancelPcAim();
        performDodge();
      } else if (matchesKeybind(code, 'secondaryAttack', kb)) {
        if (canBeginAim() && isSkillReady('BOW')) {
          const p = gameRefs.playerPosition;
          const yaw = Math.atan2(gameRefs.mouseWorldPos.x - p.x, gameRefs.mouseWorldPos.z - p.z);
          pcAimKindRef.current = 'BOW';
          pcAimSourceRef.current = 'KEY_E';
          syncAimVisualForKind('BOW', yaw, true);
        }
      } else if (matchesKeybind(code, 'weaponArt', kb)) {
        if (canBeginAim() && isSkillReady('ART')) {
          const p = gameRefs.playerPosition;
          const yaw = Math.atan2(gameRefs.mouseWorldPos.x - p.x, gameRefs.mouseWorldPos.z - p.z);
          pcAimKindRef.current = 'ART';
          pcAimSourceRef.current = 'KEY_R';
          syncAimVisualForKind('ART', yaw, true);
        }
      } else if (matchesKeybind(code, 'tacticalItem', kb)) {
        storeNow.useNextTacticalItem();
      } else if (matchesKeybind(code, 'dropWeapon', kb)) {
        if (
          storeNow.started &&
          !storeNow.gameOver &&
          !storeNow.isSpectating &&
          !storeNow.pvpMatchEnded &&
          !storeNow.inventoryOpen &&
          !storeNow.forgeOpen &&
          !storeNow.portalModalOpen &&
          storeNow.playerState !== 'DOWNED'
        ) {
          storeNow.dropEquippedWeapon();
        }
      } else if (matchesKeybind(code, 'torch', kb)) {
        storeNow.useTorch();
      } else if (matchesKeybind(code, 'forge', kb)) {
        if (storeNow.started && !storeNow.gameOver && !storeNow.isSpectating && storeNow.playerState !== 'DOWNED') {
          if (storeNow.forgeOpen) {
            storeNow.toggleForge(false);
          } else if (storeNow.nearbyForge) {
            resetAllInputs();
            const p = gameRefs.playerPosition;
            storeNow.toggleForge(true, findNearbyDynamicShopForge(p.x, p.z, 0.5));
          } else {
            storeNow.toggleForge(true);
          }
        }
      } else if (
        (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') &&
        storeNow.pendingPerkChoices.length > 0
      ) {
        const idx = code === 'Digit1' ? 0 : code === 'Digit2' ? 1 : 2;
        const chosen = storeNow.pendingPerkChoices[idx];
        if (chosen) storeNow.selectPerk(chosen);
      } else if (
        matchesKeybind(code, 'skill1', kb) ||
        matchesKeybind(code, 'skill2', kb) ||
        matchesKeybind(code, 'skill3', kb) ||
        matchesKeybind(code, 'skill4', kb)
      ) {
        const slotIdx = matchesKeybind(code, 'skill1', kb)
          ? 0
          : matchesKeybind(code, 'skill2', kb)
            ? 1
            : matchesKeybind(code, 'skill3', kb)
              ? 2
              : 3;
        if (canBeginAim() && gameRefs.isCharacterSkillReady?.(slotIdx, true)) {
          const p = gameRefs.playerPosition;
          const yaw = Math.atan2(gameRefs.mouseWorldPos.x - p.x, gameRefs.mouseWorldPos.z - p.z);
          pcAimKindRef.current = 'SKILL';
          pcAimSkillSlotRef.current = slotIdx;
          pcAimSourceRef.current = `KEY_SKILL_${slotIdx}` as
            | 'KEY_SKILL_0'
            | 'KEY_SKILL_1'
            | 'KEY_SKILL_2'
            | 'KEY_SKILL_3';
          syncSkillAimPreview(slotIdx, yaw, true);
        }
      } else if (matchesKeybind(code, 'healPotion', kb)) {
        if (!storeNow.isSpectating && !storeNow.pvpMatchEnded && storeNow.playerState !== 'DOWNED') {
          storeNow.healPlayerWithPotion();
        }
      } else if (matchesKeybind(code, 'inventory', kb)) {
        e.preventDefault();
        if (storeNow.started && !storeNow.gameOver && !storeNow.isSpectating && storeNow.playerState !== 'DOWNED') {
          resetAllInputs();
          storeNow.toggleInventory();
        }
      } else if (matchesKeybind(code, 'characterLocker', kb)) {
        if (storeNow.started && !storeNow.gameOver && storeNow.mode !== 'PVP' && !storeNow.isSpectating) {
          resetAllInputs();
          const cs = useCharacterStore.getState();
          cs.setLockerOpen(!cs.lockerOpen);
        }
      } else if (matchesKeybind(code, 'interact', kb)) {
        gameRefs.holdingInteractKey = true;
        if (storeNow.isSpectating || storeNow.pvpMatchEnded || storeNow.playerState === 'DOWNED') return;
        const nearNpc = useNpcStore.getState().nearbyNpc;
        if (storeNow.nearbyLootId) {
          storeNow.pickupItem(storeNow.nearbyLootId);
        } else if (nearNpc) {
          resetAllInputs();
          useNpcStore.getState().openNpcModal(nearNpc.npcId, nearNpc.instanceId);
        } else if (storeNow.nearbyPortalId) {
          resetAllInputs();
          storeNow.togglePortalModal(true);
        } else if (storeNow.nearbyForge) {
          resetAllInputs();
          const p = gameRefs.playerPosition;
          storeNow.toggleForge(true, findNearbyDynamicShopForge(p.x, p.z, 0.5));
        } else if (storeNow.mode !== 'PVP' && storeNow.nearbyChest && !storeNow.chestOpened) {
          storeNow.openStarterChest();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      const kb = getLiveGameConfig().keybinds;
      if (code === 'MetaLeft' || code === 'MetaRight' || code === 'ControlLeft' || code === 'ControlRight' || code === 'AltLeft' || code === 'AltRight') {
        KEYS.up = false;
        KEYS.down = false;
        KEYS.left = false;
        KEYS.right = false;
        return;
      }
      if (matchesKeybind(code, 'moveUp', kb)) KEYS.up = false;
      if (matchesKeybind(code, 'moveDown', kb)) KEYS.down = false;
      if (matchesKeybind(code, 'moveLeft', kb)) KEYS.left = false;
      if (matchesKeybind(code, 'moveRight', kb)) KEYS.right = false;
      if (matchesKeybind(code, 'sprint', kb)) KEYS.shift = false;
      if (matchesKeybind(code, 'interact', kb)) gameRefs.holdingInteractKey = false;
      if (matchesKeybind(code, 'secondaryAttack', kb) && pcAimSourceRef.current === 'KEY_E') {
        const yaw = gameRefs.aimPreview.yaw;
        cancelPcAim();
        performBowAttack(false, yaw);
      } else if (matchesKeybind(code, 'weaponArt', kb) && pcAimSourceRef.current === 'KEY_R') {
        const yaw = gameRefs.aimPreview.yaw;
        cancelPcAim();
        performWeaponArt(false, yaw);
      } else if (
        matchesKeybind(code, 'skill1', kb) ||
        matchesKeybind(code, 'skill2', kb) ||
        matchesKeybind(code, 'skill3', kb) ||
        matchesKeybind(code, 'skill4', kb)
      ) {
        const slotIdx = matchesKeybind(code, 'skill1', kb)
          ? 0
          : matchesKeybind(code, 'skill2', kb)
            ? 1
            : matchesKeybind(code, 'skill3', kb)
              ? 2
              : 3;
        if (pcAimSourceRef.current === `KEY_SKILL_${slotIdx}`) {
          const yaw = gameRefs.aimPreview.yaw;
          cancelPcAim();
          gameRefs.triggerCharacterSkill?.(slotIdx, yaw);
        }
      }
    };

    const performInteract = () => {
      if (gameRefs.isSwimmingLocal) return;
      const storeNow = useGameStore.getState();
      if (storeNow.isSpectating || storeNow.pvpMatchEnded || storeNow.playerState === 'DOWNED') return;
      if (storeNow.nearbyLootId) {
        storeNow.pickupItem(storeNow.nearbyLootId);
      } else if (storeNow.nearbyPortalId) {
        cancelPcAim();
        storeNow.togglePortalModal(true);
      } else if (storeNow.nearbyForge) {
        cancelPcAim();
        const p = gameRefs.playerPosition;
        storeNow.toggleForge(true, findNearbyDynamicShopForge(p.x, p.z, 0.5));
      } else if (storeNow.mode !== 'PVP' && storeNow.nearbyChest && !storeNow.chestOpened) {
        storeNow.openStarterChest();
      }
    };

    // Bind mobile touch action buttons (accept optional aimed yaw from hold-and-drag release!)
    mobileInput.triggerMelee = (overrideYaw?: number) => performMeleeAttack(true, overrideYaw);
    mobileInput.triggerBow = (overrideYaw?: number) => performBowAttack(true, overrideYaw);
    mobileInput.triggerDodge = () => {
      mobileInput.aimActive = false;
      gameRefs.aimPreview.active = false;
      performDodge();
    };
    mobileInput.triggerInteract = performInteract;
    mobileInput.triggerWeaponArt = (overrideYaw?: number) => performWeaponArt(true, overrideYaw);
    mobileInput.triggerTactical = () => {
      if (!gameRefs.isSwimmingLocal) useGameStore.getState().useNextTacticalItem();
    };
    mobileInput.triggerTorch = () => {
      if (!gameRefs.isSwimmingLocal) useGameStore.getState().useTorch();
    };
    mobileInput.triggerStaminaItem = () => useGameStore.getState().useStaminaItem();

    // PC Hold-to-Aim on mousedown -> Release-to-Attack on mouseup!
    const onMouseDown = (e: MouseEvent) => {
      if (detectTouchDevice()) return;
      const target = e.target as HTMLElement | null;
      if (target && target.tagName !== 'CANVAS') return;
      if (!canBeginAim()) return;

      const p = gameRefs.playerPosition;
      const yaw = Math.atan2(gameRefs.mouseWorldPos.x - p.x, gameRefs.mouseWorldPos.z - p.z);

      if (e.button === 0) {
        if (pcAimKindRef.current === 'SKILL') return;
        if (!isSkillReady('MELEE')) return;
        pcAimKindRef.current = 'MELEE';
        pcAimSourceRef.current = 'LMB';
        syncAimVisualForKind('MELEE', yaw, true);
      } else if (e.button === 2) {
        // Right-click cancels active keyboard skill aiming without casting
        if (pcAimKindRef.current === 'SKILL') {
          cancelPcAim();
          return;
        }
        if (!isSkillReady('BOW')) return;
        pcAimKindRef.current = 'BOW';
        pcAimSourceRef.current = 'RMB';
        syncAimVisualForKind('BOW', yaw, true);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (detectTouchDevice()) return;
      if (e.button === 0 && pcAimSourceRef.current === 'LMB') {
        const p = gameRefs.playerPosition;
        const yaw = Math.atan2(gameRefs.mouseWorldPos.x - p.x, gameRefs.mouseWorldPos.z - p.z);
        cancelPcAim();
        performMeleeAttack(false, yaw);
      } else if (e.button === 2 && pcAimSourceRef.current === 'RMB') {
        const p = gameRefs.playerPosition;
        const yaw = Math.atan2(gameRefs.mouseWorldPos.x - p.x, gameRefs.mouseWorldPos.z - p.z);
        cancelPcAim();
        performBowAttack(false, yaw);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'CANVAS') {
        e.preventDefault();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) resetAllInputs();
    };

    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) {
        resetAllInputs();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', resetAllInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focusin', onFocusIn);

    return () => {
      mobileInput.triggerMelee = null;
      mobileInput.triggerBow = null;
      mobileInput.triggerDodge = null;
      mobileInput.triggerInteract = null;
      mobileInput.triggerWeaponArt = null;
      mobileInput.triggerTactical = null;
      mobileInput.triggerTorch = null;
      cancelPcAim();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('blur', resetAllInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focusin', onFocusIn);
    };
  }, []);

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState();

    // Sync local overhead Level & HP bar via direct DOM refs (zero React re-renders!)
    // Always compare against actual DOM style so React re-renders (e.g. joining Co-op/PvP room) never hide the bar!
    if (overheadWrapRef.current) {
      const showOverhead =
        store.started &&
        !store.mapGenerating &&
        !store.isSpectating &&
        !store.pvpMatchEnded &&
        !store.gameOver &&
        store.playerState !== 'DEAD';
      const desiredDisplay = showOverhead ? 'flex' : 'none';
      if (overheadWrapRef.current.style.display !== desiredDisplay) {
        lastOverheadVisibleRef.current = showOverhead;
        overheadWrapRef.current.style.display = desiredDisplay;
      }
      if (showOverhead) {
        const pl = store.player;
        const lvTxt = `LV.${pl.level}`;
        if (overheadLvRef.current && overheadLvRef.current.textContent !== lvTxt) {
          lastOverheadLvRef.current = pl.level;
          overheadLvRef.current.textContent = lvTxt;
        }
        const hpPct = Math.round(
          Math.max(0, Math.min(100, (pl.currentHp / Math.max(1, pl.maxHp)) * 100))
        );
        const isCriticalLow = hpPct <= 25 && pl.currentHp > 0;
        if (overheadHpBarRef.current) {
          const widthStr = `${hpPct}%`;
          if (overheadHpBarRef.current.style.width !== widthStr) {
            lastOverheadHpPctRef.current = hpPct;
            overheadHpBarRef.current.style.width = widthStr;
          }
          const hpTone =
            hpPct <= 25
              ? 'linear-gradient(90deg, #b91c1c, #ef4444, #fb7185)'
              : hpPct <= 35
                ? 'linear-gradient(90deg, #c2410c, #f97316, #fb923c)'
                : hpPct <= 60
                  ? 'linear-gradient(90deg, #d97706, #f59e0b, #facc15)'
                  : 'linear-gradient(90deg, #059669, #10b981, #a3e635)';
          if (hpTone !== lastOverheadHpToneRef.current || !overheadHpBarRef.current.style.background) {
            lastOverheadHpToneRef.current = hpTone;
            overheadHpBarRef.current.style.background = hpTone;
          }
        }
        const warnDisplay = isCriticalLow ? 'inline-flex' : 'none';
        if (
          isCriticalLow !== lastOverheadLowHpRef.current ||
          (overheadLowHpWarnRef.current && overheadLowHpWarnRef.current.style.display !== warnDisplay)
        ) {
          lastOverheadLowHpRef.current = isCriticalLow;
          if (overheadHpBarRef.current) {
            overheadHpBarRef.current.classList.toggle('animate-hp-critical', isCriticalLow);
          }
          if (overheadHpTrackRef.current) {
            overheadHpTrackRef.current.style.borderColor = isCriticalLow
              ? 'rgba(248, 113, 113, 0.95)'
              : 'rgba(68, 64, 60, 0.9)';
            overheadHpTrackRef.current.style.boxShadow = isCriticalLow
              ? '0 0 8px rgba(239, 68, 68, 0.85)'
              : '';
          }
          if (overheadLowHpWarnRef.current) {
            overheadLowHpWarnRef.current.style.display = warnDisplay;
            const warnLabel = store.language === 'en' ? '⚠ LOW HP' : '⚠ MÁU THẤP';
            if (overheadLowHpWarnRef.current.textContent !== warnLabel) {
              overheadLowHpWarnRef.current.textContent = warnLabel;
            }
          }
        }
        if (overheadHpTextRef.current) {
          const hpTxt = `${Math.max(0, Math.ceil(pl.currentHp))}/${pl.maxHp}`;
          if (overheadHpTextRef.current.textContent !== hpTxt) {
            lastOverheadHpTextRef.current = hpTxt;
            overheadHpTextRef.current.textContent = hpTxt;
          }
        }
        if (overheadStaminaBarRef.current) {
          const stam = gameRefs.staminaState;
          const stamPct = Math.round(
            Math.max(0, Math.min(100, (stam.current / Math.max(1, stam.max)) * 100))
          );
          const stamWidth = `${stamPct}%`;
          if (overheadStaminaBarRef.current.style.width !== stamWidth) {
            lastOverheadStaminaPctRef.current = stamPct;
            overheadStaminaBarRef.current.style.width = stamWidth;
          }
          const isExhausted = Boolean(stam.isExhausted);
          if (
            isExhausted !== lastOverheadStaminaExhaustedRef.current ||
            !overheadStaminaBarRef.current.style.background
          ) {
            lastOverheadStaminaExhaustedRef.current = isExhausted;
            overheadStaminaBarRef.current.style.background = isExhausted
              ? 'linear-gradient(90deg, #e11d48, #fb923c)'
              : 'linear-gradient(90deg, #06b6d4, #38bdf8, #7dd3fc)';
            if (overheadStaminaTrackRef.current) {
              overheadStaminaTrackRef.current.classList.toggle('animate-pulse', isExhausted);
              overheadStaminaTrackRef.current.style.borderColor = isExhausted
                ? 'rgba(251, 113, 133, 0.95)'
                : 'rgba(68, 64, 60, 0.85)';
              overheadStaminaTrackRef.current.style.boxShadow = isExhausted
                ? '0 0 6px rgba(244, 63, 94, 0.75)'
                : '';
            }
          }
        }
      }
    }

    if (store.pvpMatchEnded) return;

    const dt = Math.min(rawDelta, 0.05);
    const now = performance.now();

    // If a reset/respawn just happened in Zustand before useEffect ran, teleport synchronously first
    // so we never evaluate boss arena distance against the pre-respawn death location for a frame.
    if (appliedResetCounterRef.current !== store.resetCounter) {
      appliedResetCounterRef.current = store.resetCounter;
      const sp = gameRefs.localSpawnPosition;
      posRef.current.x = sp[0];
      posRef.current.y = sp[1];
      posRef.current.z = sp[2];
      _smoothedVel.set(0, 0);
      gameRefs.playerVelocity.set(0, 0, 0);
      gameRefs.playerPosition.set(sp[0], sp[1], sp[2]);
      gameRefs.playerVisualPosition.set(sp[0], sp[1], sp[2]);
      gameRefs.isLockedInBossArena = false;
      gameRefs.lockedBossArenaId = null;
    }

    // Apply one-shot Teleport Portal / Save Resume warp synchronously
    if (gameRefs.pendingTeleportPos) {
      const tp = gameRefs.pendingTeleportPos;
      gameRefs.pendingTeleportPos = null;
      posRef.current.x = tp[0];
      posRef.current.y = tp[1];
      posRef.current.z = tp[2];
      _smoothedVel.set(0, 0);
      gameRefs.playerVelocity.set(0, 0, 0);
      gameRefs.playerPosition.set(tp[0], tp[1], tp[2]);
      gameRefs.playerVisualPosition.set(tp[0], tp[1], tp[2]);
      gameRefs.isLockedInBossArena = false;
      gameRefs.lockedBossArenaId = null;
    }

    // Smoothly step active character skill dash/blink directly on posRef (never snaps back!)
    const tr = posRef.current;
    const sd = skillDashRef.current;
    if (sd.active) {
      const k = Math.min(1, (now - sd.startedAt) / Math.max(60, sd.durationMs));
      const eased = 1 - Math.pow(1 - k, 2.2);
      const nextX = THREE.MathUtils.lerp(sd.startX, sd.endX, eased);
      const nextZ = THREE.MathUtils.lerp(sd.startZ, sd.endZ, eased);
      if (!isPointBlockedBySolidObstacle(nextX, nextZ, PLAYER_BODY_RADIUS)) {
        tr.x = nextX;
        tr.z = nextZ;
      } else {
        sd.active = false;
      }
      if (k >= 1) sd.active = false;
    }
    gameRefs.playerPosition.set(tr.x, tr.y, tr.z);

    // Smoothly damp decoupled Visual Mesh onto physics position (lambda = 26 -> crisp & zero jitter!)
    const vis = gameRefs.playerVisualPosition;
    vis.x = THREE.MathUtils.damp(vis.x, tr.x, 26, dt);
    vis.y = THREE.MathUtils.damp(vis.y, tr.y, 26, dt);
    vis.z = THREE.MathUtils.damp(vis.z, tr.z, 26, dt);

    const isDowned = store.playerState === 'DOWNED';
    const curSurface =
      store.mode !== 'PVP' && !store.tutorialMode
        ? evaluateLiveWorldSurface(tr.x, tr.z)
        : null;
    const isSwimming = Boolean(curSurface?.isSwimming) && !isDowned;
    const waterDepth: 'NONE' | 'SHALLOW' | 'DEEP' = isSwimming
      ? curSurface?.waterDepth === 'DEEP' || curSurface?.surface === 'DEEP_WATER'
        ? 'DEEP'
        : 'SHALLOW'
      : 'NONE';
    const isDrowning = isSwimming && Boolean(gameRefs.staminaState.isDrowning);
    gameRefs.isSwimmingLocal = isSwimming;
    gameRefs.isDrowningLocal = isDrowning;
    gameRefs.waterDepthLocal = waterDepth;
    if (
      lastIsSwimmingRef.current !== isSwimming ||
      lastIsDrowningRef.current !== isDrowning ||
      lastWaterDepthRef.current !== waterDepth
    ) {
      lastIsSwimmingRef.current = isSwimming;
      lastIsDrowningRef.current = isDrowning;
      lastWaterDepthRef.current = waterDepth;
      store.setSwimmingState(isSwimming, isDrowning, waterDepth);
    }

    if (isSwimming) {
      if (attackActiveRef.current) attackActiveRef.current = false;
      if (bowVisualUntilRef.current > 0) bowVisualUntilRef.current = 0;
      if (bowAimStartRef.current > 0) bowAimStartRef.current = 0;
      if (pcAimKindRef.current) {
        pcAimKindRef.current = null;
        pcAimSourceRef.current = null;
      }
      if (mobileInput.aimActive) mobileInput.aimActive = false;
      if (gameRefs.aimPreview.active) gameRefs.aimPreview.active = false;
    }

    // Drowning sinks character noticeably deeper into the river with urgent bobbing!
    const targetSurfaceOffsetY = isSwimming
      ? isDrowning
        ? -1.06 + Math.sin(now * 0.011) * 0.06
        : waterDepth === 'DEEP'
          ? -0.64
          : -0.52
      : (curSurface?.elevationY ?? 0);
    surfaceOffsetYRef.current = THREE.MathUtils.damp(
      surfaceOffsetYRef.current,
      targetSurfaceOffsetY,
      (curSurface?.elevationY ?? 0) > 0.001 ? 28 : isDrowning ? 9 : 16,
      dt
    );

    if (visualGroupRef.current) {
      visualGroupRef.current.visible = !store.isSpectating;
      visualGroupRef.current.position.set(
        vis.x,
        vis.y - (isDowned ? 1.18 : 0.86) + surfaceOffsetYRef.current,
        vis.z
      );
    }

    if (now - lastCleanupRef.current >= 250) {
      lastCleanupRef.current = now;
      store.cleanupVfx(now);
    }

    if (
      store.arrowRegenStartedAt !== null &&
      store.player.arrows < store.player.maxArrows &&
      now - store.arrowRegenStartedAt >= store.arrowRegenDurationMs
    ) {
      store.regenArrow();
    }

    const animIn = animInputRef.current;

    if (
      !store.started ||
      store.gameOver ||
      store.isSpectating ||
      store.pvpMatchEnded ||
      store.inventoryOpen ||
      store.forgeOpen ||
      Boolean(useNpcStore.getState().activeModal) ||
      store.portalModalOpen ||
      store.pauseOpen ||
      store.pendingPerkChoices.length > 0
    ) {
      // PvP Rule: if a rival knocks the player away from the Forge Altar while shopping, auto-close Forge!
      if (store.started && store.mode === 'PVP' && store.forgeOpen) {
        const altars = getActiveForgeAltars();
        let stillNear = false;
        for (let i = 0; i < altars.length; i++) {
          if (Math.hypot(tr.x - altars[i].x, tr.z - altars[i].z) <= 3.6) {
            stillNear = true;
            break;
          }
        }
        if (!stillNear) {
          store.setNearbyForge(false);
          store.toggleForge(false);
        }
      }
      KEYS.up = false;
      KEYS.down = false;
      KEYS.left = false;
      KEYS.right = false;
      gameRefs.holdingInteractKey = false;
      _smoothedVel.set(0, 0);
      gameRefs.playerVelocity.set(0, 0, 0);
      if (
        store.localInActiveBossFight &&
        (!store.started || store.gameOver || store.isSpectating || store.pvpMatchEnded)
      ) {
        store.setLocalInActiveBossFight(false);
      }
      animIn.state = store.gameOver || store.isSpectating ? 'DEAD' : 'IDLE';
      animIn.speedRatio = 0;
      animIn.usingBow = false;
      animIn.hurtFlash = false;
      animIn.isDowned = false;
      return;
    }

    // Co-op DOWNED bleedout & all-team-downed wipe check
    if (isDowned) {
      let anyTeammateStanding = false;
      for (const rp of gameRefs.remotePlayers.values()) {
        if (rp.alive && rp.hp > 0 && rp.playerState !== 'DEAD' && !rp.isDowned && rp.playerState !== 'DOWNED') {
          anyTeammateStanding = true;
          break;
        }
      }
      if ((gameRefs.downedUntil > 0 && now >= gameRefs.downedUntil) || !anyTeammateStanding) {
        store.bleedOutDownedPlayer();
        return;
      }
    }

    // Local PvP Solar Whirlwind Burn DoT tick (6 HP/s for 3s)
    if (!isDowned && now < gameRefs.burnUntil && now - gameRefs.lastBurnTickAt >= 1000) {
      gameRefs.lastBurnTickAt = now;
      store.applyBossMudDotDamage(6, 'BURN');
    }

    if (now < gameRefs.hitStopUntil) {
      gameRefs.playerVelocity.set(0, 0, 0);
      return;
    }

    const zone = getZoneForPosition(tr.x, tr.z);
    store.setZone(zone);
    const liveRegId = sampleLiveBiomeAt(tr.x, tr.z)?.primaryRegion?.id || '';
    if (liveRegId && liveRegId !== lastRegionIdRef.current) {
      lastRegionIdRef.current = liveRegId;
      emitGameplayEvent('REGION_ENTERED', { regionId: liveRegId });
    }

    // Stealth detection covers Stealth Bushes, Smoke Bomb Clouds, AND Dynamic STEALTH_HIDE Map Assets!
    const coverId = getStealthCoverIdAt(tr.x, tr.z) ?? findDynamicStealthCoverAt(tr.x, tr.z);
    gameRefs.localBushId = coverId;
    const isStealthBroken = now < gameRefs.stealthBrokenUntil;
    const isActuallyStealthed = Boolean(coverId) && !isStealthBroken;
    store.setInStealthBush(isActuallyStealthed);

    // 2D XZ Sensor check for natural mud puddles, Boss Mire Spit puddles, AND Dynamic SLOW_ZONE Map Assets
    const inNaturalMud = isPointInNaturalMud(tr.x, tr.z);
    const dynamicSlow = sampleDynamicSlowZoneAt(tr.x, tr.z);
    let inBossMud = false;
    const bossMuds = store.bossMudPuddles;
    for (let i = 0; i < bossMuds.length; i++) {
      const bm = bossMuds[i];
      if (now - bm.createdAt > bm.durationMs - 220) continue;
      const dx = tr.x - bm.x;
      const dz = tr.z - bm.z;
      const effR = bm.radius * 0.94;
      if (dx * dx + dz * dz <= effR * effR) {
        inBossMud = true;
        break;
      }
    }
    const inAnyMud = inNaturalMud || inBossMud || dynamicSlow.inSlow;
    gameRefs.inMudSlow = inAnyMud;
    gameRefs.inBossMud = inBossMud;
    store.setMudStatus(inAnyMud, inBossMud);

    // Perk: Mud Resist reduces slow penalty by 70%
    const rawSlowTarget = dynamicSlow.inSlow
      ? Math.min(inNaturalMud || inBossMud ? 0.55 : 1.0, dynamicSlow.slowMultiplier)
      : 0.55;
    const mudTargetSpeed = store.player.perks.includes('MUD_RESIST')
      ? 1 - (1 - rawSlowTarget) * 0.3
      : rawSlowTarget;
    gameRefs.mudSpeedMult = THREE.MathUtils.damp(
      gameRefs.mudSpeedMult,
      inAnyMud ? mudTargetSpeed : 1.0,
      inAnyMud ? 16 : 11,
      dt
    );

    // Subtle toxic mire DoT (4 HP/s) if player lingers inside Boss mud puddle (still applies during dodge roll)
    if (!isDowned && inBossMud && now - gameRefs.lastBossMudDotAt >= 1000) {
      gameRefs.lastBossMudDotAt = now;
      store.applyBossMudDotDamage(4, 'BOSS_MUD');
    }

    // Proximity checks: Forge Altars (3.2m), Dynamic SHOP_FORGE assets, Unopened Airdrops, & Co-op DOWNED teammates
    const forgeAltars = getActiveForgeAltars();
    let nearForge = isNearDynamicShopForge(tr.x, tr.z);
    if (!nearForge) {
      for (let i = 0; i < forgeAltars.length; i++) {
        if (Math.hypot(tr.x - forgeAltars[i].x, tr.z - forgeAltars[i].z) <= 3.2) {
          nearForge = true;
          break;
        }
      }
    }
    store.setNearbyForge(!isDowned && nearForge);

    // Proximity check for unlocked Open World Boss Teleport Portals & Dynamic PORTAL_WAYPOINT assets
    let nearPortalId: string | null = null;
    if (!isDowned && store.mode !== 'PVP' && !store.tutorialMode) {
      nearPortalId = isNearDynamicPortal(tr.x, tr.z);
      if (!nearPortalId) {
        const portals = buildOpenWorldPortals(
          store.mode,
          store.tutorialMode,
          store.bossArenas,
          store.bosses,
          store.unlockedPortals
        );
        for (let i = 0; i < portals.length; i++) {
          const pt = portals[i];
          if (!pt.visibleInWorld) continue;
          if (Math.hypot(tr.x - pt.x, tr.z - pt.z) <= 3.4) {
            nearPortalId = pt.id;
            break;
          }
        }
      }
    }
    store.setNearbyPortalId(nearPortalId);

    let nearAirdrop: string | null = null;
    for (let i = 0; i < store.airdropChests.length; i++) {
      const ac = store.airdropChests[i];
      if (!ac.opened && Math.hypot(tr.x - ac.x, tr.z - ac.z) <= 2.6) {
        nearAirdrop = ac.id;
        break;
      }
    }
    store.setNearbyAirdropId(!isDowned ? nearAirdrop : null);

    let nearDownedId: string | null = null;
    if (!isDowned && store.mode === 'COOP') {
      for (const rp of gameRefs.remotePlayers.values()) {
        if ((rp.isDowned || rp.playerState === 'DOWNED') && Math.hypot(tr.x - rp.currentPos.x, tr.z - rp.currentPos.z) <= 2.2) {
          nearDownedId = rp.id;
          break;
        }
      }
    }
    store.setNearbyDownedPlayerId(nearDownedId);

    // Hold-F / Mobile Hold-Interact progress for Co-op Revive (3.0s) & PvP Airdrop Chest (1.5s)
    const isHoldingInteract = !isDowned && (gameRefs.holdingInteractKey || mobileInput.holdingInteract);
    if (isHoldingInteract && nearDownedId) {
      if (gameRefs.revivingTargetId !== nearDownedId) {
        gameRefs.revivingTargetId = nearDownedId;
        gameRefs.reviveProgress = 0;
      }
      gameRefs.reviveProgress = Math.min(1, gameRefs.reviveProgress + dt / 3.0);
      store.setHoldActionUi('Đang cứu đồng đội (3.0s)...', gameRefs.reviveProgress);
      if (gameRefs.reviveProgress >= 1) {
        store.completeReviveTeammate(nearDownedId);
        gameRefs.revivingTargetId = null;
        gameRefs.reviveProgress = 0;
        store.setHoldActionUi(null, 0);
      }
    } else if (isHoldingInteract && nearAirdrop) {
      if (gameRefs.airdropHoldId !== nearAirdrop) {
        gameRefs.airdropHoldId = nearAirdrop;
        gameRefs.airdropProgress = 0;
      }
      gameRefs.airdropProgress = Math.min(1, gameRefs.airdropProgress + dt / 1.5);
      store.setHoldActionUi('Đang mở Rương Thiên Thạch (1.5s)...', gameRefs.airdropProgress);
      if (gameRefs.airdropProgress >= 1) {
        store.openAirdropChest(nearAirdrop);
        gameRefs.airdropHoldId = null;
        gameRefs.airdropProgress = 0;
        store.setHoldActionUi(null, 0);
      }
    } else if (gameRefs.reviveProgress > 0 || gameRefs.airdropProgress > 0 || store.holdActionLabel !== null) {
      gameRefs.revivingTargetId = null;
      gameRefs.reviveProgress = 0;
      gameRefs.airdropHoldId = null;
      gameRefs.airdropProgress = 0;
      store.setHoldActionUi(null, 0);
    }

    // Multi-Boss Spirit Shrine activation & one-way light barrier lock (Solo, Co-op, AND PvP!)
    if (gameRefs.isLockedInBossArena) {
      const locked = store.bosses.find((b) => b.id === gameRefs.lockedBossArenaId);
      if (!locked || locked.defeated || !locked.active) {
        gameRefs.isLockedInBossArena = false;
        gameRefs.lockedBossArenaId = null;
      }
    }

    let inActiveBossArenaNow = false;
    for (let i = 0; i < store.bosses.length; i++) {
      const b = store.bosses[i];
      if (b.defeated) continue;
      const arenaSpec = store.bossArenas.find((a) => a.arenaId === b.id);
      const arenaR = arenaSpec?.radius ?? SHRINE_RADIUS;
      const wallR = Math.max(arenaR, arenaSpec?.wallRadius ?? SHRINE_WALL_RADIUS);
      const distToArena = Math.hypot(tr.x - b.arenaCenter[0], tr.z - b.arenaCenter[1]);
      if (!b.active) {
        if (distToArena < arenaR - 0.8) {
          store.activateBoss(b.id);
          gameRefs.isLockedInBossArena = true;
          gameRefs.lockedBossArenaId = b.id;
          inActiveBossArenaNow = true;
          break;
        }
      } else {
        if (distToArena <= wallR + 0.5) {
          inActiveBossArenaNow = true;
        }
        if (!gameRefs.isLockedInBossArena && distToArena <= wallR - 0.9) {
          gameRefs.isLockedInBossArena = true;
          gameRefs.lockedBossArenaId = b.id;
        }
      }
    }
    if (store.localInActiveBossFight !== inActiveBossArenaNow) {
      store.setLocalInActiveBossFight(inActiveBossArenaNow);
    }

    if (store.mode === 'PVP') {
      if (store.nearbyChest) store.setNearbyChest(false);
    } else {
      const chestDist = Math.hypot(tr.x - START_CHEST_POS[0], tr.z - START_CHEST_POS[2]);
      store.setNearbyChest(!store.chestOpened && chestDist < 2.6);
    }

    const isRooted = now < gameRefs.rootedUntil;
    const isDodging = !isDowned && !isRooted && now < dodgeUntilRef.current;
    const isSkillCastLocked = !isDowned && (now < skillMoveRotLockUntilRef.current || skillDashRef.current.active);
    gameRefs.isDodgingLocal = isDodging;
    gameRefs.isInvincible = false;

    let targetVx = 0;
    let targetVz = 0;

    if (isRooted || isSkillCastLocked) {
      targetVx = 0;
      targetVz = 0;
      // Keep stamina ticking (drains if already in water, regens on land)
      const stamCfg = getLiveGameConfig().stamina;
      _staminaStepInput.wantsSprint = false;
      _staminaStepInput.isMoving = false;
      _staminaStepInput.isSwimming = isSwimming;
      _staminaStepInput.waterDepth = waterDepth;
      _staminaStepInput.isStunned = isRooted || now < gameRefs.playerHurtFlashUntil;
      _staminaStepInput.isDead = store.gameOver;
      _staminaStepInput.isDowned = isDowned;
      _staminaStepInput.isDodging = false;
      _staminaStepInput.isAttacking = true;
      const charStamRegen = getActiveCharacterDef()?.baseStats?.staminaRegenPerSec;
      stepStaminaState(gameRefs.staminaState, _staminaStepInput, stamCfg, dt, now, store.player.maxStamina, charStamRegen);
      gameRefs.isSprintingLocal = false;
      animInputRef.current.isSprinting = false;
      store.syncStaminaHud(
        gameRefs.staminaState.current,
        gameRefs.staminaState.max,
        gameRefs.staminaState.isExhausted
      );
    } else if (isDodging) {
      const dodgeSpeed = store.player.moveSpeed * 2.2;
      targetVx = _dodgeDir.x * dodgeSpeed;
      targetVz = _dodgeDir.z * dodgeSpeed;
    } else {
      const inX = THREE.MathUtils.clamp(
        ((KEYS.right ? 1 : 0) - (KEYS.left ? 1 : 0)) + mobileInput.moveX,
        -1,
        1
      );
      const inZ = THREE.MathUtils.clamp(
        ((KEYS.up ? 1 : 0) - (KEYS.down ? 1 : 0)) + mobileInput.moveY,
        -1,
        1
      );
      const inMag = Math.min(1, Math.hypot(inX, inZ));

      const stamCfg = getLiveGameConfig().stamina;
      _staminaStepInput.wantsSprint = !isSwimming && (KEYS.shift || mobileInput.sprinting);
      _staminaStepInput.isMoving = inMag > 0.08;
      _staminaStepInput.isSwimming = isSwimming;
      _staminaStepInput.waterDepth = waterDepth;
      _staminaStepInput.isStunned = now < gameRefs.rootedUntil || now < gameRefs.playerHurtFlashUntil;
      _staminaStepInput.isDead = store.gameOver;
      _staminaStepInput.isDowned = isDowned;
      _staminaStepInput.isDodging = isDodging;
      _staminaStepInput.isAttacking = attackActiveRef.current;
      const charStamRegen = getActiveCharacterDef()?.baseStats?.staminaRegenPerSec;
      const weatherStamRegenMult = store.mode === 'PVP' ? 1.0 : gameRefs.activeWeather.staminaRegenMult;
      const weatherStamDrainMult = store.mode === 'PVP' ? 1.0 : gameRefs.activeWeather.staminaDrainMult;
      const effectiveCharRegen =
        (charStamRegen && charStamRegen > 0 ? charStamRegen : (stamCfg.regenPerSec || 22)) *
        weatherStamRegenMult;
      const isSprintingNow = stepStaminaState(
        gameRefs.staminaState,
        _staminaStepInput,
        stamCfg,
        dt,
        now,
        store.player.maxStamina,
        effectiveCharRegen
      );
      if (isSprintingNow && weatherStamDrainMult > 1.01) {
        const extraDrain = (stamCfg.sprintCostPerSec || 18) * (weatherStamDrainMult - 1) * dt;
        gameRefs.staminaState.current = Math.max(0, gameRefs.staminaState.current - extraDrain);
      }
      if (
        !isSwimming &&
        !isSprintingNow &&
        !isDodging &&
        now < gameRefs.playerSkillBuff.untilMs &&
        gameRefs.playerSkillBuff.staminaRegenMult > 1.01
      ) {
        const effectiveBaseRegen = charStamRegen && charStamRegen > 0 ? charStamRegen : (stamCfg.regenPerSec || 22);
        const bonusRegen = effectiveBaseRegen * (gameRefs.playerSkillBuff.staminaRegenMult - 1) * dt;
        gameRefs.staminaState.current = Math.min(
          gameRefs.staminaState.max,
          gameRefs.staminaState.current + bonusRegen
        );
      }
      gameRefs.isSprintingLocal = isSprintingNow;
      animInputRef.current.isSprinting = isSprintingNow;
      store.syncStaminaHud(
        gameRefs.staminaState.current,
        gameRefs.staminaState.max,
        gameRefs.staminaState.isExhausted
      );

      // Gradual drowning HP drain when out of stamina in the river (every 500ms until HP reaches 0!)
      const drowningNow = isSwimming && Boolean(gameRefs.staminaState.isDrowning);
      gameRefs.isDrowningLocal = drowningNow;
      if (drowningNow && !isDowned && !store.gameOver) {
        if (now - gameRefs.lastDrownDotAt >= 500) {
          gameRefs.lastDrownDotAt = now;
          const drownTickDmg = Math.max(1, Math.round((stamCfg.drownDamagePerSec || 14) * 0.5));
          store.applyBossMudDotDamage(drownTickDmg, 'DROWN');
        }
      } else {
        gameRefs.lastDrownDotAt = 0;
      }

      if (inMag > 0.08) {
        const wx = (inX - inZ) * Math.SQRT1_2;
        const wz = (-inX - inZ) * Math.SQRT1_2;
        const len = Math.hypot(wx, wz) || 1;
        // Combine mud slow, dynamic swim/drown speed, Wind Shrine (+35%), Wind Step (+25%), Sprint, and Co-op DOWNED crawl (25%)
        const waterSlowMult = isSwimming
          ? drowningNow
            ? stamCfg.drownSpeedMult || 0.26
            : waterDepth === 'DEEP'
              ? stamCfg.swimSpeedMult || 0.58
              : Math.min(curSurface?.moveSpeedMult ?? 0.65, (stamCfg.swimSpeedMult || 0.58) * 1.12)
          : (curSurface ? curSurface.moveSpeedMult : 1.0);
        const windMult = now < gameRefs.windBuffUntil ? 1.35 : 1.0;
        const stepMult = now < gameRefs.windStepUntil ? 1.25 : 1.0;
        const sprintMult = isSprintingNow ? stamCfg.sprintSpeedMult : 1.0;
        const skillSpeedMult = Math.max(
          now < skillBuffRef.current.untilMs ? skillBuffRef.current.speedMult : 1.0,
          now < gameRefs.playerSkillBuff.untilMs ? gameRefs.playerSkillBuff.speedMult : 1.0
        );
        const skillSlowMult = now < gameRefs.playerSkillSlow.untilMs ? gameRefs.playerSkillSlow.mult : 1.0;
        const weatherSpeedMult = store.mode === 'PVP' ? 1.0 : gameRefs.activeWeather.moveSpeedMult;
        const downedMult = isDowned ? 0.25 : 1.0;
        const baseMoveSpeed =
          store.player.moveSpeed *
          gameRefs.mudSpeedMult *
          waterSlowMult *
          windMult *
          stepMult *
          sprintMult *
          skillSpeedMult *
          skillSlowMult *
          weatherSpeedMult *
          downedMult;
        const activeArtNow = getActivePlayerWeaponArt(store.player.equippedMelee, store.player.equippedBow);
        const aimingBowNow =
          !isDowned &&
          !isSwimming &&
          !store.player.equippedBow.isUnarmed &&
          (pcAimKindRef.current === 'BOW' ||
            (mobileInput.aimActive && mobileInput.aimKind === 'BOW') ||
            (activeArtNow?.art.kind === 'STARLIGHT_VOLLEY' &&
              (pcAimKindRef.current === 'ART' || (mobileInput.aimActive && mobileInput.aimKind === 'ART'))));
        const speed =
          (attackActiveRef.current
            ? baseMoveSpeed * 0.42
            : aimingBowNow
              ? baseMoveSpeed * 0.58
              : baseMoveSpeed) * inMag;
        targetVx = (wx / len) * speed;
        targetVz = (wz / len) * speed;

        if (!isDowned && !attackActiveRef.current && !aimingBowNow && now > bowVisualUntilRef.current) {
          targetYawRef.current = Math.atan2(wx, wz);
          gameRefs.playerYaw = targetYawRef.current;
          store.setPlayerState('MOVE');
        } else if (isDowned) {
          targetYawRef.current = Math.atan2(wx, wz);
          gameRefs.playerYaw = targetYawRef.current;
        }
      } else if (!isDowned && !attackActiveRef.current && now > bowVisualUntilRef.current) {
        store.setPlayerState('IDLE');
      }
    }

    const accelLambda = isDodging ? 30 : isSkillCastLocked ? 28 : 16;
    _smoothedVel.x = THREE.MathUtils.damp(_smoothedVel.x, targetVx, accelLambda, dt);
    _smoothedVel.y = THREE.MathUtils.damp(_smoothedVel.y, targetVz, accelLambda, dt);

    let vx = _smoothedVel.x;
    let vz = _smoothedVel.y;
    if (store.mode !== 'PVP' && !isDowned && !store.gameOver && !isDodging) {
      vx += gameRefs.activeWeather.windPushX;
      vz += gameRefs.activeWeather.windPushZ;
    }

    const lockedArenaBoss =
      gameRefs.isLockedInBossArena && gameRefs.lockedBossArenaId
        ? store.bosses.find((b) => b.id === gameRefs.lockedBossArenaId)
        : undefined;
    if (lockedArenaBoss && lockedArenaBoss.active && !lockedArenaBoss.defeated) {
      const ac = lockedArenaBoss.arenaCenter;
      const shrineDx = tr.x - ac[0];
      const shrineDz = tr.z - ac[1];
      const shrineDist = Math.hypot(shrineDx, shrineDz);
      const maxR = SHRINE_WALL_RADIUS - 0.72;
      const nextX = tr.x + vx * dt;
      const nextZ = tr.z + vz * dt;
      const ndx = nextX - ac[0];
      const ndz = nextZ - ac[1];
      const nDist = Math.hypot(ndx, ndz);
      if (nDist > maxR && nDist > 0.001) {
        const nx = ndx / nDist;
        const nz = ndz / nDist;
        const outwardDot = vx * nx + vz * nz;
        if (outwardDot > 0) {
          vx -= outwardDot * nx;
          vz -= outwardDot * nz;
          _smoothedVel.set(vx, vz);
        }
        if (shrineDist > maxR) {
          tr.x = ac[0] + (shrineDx / (shrineDist || 1)) * maxR;
          tr.z = ac[1] + (shrineDz / (shrineDist || 1)) * maxR;
        }
      }
    }

    // Deep rivers & lakes are now fully swimmable (draining stamina & drowning at 0 stamina) — never snap/push player back to shore!

    // Apply & decay BOUNCE_PAD impulse smoothly (zero allocation)
    const bi = gameRefs.dynamicAssetBounceImpulse;
    if (bi.lengthSq() > 0.04) {
      vx += bi.x;
      vz += bi.z;
      const decay = Math.exp(-7.5 * dt);
      bi.x *= decay;
      bi.z *= decay;
    } else if (bi.x !== 0 || bi.z !== 0) {
      bi.set(0, 0, 0);
    }

    // Pure-JS 2D XZ collision resolution (zero WASM bridge, zero allocations)
    clientCollisionWorld.resolveCircleMove(
      tr.x,
      tr.z,
      vx,
      vz,
      dt,
      PLAYER_BODY_RADIUS,
      _resolvedPos2D
    );
    tr.x = _resolvedPos2D.x;
    tr.y = PLAYER_SPAWN[1];
    tr.z = _resolvedPos2D.z;
    gameRefs.playerPosition.set(tr.x, tr.y, tr.z);
    gameRefs.playerVelocity.set(vx, 0, vz);

    // Melee Hitbox window (0.1s -> 0.25s) with Multi-Boss Arena isolation
    if (attackActiveRef.current) {
      const elapsedSec = (now - attackStartRef.current) / 1000;
      if (!attackHitAppliedRef.current && elapsedSec >= 0.09 && elapsedSec <= 0.25) {
        attackHitAppliedRef.current = true;
        const weapon = store.player.equippedMelee;
        const comboMult = attackStepRef.current === 3 ? 1.4 : 1.0;
        const fwdX = Math.sin(attackYawRef.current);
        const fwdZ = Math.cos(attackYawRef.current);
        const getDomain = (x: number, z: number): string | null => {
          const a = getBossArenaAtPoint(x, z);
          if (!a) return null;
          const b = store.bosses.find((entry) => entry.id === a.arenaId);
          return b && b.active && !b.defeated ? a.arenaId : null;
        };
        const localDomain = getDomain(tr.x, tr.z);

        for (const enemy of store.enemies) {
          if (enemy.state === 'DEAD') continue;
          const ePos = gameRefs.enemyPositions.get(enemy.id);
          if (!ePos) continue;
          if (getDomain(ePos.x, ePos.z) !== localDomain) continue;

          const dx = ePos.x - tr.x;
          const dz = ePos.z - tr.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= weapon.range + 0.85) {
            const dot = dist > 0.001 ? (dx * fwdX + dz * fwdZ) / dist : 1;
            if (dot > 0.15 || dist < 1.35) {
              const nx = dist > 0.001 ? dx / dist : fwdX;
              const nz = dist > 0.001 ? dz / dist : fwdZ;
              store.damageEnemy(enemy.id, weapon, comboMult, [nx, nz]);
            }
          }
        }

        if (store.mode === 'PVP') {
          // PvP melee cleave against living rival players (latency-compensated against both visual & targetPos)
          for (const rp of gameRefs.remotePlayers.values()) {
            if (!rp.alive || rp.playerState === 'DEAD') continue;
            if (getDomain(rp.targetPos.x, rp.targetPos.z) !== localDomain) {
              continue;
            }
            const dxCur = rp.currentPos.x - tr.x;
            const dzCur = rp.currentPos.z - tr.z;
            const distCur = Math.hypot(dxCur, dzCur);
            const dxTgt = rp.targetPos.x - tr.x;
            const dzTgt = rp.targetPos.z - tr.z;
            const distTgt = Math.hypot(dxTgt, dzTgt);
            const useTgt = distTgt < distCur;
            const dx = useTgt ? dxTgt : dxCur;
            const dz = useTgt ? dzTgt : dzCur;
            const dist = useTgt ? distTgt : distCur;
            if (dist <= weapon.range + 1.15) {
              const dot = dist > 0.001 ? (dx * fwdX + dz * fwdZ) / dist : 1;
              if (dot > 0.05 || dist < 1.65) {
                const nx = dist > 0.001 ? dx / dist : fwdX;
                const nz = dist > 0.001 ? dz / dist : fwdZ;
                store.damageRemotePlayer(rp.id, weapon, comboMult, [nx, nz]);
              }
            }
          }
        }

        // Melee strikes can also detonate nearby Explosive Blight Pods!
        for (const pod of store.explosivePods) {
          if (pod.exploded || pod.detonatingAt !== null) continue;
          const dx = pod.x - tr.x;
          const dz = pod.z - tr.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= weapon.range + 0.85) {
            const dot = dist > 0.001 ? (dx * fwdX + dz * fwdZ) / dist : 1;
            if (dot > 0.1 || dist < 1.4) {
              store.triggerExplosivePod(pod.id);
            }
          }
        }

        // Boss melee hitbox across all active undefeated Bosses in their matching arena!
        for (const b of store.bosses) {
          if (!b.active || b.defeated || localDomain !== b.id) continue;
          const bp = gameRefs.bossPositions.get(b.id);
          const bx = bp ? bp.x : b.position[0];
          const bz = bp ? bp.z : b.position[2];
          const dx = bx - tr.x;
          const dz = bz - tr.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= weapon.range + 1.9) {
            const dot = dist > 0.001 ? (dx * fwdX + dz * fwdZ) / dist : 1;
            if (dot > 0.05 || dist < 2.2) {
              const nx = dist > 0.001 ? dx / dist : fwdX;
              const nz = dist > 0.001 ? dz / dist : fwdZ;
              store.damageBoss(weapon, comboMult, [nx, nz], b.id);
            }
          }
        }
      }

      if (elapsedSec >= attackDurationRef.current) {
        attackActiveRef.current = false;
      }
    }

    // Live Hold-to-Aim Direction & Range Sync (Mobile Drag-Aim or PC Mouse/Key Hold)
    if (!isDowned && (mobileInput.aimActive || pcAimKindRef.current)) {
      const ap = gameRefs.aimPreview;
      if (mobileInput.aimActive) {
        const kind = mobileInput.aimKind;
        let yaw = mobileInput.aimYaw;
        if (kind === 'SKILL') {
          const charDef = getActiveCharacterDef(useCharacterStore.getState());
          const skill = charDef?.skills?.[mobileInput.aimSkillSlot];
          if (skill) {
            const pEff = Array.isArray(skill.effects) && skill.effects.length > 0 ? skill.effects[0] : null;
            const pZone = Array.isArray(skill.damageZones) && skill.damageZones.length > 0 ? skill.damageZones[0] : null;
            const shape = pEff?.shape ?? pZone?.shape ?? 'CIRCLE';
            const radius = pEff?.radius ?? pZone?.radius ?? 3.2;
            const length = pEff?.length ?? pZone?.length ?? 6.0;
            const width = pEff?.width ?? pZone?.width ?? 1.8;
            const angleDeg = pEff?.angleDeg ?? pZone?.angleDeg ?? 50;
            const offsetX = pEff?.offsetX ?? pZone?.offsetX ?? 0;
            const offsetZ = pEff?.offsetZ ?? pZone?.offsetZ ?? 0;
            const projCount = pEff?.projectileCount ?? pZone?.projectileCount ?? 1;
            const dashDist = skill.dashDistance || 0;
            let range = radius;
            if (shape === 'PROJECTILE') {
              range = Math.max(4.5, length);
            } else if (shape === 'BOX') {
              range = Math.max(2.6, length + Math.max(0, offsetZ), Math.abs(dashDist));
            } else if (Math.abs(dashDist) > 0.6 && shape !== 'CONE') {
              range = Math.max(2.6, Math.abs(dashDist) + radius * 0.5);
            } else if (shape === 'CONE') {
              range = Math.max(2.2, length > radius * 1.3 ? length : radius);
            } else {
              range = Math.max(1.8, radius);
            }
            if (!mobileInput.aimHasDir) {
              const autoR = Math.max(6.5, Math.min(20, range + 3.0));
              yaw = resolveTouchAimDir(autoR).yaw;
            }
            ap.active = true;
            ap.kind = 'SKILL';
            ap.yaw = yaw;
            ap.range = range;
            ap.artKind = null;
            ap.colorHex = skill.vfxColorHex || '#38bdf8';
            ap.hasManualDir = mobileInput.aimHasDir;
            ap.skillShape = shape;
            ap.skillWidth = width;
            ap.skillAngleRad = (Math.max(5, Math.min(360, angleDeg)) * Math.PI) / 180;
            ap.skillOffsetX = offsetX;
            ap.skillOffsetZ = offsetZ;
            ap.skillProjectileCount = Math.max(1, Math.min(7, Math.round(projCount)));
            ap.skillDashDistance = dashDist;
          } else {
            ap.active = false;
          }
        } else {
          if (!mobileInput.aimHasDir) {
            const autoR =
              kind === 'MELEE'
                ? store.player.equippedMelee.range + 6.5
                : Math.min(18, store.player.equippedBow.range);
            yaw = resolveTouchAimDir(autoR).yaw;
          }
          ap.active = true;
          ap.kind = kind;
          ap.yaw = yaw;
          ap.hasManualDir = mobileInput.aimHasDir;
          if (kind === 'MELEE') {
            ap.range = store.player.equippedMelee.range + 0.85;
            ap.artKind = null;
            ap.colorHex =
              store.player.equippedMelee.colorHex === '#bdc3c7'
                ? '#facc15'
                : store.player.equippedMelee.colorHex;
          } else if (kind === 'BOW') {
            ap.range = store.player.equippedBow.range;
            ap.artKind = null;
            ap.colorHex = '#c084fc';
          } else {
            const resolved = getActivePlayerWeaponArt(
              store.player.equippedMelee,
              store.player.equippedBow
            );
            if (resolved) {
              ap.artKind = resolved.art.kind;
              ap.colorHex = resolved.art.colorHex;
              ap.range =
                resolved.art.kind === 'DASH_SLASH'
                  ? 4.6
                  : resolved.art.kind === 'SOLAR_WHIRLWIND'
                    ? 3.35
                    : resolved.art.kind === 'RADIANT_WAVE'
                      ? 12.0
                      : store.player.equippedBow.range;
            } else {
              ap.active = false;
            }
          }
        }
        if (ap.active && !attackActiveRef.current && !isSkillCastLocked) {
          targetYawRef.current = yaw;
          gameRefs.playerYaw = yaw;
        }
      } else if (pcAimKindRef.current) {
        const kind = pcAimKindRef.current;
        const m = gameRefs.mouseWorldPos;
        const yaw = Math.atan2(m.x - tr.x, m.z - tr.z);
        if (kind === 'SKILL') {
          const charDef = getActiveCharacterDef(useCharacterStore.getState());
          const skill = charDef?.skills?.[pcAimSkillSlotRef.current];
          if (skill) {
            const pEff = Array.isArray(skill.effects) && skill.effects.length > 0 ? skill.effects[0] : null;
            const pZone = Array.isArray(skill.damageZones) && skill.damageZones.length > 0 ? skill.damageZones[0] : null;
            const shape = pEff?.shape ?? pZone?.shape ?? 'CIRCLE';
            const radius = pEff?.radius ?? pZone?.radius ?? 3.2;
            const length = pEff?.length ?? pZone?.length ?? 6.0;
            const width = pEff?.width ?? pZone?.width ?? 1.8;
            const angleDeg = pEff?.angleDeg ?? pZone?.angleDeg ?? 50;
            const offsetX = pEff?.offsetX ?? pZone?.offsetX ?? 0;
            const offsetZ = pEff?.offsetZ ?? pZone?.offsetZ ?? 0;
            const projCount = pEff?.projectileCount ?? pZone?.projectileCount ?? 1;
            const dashDist = skill.dashDistance || 0;
            let range = radius;
            if (shape === 'PROJECTILE') {
              range = Math.max(4.5, length);
            } else if (shape === 'BOX') {
              range = Math.max(2.6, length + Math.max(0, offsetZ), Math.abs(dashDist));
            } else if (Math.abs(dashDist) > 0.6 && shape !== 'CONE') {
              range = Math.max(2.6, Math.abs(dashDist) + radius * 0.5);
            } else if (shape === 'CONE') {
              range = Math.max(2.2, length > radius * 1.3 ? length : radius);
            } else {
              range = Math.max(1.8, radius);
            }
            ap.active = true;
            ap.kind = 'SKILL';
            ap.yaw = yaw;
            ap.range = range;
            ap.artKind = null;
            ap.colorHex = skill.vfxColorHex || '#38bdf8';
            ap.hasManualDir = true;
            ap.skillShape = shape;
            ap.skillWidth = width;
            ap.skillAngleRad = (Math.max(5, Math.min(360, angleDeg)) * Math.PI) / 180;
            ap.skillOffsetX = offsetX;
            ap.skillOffsetZ = offsetZ;
            ap.skillProjectileCount = Math.max(1, Math.min(7, Math.round(projCount)));
            ap.skillDashDistance = dashDist;
          } else {
            ap.active = false;
          }
        } else {
          ap.active = true;
          ap.kind = kind;
          ap.yaw = yaw;
          ap.hasManualDir = true;
          if (kind === 'MELEE') {
            ap.range = store.player.equippedMelee.range + 0.85;
            ap.artKind = null;
            ap.colorHex =
              store.player.equippedMelee.colorHex === '#bdc3c7'
                ? '#facc15'
                : store.player.equippedMelee.colorHex;
          } else if (kind === 'BOW') {
            ap.range = store.player.equippedBow.range;
            ap.artKind = null;
            ap.colorHex = '#c084fc';
          } else {
            const resolved = getActivePlayerWeaponArt(
              store.player.equippedMelee,
              store.player.equippedBow
            );
            if (resolved) {
              ap.artKind = resolved.art.kind;
              ap.colorHex = resolved.art.colorHex;
              ap.range =
                resolved.art.kind === 'DASH_SLASH'
                  ? 4.6
                  : resolved.art.kind === 'SOLAR_WHIRLWIND'
                    ? 3.35
                    : resolved.art.kind === 'RADIANT_WAVE'
                      ? 12.0
                      : store.player.equippedBow.range;
            } else {
              ap.active = false;
            }
          }
        }
        if (ap.active && !attackActiveRef.current && !isSkillCastLocked) {
          targetYawRef.current = yaw;
          gameRefs.playerYaw = yaw;
        }
      }
    } else if (gameRefs.aimPreview.active) {
      gameRefs.aimPreview.active = false;
    }

    // Smooth Quaternion.slerp orientation
    if (visualGroupRef.current) {
      slerpYaw(visualGroupRef.current.quaternion, targetYawRef.current, 18, dt);
    }

    // Feed live procedural joint animation parameters into WardenModel (zero allocations!)
    const speedMag = Math.hypot(vx, vz);
    const activeArtForBow = getActivePlayerWeaponArt(store.player.equippedMelee, store.player.equippedBow);
    const isAimingBowArt =
      activeArtForBow?.art.kind === 'STARLIGHT_VOLLEY' &&
      (pcAimKindRef.current === 'ART' || (mobileInput.aimActive && mobileInput.aimKind === 'ART'));
    const isPrimaryBowEquipped = !store.player.equippedMelee.isUnarmed && store.player.equippedMelee.type === 'BOW';
    const isAimingPrimaryBow =
      !isDowned &&
      !isSwimming &&
      !isDodging &&
      isPrimaryBowEquipped &&
      (pcAimKindRef.current === 'MELEE' || (mobileInput.aimActive && mobileInput.aimKind === 'MELEE'));
    const isAimingSecondary =
      !isDowned &&
      !isSwimming &&
      !isDodging &&
      !store.player.equippedBow.isUnarmed &&
      (pcAimKindRef.current === 'BOW' ||
        (mobileInput.aimActive && mobileInput.aimKind === 'BOW') ||
        isAimingBowArt);
    const isDrawingBow = isAimingPrimaryBow || isAimingSecondary;

    if (isDrawingBow) {
      if (bowAimStartRef.current === 0) bowAimStartRef.current = now;
    } else {
      bowAimStartRef.current = 0;
    }

    const bowDrawProgress = isDrawingBow
      ? Math.min(1, (now - bowAimStartRef.current) / 260)
      : 0;
    const bowReleaseElapsed = bowReleaseAtRef.current > 0 ? now - bowReleaseAtRef.current : 9999;
    const bowReleaseProgress =
      !isDrawingBow && bowReleaseElapsed >= 0 && bowReleaseElapsed < 340
        ? Math.min(1, bowReleaseElapsed / 340)
        : 0;

    const usingBow = isDrawingBow || now < bowVisualUntilRef.current;
    const usingSecondaryNow =
      isAimingSecondary || (!isAimingPrimaryBow && !isPrimaryBowEquipped && now < bowVisualUntilRef.current);
    gameRefs.isAttackingLocal = attackActiveRef.current;
    gameRefs.usingBowLocal = usingBow;

    animIn.state = isDodging
      ? 'DODGE'
      : attackActiveRef.current || usingBow
        ? 'ATTACK'
        : speedMag > 0.45
          ? 'RUN'
          : 'IDLE';
    animIn.speedRatio = Math.min(2.2, speedMag / 6.0);
    animIn.attackProgress = attackActiveRef.current
      ? Math.min(1, (now - attackStartRef.current) / Math.max(1, attackDurationRef.current * 1000))
      : 0;
    animIn.comboStep = attackStepRef.current;
    animIn.usingBow = usingBow;
    animIn.usingSecondary = usingSecondaryNow;
    animIn.bowDrawProgress = bowDrawProgress;
    animIn.bowReleaseProgress = bowReleaseProgress;
    animIn.dodgeProgress = isDodging
      ? Math.min(1, (now - dodgeStartRef.current) / 250)
      : 0;
    animIn.hurtFlash = now < gameRefs.playerHurtFlashUntil;
    animIn.isStealthed = isActuallyStealthed;
    animIn.isSwimming = isSwimming;
    animIn.isDrowning = gameRefs.isDrowningLocal;
    animIn.isSpawnProtected = now < gameRefs.spawnProtectionUntil;
    animIn.isDowned = isDowned;
    const torchRemMs = gameRefs.torchUntil - now;
    animIn.torchActive = torchRemMs > 0;
    animIn.torchStrength =
      torchRemMs <= 0 ? 0 : torchRemMs < TORCH_FADE_MS ? torchRemMs / TORCH_FADE_MS : 1;

    // Active dynamic map asset player interaction effect (zero allocations!)
    const pae = gameRefs.playerAssetEffect;
    if (pae.preset !== 'NONE' && now < pae.untilAt) {
      const totalMs = Math.max(1, pae.untilAt - pae.startedAt);
      animIn.assetEffectPreset = pae.preset;
      animIn.assetEffectColor = pae.color;
      animIn.assetEffectProgress = Math.max(0, Math.min(1, (now - pae.startedAt) / totalMs));
      animIn.assetEffectIntensity = pae.intensity;
      animIn.assetEffectBodyAnim = pae.bodyAnim;
    } else {
      animIn.assetEffectPreset = 'NONE';
      animIn.assetEffectProgress = 0;
      animIn.assetEffectBodyAnim = 'NONE';
    }
    // Prune expired 3D character skill VFX
    useCharacterStore.getState().pruneWorldSkillVfx(Date.now());
  });

  // Dynamic Character, Skin & Gender subscriptions + 4-Skill Executor
  const selectedCharId = useCharacterStore((s) => s.selectedCharacterId);
  const selectedSkinsMap = useCharacterStore((s) => s.selectedSkins);
  const selectedGendersMap = useCharacterStore((s) => s.selectedGenders);
  const allSkinsList = useCharacterStore((s) => s.skins);
  const activeCharSkillCast = useCharacterStore((s) => s.activeSkillCast);
  const worldSkillVfx = useCharacterStore((s) => s.worldSkillVfx);

  const activeSkinDef = useMemo(
    () => getActiveSkinDef(selectedCharId),
    [selectedCharId, selectedSkinsMap, allSkinsList]
  );
  const activeGender = useMemo(
    () => getActiveGender(selectedCharId),
    [selectedCharId, selectedGendersMap]
  );
  const activeSkinUrl = resolveSkinModelUrlForGender(activeSkinDef, activeGender) || null;

  useEffect(() => {
    const canCastCharacterSkill = (slotIndex: number, warnStamina = false): boolean => {
      const storeNow = useGameStore.getState();
      if (
        !storeNow.started ||
        storeNow.gameOver ||
        storeNow.isSpectating ||
        storeNow.pvpMatchEnded ||
        storeNow.pauseOpen ||
        storeNow.inventoryOpen ||
        storeNow.forgeOpen ||
        storeNow.pendingPerkChoices.length > 0 ||
        storeNow.playerState === 'DOWNED' ||
        gameRefs.isSwimmingLocal
      ) {
        return false;
      }
      const charStore = useCharacterStore.getState();
      const charDef = getActiveCharacterDef(charStore);
      const skill = charDef?.skills?.[slotIndex];
      if (!skill) return false;
      const now = performance.now();
      if (now < dodgeUntilRef.current || now < castLockUntilRef.current) return false;
      const wallNow = Date.now();
      const cdUntil = charStore.skillCooldownUntil[slotIndex] || 0;
      if (wallNow < cdUntil) return false;

      if (gameRefs.staminaState.isExhausted || gameRefs.staminaState.current < skill.staminaCost) {
        if (warnStamina) {
          const isEn = storeNow.language === 'en';
          storeNow.showEventBanner(
            isEn
              ? gameRefs.staminaState.isExhausted
                ? '⚡ Exhausted! Recover Stamina first.'
                : `⚡ Not enough Stamina (${skill.staminaCost})!`
              : gameRefs.staminaState.isExhausted
                ? '⚡ Đang kiệt sức! Chờ hồi Thể Lực.'
                : `⚡ Không đủ Thể Lực (cần ${skill.staminaCost})!`,
            1800
          );
        }
        return false;
      }
      return true;
    };

    const performCharacterSkill = (slotIndex: number, overrideYaw?: number) => {
      if (gameRefs.isSwimmingLocal) return;
      const storeNow = useGameStore.getState();
      if (
        !storeNow.started ||
        storeNow.gameOver ||
        storeNow.isSpectating ||
        storeNow.pvpMatchEnded ||
        storeNow.pauseOpen ||
        storeNow.inventoryOpen ||
        storeNow.forgeOpen ||
        storeNow.playerState === 'DOWNED'
      ) {
        return;
      }
      const charStore = useCharacterStore.getState();
      const charDef = getActiveCharacterDef(charStore);
      if (!charDef || !charDef.skills[slotIndex]) return;
      const skill = charDef.skills[slotIndex];
      const now = performance.now();
      const wallNow = Date.now();
      if (now < castLockUntilRef.current || now < dodgeUntilRef.current) return;
      const cdUntil = charStore.skillCooldownUntil[slotIndex] || 0;
      if (wallNow < cdUntil) return;

      const stamCfg = getLiveGameConfig().stamina;
      const stamRes = tryConsumeInstantStamina(gameRefs.staminaState, skill.staminaCost, stamCfg, now);
      if (!stamRes.ok) {
        const isEn = storeNow.language === 'en';
        storeNow.showEventBanner(
          isEn
            ? stamRes.reason === 'EXHAUSTED'
              ? '⚡ Exhausted! Recover Stamina first.'
              : `⚡ Not enough Stamina (${skill.staminaCost})!`
            : stamRes.reason === 'EXHAUSTED'
              ? '⚡ Đang kiệt sức! Chờ hồi Thể Lực.'
              : `⚡ Không đủ Thể Lực (cần ${skill.staminaCost})!`,
          1800
        );
        return;
      }

      // Capture cast start position BEFORE dashing so dash-through hitboxes align accurately
      const castStartX = posRef.current.x;
      const castStartZ = posRef.current.z;

      // Use explicitly aimed yaw from hold-to-aim release, otherwise fall back to cursor (PC) or facing yaw
      const yaw =
        typeof overrideYaw === 'number' && Number.isFinite(overrideYaw)
          ? overrideYaw
          : detectTouchDevice()
            ? gameRefs.playerYaw
            : Math.atan2(gameRefs.mouseWorldPos.x - castStartX, gameRefs.mouseWorldPos.z - castStartZ);
      if (Number.isFinite(yaw)) {
        targetYawRef.current = yaw;
        gameRefs.playerYaw = yaw;
      }
      const durMs = Math.max(360, Math.round(skill.castTimeSec * 1000));
      castLockUntilRef.current = now + durMs;
      skillMoveRotLockUntilRef.current = now + durMs;
      const castYaw = gameRefs.playerYaw;
      const dirX = Math.sin(castYaw);
      const dirZ = Math.cos(castYaw);

      // Compute safe smooth dash/blink target along obstacle-checked steps
      let endX = castStartX;
      let endZ = castStartZ;
      if (Math.abs(skill.dashDistance) > 0.05) {
        const steps = 8;
        for (let s = 1; s <= steps; s++) {
          const frac = s / steps;
          const tx = castStartX + dirX * skill.dashDistance * frac;
          const tz = castStartZ + dirZ * skill.dashDistance * frac;
          if (!isPointBlockedBySolidObstacle(tx, tz, PLAYER_BODY_RADIUS)) {
            endX = tx;
            endZ = tz;
          } else {
            break;
          }
        }
        if (Math.hypot(endX - castStartX, endZ - castStartZ) > 0.08) {
          skillDashRef.current = {
            active: true,
            startX: castStartX,
            startZ: castStartZ,
            endX,
            endZ,
            startedAt: now,
            durationMs: Math.min(240, Math.max(110, Math.round(Math.abs(skill.dashDistance) * 32))),
          };
        }
      }

      const skillEffects = Array.isArray(skill.effects) && skill.effects.length > 0 ? skill.effects : [];
      const hasEffectHealOrBuff = skillEffects.some(
        (e) => e.effectType === 'HEAL_ZONE' || e.effectType === 'BUFF_ZONE'
      );

      // Apply legacy self status effect ONLY when skill.effects doesn't already handle Heal/Buff
      if (skill.statusEffect && !hasEffectHealOrBuff) {
        if (skill.statusEffect.healPct > 0) {
          storeNow.applyLocalAllyHeal(skill.statusEffect.healPct, [castStartX, 1.9, castStartZ]);
        }
        if (skill.statusEffect.speedMult > 1.01 || skill.statusEffect.atkMult > 1.01) {
          const legacyStats: string[] = [];
          if (skill.statusEffect.speedMult > 1.01) legacyStats.push('SPEED');
          if (skill.statusEffect.atkMult > 1.01) legacyStats.push('ATK');
          storeNow.applyLocalAllyBuff({
            durationMs: Math.max(500, Math.round((skill.statusEffect.durationSec || 3.5) * 1000)),
            buffStats: legacyStats,
            speedMult: Math.max(1, skill.statusEffect.speedMult || 1),
            atkMult: Math.max(1, skill.statusEffect.atkMult || 1),
          });
        }
      }

      const vfxPreset = resolveSkillVfxPreset(skill);
      const primaryZone = skill.damageZones[0];
      const isMultiplayer = storeNow.mode === 'COOP' || storeNow.mode === 'PVP';

      // Set cooldown + trigger smooth animation clip + concrete 3D Skill VFX (tinted by Skin VFX if set)
      const skinSkillTint = getActiveSkinDef(charDef.id)?.skinVfx?.skillTintHex || '';
      const effectiveSkillColor = skinSkillTint || skill.vfxColorHex;
      charStore.setSkillCooldown(slotIndex, wallNow + Math.round(skill.cooldownSec * 1000));
      charStore.setActiveSkillCast({
        slot: skill.slot,
        clip: skill.clip || `Skill_${skill.slot}`,
        startedAt: wallNow,
        durationMs: durMs,
        vfxColorHex: effectiveSkillColor,
      });

      if (vfxPreset) {
        const vfxAnchorX = vfxPreset === 'BLINK_SURGE' ? endX : castStartX;
        const vfxAnchorZ = vfxPreset === 'BLINK_SURGE' ? endZ : castStartZ;
        charStore.pushWorldSkillVfx({
          id: `csvfx_${wallNow}_${slotIndex}`,
          preset: vfxPreset,
          casterX: vfxAnchorX,
          casterZ: vfxAnchorZ,
          casterYaw: castYaw,
          vfxColorHex: effectiveSkillColor,
          radius: primaryZone?.radius ?? 3.2,
          length: primaryZone?.length ?? 5.5,
          angleDeg: primaryZone?.angleDeg ?? 50,
          offsetZ: primaryZone?.offsetZ ?? 0,
          projectileCount: primaryZone?.projectileCount ?? 3,
          createdAt: wallNow,
          expiresAt: wallNow + Math.max(520, durMs),
        });
      }

      storeNow.breakLocalStealth();

      // Archetype-appropriate sound feedback (supports GLB-only skills where vfxPreset is null)
      if (
        vfxPreset === 'SHURIKEN_FAN' ||
        vfxPreset === 'ARCANE_BOLT' ||
        vfxPreset === 'PIERCING_ARROW' ||
        vfxPreset === 'ARROW_RAIN' ||
        vfxPreset === 'STARLIGHT_BARRAGE' ||
        (!vfxPreset && primaryZone?.shape === 'PROJECTILE')
      ) {
        soundEngine.playBowRelease();
      } else if (
        vfxPreset === 'HOLY_SLAM' ||
        vfxPreset === 'ARCANE_NOVA' ||
        vfxPreset === 'FROST_TEMPEST' ||
        (!vfxPreset && (primaryZone?.shape === 'RING' || primaryZone?.shape === 'CIRCLE'))
      ) {
        soundEngine.playBossSlam();
      } else {
        soundEngine.playSwordSwing((slotIndex % 3) + 1);
      }

      const atkBuff = Math.max(
        now < skillBuffRef.current.untilMs ? skillBuffRef.current.atkMult : 1.0,
        now < gameRefs.playerSkillBuff.untilMs ? gameRefs.playerSkillBuff.atkMult : 1.0
      );

      // Execute ALL dynamic skill effects (1..6 per skill): Instant Bursts, Projectiles, Persistent Fields, Ally Heals & Dynamic Buffs
      const executeEffects = skillEffects.length > 0 ? skillEffects : [];
      for (let ei = 0; ei < executeEffects.length; ei++) {
        const eff = executeEffects[ei];
        const delayMs = Math.min(2000, Math.max(20, Math.round((eff.delaySec ?? 0.22) * 1000)));
        const effColor = eff.vfxColorHex || skill.vfxColorHex || '#38bdf8';

        // 1) PERSISTENT GROUND / AURA FIELD (durationSec > 0)
        if (eff.durationSec > 0.05 && eff.shape !== 'PROJECTILE') {
          window.setTimeout(() => {
            const curStore = useGameStore.getState();
            if (curStore.gameOver || curStore.pvpMatchEnded) return;
            const spawnWall = Date.now();
            const fieldAnchorX = eff.followCaster
              ? posRef.current.x
              : vfxPreset === 'BLINK_SURGE'
                ? endX
                : castStartX;
            const fieldAnchorZ = eff.followCaster
              ? posRef.current.z
              : vfxPreset === 'BLINK_SURGE'
                ? endZ
                : castStartZ;
            const fieldId = `sfield_${spawnWall}_${slotIndex}_${ei}`;
            const fieldDurMs = Math.max(400, Math.round(eff.durationSec * 1000));
            const vfxStyle = resolveFieldVfxStyle(eff);

            if (gameRefs.activeSkillFields.length >= 24) {
              gameRefs.activeSkillFields.shift();
            }
            gameRefs.activeSkillFields.push({
              id: fieldId,
              casterId: 'LOCAL',
              isLocalCaster: true,
              isFromAlly: true,
              casterX: fieldAnchorX,
              casterZ: fieldAnchorZ,
              casterYaw: castYaw,
              vfxColorHex: effColor,
              vfxStyle,
              effect: eff,
              createdAt: spawnWall,
              expiresAt: spawnWall + fieldDurMs,
              lastTickAt: 0,
              atkBuffAtCast: atkBuff,
            });
            useCharacterStore.getState().bumpSkillFieldVersion();

            if (isMultiplayer) {
              multiplayerClient.sendGameEvent(
                'CHAR_SKILL_FIELD',
                {
                  id: fieldId,
                  casterX: fieldAnchorX,
                  casterZ: fieldAnchorZ,
                  casterYaw: castYaw,
                  vfxColorHex: effColor,
                  effect: eff,
                },
                'OTHERS'
              );
            }
          }, delayMs);
          continue;
        }

        // 2) PROJECTILE FAN / CRESCENT WAVE
        if (eff.shape === 'PROJECTILE' || (vfxPreset === 'CRESCENT_WAVE' && eff.shape === 'CONE' && eff.effectType === 'INSTANT_DAMAGE')) {
          const hideProjVisual = !vfxPreset || eff.vfxEnabled === false;
          const launchDelayMs = Math.min(350, Math.max(40, Math.round(delayMs * 0.65)));
          window.setTimeout(() => {
            const curStore = useGameStore.getState();
            if (curStore.gameOver || curStore.pvpMatchEnded) return;
            const weapon = curStore.player.equippedMelee;
            const originX = posRef.current.x;
            const originZ = posRef.current.z;

            if (vfxPreset === 'CRESCENT_WAVE' && eff.shape !== 'PROJECTILE') {
              const mult = Math.max(0.1, eff.damageMult || 1.75) * atkBuff;
              const speed = 18;
              const { damage, isCrit } = curStore.calculatePlayerDamage(weapon, mult, 0);
              const waveProj = {
                owner: 'PLAYER' as const,
                kind: 'RADIANT_WAVE' as const,
                position: [originX + dirX * 0.9, 1.0, originZ + dirZ * 0.9] as [number, number, number],
                velocity: [dirX * speed, 0, dirZ * speed] as [number, number, number],
                damage,
                isCrit,
                radius: Math.max(1.1, Math.min(1.8, (eff.width ?? 2.6) * 0.5)),
                color: effColor,
                maxLifeMs: Math.round(((Math.max(6, eff.length ?? 8.5)) / speed) * 1000),
                pierceObstacles: true,
                pierceTargets: true,
                damageMultiplier: mult,
                hideVisual: hideProjVisual,
              };
              curStore.spawnProjectile(waveProj);
              if (isMultiplayer && !hideProjVisual) {
                multiplayerClient.sendGameEvent('SPAWN_PROJECTILE', { projectile: { ...waveProj, cosmeticOnly: true } }, 'OTHERS');
              }
              return;
            }

            const count = Math.max(1, Math.min(9, eff.projectileCount || 3));
            const spreadRad = ((eff.angleDeg || 36) * Math.PI) / 180;
            const speed = Math.max(10, Math.min(34, eff.projectileSpeed || 20));
            const range = Math.max(5, eff.length || 12);
            const mult = Math.max(0.1, eff.damageMult || 1.0) * atkBuff;
            const projKind =
              vfxPreset === 'SHURIKEN_FAN'
                ? ('SHURIKEN' as const)
                : vfxPreset === 'PIERCING_ARROW' || vfxPreset === 'STARLIGHT_BARRAGE'
                  ? ('STARLIGHT_ARROW' as const)
                  : ('ARCANE_BOLT' as const);
            const { damage, isCrit } = curStore.calculatePlayerDamage(weapon, mult, 0);
            for (let pi = 0; pi < count; pi++) {
              const frac = count === 1 ? 0 : pi / (count - 1) - 0.5;
              const shotYaw = castYaw + frac * spreadRad;
              const sx = Math.sin(shotYaw);
              const sz = Math.cos(shotYaw);
              const proj = {
                owner: 'PLAYER' as const,
                kind: projKind,
                position: [originX + sx * 0.8, Math.max(0.85, eff.offsetY || 1.05), originZ + sz * 0.8] as [number, number, number],
                velocity: [sx * speed, 0, sz * speed] as [number, number, number],
                damage,
                isCrit,
                radius: Math.max(0.38, Math.min(0.85, eff.radius || 0.55)),
                color: effColor,
                maxLifeMs: Math.round((range / speed) * 1000),
                pierceObstacles: false,
                pierceTargets: false,
                damageMultiplier: mult,
                hideVisual: hideProjVisual,
              };
              curStore.spawnProjectile(proj);
              if (isMultiplayer && !hideProjVisual) {
                multiplayerClient.sendGameEvent('SPAWN_PROJECTILE', { projectile: { ...proj, cosmeticOnly: true } }, 'OTHERS');
              }
            }
          }, launchDelayMs);
          continue;
        }

        // 3) INSTANT EFFECT PULSE (Ally Heal/Buff or Enemy Burst/Slow/Root/Vulnerable/Pull)
        window.setTimeout(() => {
          const curStore = useGameStore.getState();
          if (curStore.gameOver || curStore.pvpMatchEnded) return;
          const weapon = curStore.player.equippedMelee;
          const anchorX = vfxPreset === 'BLINK_SURGE' ? endX : castStartX;
          const anchorZ = vfxPreset === 'BLINK_SURGE' ? endZ : castStartZ;
          const statusMs = Math.max(400, Math.round((eff.statusDurationSec || 2.5) * 1000));

          // Instant Ally / Self Heal & Buff
          if (eff.targetTeam === 'ALLY' || eff.targetTeam === 'SELF' || eff.targetTeam === 'ALL') {
            if (eff.effectType === 'HEAL_ZONE' && eff.healPct > 0) {
              curStore.applyLocalAllyHeal(eff.healPct, [posRef.current.x, 1.9, posRef.current.z]);
            }
            if (eff.effectType === 'BUFF_ZONE') {
              curStore.applyLocalAllyBuff({
                durationMs: statusMs,
                buffStats: eff.buffStats,
                speedMult: eff.speedMult,
                atkMult: eff.atkMult,
                damageReductionPct: eff.damageReductionPct,
                staminaRegenMult: eff.staminaRegenMult,
              });
            }
            if (isMultiplayer && curStore.mode === 'COOP' && eff.targetTeam !== 'SELF') {
              multiplayerClient.sendGameEvent(
                'CHAR_SKILL_FIELD',
                {
                  instantPulse: true,
                  casterX: anchorX,
                  casterZ: anchorZ,
                  casterYaw: castYaw,
                  vfxColorHex: effColor,
                  effect: eff,
                },
                'OTHERS'
              );
            }
          }

          if (eff.targetTeam !== 'ENEMY' && eff.targetTeam !== 'ALL') return;

          const getDomain = (x: number, z: number): string | null => {
            const a = getBossArenaAtPoint(x, z);
            if (!a) return null;
            const b = curStore.bosses.find((entry) => entry.id === a.arenaId);
            return b && b.active && !b.defeated ? a.arenaId : null;
          };
          const localDomain = getDomain(anchorX, anchorZ);

          const pointToDashSeg = (qx: number, qz: number) => {
            const vx = endX - castStartX;
            const vz = endZ - castStartZ;
            const l2 = vx * vx + vz * vz;
            const t = l2 > 0.0001 ? Math.max(0, Math.min(1, ((qx - castStartX) * vx + (qz - castStartZ) * vz) / l2)) : 0;
            return Math.hypot(qx - (castStartX + t * vx), qz - (castStartZ + t * vz));
          };

          const isDashBox = eff.shape === 'BOX' && Math.hypot(endX - castStartX, endZ - castStartZ) > 0.8;
          const effectiveMult = Math.max(0, eff.damageMult || 0) * atkBuff;

          const hitsTarget = (tx: number, tz: number, targetR: number) => {
            if (isDashBox && pointToDashSeg(tx, tz) <= Math.max(1.2, eff.width * 0.65) + targetR) {
              return true;
            }
            return testTargetInDamageZone(anchorX, anchorZ, castYaw, eff, tx, tz, targetR);
          };

          // Explosive pods
          if (effectiveMult > 0.01) {
            for (const pod of curStore.explosivePods) {
              if (!pod.exploded && pod.detonatingAt === null && hitsTarget(pod.x, pod.z, 0.7)) {
                curStore.triggerExplosivePod(pod.id);
              }
            }
          }

          // Living enemies
          for (const enemy of curStore.enemies) {
            if (enemy.state === 'DEAD' || enemy.hp <= 0) continue;
            const ePos = gameRefs.enemyPositions.get(enemy.id);
            const ex = ePos ? ePos.x : enemy.position[0];
            const ez = ePos ? ePos.z : enemy.position[2];
            if (getDomain(ex, ez) !== localDomain) continue;
            if (!hitsTarget(ex, ez, 0.85)) continue;

            const kbDirX = ex - anchorX;
            const kbDirZ = ez - anchorZ;
            const kbLen = Math.hypot(kbDirX, kbDirZ) || 1;
            const kbSign = eff.knockback >= 0 ? 1 : -1;
            const kbScale = Math.min(2.2, Math.abs(eff.knockback || 0) * 0.55);
            const kbVec: [number, number] | undefined =
              kbScale > 0.05 ? [(kbDirX / kbLen) * kbSign * kbScale, (kbDirZ / kbLen) * kbSign * kbScale] : undefined;

            if (effectiveMult > 0.01) {
              curStore.damageEnemy(enemy.id, weapon, effectiveMult, kbVec);
            } else if (kbVec) {
              const kb = gameRefs.enemyKnockbacks.get(enemy.id);
              if (kb) {
                kb.x += kbVec[0] * 5.0;
                kb.z += kbVec[1] * 5.0;
              }
            }

            if (eff.effectType === 'SLOW_ZONE' && eff.slowPct > 0) {
              curStore.applyEnemySlow(enemy.id, statusMs, eff.slowPct);
            }
            if (eff.effectType === 'STUN_ROOT') {
              curStore.applyEnemyRoot(enemy.id, Math.min(3000, statusMs));
            }
            if (eff.effectType === 'DEBUFF_VULNERABLE' && eff.vulnerablePct > 0) {
              curStore.applyEnemyVulnerable(enemy.id, statusMs, eff.vulnerablePct);
            }
            if (eff.effectType === 'PERSISTENT_DOT' && effectiveMult > 0.01) {
              const dotBase = Math.max(8, curStore.player.baseAttack + (weapon.damageBonus || 0));
              curStore.applyEnemyBurn(enemy.id, statusMs, Math.max(4, Math.round(dotBase * effectiveMult * 0.35)));
            }
          }

          // PvP rival players
          if (curStore.mode === 'PVP' && effectiveMult > 0.01) {
            for (const rp of gameRefs.remotePlayers.values()) {
              if (!rp.alive || rp.hp <= 0 || rp.playerState === 'DEAD') continue;
              if (hitsTarget(rp.currentPos.x, rp.currentPos.z, 0.85)) {
                const kbDirX = rp.currentPos.x - anchorX;
                const kbDirZ = rp.currentPos.z - anchorZ;
                const kbLen = Math.hypot(kbDirX, kbDirZ) || 1;
                curStore.damageRemotePlayer(rp.id, weapon, effectiveMult, [kbDirX / kbLen, kbDirZ / kbLen]);
              }
            }
          }

          // All active Bosses
          for (const b of curStore.bosses) {
            if (!b.active || b.defeated || localDomain !== b.id) continue;
            const bp = gameRefs.bossPositions.get(b.id);
            const bx = bp ? bp.x : b.position[0];
            const bz = bp ? bp.z : b.position[2];
            if (!hitsTarget(bx, bz, 1.9)) continue;

            if (effectiveMult > 0.01) {
              const kbDirX = bx - anchorX;
              const kbDirZ = bz - anchorZ;
              const kbLen = Math.hypot(kbDirX, kbDirZ) || 1;
              curStore.damageBoss(weapon, effectiveMult, [kbDirX / kbLen, kbDirZ / kbLen], b.id);
            }
            if (eff.effectType === 'SLOW_ZONE' && eff.slowPct > 0) {
              curStore.applyBossSlow(statusMs, eff.slowPct, b.id);
            }
            if (eff.effectType === 'DEBUFF_VULNERABLE' && eff.vulnerablePct > 0) {
              curStore.applyBossVulnerable(statusMs, eff.vulnerablePct, b.id);
            }
          }
        }, delayMs);
      }
    };

    gameRefs.triggerCharacterSkill = performCharacterSkill;
    gameRefs.isCharacterSkillReady = canCastCharacterSkill;
    mobileInput.triggerCharacterSkill = performCharacterSkill;
    return () => {
      if (gameRefs.triggerCharacterSkill === performCharacterSkill) {
        gameRefs.triggerCharacterSkill = null;
      }
      if (gameRefs.isCharacterSkillReady === canCastCharacterSkill) {
        gameRefs.isCharacterSkillReady = null;
      }
      if (mobileInput.triggerCharacterSkill === performCharacterSkill) {
        mobileInput.triggerCharacterSkill = null;
      }
    };
  }, []);

  return (
    <>
      {/* Concrete 3D World-Space Character Skill VFX (zero flat colored debug shapes) */}
      {worldSkillVfx.map((vfx) => (
        <group
          key={vfx.id}
          position={[vfx.casterX, 0.05, vfx.casterZ]}
          rotation={[0, vfx.casterYaw, 0]}
        >
          <CharacterSkillVfx3D
            preset={vfx.preset}
            colorHex={vfx.vfxColorHex}
            createdAt={vfx.createdAt}
            expiresAt={vfx.expiresAt}
            radius={vfx.radius}
            length={vfx.length}
            angleDeg={vfx.angleDeg}
            offsetZ={vfx.offsetZ}
            projectileCount={vfx.projectileCount}
            renderProjectiles={false}
          />
        </group>
      ))}

      {/* Decoupled Visual Mesh smoothly damped onto pure-JS 2D physics position + Articulated Procedural Joint Animation */}
      <group
        ref={visualGroupRef}
        position={[PLAYER_SPAWN[0], PLAYER_SPAWN[1] - 0.86, PLAYER_SPAWN[2]]}
      >
        <WardenModel
          cloakColor={cloakColor}
          meleeColor={equippedMelee.colorHex}
          meleeType={equippedMelee.type}
          meleeRarity={equippedMelee.rarity}
          meleeUnarmed={Boolean(equippedMelee.isUnarmed)}
          meleeModelUrl={meleeModelUrl}
          meleeScale={meleeDef?.transform?.defaultScale ?? 1.0}
          meleeAmbientVfx={meleeDef?.ambientVfx ?? null}
          bowColor={equippedBow.colorHex}
          bowType={equippedBow.type}
          bowRarity={equippedBow.rarity}
          bowUnarmed={Boolean(equippedBow.isUnarmed)}
          bowModelUrl={bowModelUrl}
          bowScale={bowDef?.transform?.defaultScale ?? 1.0}
          bowAmbientVfx={bowDef?.ambientVfx ?? null}
          animInputRef={animInputRef}
          characterSkinUrl={activeSkinUrl}
          skinVfx={activeSkinDef?.skinVfx ?? null}
          activeSkillClip={activeCharSkillCast}
        />

        {/* Local Player Overhead Level, HP & Stamina Micro-Bar (anchored strictly ABOVE head; no inline style resets on re-render!) */}
        <Html
          position={[0, IS_MOBILE_TOUCH ? 2.75 : 2.55, 0]}
          center
          zIndexRange={[12, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            ref={overheadWrapRef}
            className={`flex flex-col items-center gap-0.5 select-none -translate-y-1/2 ${IS_MOBILE_TOUCH ? 'pb-2.5' : 'pb-1.5'
              }`}
          >
            <div
              ref={overheadLowHpWarnRef}
              className={`hidden items-center gap-0.5 rounded-full bg-red-600/95 border border-rose-200 font-extrabold text-white whitespace-nowrap animate-hp-critical shadow-[0_0_8px_rgba(239,68,68,0.9)] ${IS_MOBILE_TOUCH ? 'px-1 py-0 text-[7px] leading-tight' : 'px-1.5 py-0.5 text-[8px] leading-none'
                }`}
            >
              ⚠ MÁU THẤP
            </div>
            <div
              className={`flex items-center rounded bg-stone-950/82 border border-amber-400/45 leading-none whitespace-nowrap shadow ${IS_MOBILE_TOUCH ? 'gap-1 px-1 py-0.5 text-[7.5px]' : 'gap-1.5 px-1.5 py-0.5 text-[9px]'
                }`}
            >
              <span ref={overheadLvRef} className="font-mono font-extrabold text-amber-300">
                LV.1
              </span>
              <span ref={overheadHpTextRef} className="font-mono font-bold text-stone-100">
                100/100
              </span>
            </div>
            <div
              ref={overheadHpTrackRef}
              className={`rounded-full bg-stone-950/90 border border-stone-700/90 overflow-hidden shadow ${IS_MOBILE_TOUCH ? 'w-14 h-1.5' : 'w-20 h-2'
                }`}
            >
              <div
                ref={overheadHpBarRef}
                className="h-full w-full transition-[width] duration-75 bg-emerald-500"
              />
            </div>
            <div
              ref={overheadStaminaTrackRef}
              className={`rounded-full bg-stone-950/90 border border-stone-700/85 overflow-hidden shadow ${IS_MOBILE_TOUCH ? 'w-14 h-[3px]' : 'w-20 h-[4px]'
                }`}
            >
              <div
                ref={overheadStaminaBarRef}
                className="h-full w-full transition-[width] duration-75 bg-gradient-to-r from-cyan-500 to-sky-300"
              />
            </div>
          </div>
        </Html>
      </group>
    </>
  );
}
