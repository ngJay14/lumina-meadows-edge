import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import { PROJECTILE_POOL_SIZE, vfxPool } from '../../store/vfxPool';
import {
  checkProjectileBlocked,
  getActiveWorldHalfSize,
  getBossArenaAtPoint,
  isInShrine,
} from '../../data/worldLayout';
import { multiplayerClient } from '../../net/multiplayerClient';
import { soundEngine } from '../../utils/audio';

const RADIANT_WAVE_GLB = '/models/vfx/vfx_radiant_wave.glb';
const STARLIGHT_ARROW_GLB = '/models/vfx/vfx_starlight_arrow.glb';

// Shared static GPU geometries & materials (ZERO per-projectile allocations!)
const ARROW_SHAFT_GEO = new THREE.CylinderGeometry(0.04, 0.04, 1.05, 5);
const ARROW_TIP_GEO = new THREE.ConeGeometry(0.1, 0.28, 4);
const ARROW_FLETCH_GEO = new THREE.BoxGeometry(0.2, 0.05, 0.22);
const WISP_BOLT_GEO = new THREE.OctahedronGeometry(0.3, 0);
const BOULDER_GEO = new THREE.DodecahedronGeometry(0.62, 0);
const BLIGHT_ORB_GEO = new THREE.IcosahedronGeometry(0.36, 0);
const MUD_MAIN_GEO = new THREE.DodecahedronGeometry(0.42, 0);
const MUD_SUB1_GEO = new THREE.IcosahedronGeometry(0.16, 0);
const MUD_SUB2_GEO = new THREE.IcosahedronGeometry(0.12, 0);
const SHURIKEN_BLADE_GEO = new THREE.ConeGeometry(0.085, 0.36, 4);
const SHURIKEN_CORE_GEO = new THREE.OctahedronGeometry(0.11, 0);
const SHURIKEN_TRAIL_GEO = new THREE.ConeGeometry(0.09, 0.65, 6);
const ARCANE_CORE_GEO = new THREE.IcosahedronGeometry(0.24, 1);
const ARCANE_HALO_GEO = new THREE.TorusGeometry(0.36, 0.045, 6, 16);
const ARCANE_TAIL_GEO = new THREE.ConeGeometry(0.17, 0.95, 7);

const SHARED_ARROW_SHAFT_MAT = new THREE.MeshStandardMaterial({ color: '#d4a373', flatShading: true });
const SHARED_ARROW_FLETCH_MAT = new THREE.MeshStandardMaterial({
  color: '#fef08a',
  emissive: '#fde047',
  emissiveIntensity: 1.2,
});
const SHARED_WISP_MAT = new THREE.MeshStandardMaterial({
  color: '#00d2d3',
  emissive: '#00f5d4',
  emissiveIntensity: 2.8,
  flatShading: true,
});
const SHARED_BOULDER_MAT = new THREE.MeshStandardMaterial({
  color: '#7f7265',
  flatShading: true,
  roughness: 0.95,
});
const SHARED_BLIGHT_MAT = new THREE.MeshStandardMaterial({
  color: '#ff2e63',
  emissive: '#ef4444',
  emissiveIntensity: 3.0,
  flatShading: true,
});
const SHARED_MUD_MAIN_MAT = new THREE.MeshStandardMaterial({
  color: '#3A243B',
  emissive: '#6b21a8',
  emissiveIntensity: 0.85,
  roughness: 0.25,
  flatShading: true,
});
const SHARED_MUD_SUB1_MAT = new THREE.MeshStandardMaterial({
  color: '#581c87',
  emissive: '#7e22ce',
  emissiveIntensity: 0.65,
  roughness: 0.28,
  flatShading: true,
});
const SHARED_MUD_SUB2_MAT = new THREE.MeshStandardMaterial({
  color: '#4A3525',
  roughness: 0.5,
  flatShading: true,
});
const SHARED_SHURIKEN_STEEL_MAT = new THREE.MeshStandardMaterial({
  color: '#e2e8f0',
  metalness: 0.85,
  roughness: 0.22,
  flatShading: true,
});

