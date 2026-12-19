import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BossSkill } from '../../types/game';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs, getNearestLivingPlayer, triggerCameraShake } from '../../store/gameRefs';
import { useResolvedAssetGltf } from '../../store/useAssetStore';
import { useCreatureAssetStore } from '../../store/useCreatureAssetStore';
import { AmbientVfxRig } from '../canvas/AmbientVfxRig';
import { getLiveSkills, useSkillCatalogStore } from '../../store/useSkillCatalogStore';
import { multiplayerClient } from '../../net/multiplayerClient';
import { isPointInSpecificBossArena, SHRINE_CENTER, SHRINE_RADIUS } from '../../data/worldLayout';
import { soundEngine } from '../../utils/audio';
import {
  AnimStateName,
  CreatureClipState,
  CrossfadeAnimator,
  EmbeddedGlbAnimator,
  slerpYaw,
} from '../../utils/animationMixer';
import {
  buildSkillDefMap,
  buildTelegraphPlan,
  isPointInCone,
  isPointInDashLane,
  resolveBossPhase,
  resolveSkillExecution,
  selectNextBossSkill,
  type BossTelegraphPlan,
} from '../../../shared/bossSkillEngine.mjs';
import type { BossSkillDefinition, BossSkillSlot } from '../../../shared/bossSkillTypes.mjs';
import { BossTelegraph3D } from './BossTelegraph3D';

const BOSS_GLB_PATH = '/models/boss_guardian.glb';

// Module-level pre-allocated colors & shared shadow disc (zero per-frame string parsing or geometry allocs)
const BOSS_COLOR_WHITE = new THREE.Color('#ffffff');
const BOSS_COLOR_BLACK = new THREE.Color('#000000');
const BOSS_COLOR_ENRAGED_BODY = new THREE.Color('#450a0a');
const BOSS_COLOR_MIRE_CORE = new THREE.Color('#c084fc');
const BOSS_COLOR_MIRE_EMISSIVE = new THREE.Color('#9333ea');
const BOSS_COLOR_ENRAGED_CORE = new THREE.Color('#ff1e1e');
const BOSS_COLOR_ENRAGED_EMISSIVE = new THREE.Color('#dc2626');
const BOSS_COLOR_NORMAL_CORE = new THREE.Color('#ff6b6b');
const SHARED_BOSS_SHADOW_GEO = new THREE.CircleGeometry(2.1, 18);

const customBossGltfCache = new Map<string, Promise<{ scene: THREE.Object3D; clips: THREE.AnimationClip[] }>>();
const sharedBossLoader = new GLTFLoader();

function loadCustomBossGltf(url: string): Promise<{ scene: THREE.Object3D; clips: THREE.AnimationClip[] }> {
  let promise = customBossGltfCache.get(url);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      sharedBossLoader.load(
        url,
        (gltf) => resolve({ scene: gltf.scene, clips: gltf.animations ?? [] }),
        undefined,
        reject
      );
    });
    customBossGltfCache.set(url, promise);
  }
  return promise;
}

