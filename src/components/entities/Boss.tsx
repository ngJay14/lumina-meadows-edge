import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BossSkill } from '../../types/game';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs, getNearestLivingPlayer, triggerCameraShake } from '../../store/gameRefs';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import { multiplayerClient } from '../../net/multiplayerClient';
import { isPointInSpecificBossArena, SHRINE_CENTER, SHRINE_RADIUS } from '../../data/worldLayout';
import { soundEngine } from '../../utils/audio';
import { AnimStateName, CrossfadeAnimator, slerpYaw } from '../../utils/animationMixer';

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

const SingleBoss = memo(function SingleBoss({ bossId }: { bossId: string }) {
  const scene = useResolvedAssetScene('boss_guardian');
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
  const resetCounter = useGameStore((s) => s.resetCounter);

  const initBoss = useGameStore.getState().bosses.find((b) => b.id === bossId);
  const initCenter = initBoss?.arenaCenter ?? SHRINE_CENTER;
  const groupRef = useRef<THREE.Group>(null);
  const slamFillRef = useRef<THREE.Mesh>(null);
  const mireFillRefs = useRef<(THREE.Mesh | null)[]>([]);
  const animatorRef = useRef<CrossfadeAnimator | null>(null);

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

  const { clonedScene, armL, armR, armBaseY, bodyMats, coreMats, ownedMats } = useMemo(() => {
    const clone = SkeletonUtils.clone(scene);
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
  }, [scene]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  // Setup THREE.AnimationMixer with 0.15s crossfade transitions on BossBodyAnim
  useEffect(() => {
    const root = groupRef.current;
    if (!root) return;
    const anim = new CrossfadeAnimator(root, 'BossBodyAnim', 'BOSS');
    animatorRef.current = anim;
    return () => {
      anim.dispose(root);
      animatorRef.current = null;
    };
  }, [bossDefeated]);

  useEffect(() => {
    const currentBoss = useGameStore.getState().bosses.find((b) => b.id === bossId);
    const center = currentBoss?.arenaCenter ?? SHRINE_CENTER;
    posRef.current.set(center[0], 0, center[1] - 2.5);
    velRef.current.set(0, 0);
    const existingPos = gameRefs.bossPositions.get(bossId);
    if (existingPos) existingPos.copy(posRef.current);
    else gameRefs.bossPositions.set(bossId, posRef.current.clone());
    gameRefs.bossYaws.set(bossId, 0);
    if (useGameStore.getState().bosses[0]?.id === bossId) {
      gameRefs.bossPosition.copy(posRef.current);
      gameRefs.bossYaw = 0;
    }
    aiPhaseRef.current = 'CHASE';
    timerRef.current = 0;
    skillRef.current = 'NONE';
    skillIndexRef.current = 0;
    slamTargetRef.current.set(center[0], 0, center[1]);
    mireTargetsRef.current = [];
    mireSpitReadyAtRef.current = 0;
    slamFollowThroughUntilRef.current = 0;
  }, [resetCounter, bossId]);

  useFrame((state, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const b = store.bosses.find((entry) => entry.id === bossId);
    if (!b || b.defeated) return;

    const arenaCenter = b.arenaCenter ?? SHRINE_CENTER;
    const dt = Math.min(rawDelta, 0.1);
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
      if (store.bosses[0]?.id === bossId) {
        gameRefs.bossPosition.copy(pos);
        gameRefs.bossYaw = yawRef.current;
      }
    };

    if (!b.active) {
      if (groupRef.current) {
        groupRef.current.position.set(pos.x, 0, pos.z);
        slerpYaw(groupRef.current.quaternion, Math.sin(t * 0.4) * 0.25, 6, dt);
      }
      syncBossPos();
      animatorRef.current?.transitionTo('IDLE', 0.15);
      animatorRef.current?.update(dt);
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
        // Velocity Dead-Reckoning + Smooth Spring Interpolation (silky 60-120 FPS for BOTH Host and Guest!)
        pos.x += velRef.current.x * dt;
        pos.z += velRef.current.y * dt;

        const ageSec = Math.min(0.14, Math.max(0, (now - bNet.receivedAt) / 1000));
        const targetX = bNet.pos.x + bNet.vx * ageSec;
        const targetZ = bNet.pos.z + bNet.vz * ageSec;
        const dx = targetX - pos.x;
        const dz = targetZ - pos.z;
        if (dx * dx + dz * dz > 25) {
          pos.set(targetX, bNet.pos.y, targetZ);
          velRef.current.set(bNet.vx, bNet.vz);
        } else {
          pos.x = THREE.MathUtils.damp(pos.x, targetX, 12, dt);
          pos.y = THREE.MathUtils.damp(pos.y, bNet.pos.y, 12, dt);
          pos.z = THREE.MathUtils.damp(pos.z, targetZ, 12, dt);
          velRef.current.x = THREE.MathUtils.damp(velRef.current.x, bNet.vx, 16, dt);
          velRef.current.y = THREE.MathUtils.damp(velRef.current.y, bNet.vz, 16, dt);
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
      const phaseFactor = b.phase === 2 ? 1.25 : 1.0;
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
        if (store.bosses[0]?.id === bossId) gameRefs.bossKnockback.copy(kb);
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

      yawRef.current = Math.atan2(dirX, dirZ);

      if (b.phase === 2 && !b.summonedMinions) {
        store.summonBossMinions(bossId);
      }

      timerRef.current += dt * speedFactor;

      let targetVx = 0;
      let targetVz = 0;

      if (aiPhaseRef.current === 'CHASE') {
        const baseSpeed = (dist > 6.8 ? 3.45 : 2.75) * speedFactor;
        const perpX = -dirZ * strafeDirRef.current;
        const perpZ = dirX * strafeDirRef.current;
        if (dist > 3.6) {
          // Organic predatory approach with subtle weaving strafe so Boss never walks on rigid rails
          const weave = Math.sin(t * 1.55 + (b.arenaIndex ?? 0) * 1.3) * 0.34;
          const mx = dirX + perpX * weave;
          const mz = dirZ + perpZ * weave;
          const mLen = Math.hypot(mx, mz) || 1;
          targetVx = (mx / mLen) * baseSpeed;
          targetVz = (mz / mLen) * baseSpeed;
        } else if (dist > 2.15) {
          // Close-range menacing flank orbit instead of stopping dead stiff
          targetVx = (perpX * 0.78 + dirX * 0.25) * baseSpeed * 0.62;
          targetVz = (perpZ * 0.78 + dirZ * 0.25) * baseSpeed * 0.62;
        } else {
          // Slight step-back/orbit to maintain heroic melee spacing
          targetVx = (perpX * 0.75 - dirX * 0.35) * baseSpeed * 0.48;
          targetVz = (perpZ * 0.75 - dirZ * 0.35) * baseSpeed * 0.48;
        }

        if (timerRef.current >= 1.55) {
          timerRef.current = 0;
          aiPhaseRef.current = 'TELEGRAPH';
          if (Math.random() < 0.5) strafeDirRef.current *= -1;

          // Priority trigger for MIRE_SPIT when off cooldown (10-12s / bossSpeedMult) and target at 5m-14m
          const canUseMireSpit =
            now >= mireSpitReadyAtRef.current && dist >= 5.0 && dist <= 14.0;

          let chosen: BossSkill;
          if (canUseMireSpit) {
            chosen = 'MIRE_SPIT';
            mireSpitReadyAtRef.current = now + (10000 + Math.random() * 2000) / diffSpeedMult;
          } else {
            const p1Skills: BossSkill[] = ['GROUND_SLAM', 'BOULDER_THROW'];
            const p2Skills: BossSkill[] = ['GROUND_SLAM', 'BOULDER_THROW', 'RING_OF_BLIGHT'];
            const pool = b.phase === 2 ? p2Skills : p1Skills;
            chosen = pool[skillIndexRef.current % pool.length];
            if (dist < 4.0 && chosen === 'BOULDER_THROW' && Math.random() < 0.5) {
              chosen = 'GROUND_SLAM';
            }
            skillIndexRef.current++;
          }
          skillRef.current = chosen;

          if (chosen === 'GROUND_SLAM') {
            const slamDist = Math.min(dist, 2.2);
            slamTargetRef.current.set(pos.x + dirX * slamDist, 0, pos.z + dirZ * slamDist);
            store.updateBossTelemetry(
              {
                currentSkill: 'GROUND_SLAM',
                telegraphPos: [slamTargetRef.current.x, 0.16, slamTargetRef.current.z],
                telegraphTargets: [],
                telegraphRadius: 3.5,
                telegraphProgress: 0,
              },
              bossId
            );
          } else if (chosen === 'MIRE_SPIT') {
            // Predict player position slightly ahead; clamp cleanly inside this Boss's Spirit Shrine arena
            const clampToArena = (tx: number, tz: number): [number, number, number] => {
              const adx = tx - arenaCenter[0];
              const adz = tz - arenaCenter[1];
              const ad = Math.hypot(adx, adz);
              const maxArenaR = SHRINE_RADIUS - 1.85;
              if (ad > maxArenaR && ad > 0.001) {
                return [
                  Number((arenaCenter[0] + (adx / ad) * maxArenaR).toFixed(2)),
                  0.16,
                  Number((arenaCenter[1] + (adz / ad) * maxArenaR).toFixed(2)),
                ];
              }
              return [Number(tx.toFixed(2)), 0.16, Number(tz.toFixed(2))];
            };

            const leadX =
              nearest.playerId === 'LOCAL' ? nearest.x + gameRefs.playerVelocity.x * 0.42 : nearest.x;
            const leadZ =
              nearest.playerId === 'LOCAL' ? nearest.z + gameRefs.playerVelocity.z * 0.42 : nearest.z;

            const targets: [number, number, number][] = [clampToArena(leadX, leadZ)];
            if (b.phase === 2) {
              // Phase 2 spits 3 mud puddles in a flanking fan around the predicted player position
              const perpX = -dirZ;
              const perpZ = dirX;
              const spread = 2.85;
              targets.push(
                clampToArena(leadX + perpX * spread - dirX * 0.6, leadZ + perpZ * spread - dirZ * 0.6),
                clampToArena(leadX - perpX * spread - dirX * 0.6, leadZ - perpZ * spread - dirZ * 0.6)
              );
            }
            mireTargetsRef.current = targets;
            store.updateBossTelemetry(
              {
                currentSkill: 'MIRE_SPIT',
                telegraphPos: targets[0],
                telegraphTargets: targets,
                telegraphRadius: 1.48,
                telegraphProgress: 0,
              },
              bossId
            );
          } else {
            store.updateBossTelemetry(
              {
                currentSkill: chosen,
                telegraphPos: [pos.x, 0.16, pos.z],
                telegraphTargets: [],
                telegraphRadius: chosen === 'RING_OF_BLIGHT' ? 4.2 : 2.5,
                telegraphProgress: 0,
              },
              bossId
            );
          }
        }
      } else if (aiPhaseRef.current === 'TELEGRAPH') {
        const telegraphDur =
          skillRef.current === 'GROUND_SLAM'
            ? 0.8
            : skillRef.current === 'MIRE_SPIT'
            ? 0.6 * phaseFactor
            : skillRef.current === 'RING_OF_BLIGHT'
            ? 0.65
            : 0.58;
        const progress = Math.min(1, timerRef.current / telegraphDur);

        if (slamFillRef.current) {
          const s = Math.max(0.05, progress);
          slamFillRef.current.scale.set(s, s, 1);
        }
        if (skillRef.current === 'MIRE_SPIT') {
          const s = Math.max(0.08, progress);
          for (let i = 0; i < mireFillRefs.current.length; i++) {
            const m = mireFillRefs.current[i];
            if (m) m.scale.set(s, s, 1);
          }
        }

        if (timerRef.current >= telegraphDur) {
          const lp = gameRefs.playerPosition;
          if (skillRef.current === 'GROUND_SLAM') {
            slamFollowThroughUntilRef.current = now + 320;
            soundEngine.playBossSlam();
            if (isPointInSpecificBossArena(lp.x, lp.z, arenaCenter)) {
              triggerCameraShake(0.55, 360);
            }
            const sx = slamTargetRef.current.x;
            const sz = slamTargetRef.current.z;
            const slamDmg = Math.round(b.attack * 1.15);
            const bossSource = `Boss (${b.name})`;
            if (
              !store.isSpectating &&
              isPointInSpecificBossArena(lp.x, lp.z, arenaCenter) &&
              Math.hypot(lp.x - sx, lp.z - sz) <= 3.65
            ) {
              store.damagePlayer(slamDmg, undefined, bossSource);
            }
            const ring = {
              position: [sx, 0.22, sz] as [number, number, number],
              maxRadius: 4.5,
              color: '#ff595e',
              durationMs: 500,
            };
            store.addRingVfx(ring);
            if (isMultiplayer) {
              multiplayerClient.sendGameEvent(
                'DAMAGE_PLAYER_AOE',
                {
                  x: sx,
                  z: sz,
                  radius: 3.65,
                  damage: slamDmg,
                  fromBossArena: true,
                  arenaId: bossId,
                  sourceLabel: bossSource,
                },
                'OTHERS'
              );
              multiplayerClient.sendGameEvent('RING_VFX', ring, 'OTHERS');
            }
          } else if (skillRef.current === 'BOULDER_THROW') {
            soundEngine.playSwordSwing(3);
            const baseAngle = Math.atan2(dirX, dirZ);
            const fanOffsets = [-20, 0, 20].map((deg) => (deg * Math.PI) / 180);
            const boulderSpeed = 11.5 * speedFactor;
            for (const offset of fanOffsets) {
              const a = baseAngle + offset;
              const proj = {
                owner: 'BOSS' as const,
                kind: 'BOULDER' as const,
                position: [pos.x + Math.sin(a) * 1.6, 1.5, pos.z + Math.cos(a) * 1.6] as [
                  number,
                  number,
                  number,
                ],
                velocity: [Math.sin(a) * boulderSpeed, 0, Math.cos(a) * boulderSpeed] as [
                  number,
                  number,
                  number,
                ],
                damage: b.attack,
                radius: 0.72,
                color: '#8d7b68',
                maxLifeMs: 2600,
              };
              store.spawnProjectile(proj);
              if (isMultiplayer) {
                multiplayerClient.sendGameEvent('SPAWN_PROJECTILE', { projectile: proj }, 'OTHERS');
              }
            }
          } else if (skillRef.current === 'RING_OF_BLIGHT') {
            soundEngine.playBossSlam();
            if (isPointInSpecificBossArena(lp.x, lp.z, arenaCenter)) {
              triggerCameraShake(0.3, 220);
            }
            const orbSpeed = 9.8 * speedFactor;
            for (let i = 0; i < 8; i++) {
              const a = (i / 8) * Math.PI * 2 + yawRef.current;
              const orb = {
                owner: 'BOSS' as const,
                kind: 'BLIGHT_ORB' as const,
                position: [pos.x + Math.sin(a) * 1.4, 1.35, pos.z + Math.cos(a) * 1.4] as [
                  number,
                  number,
                  number,
                ],
                velocity: [Math.sin(a) * orbSpeed, 0, Math.cos(a) * orbSpeed] as [
                  number,
                  number,
                  number,
                ],
                damage: Math.round(b.attack * 0.85),
                radius: 0.52,
                color: '#ff2e63',
                maxLifeMs: 2800,
              };
              store.spawnProjectile(orb);
              if (isMultiplayer) {
                multiplayerClient.sendGameEvent('SPAWN_PROJECTILE', { projectile: orb }, 'OTHERS');
              }
            }
            const ring = {
              position: [pos.x, 0.22, pos.z] as [number, number, number],
              maxRadius: 5.5,
              color: '#ff2e63',
              durationMs: 480,
            };
            store.addRingVfx(ring);
            if (isMultiplayer) {
              multiplayerClient.sendGameEvent('RING_VFX', ring, 'OTHERS');
            }
          } else if (skillRef.current === 'MIRE_SPIT') {
            soundEngine.playSwordSwing(2);
            const targets = mireTargetsRef.current;
            const arcDurationMs = 620;
            const arcHeight = 3.4;
            const arcSec = arcDurationMs / 1000;

            for (let i = 0; i < targets.length; i++) {
              const [tx, , tz] = targets[i];
              const startPos: [number, number, number] = [pos.x, 2.55, pos.z];
              const endPos: [number, number, number] = [tx, 0.132, tz];
              const vx = (tx - startPos[0]) / arcSec;
              const vz = (tz - startPos[2]) / arcSec;

              const glob = {
                owner: 'BOSS' as const,
                kind: 'MUD_GLOB' as const,
                position: startPos,
                velocity: [vx, 0, vz] as [number, number, number],
                damage: Math.round(b.attack * 0.65),
                radius: 0.48,
                color: '#7e22ce',
                maxLifeMs: arcDurationMs + 350,
                arcStart: startPos,
                arcTarget: endPos,
                arcDurationMs,
                arcHeight,
              };
              store.spawnProjectile(glob);
              if (isMultiplayer) {
                multiplayerClient.sendGameEvent(
                  'SPAWN_PROJECTILE',
                  { projectile: { ...glob, cosmeticOnly: true } },
                  'OTHERS'
                );
              }
            }
          }

          store.updateBossTelemetry(
            {
              currentSkill: 'NONE',
              telegraphTargets: [],
              telegraphProgress: 0,
            },
            bossId
          );
          skillRef.current = 'NONE';
          aiPhaseRef.current = 'COOLDOWN';
          timerRef.current = 0;
        }
      } else if (aiPhaseRef.current === 'COOLDOWN') {
        // Active tactical circle-step recovery so Boss stays alive & fluid between skills
        const recoverSpeed = 1.25 * speedFactor;
        const perpX = -dirZ * strafeDirRef.current;
        const perpZ = dirX * strafeDirRef.current;
        targetVx = perpX * recoverSpeed + (dist > 5.5 ? dirX * recoverSpeed * 0.55 : 0);
        targetVz = perpZ * recoverSpeed + (dist > 5.5 ? dirZ * recoverSpeed * 0.55 : 0);
        if (timerRef.current >= 1.05) {
          aiPhaseRef.current = 'CHASE';
          timerRef.current = 0;
        }
      }

      // Smooth Boss acceleration/deceleration
      velRef.current.x = THREE.MathUtils.damp(velRef.current.x, targetVx, 8, dt);
      velRef.current.y = THREE.MathUtils.damp(velRef.current.y, targetVz, 8, dt);
      pos.x += velRef.current.x * dt;
      pos.z += velRef.current.y * dt;
      movingSpeed = Math.hypot(velRef.current.x, velRef.current.y);

      const sdx = pos.x - arenaCenter[0];
      const sdz = pos.z - arenaCenter[1];
      const sDist = Math.hypot(sdx, sdz);
      const maxR = SHRINE_RADIUS - 2.2;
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

    // Dynamic torso lean, shoulder roll, twist & footstep heave on inner mesh (keeps slerpYaw pure!)
    const isMovingVisually = walkNorm > 0.12 && !isTelegraphAny && !isSlammingDown;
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
          <primitive object={clonedScene} />
        </group>
      </group>

      {bossActive && currentSkill === 'GROUND_SLAM' && (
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