// Scratchpad array to avoid per-frame allocations
const _activeArenaCentersScratch: [number, number][] = [];
const POOL_INDICES = Array.from({ length: PROJECTILE_POOL_SIZE }, (_, i) => i);

const GLB_WAVE_POOL_COUNT = 6;
const GLB_STAR_POOL_COUNT = 10;

interface ClonedGlbSlot {
  cloned: THREE.Object3D;
  ownedMats: THREE.Material[];
  haloObj: THREE.Object3D | null;
}

function cloneProjectileGlb(scene: THREE.Object3D): ClonedGlbSlot {
  const c = scene.clone(true);
  const mats: THREE.Material[] = [];
  c.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const cloneOne = (m: THREE.Material) => {
        const copy = m.clone();
        mats.push(copy);
        if (copy instanceof THREE.MeshStandardMaterial) {
          copy.flatShading = false;
          copy.side = THREE.DoubleSide;
          copy.transparent = true;
          copy.depthWrite = false;
          const n = copy.name || '';
          if (
            n.includes('Core') ||
            n.includes('Edge') ||
            n.includes('Halo') ||
            n.includes('Wing') ||
            n.includes('Body')
          ) {
            copy.blending = THREE.AdditiveBlending;
            copy.emissiveIntensity = Math.max(copy.emissiveIntensity || 2.2, 3.0);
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
  return {
    cloned: c,
    ownedMats: mats,
    haloObj: c.getObjectByName('Star_Halo') ?? null,
  };
}

/**
 * 100% Imperative Object-Pooled ProjectileManager (32 reusable slots + pre-cloned GLBs).
 * Runs ALL projectiles inside ONE useFrame loop — ZERO React mounts/unmounts, ZERO Zustand
 * setState calls, ZERO geometry/material allocations when firing arrows, Wisps, or Boss skills!
 */
export const ProjectileManager = memo(function ProjectileManager() {
  const waveScene = useResolvedAssetScene('vfx_radiant_wave');
  const starScene = useResolvedAssetScene('vfx_starlight_arrow');

  const rootRefs = useRef<(THREE.Group | null)[]>([]);
  const arrowRefs = useRef<(THREE.Group | null)[]>([]);
  const arrowTipMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const wispRefs = useRef<(THREE.Mesh | null)[]>([]);
  const boulderRefs = useRef<(THREE.Mesh | null)[]>([]);
  const blightRefs = useRef<(THREE.Mesh | null)[]>([]);
  const mudRefs = useRef<(THREE.Group | null)[]>([]);
  const shurikenRefs = useRef<(THREE.Group | null)[]>([]);
  const shurikenSpinRefs = useRef<(THREE.Group | null)[]>([]);
  const shurikenCoreMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const shurikenTrailMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const arcaneRefs = useRef<(THREE.Group | null)[]>([]);
  const arcaneHaloRefs = useRef<(THREE.Mesh | null)[]>([]);
  const arcaneCoreMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const arcaneHaloMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const waveGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const starGroupRefs = useRef<(THREE.Group | null)[]>([]);

  const lastArrowColorRef = useRef<string[]>(new Array(PROJECTILE_POOL_SIZE).fill(''));
  const lastSkillProjColorRef = useRef<string[]>(new Array(PROJECTILE_POOL_SIZE).fill(''));

  const { waveClones, starClones } = useMemo(() => {
    return {
      waveClones: Array.from({ length: GLB_WAVE_POOL_COUNT }, () => cloneProjectileGlb(waveScene)),
      starClones: Array.from({ length: GLB_STAR_POOL_COUNT }, () => cloneProjectileGlb(starScene)),
    };
  }, [waveScene, starScene]);

  useEffect(() => {
    return () => {
      for (const s of waveClones) for (const m of s.ownedMats) m.dispose();
      for (const s of starClones) for (const m of s.ownedMats) m.dispose();
    };
  }, [waveClones, starClones]);

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState();
    const ended = store.pvpMatchEnded;
    const pausedSolo =
      store.mode === 'SOLO' &&
      (store.gameOver ||
        store.inventoryOpen ||
        store.pauseOpen ||
        store.pendingPerkChoices.length > 0);

    const now = performance.now();
    const hitStopped = now < gameRefs.hitStopUntil;
    const dt = Math.min(rawDelta, 0.1);
    const halfSize = getActiveWorldHalfSize();

    _activeArenaCentersScratch.length = 0;
    for (let i = 0; i < store.bosses.length; i++) {
      const b = store.bosses[i];
      if (b.active && !b.defeated) _activeArenaCentersScratch.push(b.arenaCenter);
    }

    const getLockedDomain = (x: number, z: number): string | null => {
      const a = getBossArenaAtPoint(x, z);
      if (!a) return null;
      const b = store.bosses.find((entry) => entry.id === a.arenaId);
      return b && b.active && !b.defeated ? a.arenaId : null;
    };

    // Hide all GLB special projectile visuals first; active ones re-enable below
    for (let i = 0; i < GLB_WAVE_POOL_COUNT; i++) {
      const g = waveGroupRefs.current[i];
      if (g && g.visible) g.visible = false;
    }
    for (let i = 0; i < GLB_STAR_POOL_COUNT; i++) {
      const g = starGroupRefs.current[i];
      if (g && g.visible) g.visible = false;
    }

    let waveUsed = 0;
    let starUsed = 0;

    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const proj = vfxPool.projectiles[i];
      const root = rootRefs.current[i];
      if (!root) continue;

      if (ended || !proj.active) {
        if (root.visible) root.visible = false;
        continue;
      }

      if (now - proj.createdAt >= proj.maxLifeMs) {
        proj.active = false;
        root.visible = false;
        continue;
      }

      if (!pausedSolo && !hitStopped) {
        // 1. Parabolic Boss Mire Spit mud glob
        if (proj.kind === 'MUD_GLOB' && proj.hasArc) {
          const k = Math.min(1, (now - proj.createdAt) / proj.arcDurationMs);
          proj.x = THREE.MathUtils.lerp(proj.arcStartX, proj.arcTargetX, k);
          proj.z = THREE.MathUtils.lerp(proj.arcStartZ, proj.arcTargetZ, k);
          proj.y =
            THREE.MathUtils.lerp(proj.arcStartY, proj.arcTargetY, k) +
            Math.sin(k * Math.PI) * proj.arcHeight;

          if (k >= 1) {
            proj.active = false;
            root.visible = false;
            const tx = proj.arcTargetX;
            const tz = proj.arcTargetZ;
            const puddleY = isInShrine(tx, tz) ? 0.132 : 0.015;

            if (!store.gameOver && !store.isSpectating && !store.pvpMatchEnded) {
              const p = gameRefs.playerPosition;
              if (Math.hypot(p.x - tx, p.z - tz) <= 1.38) {
                store.damagePlayer(proj.damage, undefined, 'Boss (Phun Bùn Độc)');
              }
            }

            store.addRingVfx({
              position: [tx, puddleY + 0.06, tz],
              maxRadius: 2.1,
              color: '#9333ea',
              durationMs: 360,
            });
            const lp = gameRefs.playerPosition;
            if (Math.hypot(lp.x - tx, lp.z - tz) < 26) {
              soundEngine.playObstacleImpact();
            }

            if (!proj.cosmeticOnly) {
              const scale = Number((0.92 + Math.random() * 0.22).toFixed(2));
              const durationMs = Math.round(5000 + Math.random() * 2000);
              const created = store.spawnBossMudPuddle({
                x: tx,
                y: puddleY,
                z: tz,
                scale,
                rotationY: Number((Math.random() * Math.PI * 2).toFixed(3)),
                radius: Number((1.3 * scale).toFixed(2)),
                durationMs,
              });
              if (store.mode === 'COOP' || store.mode === 'PVP') {
                multiplayerClient.sendGameEvent(
                  'SPAWN_BOSS_MUD',
                  {
                    id: created.id,
                    x: created.x,
                    y: created.y,
                    z: created.z,
                    scale: created.scale,
                    rotationY: created.rotationY,
                    radius: created.radius,
                    durationMs: created.durationMs,
                  },
                  'OTHERS'
                );
              }
            }
            continue;
          }
        } else {
          // 2. Linear projectiles (Arrow, Radiant Wave, Starlight Arrow, Wisp Bolt, Boulder, Blight Orb)
          const prevX = proj.x;
          const prevZ = proj.z;
          const nextX = prevX + proj.vx * dt;
          const nextY = proj.y + proj.vy * dt;
          const nextZ = prevZ + proj.vz * dt;

          if (!proj.pierceObstacles) {
            const blocked = checkProjectileBlocked(
              prevX,
              prevZ,
              nextX,
              nextZ,
              proj.radius,
              _activeArenaCentersScratch
            );
            if (blocked.hit) {
              proj.active = false;
              root.visible = false;
              store.addRingVfx({
                position: [blocked.hitX, Math.max(0.25, proj.y * 0.45), blocked.hitZ],
                maxRadius: proj.kind === 'BOULDER' ? 1.5 : 0.85,
                color:
                  blocked.kind === 'BARRIER'
                    ? '#ff6b6b'
                    : proj.kind === 'ARROW'
                    ? '#e2e8f0'
                    : proj.color,
                durationMs: 260,
              });
              const lp = gameRefs.playerPosition;
              if (Math.hypot(lp.x - blocked.hitX, lp.z - blocked.hitZ) < 22) {
                soundEngine.playObstacleImpact();
              }
              continue;
            }
          }

          proj.x = nextX;
          proj.y = nextY;
          proj.z = nextZ;

          if (Math.abs(proj.x) > halfSize || Math.abs(proj.z) > halfSize) {
            proj.active = false;
            root.visible = false;
            continue;
          }

          const projDomain = getLockedDomain(proj.x, proj.z);

          if (proj.owner === 'PLAYER') {
            const dmgWeapon =
              proj.kind === 'RADIANT_WAVE' || proj.kind === 'SHURIKEN' || proj.kind === 'ARCANE_BOLT'
                ? store.player.equippedMelee
                : store.player.equippedBow;
            const dmgMult = proj.damageMultiplier;
            let consumed = false;

            // Explosive Blight Pods
            if (!proj.cosmeticOnly) {
              for (let pi = 0; pi < store.explosivePods.length; pi++) {
                const pod = store.explosivePods[pi];
                if (pod.exploded || pod.detonatingAt !== null) continue;
                if (Math.hypot(proj.x - pod.x, proj.z - pod.z) <= proj.radius + 0.65) {
                  store.triggerExplosivePod(pod.id);
                  if (!proj.pierceTargets) {
                    consumed = true;
                    break;
                  }
                }
              }
            }

            // Living mobs
            if (!consumed) {
              const hitEnemyR = proj.radius + 0.72;
              const hitEnemyRSq = hitEnemyR * hitEnemyR;
              for (let ei = 0; ei < store.enemies.length; ei++) {
                const enemy = store.enemies[ei];
                if (enemy.state === 'DEAD' || proj.hitIds.has(enemy.id)) continue;
                const ePos = gameRefs.enemyPositions.get(enemy.id);
                if (!ePos) continue;
                const dx = proj.x - ePos.x;
                const dz = proj.z - ePos.z;
                if (dx * dx + dz * dz > hitEnemyRSq) continue;
                if (getLockedDomain(ePos.x, ePos.z) !== projDomain) continue;
                proj.hitIds.add(enemy.id);
                if (!proj.cosmeticOnly) {
                  const vLen = Math.hypot(proj.vx, proj.vz) || 1;
                  store.damageEnemy(enemy.id, dmgWeapon, dmgMult, [proj.vx / vLen, proj.vz / vLen]);
                }
                if (!proj.hideVisual && (proj.kind === 'SHURIKEN' || proj.kind === 'ARCANE_BOLT')) {
                  store.addRingVfx({
                    position: [proj.x, Math.max(0.4, proj.y), proj.z],
                    maxRadius: proj.kind === 'ARCANE_BOLT' ? 1.55 : 0.95,
                    color: proj.color,
                    durationMs: 240,
                  });
                }
                if (!proj.pierceTargets) {
                  consumed = true;
                  break;
                }
              }
            }

            // PvP Rival players
            if (!consumed && store.mode === 'PVP' && !proj.cosmeticOnly) {
              for (const rp of gameRefs.remotePlayers.values()) {
                if (!rp.alive || rp.playerState === 'DEAD' || proj.hitIds.has(rp.id)) continue;
                if (getLockedDomain(rp.targetPos.x, rp.targetPos.z) !== projDomain) continue;
                const dCur = Math.hypot(proj.x - rp.currentPos.x, proj.z - rp.currentPos.z);
                const dTgt = Math.hypot(proj.x - rp.targetPos.x, proj.z - rp.targetPos.z);
                if (Math.min(dCur, dTgt) <= proj.radius + 0.78) {
                  proj.hitIds.add(rp.id);
                  const vLen = Math.hypot(proj.vx, proj.vz) || 1;
                  store.damageRemotePlayer(rp.id, dmgWeapon, dmgMult, [
                    proj.vx / vLen,
                    proj.vz / vLen,
                  ]);
                  if (!proj.pierceTargets) {
                    consumed = true;
                    break;
                  }
                }
              }
            }

            // Active Bosses
            if (!consumed) {
              for (let bi = 0; bi < store.bosses.length; bi++) {
                const b = store.bosses[bi];
                if (!b.active || b.defeated || projDomain !== b.id || proj.hitIds.has(b.id)) continue;
                const bp = gameRefs.bossPositions.get(b.id);
                const bx = bp ? bp.x : b.position[0];
                const bz = bp ? bp.z : b.position[2];
                if (Math.hypot(proj.x - bx, proj.z - bz) <= proj.radius + 1.65) {
                  proj.hitIds.add(b.id);
                  if (!proj.cosmeticOnly) {
                    const vLen = Math.hypot(proj.vx, proj.vz) || 1;
                    store.damageBoss(dmgWeapon, dmgMult, [proj.vx / vLen, proj.vz / vLen], b.id);
                  }
                  if (!proj.hideVisual && (proj.kind === 'SHURIKEN' || proj.kind === 'ARCANE_BOLT')) {
                    store.addRingVfx({
                      position: [proj.x, Math.max(0.5, proj.y), proj.z],
                      maxRadius: proj.kind === 'ARCANE_BOLT' ? 1.85 : 1.15,
                      color: proj.color,
                      durationMs: 260,
                    });
                  }
                  if (!proj.pierceTargets) {
                    consumed = true;
                    break;
                  }
                }
              }
            }

            if (consumed) {
              proj.active = false;
              root.visible = false;
              continue;
            }
          } else if (
            !store.gameOver &&
            !store.isSpectating &&
            !store.pvpMatchEnded &&
            !store.forgeOpen &&
            store.pendingPerkChoices.length === 0
          ) {
            const p = gameRefs.playerPosition;
            const arenaMatches = getLockedDomain(p.x, p.z) === projDomain;
            if (arenaMatches && Math.hypot(proj.x - p.x, proj.z - p.z) <= proj.radius + 0.55) {
              proj.active = false;
              root.visible = false;
              const projSource =
                proj.kind === 'BOULDER'
                  ? 'Boss (Ném Đá Tảng)'
                  : proj.kind === 'BLIGHT_ORB'
                  ? 'Boss (Cầu Blight)'
                  : proj.kind === 'WISP_BOLT'
                  ? 'Forest Wisp'
                  : 'Quái vật';
              store.damagePlayer(proj.damage, undefined, projSource);
              continue;
            }
          }
        }
      }

      // 3. Update visual transform (using pre-allocated pool nodes!)
      if (proj.hideVisual) {
        if (root.visible) root.visible = false;
        continue;
      }

      if (proj.kind === 'RADIANT_WAVE') {
        if (root.visible) root.visible = false;
        if (waveUsed < GLB_WAVE_POOL_COUNT) {
          const wg = waveGroupRefs.current[waveUsed];
          waveUsed++;
          if (wg) {
            wg.visible = true;
            wg.position.set(proj.x, proj.y, proj.z);
            wg.rotation.set(0, proj.yaw, 0);
          }
        }
        continue;
      }

      if (proj.kind === 'STARLIGHT_ARROW') {
        if (root.visible) root.visible = false;
        if (starUsed < GLB_STAR_POOL_COUNT) {
          const sg = starGroupRefs.current[starUsed];
          const cloneInfo = starClones[starUsed];
          starUsed++;
          if (sg) {
            sg.visible = true;
            sg.position.set(proj.x, proj.y, proj.z);
            sg.rotation.set(0, proj.yaw, 0);
          }
          if (cloneInfo?.haloObj && !pausedSolo && !hitStopped) {
            cloneInfo.haloObj.rotation.z += dt * 9.5;
          }
        }
        continue;
      }

      if (!root.visible) root.visible = true;
      root.position.set(proj.x, proj.y, proj.z);
      if (proj.kind === 'BOULDER' || proj.kind === 'MUD_GLOB') {
        if (!pausedSolo && !hitStopped) {
          root.rotation.x += dt * (proj.kind === 'MUD_GLOB' ? 7.2 : 6.5);
          root.rotation.z += dt * (proj.kind === 'MUD_GLOB' ? 4.8 : 4.2);
        }
      } else {
        root.rotation.set(0, proj.yaw, 0);
      }

      const arrowGrp = arrowRefs.current[i];
      const wispMesh = wispRefs.current[i];
      const boulderMesh = boulderRefs.current[i];
      const blightMesh = blightRefs.current[i];
      const mudGrp = mudRefs.current[i];
      const shurikenGrp = shurikenRefs.current[i];
      const arcaneGrp = arcaneRefs.current[i];

      if (arrowGrp) arrowGrp.visible = proj.kind === 'ARROW';
      if (wispMesh) wispMesh.visible = proj.kind === 'WISP_BOLT';
      if (boulderMesh) boulderMesh.visible = proj.kind === 'BOULDER';
      if (blightMesh) blightMesh.visible = proj.kind === 'BLIGHT_ORB';
      if (mudGrp) mudGrp.visible = proj.kind === 'MUD_GLOB';
      if (shurikenGrp) {
        shurikenGrp.visible = proj.kind === 'SHURIKEN';
        if (proj.kind === 'SHURIKEN' && !pausedSolo && !hitStopped) {
          const spin = shurikenSpinRefs.current[i];
          if (spin) spin.rotation.y += dt * 28;
        }
      }
      if (arcaneGrp) {
        arcaneGrp.visible = proj.kind === 'ARCANE_BOLT';
        if (proj.kind === 'ARCANE_BOLT' && !pausedSolo && !hitStopped) {
          const halo = arcaneHaloRefs.current[i];
          if (halo) {
            halo.rotation.x += dt * 11;
            halo.rotation.z += dt * 8.5;
          }
        }
      }

      if (proj.kind === 'ARROW' && lastArrowColorRef.current[i] !== proj.color) {
        lastArrowColorRef.current[i] = proj.color;
        const tipMat = arrowTipMatRefs.current[i];
        if (tipMat) {
          tipMat.color.set(proj.color);
          tipMat.emissive.set(proj.color);
        }
      }
      if (
        (proj.kind === 'SHURIKEN' || proj.kind === 'ARCANE_BOLT') &&
        lastSkillProjColorRef.current[i] !== proj.color
      ) {
        lastSkillProjColorRef.current[i] = proj.color;
        const sCore = shurikenCoreMatRefs.current[i];
        if (sCore) {
          sCore.color.set(proj.color);
          sCore.emissive.set(proj.color);
        }
        const sTrail = shurikenTrailMatRefs.current[i];
        if (sTrail) sTrail.color.set(proj.color);
        const aCore = arcaneCoreMatRefs.current[i];
        if (aCore) {
          aCore.color.set(proj.color);
          aCore.emissive.set(proj.color);
        }
        const aHalo = arcaneHaloMatRefs.current[i];
        if (aHalo) aHalo.color.set(proj.color);
      }
    }
  });

  return (
    <group>
      {/* Pre-allocated primitive projectile pool (32 slots) */}
      {POOL_INDICES.map((idx) => (
        <group
          key={idx}
          ref={(el) => {
            rootRefs.current[idx] = el;
          }}
          visible={false}
        >
          <group
            ref={(el) => {
              arrowRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh
              rotation={[Math.PI / 2, 0, 0]}
              geometry={ARROW_SHAFT_GEO}
              material={SHARED_ARROW_SHAFT_MAT}
              frustumCulled={false}
            />
            <mesh
              position={[0, 0, 0.56]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={ARROW_TIP_GEO}
              frustumCulled={false}
            >
              <meshStandardMaterial
                ref={(el) => {
                  arrowTipMatRefs.current[idx] = el;
                }}
                color="#a0522d"
                emissive="#a0522d"
                emissiveIntensity={1.6}
                flatShading
              />
            </mesh>
            <mesh
              position={[0, 0, -0.46]}
              geometry={ARROW_FLETCH_GEO}
              material={SHARED_ARROW_FLETCH_MAT}
              frustumCulled={false}
            />
          </group>

          <mesh
            ref={(el) => {
              wispRefs.current[idx] = el;
            }}
            visible={false}
            geometry={WISP_BOLT_GEO}
            material={SHARED_WISP_MAT}
            frustumCulled={false}
          />

          <mesh
            ref={(el) => {
              boulderRefs.current[idx] = el;
            }}
            visible={false}
            geometry={BOULDER_GEO}
            material={SHARED_BOULDER_MAT}
            frustumCulled={false}
          />

          <mesh
            ref={(el) => {
              blightRefs.current[idx] = el;
            }}
            visible={false}
            geometry={BLIGHT_ORB_GEO}
            material={SHARED_BLIGHT_MAT}
            frustumCulled={false}
          />

          <group
            ref={(el) => {
              mudRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh geometry={MUD_MAIN_GEO} material={SHARED_MUD_MAIN_MAT} frustumCulled={false} />
            <mesh
              position={[-0.22, 0.14, -0.26]}
              geometry={MUD_SUB1_GEO}
              material={SHARED_MUD_SUB1_MAT}
              frustumCulled={false}
            />
            <mesh
              position={[0.2, -0.1, -0.32]}
              geometry={MUD_SUB2_GEO}
              material={SHARED_MUD_SUB2_MAT}
              frustumCulled={false}
            />
          </group>

          {/* Spinning 3D Throwing Shuriken / Dagger */}
          <group
            ref={(el) => {
              shurikenRefs.current[idx] = el;
            }}
            visible={false}
          >
            <group
              ref={(el) => {
                shurikenSpinRefs.current[idx] = el;
              }}
            >
              <mesh
                position={[0, 0, 0.22]}
                rotation={[Math.PI / 2, 0, 0]}
                geometry={SHURIKEN_BLADE_GEO}
                material={SHARED_SHURIKEN_STEEL_MAT}
                frustumCulled={false}
              />
              <mesh
                position={[0, 0, -0.22]}
                rotation={[-Math.PI / 2, 0, 0]}
                geometry={SHURIKEN_BLADE_GEO}
                material={SHARED_SHURIKEN_STEEL_MAT}
                frustumCulled={false}
              />
              <mesh
                position={[0.22, 0, 0]}
                rotation={[0, 0, -Math.PI / 2]}
                geometry={SHURIKEN_BLADE_GEO}
                material={SHARED_SHURIKEN_STEEL_MAT}
                frustumCulled={false}
              />
              <mesh
                position={[-0.22, 0, 0]}
                rotation={[0, 0, Math.PI / 2]}
                geometry={SHURIKEN_BLADE_GEO}
                material={SHARED_SHURIKEN_STEEL_MAT}
                frustumCulled={false}
              />
              <mesh geometry={SHURIKEN_CORE_GEO} frustumCulled={false}>
                <meshStandardMaterial
                  ref={(el) => {
                    shurikenCoreMatRefs.current[idx] = el;
                  }}
                  color="#ec4899"
                  emissive="#ec4899"
                  emissiveIntensity={3.2}
                  flatShading
                />
              </mesh>
            </group>
            <mesh
              position={[0, 0, -0.38]}
              rotation={[-Math.PI / 2, 0, 0]}
              geometry={SHURIKEN_TRAIL_GEO}
              frustumCulled={false}
            >
              <meshBasicMaterial
                ref={(el) => {
                  shurikenTrailMatRefs.current[idx] = el;
                }}
                color="#ec4899"
                transparent
                opacity={0.52}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>

          {/* Glowing 3D Arcane Magic Orb + Orbiting Rune Ring */}
          <group
            ref={(el) => {
              arcaneRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh geometry={ARCANE_CORE_GEO} frustumCulled={false}>
              <meshStandardMaterial
                ref={(el) => {
                  arcaneCoreMatRefs.current[idx] = el;
                }}
                color="#38bdf8"
                emissive="#38bdf8"
                emissiveIntensity={3.6}
                roughness={0.15}
              />
            </mesh>
            <mesh
              ref={(el) => {
                arcaneHaloRefs.current[idx] = el;
              }}
              geometry={ARCANE_HALO_GEO}
              frustumCulled={false}
            >
              <meshBasicMaterial
                ref={(el) => {
                  arcaneHaloMatRefs.current[idx] = el;
                }}
                color="#7dd3fc"
                transparent
                opacity={0.85}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <mesh
              position={[0, 0, -0.52]}
              rotation={[-Math.PI / 2, 0, 0]}
              geometry={ARCANE_TAIL_GEO}
              frustumCulled={false}
            >
              <meshBasicMaterial
                color="#bae6fd"
                transparent
                opacity={0.48}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Pre-cloned GLB Radiant Wave pool */}
      {waveClones.map((slot, idx) => (
        <group
          key={`wave-${idx}`}
          ref={(el) => {
            waveGroupRefs.current[idx] = el;
          }}
          visible={false}
        >
          <primitive object={slot.cloned} />
        </group>
      ))}

      {/* Pre-cloned GLB Starlight Arrow pool */}
      {starClones.map((slot, idx) => (
        <group
          key={`star-${idx}`}
          ref={(el) => {
            starGroupRefs.current[idx] = el;
          }}
          visible={false}
        >
          <primitive object={slot.cloned} />
        </group>
      ))}
    </group>
  );
});

useGLTF.preload(RADIANT_WAVE_GLB);
useGLTF.preload(STARLIGHT_ARROW_GLB);
