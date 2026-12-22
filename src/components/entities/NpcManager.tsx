import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SkeletonUtils } from 'three-stdlib';
import {
  NPC_ROLE_META,
  type NpcDefinition,
} from '../../../shared/npcTypes.mjs';
import { signedDistanceToRegion } from '../../../shared/worldRegions.mjs';
import { useNpcStore } from '../../store/useNpcStore';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { getLiveWorldRegions } from '../../data/worldRegionsStore';
import { generateWorldNpcInstances, type NpcWorldInstance } from '../../data/npcs';
import {
  getActiveBossArenas,
  getActiveWorldHalfSize,
  isInWorldWater,
  isPointBlockedBySolidObstacle,
} from '../../data/worldLayout';
function lerpYawAngle(cur: number, target: number, t: number): number {
  let diff = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * Math.max(0, Math.min(1, t));
}

interface NpcEntityProps {
  inst: NpcWorldInstance;
  npc: NpcDefinition;
}

function isBlockedForNpc(x: number, z: number, avoidWater: boolean, halfSize: number): boolean {
  const maxB = Math.max(20, halfSize - 10);
  if (Math.abs(x) > maxB || Math.abs(z) > maxB) return true;
  if (avoidWater && isInWorldWater(x, z)) return true;
  if (isPointBlockedBySolidObstacle(x, z, 0.75)) return true;
  const arenas = getActiveBossArenas();
  for (let i = 0; i < arenas.length; i++) {
    const a = arenas[i];
    if (Math.hypot(x - a.center[0], z - a.center[1]) < a.radius + 3.5) return true;
  }
  return false;
}