const SingleBoss = memo(function SingleBoss({ bossId }: { bossId: string }) {
  const { scene: defaultScene, animations: defaultBossClips } = useResolvedAssetGltf('boss_guardian');
  const bossCreatureId = useGameStore((s) => s.bosses.find((b) => b.id === bossId)?.creatureId);
  const bossModelUrlProp = useGameStore((s) => s.bosses.find((b) => b.id === bossId)?.modelUrl);
  const bossScaleProp = useGameStore((s) => s.bosses.find((b) => b.id === bossId)?.scale);
  const bossTintProp = useGameStore((s) => s.bosses.find((b) => b.id === bossId)?.tintHex);
  const resolvedBossCreatureId = bossCreatureId || 'builtin_forest_guardian';
  const bossCreatureDef = useCreatureAssetStore((s) =>
    resolvedBossCreatureId ? s.byId[resolvedBossCreatureId] : undefined
  );
  const liveSkillsVersion = useSkillCatalogStore((s) => s.version);
  const skillDefsMap = useMemo(
    () => buildSkillDefMap(getLiveSkills(), bossCreatureDef?.skills?.embeddedSkills),
    [liveSkillsVersion, bossCreatureDef?.skills?.embeddedSkills]
  );
  const resolvedCustomUrl =
    bossCreatureDef?.modelUrl && bossCreatureDef.modelUrl !== BOSS_GLB_PATH
      ? bossCreatureDef.modelUrl
      : bossModelUrlProp && bossModelUrlProp !== BOSS_GLB_PATH
        ? bossModelUrlProp
        : null;
  const [customBossLoaded, setCustomBossLoaded] = useState<{
    url: string;
    scene: THREE.Object3D;
    clips: THREE.AnimationClip[];
  } | null>(null);

  useEffect(() => {
    if (!resolvedCustomUrl) {
      setCustomBossLoaded(null);
      return;
    }
    let alive = true;
    loadCustomBossGltf(resolvedCustomUrl)
      .then((res) => {
        if (alive) setCustomBossLoaded({ url: resolvedCustomUrl, scene: res.scene, clips: res.clips });
      })
      .catch(() => {
        if (alive) setCustomBossLoaded(null);
      });
    return () => {
      alive = false;
    };
  }, [resolvedCustomUrl]);

  const useCustomBoss = Boolean(customBossLoaded && customBossLoaded.url === resolvedCustomUrl);
  const scene = useCustomBoss ? customBossLoaded!.scene : defaultScene;
  const embeddedBossClips = useCustomBoss ? customBossLoaded!.clips : defaultBossClips;
  const hasEmbeddedBossClips = embeddedBossClips.length > 0;
  const customTintHex = bossCreatureDef ? bossCreatureDef.transform.tintHex || '' : bossTintProp || '';
  const customScale = bossCreatureDef
    ? (bossCreatureDef.transform.defaultScale ?? 1.0)
    : (bossScaleProp ?? 1.0);
  const customOffsetY = bossCreatureDef?.transform.offsetY ?? 0;
  const customRotYRad = ((bossCreatureDef?.transform.rotationYDeg ?? 0) * Math.PI) / 180;
  // Targeted primitive/telegraph selectors so Boss HP ticks NEVER trigger React re-renders of the 3D Boss mesh!
  const bossActive = useGameStore((s) => s.bosses.find((b) => b.id === bossId)?.active ?? false);
  const bossDefeated = useGameStore((s) => s.bosses.find((b) => b.id === bossId)?.defeated ?? true);
  const currentSkill = useGameStore(
    (s) => s.bosses.find((b) => b.id === bossId)?.currentSkill ?? 'NONE'
  );
  const telegraphRadius = useGameStore(
    (s) => s.bosses.find((b) => b.id === bossId)?.telegraphRadius ?? 3.6
  );
  const telegraphPos = useGameStore((s) => s.bosses.find((b) => b.id === bossId)?.telegraphPos);
  const telegraphTargets = useGameStore(
    (s) => s.bosses.find((b) => b.id === bossId)?.telegraphTargets
  );
  const activeTelegraph = useGameStore(
    (s) => s.bosses.find((b) => b.id === bossId)?.activeTelegraph ?? null
  );
  const activeTelegraphStartedAt = useGameStore(
    (s) => s.bosses.find((b) => b.id === bossId)?.activeTelegraphStartedAt ?? 0
  );
  const resetCounter = useGameStore((s) => s.resetCounter);

  const initBoss = useGameStore.getState().bosses.find((b) => b.id === bossId);
  const initCenter = initBoss?.arenaCenter ?? SHRINE_CENTER;
  const groupRef = useRef<THREE.Group>(null);
  const slamFillRef = useRef<THREE.Mesh>(null);
  const mireFillRefs = useRef<(THREE.Mesh | null)[]>([]);
  const animatorRef = useRef<CrossfadeAnimator | null>(null);
  const glbAnimatorRef = useRef<EmbeddedGlbAnimator | null>(null);

  const posRef = useRef(new THREE.Vector3(initCenter[0], 0, initCenter[1] - 2.5));
  const velRef = useRef(new THREE.Vector2(0, 0));
  const yawRef = useRef(0);
  const stridePhaseRef = useRef(0);
  const strafeDirRef = useRef(1);
  const aiPhaseRef = useRef<'CHASE' | 'TELEGRAPH' | 'COOLDOWN'>('CHASE');
  const timerRef = useRef(0);
  const skillRef = useRef<BossSkill>('NONE');
  const skillIndexRef = useRef(0);
  const slamTargetRef = useRef(new THREE.Vector3(initCenter[0], 0, initCenter[1]));
  const mireTargetsRef = useRef<[number, number, number][]>([]);
  const mireSpitReadyAtRef = useRef(0);
  const slamFollowThroughUntilRef = useRef(0);
  const cooldownReadyAtRef = useRef<Record<string, number>>({});
  const activeSkillDefRef = useRef<BossSkillDefinition | null>(null);
  const activeSkillSlotRef = useRef<BossSkillSlot | null>(null);
  const activeTelegraphPlanRef = useRef<BossTelegraphPlan | null>(null);
  const enteredPhasesRef = useRef<Set<number>>(new Set([1]));
  const recoveryDurRef = useRef(1.0);
  const dashStateRef = useRef<{
    startX: number;
    startZ: number;
    endX: number;
    endZ: number;
    halfWidth: number;
    durationSec: number;
    elapsed: number;
    damage: number;
    sourceLabel: string;
    hitLocal: boolean;
  } | null>(null);

  const { clonedScene, armL, armR, armBaseY, bodyMats, coreMats, ownedMats } = useMemo(() => {
    const clone = SkeletonUtils.clone(scene);
    const tintColor = customTintHex ? new THREE.Color(customTintHex) : null;
    const allMats: THREE.Material[] = [];
    const bMats: THREE.MeshStandardMaterial[] = [];
    const cMats: THREE.MeshStandardMaterial[] = [];

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          allMats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            if (tintColor && !copy.name.includes('Boss_Core')) {
              copy.color.lerp(tintColor, 0.5);
            }
            if (copy.name.includes('Boss_Core')) {
              cMats.push(copy);
            } else {
              bMats.push(copy);
            }
            copy.needsUpdate = true;
          }
          return copy;
        };

        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });

    const leftArm = clone.getObjectByName('Boss_Arm_L') ?? null;
    const rightArm = clone.getObjectByName('Boss_Arm_R') ?? null;
    const baseY = leftArm ? leftArm.position.y : 2.75;

    return {
      clonedScene: clone,
      armL: leftArm,
      armR: rightArm,
      armBaseY: baseY,
      bodyMats: bMats,
      coreMats: cMats,
      ownedMats: allMats,
    };
  }, [scene, customTintHex]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  // Setup THREE.AnimationMixer: prefer embedded .glb clips when present, else procedural BOSS fallback
  useEffect(() => {
    const root = groupRef.current;
    if (!root) return;
    if (hasEmbeddedBossClips) {
      const glbAnim = new EmbeddedGlbAnimator(
        clonedScene,
        embeddedBossClips,
        bossCreatureDef?.animation
      );
      glbAnimatorRef.current = glbAnim;
      animatorRef.current = null;
      return () => {
        glbAnim.dispose();
        glbAnimatorRef.current = null;
      };
    }
    const anim = new CrossfadeAnimator(root, 'BossBodyAnim', 'BOSS');
    animatorRef.current = anim;
    glbAnimatorRef.current = null;
    return () => {
      anim.dispose(root);
      animatorRef.current = null;
    };
  }, [bossDefeated, hasEmbeddedBossClips, clonedScene, embeddedBossClips, bossCreatureDef?.animation]);

  useEffect(() => {
    const store = useGameStore.getState();
    const currentBoss = store.bosses.find((b) => b.id === bossId);
    const center = currentBoss?.arenaCenter ?? SHRINE_CENTER;
    const isMultiplayer = store.mode === 'COOP' || store.mode === 'PVP';
    const useNetSim = isMultiplayer && (gameRefs.serverAuthoritativeSim || !store.isHost);
    const bNet = useNetSim ? gameRefs.bossNetTargets.get(bossId) : undefined;
    if (bNet) {
      posRef.current.copy(bNet.pos);
      velRef.current.set(bNet.vx, bNet.vz);
      yawRef.current = bNet.yaw;
    } else {
      posRef.current.set(center[0], 0, center[1] - 2.5);
      velRef.current.set(0, 0);
      yawRef.current = 0;
    }
    const existingPos = gameRefs.bossPositions.get(bossId);
    if (existingPos) existingPos.copy(posRef.current);
    else gameRefs.bossPositions.set(bossId, posRef.current.clone());
    gameRefs.bossYaws.set(bossId, yawRef.current);
    if (bossId === 'boss-1') {
      gameRefs.bossPosition.copy(posRef.current);
      gameRefs.bossYaw = yawRef.current;
    }
    aiPhaseRef.current = 'CHASE';
    timerRef.current = 0;
    skillRef.current = 'NONE';
    skillIndexRef.current = 0;
    slamTargetRef.current.set(center[0], 0, center[1]);
    mireTargetsRef.current = [];
    mireSpitReadyAtRef.current = 0;
    slamFollowThroughUntilRef.current = 0;
    cooldownReadyAtRef.current = {};
    activeSkillDefRef.current = null;
    activeSkillSlotRef.current = null;
    activeTelegraphPlanRef.current = null;
    enteredPhasesRef.current = new Set([1]);
    recoveryDurRef.current = 1.0;
    dashStateRef.current = null;
  }, [resetCounter, bossId]);

  useFrame((state, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const b = store.bosses.find((entry) => entry.id === bossId);
    if (!b || b.defeated) return;

    const arenaCenter = b.arenaCenter ?? SHRINE_CENTER;
    const dt = Math.min(rawDelta, 0.05);
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const pos = posRef.current;

    const syncBossPos = () => {
      let mapPos = gameRefs.bossPositions.get(bossId);
      if (!mapPos) {
        mapPos = pos.clone();
        gameRefs.bossPositions.set(bossId, mapPos);
      } else {
        mapPos.copy(pos);
      }
      gameRefs.bossYaws.set(bossId, yawRef.current);
      if (bossId === 'boss-1') {
        gameRefs.bossPosition.copy(pos);
        gameRefs.bossYaw = yawRef.current;
      }
    };

    if (!b.active) {
      // Keep idle Boss synced to its authoritative arenaCenter / server net target (fixes stale mount position!)
      const isMultiplayerIdle = store.mode === 'COOP' || store.mode === 'PVP';
      const bNetIdle = isMultiplayerIdle ? gameRefs.bossNetTargets.get(bossId) : undefined;
      if (bNetIdle) {
        pos.set(bNetIdle.pos.x, 0, bNetIdle.pos.z);
      } else {
        pos.set(arenaCenter[0], 0, arenaCenter[1] - 2.5);
      }
      velRef.current.set(0, 0);
      if (groupRef.current) {
        groupRef.current.position.set(pos.x, 0, pos.z);
        slerpYaw(groupRef.current.quaternion, Math.sin(t * 0.4) * 0.25, 6, dt);
      }
      syncBossPos();
      if (glbAnimatorRef.current) {
        glbAnimatorRef.current.transitionTo('IDLE');
        glbAnimatorRef.current.update(dt);
      } else {
        animatorRef.current?.transitionTo('IDLE', 0.15);
        animatorRef.current?.update(dt);
      }
      if (armL && armR) {
        armL.position.y = THREE.MathUtils.damp(armL.position.y, armBaseY + Math.sin(t * 1.8) * 0.14, 8, dt);
        armR.position.y = THREE.MathUtils.damp(armR.position.y, armBaseY + Math.cos(t * 1.8) * 0.14, 8, dt);
        armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, Math.sin(t * 1.2) * 0.1, 8, dt);
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, Math.cos(t * 1.2) * 0.1, 8, dt);
      }
      return;
    }

    if (
      !store.started ||
      (store.mode === 'SOLO' &&
        (store.gameOver ||
          store.inventoryOpen ||
          store.pauseOpen ||
          store.pendingPerkChoices.length > 0))
    ) {
      return;
    }
    if (now < gameRefs.hitStopUntil) return;

    const isMultiplayer = store.mode === 'COOP' || store.mode === 'PVP';
    const useNetSim = isMultiplayer && (gameRefs.serverAuthoritativeSim || !store.isHost);
    let movingSpeed = 0;

    if (useNetSim) {
      const prevX = pos.x;
      const prevZ = pos.z;
      const bNet = gameRefs.bossNetTargets.get(bossId);
      if (bNet) {
        // Smooth Velocity-Blended Interpolation (eliminates Guest overshoot/snapback!)
        const rawAgeSec = Math.max(0, (now - bNet.receivedAt) / 1000);
        const ageSec = Math.min(0.08, rawAgeSec);
        const staleDecay = rawAgeSec > 0.12 ? Math.exp(-(rawAgeSec - 0.12) * 10) : 1;
        const targetX = bNet.pos.x + bNet.vx * ageSec * staleDecay;
        const targetZ = bNet.pos.z + bNet.vz * ageSec * staleDecay;
        const dx = targetX - pos.x;
        const dz = targetZ - pos.z;
        if (dx * dx + dz * dz > 36) {
          pos.set(targetX, bNet.pos.y, targetZ);
          velRef.current.set(bNet.vx, bNet.vz);
        } else {
          pos.x = THREE.MathUtils.damp(pos.x, targetX, 13, dt);
          pos.y = THREE.MathUtils.damp(pos.y, bNet.pos.y, 13, dt);
          pos.z = THREE.MathUtils.damp(pos.z, targetZ, 13, dt);
          velRef.current.x = THREE.MathUtils.damp(velRef.current.x, bNet.vx * staleDecay, 14, dt);
          velRef.current.y = THREE.MathUtils.damp(velRef.current.y, bNet.vz * staleDecay, 14, dt);
        }
        yawRef.current = bNet.yaw;
        syncBossPos();
        const velSpeed = Math.hypot(velRef.current.x, velRef.current.y);
        const corrSpeed = Math.hypot(pos.x - prevX, pos.z - prevZ) / Math.max(0.001, dt);
        movingSpeed = Math.max(velSpeed, corrSpeed * 0.72);
      } else {
        const netTarget = gameRefs.bossTargetPositions.get(bossId) ?? gameRefs.bossTargetPos;
        const netYaw = gameRefs.bossTargetYaws.get(bossId) ?? gameRefs.bossTargetYaw;
        pos.x = THREE.MathUtils.damp(pos.x, netTarget.x, 12, dt);
        pos.y = THREE.MathUtils.damp(pos.y, netTarget.y, 12, dt);
        pos.z = THREE.MathUtils.damp(pos.z, netTarget.z, 12, dt);
        yawRef.current = netYaw;
        syncBossPos();
        movingSpeed = Math.hypot(pos.x - prevX, pos.z - prevZ) / Math.max(0.001, dt);
      }

      if (slamFillRef.current && b.currentSkill === 'GROUND_SLAM') {
        const pulse = 0.55 + 0.4 * Math.sin(t * 9);
        slamFillRef.current.scale.set(pulse, pulse, 1);
      }
      if (b.currentSkill === 'MIRE_SPIT') {
        const pulse = 0.52 + 0.42 * Math.sin(t * 10);
        for (let i = 0; i < mireFillRefs.current.length; i++) {
          const m = mireFillRefs.current[i];
          if (m) m.scale.set(pulse, pulse, 1);
        }
      }
    } else {
      const diffSpeedMult = Math.max(0.5, Math.min(3.0, store.difficultyConfig.bossSpeedMult || 1));
      const hpRatio = b.maxHp > 0 ? b.hp / b.maxHp : 1;
      const { active: activePhaseCfg } = resolveBossPhase(
        hpRatio,
        bossCreatureDef?.skills?.phases,
        bossCreatureDef?.skills?.phase2HpThreshold ?? b.phase2Threshold ?? 0.5,
        bossCreatureDef?.skills?.phase2AtkMult ?? 1.28,
        bossCreatureDef?.skills?.phase2SpeedMult ?? 1.22
      );
      let pendingOnEnterSkillId = '';
      if (activePhaseCfg.phase > b.phase) {
        store.updateBossTelemetry({ phase: activePhaseCfg.phase }, bossId);
      }
      if (!enteredPhasesRef.current.has(activePhaseCfg.phase)) {
        enteredPhasesRef.current.add(activePhaseCfg.phase);
        if (activePhaseCfg.onEnterSkillId) {
          pendingOnEnterSkillId = activePhaseCfg.onEnterSkillId;
        }
      }
      const phaseFactor = activePhaseCfg.speedMult || (b.phase >= 2 ? 1.25 : 1.0);
      const phaseAtkMult = activePhaseCfg.atkMult || (b.phase >= 2 ? 1.25 : 1.0);
      const speedFactor = phaseFactor * diffSpeedMult;

      // Solar Whirlwind Burn DoT tick on Boss (6 HP/s for 3s)
      const burn = gameRefs.bossBurns.get(bossId);
      if (burn && now < burn.until && now - burn.lastTickAt >= 1000) {
        burn.lastTickAt = now;
        store.applyAuthoritativeBossDamage(burn.dps, false, undefined, undefined, bossId);
      }

      const kb = gameRefs.bossKnockbacks.get(bossId);
      if (kb && kb.lengthSq() > 0.005) {
        pos.x += kb.x * dt;
        pos.z += kb.z * dt;
        kb.x = THREE.MathUtils.damp(kb.x, 0, 8, dt);
        kb.z = THREE.MathUtils.damp(kb.z, 0, 8, dt);
        if (bossId === 'boss-1') gameRefs.bossKnockback.copy(kb);
      }

      const nearest = getNearestLivingPlayer(pos.x, pos.z, store.gameOver || store.isSpectating, {
        enforceArenaIsolation: true,
        observerInBossArena: true,
        arenaCenter,
        respectBushStealth: true,
      });
      if (!nearest.playerId) {
        velRef.current.x = THREE.MathUtils.damp(velRef.current.x, 0, 8, dt);
        velRef.current.y = THREE.MathUtils.damp(velRef.current.y, 0, 8, dt);
        syncBossPos();
        if (groupRef.current) {
          groupRef.current.position.set(pos.x, 0, pos.z);
          slerpYaw(groupRef.current.quaternion, yawRef.current, 7, dt);
        }
        animatorRef.current?.transitionTo('IDLE', 0.15);
        animatorRef.current?.update(dt);
        return;
      }

      const toPlayerX = nearest.x - pos.x;
      const toPlayerZ = nearest.z - pos.z;
      const dist = Math.max(0.001, nearest.dist);
      const dirX = toPlayerX / dist;
      const dirZ = toPlayerZ / dist;

      if (b.phase >= 2 && !b.summonedMinions && !bossCreatureDef?.skills?.phases?.some((p) => p.onEnterSkillId)) {
        store.summonBossMinions(bossId);
      }

      timerRef.current += dt * speedFactor;

      // Active DASH_CHARGE movement (locked facing along dash vector)
      if (dashStateRef.current) {
        const ds = dashStateRef.current;
        const dashDx = ds.endX - ds.startX;
        const dashDz = ds.endZ - ds.startZ;
        if (dashDx * dashDx + dashDz * dashDz > 0.001) {
          yawRef.current = Math.atan2(dashDx, dashDz);
        }
        ds.elapsed += dt;
        const frac = Math.min(1, ds.elapsed / Math.max(0.08, ds.durationSec));
        pos.x = ds.startX + (ds.endX - ds.startX) * frac;
        pos.z = ds.startZ + (ds.endZ - ds.startZ) * frac;
        const lp = gameRefs.playerPosition;
        if (
          !ds.hitLocal &&
          !store.isSpectating &&
          isPointInSpecificBossArena(lp.x, lp.z, arenaCenter) &&
          isPointInDashLane(lp.x, lp.z, ds.startX, ds.startZ, pos.x, pos.z, ds.halfWidth)
        ) {
          ds.hitLocal = true;
          store.damagePlayer(ds.damage, undefined, ds.sourceLabel);
          triggerCameraShake(0.45, 280);
        }
        if (frac >= 1) {
          dashStateRef.current = null;
        }
        syncBossPos();
        if (groupRef.current) {
          groupRef.current.position.set(pos.x, 0, pos.z);
          slerpYaw(groupRef.current.quaternion, yawRef.current, 14, dt);
        }
        animatorRef.current?.transitionTo('ATTACK', 0.08);
        animatorRef.current?.update(dt * 1.4);
        return;
      }

      let targetVx = 0;
      let targetVz = 0;

      if (aiPhaseRef.current === 'CHASE') {
        yawRef.current = Math.atan2(dirX, dirZ);
        let bossSlowMult = 1.0;
        const bSlow = gameRefs.bossSlow.get(bossId);
        if (bSlow) {
          if (now >= bSlow.until) {
            gameRefs.bossSlow.delete(bossId);
          } else {
            bossSlowMult = Math.max(0.5, Math.min(1.0, bSlow.mult));
          }
        }
        const baseSpeed = (dist > 6.8 ? 3.45 : 2.75) * speedFactor * bossSlowMult;
        const perpX = -dirZ * strafeDirRef.current;
        const perpZ = dirX * strafeDirRef.current;
        if (dist > 3.6) {
          const weave = Math.sin(t * 1.55 + (b.arenaIndex ?? 0) * 1.3) * 0.34;
          const mx = dirX + perpX * weave;
          const mz = dirZ + perpZ * weave;
          const mLen = Math.hypot(mx, mz) || 1;
          targetVx = (mx / mLen) * baseSpeed;
          targetVz = (mz / mLen) * baseSpeed;
        } else if (dist > 2.15) {
          targetVx = (perpX * 0.78 + dirX * 0.25) * baseSpeed * 0.62;
          targetVz = (perpZ * 0.78 + dirZ * 0.25) * baseSpeed * 0.62;
        } else {
          targetVx = (perpX * 0.75 - dirX * 0.35) * baseSpeed * 0.48;
          targetVz = (perpZ * 0.75 - dirZ * 0.35) * baseSpeed * 0.48;
        }

        if (timerRef.current >= 1.55 || pendingOnEnterSkillId) {
          timerRef.current = 0;
          aiPhaseRef.current = 'TELEGRAPH';
          if (Math.random() < 0.5) strafeDirRef.current *= -1;

          let picked: { slot: BossSkillSlot | null; def: BossSkillDefinition };
          if (pendingOnEnterSkillId && skillDefsMap.has(pendingOnEnterSkillId)) {
            picked = {
              def: skillDefsMap.get(pendingOnEnterSkillId)!,
              slot:
                (bossCreatureDef?.skills?.skillSlots || []).find(
                  (s) => s.skillId === pendingOnEnterSkillId
                ) || null,
            };
          } else {
            picked = selectNextBossSkill({
              skillSlots: bossCreatureDef?.skills?.skillSlots,
              legacyEnabledSkills: bossCreatureDef?.skills?.enabledSkills || [
                'GROUND_SLAM',
                'BOULDER_THROW',
                'RING_OF_BLIGHT',
                'MIRE_SPIT',
              ],
              skillDefsMap,
              phase: activePhaseCfg.phase,
              targetDist: dist,
              nowMs: now,
              cooldownReadyAt: cooldownReadyAtRef.current,
            });
          }

          const plan = buildTelegraphPlan({
            skillDef: picked.def,
            slot: picked.slot,
            bossPos: [pos.x, pos.z],
            targetPos: [nearest.x, nearest.z],
            targetVel:
              nearest.playerId === 'LOCAL'
                ? [gameRefs.playerVelocity.x, gameRefs.playerVelocity.z]
                : [0, 0],
            arenaCenter,
            arenaRadius: bossCreatureDef?.skills?.defaultArenaRadius || SHRINE_RADIUS,
            phase: activePhaseCfg.phase,
          });

          activeSkillDefRef.current = picked.def;
          activeSkillSlotRef.current = picked.slot;
          activeTelegraphPlanRef.current = plan;
          recoveryDurRef.current = plan.recoverySec || 0.95;
          // Lock Boss facing to exact telegraph direction on cast start
          yawRef.current = Number.isFinite(plan.yaw) ? plan.yaw : Math.atan2(dirX, dirZ);

          const legacySkill: BossSkill =
            picked.def.deliveryType === 'AOE_CIRCLE'
              ? 'GROUND_SLAM'
              : picked.def.deliveryType === 'PARABOLIC_HAZARD'
                ? 'MIRE_SPIT'
                : picked.def.deliveryType === 'PROJECTILE_RING'
                  ? 'RING_OF_BLIGHT'
                  : picked.def.deliveryType === 'SUMMON_MINIONS'
                    ? 'SUMMON'
                    : 'BOULDER_THROW';
          skillRef.current = legacySkill;
          slamTargetRef.current.set(plan.targets[0]?.[0] ?? nearest.x, 0, plan.targets[0]?.[2] ?? nearest.z);
          mireTargetsRef.current = plan.targets;

          store.updateBossTelemetry(
            {
              currentSkill: legacySkill,
              telegraphPos: plan.targets[0] ?? [pos.x, 0.16, pos.z],
              telegraphTargets: plan.targets,
              telegraphRadius: plan.radius,
              telegraphProgress: 0,
              activeTelegraph: plan,
              activeTelegraphStartedAt: Date.now(),
            },
            bossId
          );
        }
      } else if (aiPhaseRef.current === 'TELEGRAPH') {
        const plan = activeTelegraphPlanRef.current;
        const def = activeSkillDefRef.current;
        const telegraphDur = plan?.telegraphSec ?? 0.8;

        if (timerRef.current >= telegraphDur) {
          const lp = gameRefs.playerPosition;
          if (def && plan) {
            const exec = resolveSkillExecution({
              skillDef: def,
              slot: activeSkillSlotRef.current,
              telegraphPlan: plan,
              bossPos: [pos.x, pos.z],
              bossAttack: Math.round(b.attack * phaseAtkMult),
              phase: activePhaseCfg.phase,
              speedFactor,
              arenaCenter,
              arenaRadius: bossCreatureDef?.skills?.defaultArenaRadius || SHRINE_RADIUS,
              bossName: b.name,
            });

            cooldownReadyAtRef.current[def.id] = now + Math.round((exec.cooldownSec * 1000) / diffSpeedMult);
            if (def.deliveryType === 'AOE_CIRCLE' || def.deliveryType === 'CONE_CLEAVE') {
              slamFollowThroughUntilRef.current = now + 320;
            }

            if (exec.soundKey === 'BOSS_SLAM' || exec.soundKey === 'ROAR') {
              soundEngine.playBossSlam();
            } else {
              soundEngine.playSwordSwing(exec.soundKey === 'CAST_ARCANE' ? 2 : 3);
            }

            if (exec.cameraShake > 0.05 && isPointInSpecificBossArena(lp.x, lp.z, arenaCenter)) {
              triggerCameraShake(exec.cameraShake, 320);
            }

            for (const aoe of exec.aoeCircles) {
              if (
                !store.isSpectating &&
                isPointInSpecificBossArena(lp.x, lp.z, arenaCenter) &&
                Math.hypot(lp.x - aoe.x, lp.z - aoe.z) <= aoe.radius
              ) {
                store.damagePlayer(aoe.damage, undefined, aoe.sourceLabel);
              }
              if (isMultiplayer) {
                multiplayerClient.sendGameEvent(
                  'DAMAGE_PLAYER_AOE',
                  {
                    x: aoe.x,
                    z: aoe.z,
                    radius: aoe.radius,
                    damage: aoe.damage,
                    fromBossArena: true,
                    arenaId: bossId,
                    sourceLabel: aoe.sourceLabel,
                  },
                  'OTHERS'
                );
              }
            }

            for (const cone of exec.coneHits) {
              if (
                !store.isSpectating &&
                isPointInSpecificBossArena(lp.x, lp.z, arenaCenter) &&
                isPointInCone(lp.x, lp.z, cone.originX, cone.originZ, cone.yaw, cone.radius, cone.angleDeg)
              ) {
                store.damagePlayer(cone.damage, undefined, cone.sourceLabel);
              }
            }

            if (exec.dashCharges.length > 0) {
              const dc = exec.dashCharges[0];
              dashStateRef.current = {
                ...dc,
                elapsed: 0,
                hitLocal: false,
              };
            }

            for (const proj of exec.projectiles) {
              store.spawnProjectile(proj);
              if (isMultiplayer) {
                multiplayerClient.sendGameEvent(
                  'SPAWN_PROJECTILE',
                  { projectile: proj.arcDurationMs ? { ...proj, cosmeticOnly: true } : proj },
                  'OTHERS'
                );
              }
            }

            for (const ring of exec.rings) {
              store.addRingVfx(ring);
              if (isMultiplayer) {
                multiplayerClient.sendGameEvent('RING_VFX', ring, 'OTHERS');
              }
            }

            if (exec.summons.length > 0) {
              store.summonBossMinions(bossId);
            }
          }

          store.updateBossTelemetry(
            {
              currentSkill: 'NONE',
              telegraphTargets: [],
              telegraphProgress: 0,
              activeTelegraph: null,
              activeTelegraphStartedAt: 0,
            },
            bossId
          );
          skillRef.current = 'NONE';
          activeTelegraphPlanRef.current = null;
          aiPhaseRef.current = 'COOLDOWN';
          timerRef.current = 0;
        }
      } else if (aiPhaseRef.current === 'COOLDOWN') {
        // Stay planted and keep facing locked during post-cast recovery (matches server roomSim)
        targetVx = 0;
        targetVz = 0;
        if (timerRef.current >= (recoveryDurRef.current || 1.05)) {
          aiPhaseRef.current = 'CHASE';
          timerRef.current = 0;
        }
      }

      // Smooth Boss acceleration/deceleration (sharp stop when entering TELEGRAPH / COOLDOWN)
      const bossAccel = aiPhaseRef.current === 'CHASE' ? 8 : 22;
      velRef.current.x = THREE.MathUtils.damp(velRef.current.x, targetVx, bossAccel, dt);
      velRef.current.y = THREE.MathUtils.damp(velRef.current.y, targetVz, bossAccel, dt);
      pos.x += velRef.current.x * dt;
      pos.z += velRef.current.y * dt;
      movingSpeed = Math.hypot(velRef.current.x, velRef.current.y);

      const sdx = pos.x - arenaCenter[0];
      const sdz = pos.z - arenaCenter[1];
      const sDist = Math.hypot(sdx, sdz);
      const matchedArena = store.bossArenas.find((a) => a.arenaId === bossId);
      const maxR = (matchedArena?.radius ?? SHRINE_RADIUS) - 2.2;
      if (sDist > maxR && sDist > 0.01) {
        pos.x = arenaCenter[0] + (sdx / sDist) * maxR;
        pos.z = arenaCenter[1] + (sdz / sDist) * maxR;
      }

      syncBossPos();
    }

    if (groupRef.current) {
      groupRef.current.position.set(pos.x, 0, pos.z);
      // Smooth Quaternion.slerp turn
      slerpYaw(groupRef.current.quaternion, yawRef.current, 7.5, dt);
    }

    const isTelegraphSlam =
      (!useNetSim && aiPhaseRef.current === 'TELEGRAPH' && skillRef.current === 'GROUND_SLAM') ||
      (useNetSim && b.currentSkill === 'GROUND_SLAM');
    const isTelegraphMire =
      (!useNetSim && aiPhaseRef.current === 'TELEGRAPH' && skillRef.current === 'MIRE_SPIT') ||
      (useNetSim && b.currentSkill === 'MIRE_SPIT');
    const isTelegraphAny =
      (!useNetSim && aiPhaseRef.current === 'TELEGRAPH') || (useNetSim && b.currentSkill !== 'NONE');
    const isSlammingDown = now < slamFollowThroughUntilRef.current;

    // Advance weighted walking stride phase proportionally to actual speed
    const walkNorm = Math.min(1.35, movingSpeed / 2.6);
    if (walkNorm > 0.08 && !isTelegraphAny && !isSlammingDown) {
      stridePhaseRef.current += dt * (4.2 + walkNorm * 2.4) * (b.phase === 2 ? 1.18 : 1.0);
    }
    const sp = stridePhaseRef.current;
    const strideSin = Math.sin(sp);
    const strideAbs = Math.abs(strideSin);

    // Crossfade THREE.AnimationMixer across IDLE <-> RUN <-> ATTACK
    const animState: AnimStateName =
      isTelegraphAny || isSlammingDown ? 'ATTACK' : movingSpeed > 0.28 ? 'RUN' : 'IDLE';
    animatorRef.current?.transitionTo(animState, 0.14);
    animatorRef.current?.update(dt);

    const isMovingVisually = walkNorm > 0.12 && !isTelegraphAny && !isSlammingDown;
    // 1) If Boss has embedded .glb clips, drive them directly (supporting per-skill animClipOverride!)
    if (glbAnimatorRef.current) {
      const clipOverride = b.activeTelegraph?.animClipOverride;
      if (isTelegraphAny && clipOverride && glbAnimatorRef.current.playClipByName(clipOverride)) {
        // playing per-skill clip override
      } else {
        const clipState: CreatureClipState = isTelegraphAny || isSlammingDown
          ? b.activeTelegraph?.defaultAnimSlot === 'skill1'
            ? 'SKILL1'
            : b.activeTelegraph?.defaultAnimSlot === 'skill2'
              ? 'SKILL2'
              : b.activeTelegraph?.defaultAnimSlot === 'roar'
                ? 'ENRAGE'
                : 'ATTACK'
          : walkNorm > 0.12
            ? 'CHASE'
            : 'IDLE';
        glbAnimatorRef.current.transitionTo(clipState);
      }
      glbAnimatorRef.current.update(dt);
    } else {
      // Dynamic torso lean, shoulder roll, twist & footstep heave on inner mesh (keeps slerpYaw pure!)
      const targetPitch = isTelegraphMire
        ? -0.24
        : isTelegraphSlam
        ? -0.18
        : isSlammingDown
        ? 0.24
        : isMovingVisually
        ? 0.085 * walkNorm
        : 0;
      const targetRoll = isMovingVisually
        ? strideSin * 0.075 * Math.min(1, walkNorm)
        : isTelegraphAny
        ? Math.sin(t * 22) * 0.025
        : 0;
      const targetTwist = isMovingVisually ? -strideSin * 0.11 * Math.min(1, walkNorm) : 0;
      const targetBounceY = isMovingVisually ? strideAbs * 0.14 * Math.min(1, walkNorm) : 0;

      clonedScene.rotation.x = THREE.MathUtils.damp(clonedScene.rotation.x, targetPitch, 11, dt);
      clonedScene.rotation.z = THREE.MathUtils.damp(clonedScene.rotation.z, targetRoll, 11, dt);
      clonedScene.rotation.y = THREE.MathUtils.damp(clonedScene.rotation.y, targetTwist, 11, dt);
      clonedScene.position.y = THREE.MathUtils.damp(clonedScene.position.y, targetBounceY, 13, dt);
    }

    // Alternating heavy stride arm swing & dramatic skill wind-up/slam on Boss_Arm_L & Boss_Arm_R
    if (armL && armR) {
      let targetRotXL = -0.14 + Math.sin(t * 2.2) * 0.08;
      let targetRotXR = -0.14 + Math.cos(t * 2.2) * 0.08;
      let targetRotZL = 0.06;
      let targetRotZR = -0.06;
      let targetYL = armBaseY + Math.sin(t * 2.2) * 0.10;
      let targetYR = armBaseY + Math.cos(t * 2.2) * 0.10;

      if (isTelegraphSlam) {
        targetRotXL = -2.42;
        targetRotXR = -2.42;
        targetRotZL = 0.22;
        targetRotZR = -0.22;
        targetYL = armBaseY + 0.56;
        targetYR = armBaseY + 0.56;
      } else if (isTelegraphMire) {
        targetRotXL = -1.68;
        targetRotXR = -1.68;
        targetRotZL = 0.42;
        targetRotZR = -0.42;
        targetYL = armBaseY + 0.36;
        targetYR = armBaseY + 0.36;
      } else if (isSlammingDown) {
        targetRotXL = 0.32;
        targetRotXR = 0.32;
        targetRotZL = -0.12;
        targetRotZR = 0.12;
        targetYL = armBaseY - 0.38;
        targetYR = armBaseY - 0.38;
      } else if (isTelegraphAny) {
        targetRotXL = -1.32;
        targetRotXR = -1.32;
        targetRotZL = 0.32;
        targetRotZR = -0.32;
        targetYL = armBaseY + 0.28;
        targetYR = armBaseY + 0.28;
      } else if (isMovingVisually) {
        const swingAmp = 0.58 * Math.min(1.1, walkNorm);
        targetRotXL = -0.16 + strideSin * swingAmp;
        targetRotXR = -0.16 - strideSin * swingAmp;
        targetRotZL = 0.10 + Math.max(0, strideSin) * 0.12;
        targetRotZR = -0.10 - Math.max(0, -strideSin) * 0.12;
        targetYL = armBaseY + Math.max(0, strideSin) * 0.18;
        targetYR = armBaseY + Math.max(0, -strideSin) * 0.18;
      }

      const armLambda = isSlammingDown ? 20 : 10.5;
      armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, targetRotXL, armLambda, dt);
      armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, targetRotXR, armLambda, dt);
      armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, targetRotZL, armLambda, dt);
      armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, targetRotZR, armLambda, dt);
      armL.position.y = THREE.MathUtils.damp(armL.position.y, targetYL, armLambda, dt);
      armR.position.y = THREE.MathUtils.damp(armR.position.y, targetYR, armLambda, dt);
    }

    const enraged = b.phase === 2;
    const coreColor = isTelegraphMire
      ? BOSS_COLOR_MIRE_CORE
      : enraged
      ? BOSS_COLOR_ENRAGED_CORE
      : BOSS_COLOR_NORMAL_CORE;
    const coreEmissive = isTelegraphMire
      ? BOSS_COLOR_MIRE_EMISSIVE
      : enraged
      ? BOSS_COLOR_ENRAGED_EMISSIVE
      : BOSS_COLOR_NORMAL_CORE;
    const targetCoreIntensity = isTelegraphAny
      ? 5.0
      : enraged
      ? 3.4 + Math.sin(t * 8) * 0.8
      : 2.4;
    for (let i = 0; i < coreMats.length; i++) {
      const cm = coreMats[i];
      cm.color.copy(coreColor);
      cm.emissive.copy(coreEmissive);
      cm.emissiveIntensity = THREE.MathUtils.damp(
        cm.emissiveIntensity,
        targetCoreIntensity,
        12,
        dt
      );
    }

    const hurtFlash = now < b.hurtFlashUntil;
    const bodyEmissive = hurtFlash
      ? BOSS_COLOR_WHITE
      : enraged
      ? BOSS_COLOR_ENRAGED_BODY
      : BOSS_COLOR_BLACK;
    const bodyIntensity = hurtFlash ? 0.9 : enraged ? 0.28 : 0;
    for (let i = 0; i < bodyMats.length; i++) {
      const bm = bodyMats[i];
      bm.emissive.copy(bodyEmissive);
      bm.emissiveIntensity = bodyIntensity;
    }
  });

  if (bossDefeated) return null;

  const fallbackPos = telegraphPos ?? [initCenter[0], 0.14, initCenter[1]];

  return (
    <>
      <group ref={groupRef} position={[initCenter[0], 0, initCenter[1] - 2.5]}>
        <mesh
          position={[0, 0.14, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_BOSS_SHADOW_GEO}
        >
          <meshBasicMaterial color="#1f2421" transparent opacity={0.45} />
        </mesh>

        <group name="BossBodyAnim">
          <group
            position={[0, customOffsetY, 0]}
            rotation={[0, customRotYRad, 0]}
            scale={customScale}
          >
            <primitive object={clonedScene} />
          </group>
        </group>

        {bossCreatureDef?.vfx?.ambientVfx && bossCreatureDef.vfx.ambientVfx.preset !== 'NONE' && (
          <AmbientVfxRig vfx={bossCreatureDef.vfx.ambientVfx} scale={customScale} />
        )}
      </group>

      {bossActive && activeTelegraph && (
        <BossTelegraph3D plan={activeTelegraph} startedAtMs={activeTelegraphStartedAt} />
      )}

      {bossActive && !activeTelegraph && currentSkill === 'GROUND_SLAM' && (
        <group position={fallbackPos}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[telegraphRadius - 0.18, telegraphRadius, 32]} />
            <meshBasicMaterial color="#ef4444" transparent opacity={0.9} side={THREE.DoubleSide} />
          </mesh>
          <mesh ref={slamFillRef} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[telegraphRadius, 28]} />
            <meshBasicMaterial
              color="#ef4444"
              transparent
              opacity={0.34}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {bossActive &&
        !activeTelegraph &&
        currentSkill === 'MIRE_SPIT' &&
        (telegraphTargets && telegraphTargets.length > 0
          ? telegraphTargets
          : [fallbackPos]
        ).map((targetPos, idx) => (
          <group key={idx} position={targetPos}>
            {/* Outer brown-violet mire warning ring */}
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[telegraphRadius - 0.15, telegraphRadius, 28]} />
              <meshBasicMaterial
                color="#a855f7"
                transparent
                opacity={0.92}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
            {/* Expanding dark purple-brown mud fill disc */}
            <mesh
              ref={(el) => {
                mireFillRefs.current[idx] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <circleGeometry args={[telegraphRadius, 24]} />
              <meshBasicMaterial
                color="#581c87"
                transparent
                opacity={0.38}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>
        ))}
    </>
  );
});

export function Boss() {
  const bossIdsKey = useGameStore((s) => s.bosses.map((b) => b.id).join('|'));
  const bossIds = useMemo(() => (bossIdsKey ? bossIdsKey.split('|') : []), [bossIdsKey]);
  return (
    <group>
      {bossIds.map((id) => (
        <SingleBoss key={id} bossId={id} />
      ))}
    </group>
  );
}

useGLTF.preload(BOSS_GLB_PATH);
