import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { ProjectileEntity } from '../../types/game';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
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
// Reusable scratch array to avoid per-projectile per-frame heap allocations inside useFrame
const _activeArenaCentersScratch: [number, number][] = [];

const ProjectileGlbMesh = memo(function ProjectileGlbMesh({ path }: { path: string }) {
  const { scene } = useGLTF(path);
  const { cloned, ownedMats, haloObj } = useMemo(() => {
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
            copy.flatShading = true;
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
  }, [scene]);

  useFrame((_, rawDelta) => {
    if (haloObj) {
      haloObj.rotation.z += Math.min(rawDelta, 0.1) * 9.5;
    }
  });

  useEffect(() => {
    return () => {
      for (let i = 0; i < ownedMats.length; i++) ownedMats[i].dispose();
    };
  }, [ownedMats]);

  return <primitive object={cloned} />;
});

const SingleProjectile = memo(function SingleProjectile({
  proj,
}: {
  proj: ProjectileEntity & { cosmeticOnly?: boolean };
}) {
  const groupRef = useRef<THREE.Group>(null);
  const posRef = useRef(new THREE.Vector3(...proj.position));
  const removedRef = useRef(false);
  const hitIdsRef = useRef<Set<string>>(new Set());

  const yaw = Math.atan2(proj.velocity[0], proj.velocity[2]);

  useFrame((_, rawDelta) => {
    if (removedRef.current) return;
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const now = performance.now();

    if (now - proj.createdAt >= proj.maxLifeMs) {
      removedRef.current = true;
      store.removeProjectile(proj.id);
      return;
    }

    if (
      store.mode === 'SOLO' &&
      (store.gameOver ||
        store.inventoryOpen ||
        store.pauseOpen ||
        store.pendingPerkChoices.length > 0)
    ) {
      return;
    }
    if (now < gameRefs.hitStopUntil) return;

    const dt = Math.min(rawDelta, 0.1);
    const pos = posRef.current;

    // Parabolic Boss Mire Spit mud glob
    if (proj.kind === 'MUD_GLOB' && proj.arcStart && proj.arcTarget) {
      const durMs = Math.max(120, proj.arcDurationMs ?? 620);
      const k = Math.min(1, (now - proj.createdAt) / durMs);
      const height = proj.arcHeight ?? 3.4;

      const x = THREE.MathUtils.lerp(proj.arcStart[0], proj.arcTarget[0], k);
      const z = THREE.MathUtils.lerp(proj.arcStart[2], proj.arcTarget[2], k);
      const y =
        THREE.MathUtils.lerp(proj.arcStart[1], proj.arcTarget[1], k) +
        Math.sin(k * Math.PI) * height;
      pos.set(x, y, z);

      if (groupRef.current) {
        groupRef.current.position.copy(pos);
        groupRef.current.rotation.x += dt * 7.2;
        groupRef.current.rotation.z += dt * 4.8;
      }

      if (k >= 1) {
        removedRef.current = true;
        const tx = proj.arcTarget[0];
        const tz = proj.arcTarget[2];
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

        store.removeProjectile(proj.id);
      }
      return;
    }

    const prevX = pos.x;
    const prevZ = pos.z;
    const nextX = prevX + proj.velocity[0] * dt;
    const nextY = pos.y + proj.velocity[1] * dt;
    const nextZ = prevZ + proj.velocity[2] * dt;

    _activeArenaCentersScratch.length = 0;
    for (let i = 0; i < store.bosses.length; i++) {
      const b = store.bosses[i];
      if (b.active && !b.defeated) _activeArenaCentersScratch.push(b.arenaCenter);
    }

    // Rule: Radiant Wave passes through solid obstacles; normal projectiles stop at solid obstacles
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
        removedRef.current = true;
        store.addRingVfx({
          position: [blocked.hitX, Math.max(0.25, pos.y * 0.45), blocked.hitZ],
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
        store.removeProjectile(proj.id);
        return;
      }
    }

    pos.set(nextX, nextY, nextZ);

    if (groupRef.current) {
      groupRef.current.position.copy(pos);
      if (proj.kind === 'BOULDER') {
        groupRef.current.rotation.x += dt * 6.5;
        groupRef.current.rotation.z += dt * 4.2;
      }
    }

    const halfSize = getActiveWorldHalfSize();
    if (Math.abs(pos.x) > halfSize || Math.abs(pos.z) > halfSize) {
      removedRef.current = true;
      store.removeProjectile(proj.id);
      return;
    }

    const getLockedDomain = (x: number, z: number): string | null => {
      const a = getBossArenaAtPoint(x, z);
      if (!a) return null;
      const b = store.bosses.find((entry) => entry.id === a.arenaId);
      return b && b.active && !b.defeated ? a.arenaId : null;
    };
    const projDomain = getLockedDomain(pos.x, pos.z);
    if (proj.owner === 'PLAYER') {
      const dmgWeapon =
        proj.kind === 'RADIANT_WAVE' ? store.player.equippedMelee : store.player.equippedBow;
      const dmgMult = proj.damageMultiplier ?? 1.0;

      // Check against Explosive Blight Pods!
      if (!proj.cosmeticOnly) {
        for (const pod of store.explosivePods) {
          if (pod.exploded || pod.detonatingAt !== null) continue;
          if (Math.hypot(pos.x - pod.x, pos.z - pod.z) <= proj.radius + 0.65) {
            store.triggerExplosivePod(pod.id);
            if (!proj.pierceTargets) {
              removedRef.current = true;
              store.removeProjectile(proj.id);
              return;
            }
          }
        }
      }

      // Check against living mobs (squared-distance early-out before domain check)
      const hitEnemyR = proj.radius + 0.72;
      const hitEnemyRSq = hitEnemyR * hitEnemyR;
      for (let i = 0; i < store.enemies.length; i++) {
        const enemy = store.enemies[i];
        if (enemy.state === 'DEAD') continue;
        if (hitIdsRef.current.has(enemy.id)) continue;
        const ePos = gameRefs.enemyPositions.get(enemy.id);
        if (!ePos) continue;
        const dx = pos.x - ePos.x;
        const dz = pos.z - ePos.z;
        if (dx * dx + dz * dz > hitEnemyRSq) continue;
        if (getLockedDomain(ePos.x, ePos.z) !== projDomain) continue;
        hitIdsRef.current.add(enemy.id);
        if (!proj.cosmeticOnly) {
          const vLen = Math.hypot(proj.velocity[0], proj.velocity[2]) || 1;
          store.damageEnemy(enemy.id, dmgWeapon, dmgMult, [
            proj.velocity[0] / vLen,
            proj.velocity[2] / vLen,
          ]);
        }
        if (!proj.pierceTargets) {
          removedRef.current = true;
          store.removeProjectile(proj.id);
          return;
        }
      }

      // PvP: Check against living rival players (latency-compensated against both currentPos & targetPos)
      if (store.mode === 'PVP' && !proj.cosmeticOnly) {
        for (const rp of gameRefs.remotePlayers.values()) {
          if (!rp.alive || rp.playerState === 'DEAD') continue;
          if (hitIdsRef.current.has(rp.id)) continue;
          if (getLockedDomain(rp.targetPos.x, rp.targetPos.z) !== projDomain) {
            continue;
          }
          const dCur = Math.hypot(pos.x - rp.currentPos.x, pos.z - rp.currentPos.z);
          const dTgt = Math.hypot(pos.x - rp.targetPos.x, pos.z - rp.targetPos.z);
          if (Math.min(dCur, dTgt) <= proj.radius + 0.78) {
            hitIdsRef.current.add(rp.id);
            const vLen = Math.hypot(proj.velocity[0], proj.velocity[2]) || 1;
            store.damageRemotePlayer(rp.id, dmgWeapon, dmgMult, [
              proj.velocity[0] / vLen,
              proj.velocity[2] / vLen,
            ]);
            if (!proj.pierceTargets) {
              removedRef.current = true;
              store.removeProjectile(proj.id);
              return;
            }
          }
        }
      }

      // Check against all active undefeated Bosses in their matching arena
      for (const b of store.bosses) {
        if (!b.active || b.defeated) continue;
        if (projDomain !== b.id || hitIdsRef.current.has(b.id)) continue;
        const bp = gameRefs.bossPositions.get(b.id);
        const bx = bp ? bp.x : b.position[0];
        const bz = bp ? bp.z : b.position[2];
        const d = Math.hypot(pos.x - bx, pos.z - bz);
        if (d <= proj.radius + 1.65) {
          hitIdsRef.current.add(b.id);
          if (!proj.cosmeticOnly) {
            const vLen = Math.hypot(proj.velocity[0], proj.velocity[2]) || 1;
            store.damageBoss(
              dmgWeapon,
              dmgMult,
              [proj.velocity[0] / vLen, proj.velocity[2] / vLen],
              b.id
            );
          }
          if (!proj.pierceTargets) {
            removedRef.current = true;
            store.removeProjectile(proj.id);
            return;
          }
        }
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
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (arenaMatches && d <= proj.radius + 0.55) {
        removedRef.current = true;
        const projSource =
          proj.kind === 'BOULDER'
            ? 'Boss (Ném Đá Tảng)'
            : proj.kind === 'BLIGHT_ORB'
            ? 'Boss (Cầu Blight)'
            : proj.kind === 'WISP_BOLT'
            ? 'Forest Wisp'
            : 'Quái vật';
        store.damagePlayer(proj.damage, undefined, projSource);
        store.removeProjectile(proj.id);
        return;
      }
    }
  });

  return (
    <group ref={groupRef} position={proj.position} rotation={[0, yaw, 0]}>
      {proj.kind === 'ARROW' && (
        <group>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.04, 1.05, 5]} />
            <meshStandardMaterial color="#d4a373" flatShading />
          </mesh>
          <mesh position={[0, 0, 0.56]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.1, 0.28, 4]} />
            <meshStandardMaterial
              color={proj.color}
              emissive={proj.color}
              emissiveIntensity={1.6}
              flatShading
            />
          </mesh>
          <mesh position={[0, 0, -0.46]}>
            <boxGeometry args={[0.2, 0.05, 0.22]} />
            <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={1.2} />
          </mesh>
        </group>
      )}

      {proj.kind === 'RADIANT_WAVE' && <ProjectileGlbMesh path={RADIANT_WAVE_GLB} />}

      {proj.kind === 'STARLIGHT_ARROW' && <ProjectileGlbMesh path={STARLIGHT_ARROW_GLB} />}

      {proj.kind === 'WISP_BOLT' && (
        <mesh>
          <octahedronGeometry args={[0.3, 0]} />
          <meshStandardMaterial
            color="#00d2d3"
            emissive="#00f5d4"
            emissiveIntensity={2.8}
            flatShading
          />
        </mesh>
      )}

      {proj.kind === 'BOULDER' && (
        <mesh castShadow>
          <dodecahedronGeometry args={[0.62, 0]} />
          <meshStandardMaterial color="#7f7265" flatShading roughness={0.95} />
        </mesh>
      )}

      {proj.kind === 'BLIGHT_ORB' && (
        <mesh>
          <icosahedronGeometry args={[0.36, 0]} />
          <meshStandardMaterial
            color="#ff2e63"
            emissive="#ef4444"
            emissiveIntensity={3.0}
            flatShading
          />
        </mesh>
      )}

      {proj.kind === 'MUD_GLOB' && (
        <group>
          <mesh castShadow>
            <dodecahedronGeometry args={[0.42, 0]} />
            <meshStandardMaterial
              color="#3A243B"
              emissive="#6b21a8"
              emissiveIntensity={0.85}
              roughness={0.25}
              flatShading
            />
          </mesh>
          <mesh position={[-0.22, 0.14, -0.26]}>
            <icosahedronGeometry args={[0.16, 0]} />
            <meshStandardMaterial
              color="#581c87"
              emissive="#7e22ce"
              emissiveIntensity={0.65}
              roughness={0.28}
              flatShading
            />
          </mesh>
          <mesh position={[0.2, -0.1, -0.32]}>
            <icosahedronGeometry args={[0.12, 0]} />
            <meshStandardMaterial color="#4A3525" roughness={0.5} flatShading />
          </mesh>
        </group>
      )}
    </group>
  );
});

export function ProjectileManager() {
  const projectiles = useGameStore((s) => s.projectiles);
  return (
    <group>
      {projectiles.map((p) => (
        <SingleProjectile key={p.id} proj={p} />
      ))}
    </group>
  );
}

useGLTF.preload(RADIANT_WAVE_GLB);
useGLTF.preload(STARLIGHT_ARROW_GLB);