function NpcModelInstance({ inst, npc }: NpcEntityProps) {
  const modelUrl = npc.modelUrl || npc.defaultModelPath || '/models/npcs/npc_merchant.glb';
  const gltf = useGLTF(modelUrl);

  const clonedScene = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    return clone;
  }, [gltf.scene]);

  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const labelWrapRef = useRef<HTMLDivElement>(null);
  const barkRef = useRef<HTMLDivElement>(null);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction>>({});
  const activeClipRef = useRef<string>('');

  // Mutable zero-GC runtime state
  const rtRef = useRef({
    x: inst.spawnX,
    z: inst.spawnZ,
    yaw: inst.rotationY,
    targetX: inst.spawnX,
    targetZ: inst.spawnZ,
    hasTarget: false,
    pauseUntil: performance.now() + 1500 + Math.random() * 2500,
    barkNextAt: performance.now() + 4000 + Math.random() * 6000,
    barkHideAt: 0,
    barkIdx: 0,
    isMoving: false,
    lastVisible: true,
    lastNear: false,
  });

  // Setup AnimationMixer & bind clips
  useEffect(() => {
    const mixer = new THREE.AnimationMixer(clonedScene);
    mixerRef.current = mixer;
    const map: Record<string, THREE.AnimationAction> = {};
    const clips = gltf.animations || [];

    const findClip = (wanted: string, fallbacks: string[]) => {
      const w = wanted.toLowerCase();
      let c = clips.find((cl) => cl.name.toLowerCase() === w);
      if (c) return c;
      for (const fb of fallbacks) {
        c = clips.find((cl) => cl.name.toLowerCase().includes(fb));
        if (c) return c;
      }
      return clips[0] || null;
    };

    const bind = (stateKey: string, wanted: string, fallbacks: string[]) => {
      const clip = findClip(wanted, fallbacks);
      if (clip) {
        map[stateKey] = mixer.clipAction(clip);
      }
    };

    bind('IDLE', npc.animations.idle || 'idle', ['idle', 'stand']);
    bind('WALK', npc.animations.walk || 'walk', ['walk', 'move', 'run']);
    bind('TALK', npc.animations.talk || 'talk', ['talk', 'speak', 'idle']);
    bind('GREET', npc.animations.greet || 'greet', ['greet', 'wave', 'idle']);
    bind('TRADE', npc.animations.trade || 'trade', ['trade', 'talk', 'idle']);
    bind('WORK', npc.animations.work || 'work', ['work', 'idle']);

    actionsRef.current = map;
    const initKey = map.IDLE ? 'IDLE' : Object.keys(map)[0];
    if (initKey && map[initKey]) {
      map[initKey].reset().play();
      activeClipRef.current = initKey;
    }

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(clonedScene);
      mixerRef.current = null;
      actionsRef.current = {};
      activeClipRef.current = '';
    };
  }, [clonedScene, gltf.animations, npc.animations]);

  // Register & cleanup live position in gameRefs.npcPositions
  useEffect(() => {
    const entry = {
      x: inst.spawnX,
      z: inst.spawnZ,
      npcId: npc.id,
      role: npc.role,
      colorHex: npc.interaction.markerColorHex || NPC_ROLE_META[npc.role]?.colorHex || '#f59e0b',
      nameVi: npc.name.vi,
      nameEn: npc.name.en,
    };
    gameRefs.npcPositions.set(inst.instanceId, entry);
    return () => {
      gameRefs.npcPositions.delete(inst.instanceId);
    };
  }, [inst.instanceId, inst.spawnX, inst.spawnZ, npc.id, npc.role, npc.interaction.markerColorHex, npc.name.vi, npc.name.en]);

  const switchAnim = (key: string) => {
    if (activeClipRef.current === key) return;
    const next = actionsRef.current[key] || actionsRef.current.IDLE;
    if (!next) return;
    const prev = actionsRef.current[activeClipRef.current];
    if (prev && prev !== next) {
      prev.fadeOut(0.22);
    }
    next.reset().fadeIn(0.22).play();
    activeClipRef.current = key;
  };

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now();
    const rt = rtRef.current;
    const grp = groupRef.current;
    if (!grp) return;

    const store = useGameStore.getState();
    const npcStore = useNpcStore.getState();

    // Respect activeTime (DAY_ONLY / NIGHT_ONLY)
    const isNight = store.isNight;
    const activeByTime =
      inst.activeTime === 'ALWAYS' ||
      (inst.activeTime === 'DAY_ONLY' && !isNight) ||
      (inst.activeTime === 'NIGHT_ONLY' && isNight);

    const p = gameRefs.playerPosition;
    const dxP = p.x - rt.x;
    const dzP = p.z - rt.z;
    const distToPlayer = Math.hypot(dxP, dzP);

    const visibleNow = activeByTime && distToPlayer <= 95;
    if (rt.lastVisible !== visibleNow) {
      grp.visible = visibleNow;
      rt.lastVisible = visibleNow;
    }

    const isInteracting = npcStore.activeModal?.instanceId === inst.instanceId;
    const interactR = npc.interaction.interactRadius || 3.5;
    const isNear = activeByTime && distToPlayer <= interactR + 2.2;

    // Movement AI (ticks up to 140m so roaming NPCs move naturally even off-camera)
    if (activeByTime && distToPlayer <= 140) {
      if (isInteracting || isNear || inst.movementMode === 'STATIONARY') {
        rt.isMoving = false;
        rt.hasTarget = false;
        if (npc.interaction.facePlayer && (isNear || isInteracting)) {
          const desiredYaw = Math.atan2(dxP, dzP);
          rt.yaw = lerpYawAngle(rt.yaw, desiredYaw, Math.min(1, dt * 7));
        }
      } else if (now >= rt.pauseUntil) {
        const halfSize = getActiveWorldHalfSize();
        if (!rt.hasTarget) {
          // Pick a new valid destination based on movementMode
          const worldCfg = getLiveWorldRegions();
          const region = worldCfg.regions.find((r) => r.id === inst.regionId);
          for (let tries = 0; tries < 10; tries++) {
            let tx = rt.x;
            let tz = rt.z;
            if (inst.movementMode === 'ROAM_RADIUS') {
              const ang = Math.random() * Math.PI * 2;
              const rad = Math.random() * Math.max(2, inst.roamRadius);
              tx = inst.spawnX + Math.cos(ang) * rad;
              tz = inst.spawnZ + Math.sin(ang) * rad;
            } else if (inst.movementMode === 'ROAM_REGION' && region) {
              const ang = Math.random() * Math.PI * 2;
              const step = 8 + Math.random() * 26;
              tx = rt.x + Math.cos(ang) * step;
              tz = rt.z + Math.sin(ang) * step;
              if (signedDistanceToRegion(tx, tz, region) > -3) continue;
            } else if (inst.movementMode === 'ROAM_WORLD') {
              const ang = Math.random() * Math.PI * 2;
              const step = 14 + Math.random() * 44;
              tx = rt.x + Math.cos(ang) * step;
              tz = rt.z + Math.sin(ang) * step;
            }
            if (!isBlockedForNpc(tx, tz, inst.avoidWater, halfSize)) {
              rt.targetX = tx;
              rt.targetZ = tz;
              rt.hasTarget = true;
              break;
            }
          }
          if (!rt.hasTarget) {
            rt.pauseUntil = now + 2000;
          }
        }

        if (rt.hasTarget) {
          const dtx = rt.targetX - rt.x;
          const dtz = rt.targetZ - rt.z;
          const distT = Math.hypot(dtx, dtz);
          if (distT < 0.45) {
            rt.hasTarget = false;
            rt.isMoving = false;
            const pauseSec =
              inst.pauseMinSec + Math.random() * Math.max(0.5, inst.pauseMaxSec - inst.pauseMinSec);
            rt.pauseUntil = now + pauseSec * 1000;
          } else {
            const stepDist = Math.min(distT, (inst.moveSpeed || 2.0) * dt);
            const nx = rt.x + (dtx / distT) * stepDist;
            const nz = rt.z + (dtz / distT) * stepDist;
            if (isBlockedForNpc(nx, nz, inst.avoidWater, halfSize)) {
              rt.hasTarget = false;
              rt.isMoving = false;
              rt.pauseUntil = now + 1200;
            } else {
              rt.x = nx;
              rt.z = nz;
              rt.isMoving = true;
              const moveYaw = Math.atan2(dtx, dtz);
              rt.yaw = lerpYawAngle(rt.yaw, moveYaw, Math.min(1, dt * 6));
            }
          }
        }
      } else {
        rt.isMoving = false;
      }

      // Sync real-time coords to gameRefs.npcPositions (zero allocation mutation)
      const refEntry = gameRefs.npcPositions.get(inst.instanceId);
      if (refEntry) {
        refEntry.x = rt.x;
        refEntry.z = rt.z;
      }
    }

    if (!visibleNow) return;

    grp.position.set(rt.x, npc.transform.offsetY || 0, rt.z);
    grp.rotation.y = rt.yaw;

    // Animation state machine
    if (isInteracting) {
      switchAnim('TALK');
    } else if (rt.isMoving) {
      switchAnim('WALK');
    } else if (isNear) {
      switchAnim('GREET');
    } else {
      switchAnim('IDLE');
    }

    if (mixerRef.current) {
      mixerRef.current.update(dt);
    } else {
      // Lightweight procedural breathing fallback
      grp.position.y = (npc.transform.offsetY || 0) + Math.sin(now * 0.0028) * 0.02;
    }

    // Ground interaction ring pulse
    if (ringRef.current) {
      const showRing = distToPlayer <= interactR + 3.0;
      ringRef.current.visible = showRing;
      if (showRing) {
        const pulse = 1.0 + Math.sin(now * 0.0045) * 0.08;
        ringRef.current.scale.set(pulse, pulse, 1);
      }
    }

    // Overhead nameplate & ambient bark (DOM-ref updates only)
    if (labelWrapRef.current) {
      labelWrapRef.current.style.display = distToPlayer <= 26 ? 'flex' : 'none';
    }
    if (barkRef.current) {
      const barks = npc.interaction.ambientBarks;
      if (barks.length > 0 && distToPlayer <= 13 && !isInteracting) {
        if (now >= rt.barkNextAt) {
          const line = barks[rt.barkIdx % barks.length];
          rt.barkIdx += 1;
          barkRef.current.textContent = store.language === 'en' ? line.en : line.vi;
          barkRef.current.style.opacity = '1';
          rt.barkHideAt = now + 4200;
          rt.barkNextAt = now + 11000 + Math.random() * 6000;
        } else if (rt.barkHideAt > 0 && now >= rt.barkHideAt) {
          barkRef.current.style.opacity = '0';
          rt.barkHideAt = 0;
        }
      } else if (barkRef.current.style.opacity !== '0') {
        barkRef.current.style.opacity = '0';
      }
    }
  });

  const roleMeta = NPC_ROLE_META[npc.role] || NPC_ROLE_META.CUSTOM;
  const accent = npc.interaction.markerColorHex || roleMeta.colorHex;
  const language = useGameStore((s) => s.language);

  return (
    <group ref={groupRef} position={[inst.spawnX, npc.transform.offsetY || 0, inst.spawnZ]}>
      <primitive object={clonedScene} scale={inst.scale} />

      {/* Ground Interaction Ring */}
      <mesh
        ref={ringRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.06, 0]}
        visible={false}
      >
        <ringGeometry args={[0.85, 1.08, 28]} />
        <meshBasicMaterial color={accent} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>

      {/* Overhead Diegetic Nameplate & Ambient Speech Bubble */}
      <Html position={[0, 2.25 * inst.scale, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
        <div
          ref={labelWrapRef}
          className="pointer-events-none select-none flex flex-col items-center gap-1"
          style={{ display: 'flex' }}
        >
          <div
            ref={barkRef}
            className="max-w-[210px] px-2.5 py-1 rounded-xl bg-stone-950/90 border border-amber-400/45 text-[10px] text-amber-100 text-center shadow-lg transition-opacity duration-300"
            style={{ opacity: 0 }}
          />
          <div
            className="px-2 py-0.5 rounded-full bg-stone-950/88 border text-[11px] font-bold text-stone-100 whitespace-nowrap shadow-md flex items-center gap-1"
            style={{ borderColor: `${accent}aa` }}
          >
            <span>{roleMeta.badge}</span>
            <span>{language === 'en' ? npc.name.en : npc.name.vi}</span>
          </div>
          <div
            className="text-[9px] font-semibold tracking-wide px-1.5 py-0.2 rounded bg-stone-950/75 whitespace-nowrap"
            style={{ color: accent }}
          >
            {language === 'en' ? npc.title.en : npc.title.vi}
          </div>
        </div>
      </Html>
    </group>
  );
}

export function NpcManager() {
  const mode = useGameStore((s) => s.mode);
  const worldVersion = useGameStore((s) => s.worldVersion);
  const npcs = useNpcStore((s) => s.npcs);
  const npcById = useNpcStore((s) => s.byId);
  const npcVersion = useNpcStore((s) => s.version);

  const instances = useMemo(() => {
    if (mode === 'PVP' || npcs.length === 0) return [];
    const worldCfg = getLiveWorldRegions();
    const halfSize = getActiveWorldHalfSize();
    return generateWorldNpcInstances(worldCfg, npcById, 202604 + worldVersion, halfSize);
  }, [mode, npcs.length, npcById, npcVersion, worldVersion]);

  // Proximity check (throttled ~10Hz inside useFrame, zero allocations)
  const lastCheckRef = useRef(0);
  useFrame(() => {
    const now = performance.now();
    if (now - lastCheckRef.current < 100) return;
    lastCheckRef.current = now;

    if (mode === 'PVP' || instances.length === 0) {
      if (useNpcStore.getState().nearbyNpc) useNpcStore.getState().setNearbyNpc(null);
      return;
    }

    const p = gameRefs.playerPosition;
    let bestDist = Infinity;
    let bestInst: NpcWorldInstance | null = null;
    let bestNpc: NpcDefinition | null = null;

    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const npc = npcById[inst.npcId];
      if (!npc || !npc.isEnabled) continue;
      const livePos = gameRefs.npcPositions.get(inst.instanceId);
      const nx = livePos ? livePos.x : inst.spawnX;
      const nz = livePos ? livePos.z : inst.spawnZ;
      const d = Math.hypot(p.x - nx, p.z - nz);
      const radius = npc.interaction.interactRadius || 3.5;
      if (d <= radius && d < bestDist) {
        bestDist = d;
        bestInst = inst;
        bestNpc = npc;
      }
    }

    if (bestInst && bestNpc) {
      useNpcStore.getState().setNearbyNpc({
        instanceId: bestInst.instanceId,
        npcId: bestNpc.id,
        name: bestNpc.name,
        role: bestNpc.role,
        colorHex: bestNpc.interaction.markerColorHex || NPC_ROLE_META[bestNpc.role]?.colorHex || '#f59e0b',
      });
    } else if (useNpcStore.getState().nearbyNpc) {
      useNpcStore.getState().setNearbyNpc(null);
    }
  });

  if (mode === 'PVP' || instances.length === 0) return null;

  return (
    <group name="Lumina_NPC_Manager">
      {instances.map((inst) => {
        const npc = npcById[inst.npcId];
        if (!npc) return null;
        return (
          <Suspense key={inst.instanceId} fallback={null}>
            <NpcModelInstance inst={inst} npc={npc} />
          </Suspense>
        );
      })}
    </group>
  );
}
