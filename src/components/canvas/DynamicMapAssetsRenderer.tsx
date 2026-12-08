import { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { BallCollider, CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { clone as cloneSkinnedScene } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MapAssetDefinition } from '../../../shared/mapAssetTypes.mjs';
import {
  DynamicMapAssetInstance,
  generateDynamicMapAssetsForWorld,
  getActiveDynamicMapAssets,
  setActiveDynamicMapAssets,
} from '../../data/dynamicMapAssets';
import { getActiveWorldHalfSize } from '../../data/worldLayout';
import {
  getLiveWorldRegions,
  getLiveWorldRegionsVersion,
  sampleLiveBiomeAt,
  subscribeWorldRegions,
} from '../../data/worldRegionsStore';
import { useMapAssetStore } from '../../store/useMapAssetStore';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { getStreamConfig, isWithinStreamRadius } from '../../utils/mapStreamer';
import { detectTouchDevice } from '../../utils/mobile';
import { soundEngine } from '../../utils/audio';

const IS_MOBILE_TOUCH = detectTouchDevice();
const INTERACTIVE_OR_LIT_BEHAVIORS = new Set([
  'SHOP_FORGE',
  'SPEED_BOOST',
  'HEAL_REST',
  'BOUNCE_PAD',
  'RESOURCE_NODE',
  'PORTAL_WAYPOINT',
  'EXPLOSIVE_BARREL',
  'LIGHT_BEACON',
]);

class AssetModelErrorBoundary extends Component<
  { fallback?: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback?: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback ?? null;
    return this.props.children;
  }
}

interface ExtractedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
  ownedMats: THREE.Material[];
}

function extractMeshPartsForInstancing(source: THREE.Object3D): ExtractedPart[] {
  const parts: ExtractedPart[] = [];
  source.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(source.matrixWorld).invert();

  source.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const localMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
    const ownedMats: THREE.Material[] = [];
    const cloneMat = (m: THREE.Material) => {
      const c = m.clone();
      if (c instanceof THREE.MeshStandardMaterial) {
        c.flatShading = false;
      }
      ownedMats.push(c);
      return c;
    };
    const mat = Array.isArray(mesh.material)
      ? mesh.material.map(cloneMat)
      : cloneMat(mesh.material);
    parts.push({
      geometry: mesh.geometry,
      material: mat,
      localMatrix,
      ownedMats,
    });
  });

  return parts;
}

/**
 * High-performance InstancedMesh renderer for static & shader-sway dynamic map assets.
 */
function InstancedDynamicAssetGroup({
  asset,
  instances,
}: {
  asset: MapAssetDefinition;
  instances: DynamicMapAssetInstance[];
}) {
  const gltf = useGLTF(asset.modelUrl || asset.defaultModelPath);
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  const parts = useMemo(() => extractMeshPartsForInstancing(gltf.scene), [gltf.scene]);

  useEffect(() => {
    return () => {
      for (const p of parts) {
        for (const m of p.ownedMats) m.dispose();
      }
    };
  }, [parts]);

  useEffect(() => {
    if (instances.length === 0 || parts.length === 0) return;
    const dummy = new THREE.Object3D();
    const composed = new THREE.Matrix4();
    const white = new THREE.Color('#ffffff');
    const tmpColor = new THREE.Color();
    const tintable = Boolean(asset.transform.foliageTintable);

    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const imesh = meshRefs.current[pIdx];
      if (!imesh) continue;
      const localMat = parts[pIdx].localMatrix;

      for (let i = 0; i < instances.length; i++) {
        const inst = instances[i];
        dummy.position.set(inst.x, inst.y, inst.z);
        dummy.rotation.set(0, inst.rotationY, 0);
        dummy.scale.set(inst.scale, inst.scale, inst.scale);
        dummy.updateMatrix();
        composed.multiplyMatrices(dummy.matrix, localMat);
        imesh.setMatrixAt(i, composed);

        if (tintable) {
          const b = sampleLiveBiomeAt(inst.x, inst.z);
          tmpColor.set(b.primaryRegion.theme.foliageTint || '#ffffff');
          tmpColor.lerp(white, 0.42);
          imesh.setColorAt(i, tmpColor);
        }
      }
      imesh.count = instances.length;
      imesh.instanceMatrix.needsUpdate = true;
      if (tintable && imesh.instanceColor) {
        imesh.instanceColor.needsUpdate = true;
      }
      imesh.computeBoundingSphere();
    }
  }, [parts, instances, asset.transform.foliageTintable]);

  if (instances.length === 0 || parts.length === 0) return null;

  return (
    <group>
      {parts.map((part, idx) => (
        <instancedMesh
          key={`${asset.id}-p${idx}-${instances.length}`}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[part.geometry, part.material, instances.length]}
          castShadow={asset.transform.castShadow}
          receiveShadow={asset.transform.receiveShadow}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}

/**
 * Single animated/interactive dynamic asset instance using SkeletonUtils.clone + THREE.AnimationMixer.
 * Safely falls back to subtle procedural animation when no clip is embedded.
 */
function AnimatedDynamicAssetItem({
  asset,
  instance,
  sourceScene,
  clips,
}: {
  asset: MapAssetDefinition;
  instance: DynamicMapAssetInstance;
  sourceScene: THREE.Object3D;
  clips: THREE.AnimationClip[];
}) {
  const language = useGameStore((s) => s.language);
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isDepleted, setIsDepleted] = useState(false);
  const lastTriggerPlayedRef = useRef(0);

  const cloned = useMemo(() => {
    const c = cloneSkinnedScene(sourceScene);
    c.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = asset.transform.castShadow;
        m.receiveShadow = asset.transform.receiveShadow;
      }
    });
    return c;
  }, [sourceScene, asset.transform.castShadow, asset.transform.receiveShadow]);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const idleActionRef = useRef<THREE.AnimationAction | null>(null);
  const triggerActionRef = useRef<THREE.AnimationAction | null>(null);

  useEffect(() => {
    if (!clips || clips.length === 0) {
      mixerRef.current = null;
      idleActionRef.current = null;
      triggerActionRef.current = null;
      return;
    }
    const mixer = new THREE.AnimationMixer(cloned);
    mixerRef.current = mixer;

    const findClip = (wanted: string, fallbacks: string[]): THREE.AnimationClip | null => {
      if (wanted) {
        const exact = clips.find((c) => c.name === wanted);
        if (exact) return exact;
      }
      for (const fb of fallbacks) {
        const hit = clips.find((c) => c.name.toLowerCase() === fb);
        if (hit) return hit;
      }
      return null;
    };

    const idleClip = findClip(asset.animation.idleClip, ['idle', 'loop']);
    const trigClip = findClip(
      asset.animation.triggerClip || asset.animation.interactClip,
      ['trigger_activate', 'interact', 'harvest_shake']
    );

    if (idleClip && (asset.animation.mode === 'GLB_CLIP_LOOP' || asset.animation.loopIdle)) {
      const act = mixer.clipAction(idleClip);
      act.timeScale = asset.animation.animSpeed || 1.0;
      act.setLoop(THREE.LoopRepeat, Infinity);
      act.play();
      idleActionRef.current = act;
    }
    if (trigClip) {
      const act = mixer.clipAction(trigClip);
      act.timeScale = asset.animation.animSpeed || 1.0;
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = false;
      triggerActionRef.current = act;
    }

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      mixerRef.current = null;
    };
  }, [
    cloned,
    clips,
    asset.animation.idleClip,
    asset.animation.triggerClip,
    asset.animation.interactClip,
    asset.animation.animSpeed,
    asset.animation.mode,
    asset.animation.loopIdle,
  ]);

  const hasInteractPrompt =
    asset.behaviorType === 'SHOP_FORGE' ||
    asset.behaviorType === 'RESOURCE_NODE' ||
    asset.behaviorType === 'PORTAL_WAYPOINT' ||
    asset.behaviorType === 'EXPLOSIVE_BARREL';

  const hasLight =
    asset.behaviorType === 'LIGHT_BEACON' ||
    asset.behaviorType === 'HEAL_REST' ||
    asset.behaviorType === 'SHOP_FORGE';

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = useGameStore.getState();
    const cullR = getStreamConfig(store.graphicsQuality, IS_MOBILE_TOUCH).entityCullRadius;
    const inRange = isWithinStreamRadius(instance.x, instance.z, cullR);

    if (groupRef.current) {
      groupRef.current.visible = inRange;
    }
    if (!inRange) {
      if (lightRef.current) lightRef.current.visible = false;
      if (showPrompt) setShowPrompt(false);
      return;
    }

    const now = performance.now();
    const cooldownUntil = gameRefs.dynamicAssetCooldownUntil.get(instance.instanceId) ?? 0;
    const depletedNow =
      (asset.behaviorType === 'RESOURCE_NODE' || asset.behaviorType === 'EXPLOSIVE_BARREL') &&
      now < cooldownUntil;
    if (depletedNow !== isDepleted) {
      setIsDepleted(depletedNow);
    }

    // Play triggered animation clip if fired
    const lastTrig = gameRefs.dynamicAssetTriggerAt.get(instance.instanceId) ?? 0;
    if (lastTrig > lastTriggerPlayedRef.current) {
      lastTriggerPlayedRef.current = lastTrig;
      if (triggerActionRef.current) {
        triggerActionRef.current.reset().play();
      }
    }

    if (mixerRef.current) {
      mixerRef.current.update(dt);
    } else if (groupRef.current && asset.animation.mode === 'GLB_CLIP_LOOP') {
      // Safe lightweight procedural fallback when no embedded AnimationClip exists
      groupRef.current.position.y =
        instance.y + Math.sin(state.clock.elapsedTime * 2.2 + instance.x) * 0.06;
    }

    // Proximity prompt check
    if (hasInteractPrompt) {
      const p = gameRefs.playerPosition;
      const interactR = Number(asset.behaviorConfig?.interactRadius ?? 3.0);
      const dx = p.x - instance.x;
      const dz = p.z - instance.z;
      const near =
        !depletedNow && store.playerState !== 'DOWNED' && dx * dx + dz * dz <= interactR * interactR;
      if (near !== showPrompt) setShowPrompt(near);
    }

    // Adaptive point light culling
    if (lightRef.current && hasLight) {
      const obs = gameRefs.playerVisualPosition;
      const dx = instance.x - obs.x;
      const dz = instance.z - obs.z;
      const lightNear = dx * dx + dz * dz <= 32 * 32;
      lightRef.current.visible = lightNear && !depletedNow;
      if (lightNear && !depletedNow) {
        const nf = gameRefs.nightFactor;
        const baseInt = Number(asset.behaviorConfig?.lightIntensity ?? 2.0);
        const flicker = 0.88 + Math.sin(state.clock.elapsedTime * 5.2 + instance.x) * 0.12;
        lightRef.current.intensity = baseInt * (0.45 + nf * 0.95) * flicker;
      }
    }
  });

  const promptRaw = asset.behaviorConfig?.promptLabel as { vi?: string; en?: string } | undefined;
  const promptText =
    language === 'vi'
      ? promptRaw?.vi || asset.name.vi
      : promptRaw?.en || asset.name.en;
  const lightColor = String(asset.behaviorConfig?.lightColor || '#ffaa44');
  const lightDistance = Number(asset.behaviorConfig?.lightDistance ?? 14);

  return (
    <group
      ref={groupRef}
      position={[instance.x, instance.y, instance.z]}
      rotation={[0, instance.rotationY, 0]}
      scale={isDepleted ? instance.scale * 0.35 : instance.scale}
    >
      <primitive object={cloned} />
      {hasLight && (
        <pointLight
          ref={lightRef}
          position={[0, 1.8, 0]}
          color={lightColor}
          intensity={1.6}
          distance={lightDistance}
          decay={2}
        />
      )}
      {showPrompt && (
        <Html position={[0, 2.35, 0]} center distanceFactor={14} zIndexRange={[20, 0]}>
          <div className="pointer-events-none select-none whitespace-nowrap rounded-lg border border-amber-300/70 bg-stone-950/90 px-2.5 py-1 text-[11px] font-bold text-amber-200 shadow-lg">
            <span className="mr-1.5 inline-block rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
              E
            </span>
            {promptText}
          </div>
        </Html>
      )}
    </group>
  );
}

function AnimatedDynamicAssetGroup({
  asset,
  instances,
}: {
  asset: MapAssetDefinition;
  instances: DynamicMapAssetInstance[];
}) {
  const gltf = useGLTF(asset.modelUrl || asset.defaultModelPath);
  return (
    <group>
      {instances.map((inst) => (
        <AnimatedDynamicAssetItem
          key={inst.instanceId}
          asset={asset}
          instance={inst}
          sourceScene={gltf.scene}
          clips={gltf.animations ?? []}
        />
      ))}
    </group>
  );
}

/**
 * Primitive Rapier colliders for solid dynamic map assets (never trimesh!).
 */
function DynamicSolidColliders({
  instances,
  assetsById,
}: {
  instances: DynamicMapAssetInstance[];
  assetsById: Record<string, MapAssetDefinition>;
}) {
  const solidInstances = useMemo(
    () => instances.filter((i) => i.isSolid),
    [instances]
  );

  if (solidInstances.length === 0) return null;

  return (
    <group>
      {solidInstances.map((inst) => {
        const asset = assetsById[inst.assetId];
        if (!asset) return null;
        const c = asset.collider;
        const s = inst.scale;
        if (c.type === 'SOLID_CYLINDER') {
          const halfH = Math.max(0.3, (c.height * s) / 2);
          const rad = Math.max(0.2, c.radius * s);
          return (
            <RigidBody key={inst.instanceId} type="fixed" colliders={false} position={[inst.x, halfH, inst.z]}>
              <CylinderCollider args={[halfH, rad]} />
            </RigidBody>
          );
        }
        if (c.type === 'SOLID_BOX') {
          const hw = Math.max(0.25, c.halfWidth * s);
          const hh = Math.max(0.3, (c.height * s) / 2);
          const hd = Math.max(0.25, c.halfDepth * s);
          return (
            <RigidBody
              key={inst.instanceId}
              type="fixed"
              colliders={false}
              position={[inst.x, hh, inst.z]}
              rotation={[0, inst.rotationY, 0]}
            >
              <CuboidCollider args={[hw, hh, hd]} />
            </RigidBody>
          );
        }
        if (c.type === 'SOLID_SPHERE') {
          const rad = Math.max(0.25, c.radius * s);
          return (
            <RigidBody key={inst.instanceId} type="fixed" colliders={false} position={[inst.x, rad * 0.65, inst.z]}>
              <BallCollider args={[rad]} />
            </RigidBody>
          );
        }
        return null;
      })}
    </group>
  );
}

/**
 * Unified Data-Driven EffectTrigger Loop for all 12 Map Asset Behavior Types.
 * Zero allocations inside useFrame!
 */
function DynamicAssetEffectController() {
  const lastHealTickRef = useRef(0);
  const lastHazardTickRef = useRef(0);
  const lastSlowDotTickRef = useRef(0);
  const interactPressedRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyE' && !e.repeat) {
        interactPressedRef.current = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useFrame(() => {
    const store = useGameStore.getState();
    const consumeE = interactPressedRef.current;
    interactPressedRef.current = false;

    if (
      !store.started ||
      store.pauseOpen ||
      store.gameOver ||
      store.isSpectating ||
      store.playerState === 'DOWNED'
    ) {
      return;
    }

    const instances = getActiveDynamicMapAssets();
    if (instances.length === 0) return;

    const byId = useMapAssetStore.getState().byId;
    const p = gameRefs.playerPosition;
    const now = performance.now();

    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const def = byId[inst.assetId];
      if (!def) continue;

      const dx = p.x - inst.x;
      const dz = p.z - inst.z;
      const distSq = dx * dx + dz * dz;

      switch (inst.behaviorType) {
        case 'HEAL_REST': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 3.4) * inst.scale;
          if (distSq <= r * r && now - lastHealTickRef.current >= 1000) {
            lastHealTickRef.current = now;
            const healAmt = Number(def.behaviorConfig?.healPerSec ?? 8);
            store.healPlayerAmount(healAmt, [p.x, p.y + 1.8, p.z]);
          }
          break;
        }

        case 'DAMAGE_HAZARD': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 1.8) * inst.scale;
          const intervalMs = Math.max(250, Number(def.behaviorConfig?.tickIntervalSec ?? 1.0) * 1000);
          if (distSq <= r * r && now - lastHazardTickRef.current >= intervalMs) {
            lastHazardTickRef.current = now;
            const dmg = Number(def.behaviorConfig?.damagePerTick ?? 6);
            store.applyBossMudDotDamage(dmg, 'BURN');
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
          }
          break;
        }

        case 'SLOW_ZONE': {
          const dot = Number(def.behaviorConfig?.dotDamagePerSec ?? 0);
          if (dot > 0) {
            const r = Number(def.behaviorConfig?.triggerRadius ?? 1.35) * inst.scale;
            if (distSq <= r * r && now - lastSlowDotTickRef.current >= 1000) {
              lastSlowDotTickRef.current = now;
              store.applyBossMudDotDamage(dot, 'BOSS_MUD');
            }
          }
          break;
        }

        case 'SPEED_BOOST': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 2.6) * inst.scale;
          const cdUntil = gameRefs.dynamicAssetCooldownUntil.get(inst.instanceId) ?? 0;
          if (distSq <= r * r && now >= cdUntil) {
            const cdMs = Number(def.behaviorConfig?.cooldownSec ?? 18) * 1000;
            const durMs = Number(def.behaviorConfig?.boostDurationSec ?? 6) * 1000;
            gameRefs.dynamicAssetCooldownUntil.set(inst.instanceId, now + cdMs);
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            store.applyLocalWindBuff(durMs);
            soundEngine.playLevelUp();
            store.addRingVfx({
              position: [inst.x, 0.2, inst.z],
              maxRadius: 3.4,
              color: '#06b6d4',
              durationMs: 520,
            });
          }
          break;
        }

        case 'BOUNCE_PAD': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 1.5) * inst.scale;
          const cdUntil = gameRefs.dynamicAssetCooldownUntil.get(inst.instanceId) ?? 0;
          if (distSq <= r * r && now >= cdUntil) {
            const cdMs = Number(def.behaviorConfig?.cooldownSec ?? 1.5) * 1000;
            const force = Number(def.behaviorConfig?.impulseForce ?? 18);
            gameRefs.dynamicAssetCooldownUntil.set(inst.instanceId, now + cdMs);
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            const yaw = gameRefs.playerYaw;
            gameRefs.dynamicAssetBounceImpulse.set(Math.sin(yaw) * force, 0, Math.cos(yaw) * force);
            soundEngine.playDodge();
            store.addRingVfx({
              position: [inst.x, 0.2, inst.z],
              maxRadius: 2.6,
              color: '#a855f7',
              durationMs: 420,
            });
          }
          break;
        }

        case 'RESOURCE_NODE': {
          if (!consumeE) break;
          const r = Number(def.behaviorConfig?.interactRadius ?? 2.5);
          const cdUntil = gameRefs.dynamicAssetCooldownUntil.get(inst.instanceId) ?? 0;
          if (distSq <= r * r && now >= cdUntil) {
            const respawnMs = Number(def.behaviorConfig?.respawnSec ?? 45) * 1000;
            gameRefs.dynamicAssetCooldownUntil.set(inst.instanceId, now + respawnMs);
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            const gold = Number(def.behaviorConfig?.goldReward ?? 25);
            const xp = Number(def.behaviorConfig?.xpReward ?? 15);
            const label = store.language === 'vi' ? def.name.vi : def.name.en;
            store.grantResourceHarvestReward(gold, xp, label, [inst.x, inst.y, inst.z]);
          }
          break;
        }

        case 'EXPLOSIVE_BARREL': {
          if (!consumeE) break;
          const r = Number(def.behaviorConfig?.interactRadius ?? 2.6);
          const cdUntil = gameRefs.dynamicAssetCooldownUntil.get(inst.instanceId) ?? 0;
          if (distSq <= r * r && now >= cdUntil) {
            const respawnMs = Number(def.behaviorConfig?.respawnSec ?? 30) * 1000;
            const expR = Number(def.behaviorConfig?.explosionRadius ?? 5.5);
            const expDmg = Number(def.behaviorConfig?.explosionDamage ?? 35);
            gameRefs.dynamicAssetCooldownUntil.set(inst.instanceId, now + respawnMs);
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            soundEngine.playHit(true);
            store.addRingVfx({
              position: [inst.x, 0.2, inst.z],
              maxRadius: expR,
              color: '#f97316',
              durationMs: 520,
            });
            // Damage nearby enemies within explosion radius
            for (const [enemyId, ePos] of gameRefs.enemyPositions.entries()) {
              const edx = ePos.x - inst.x;
              const edz = ePos.z - inst.z;
              if (edx * edx + edz * edz <= expR * expR) {
                store.applyAuthoritativeEnemyDamage(enemyId, expDmg, true, [edx, edz], 8);
              }
            }
          }
          break;
        }

        default:
          break;
      }
    }
  });

  return null;
}

export function DynamicMapAssetsRenderer() {
  const mode = useGameStore((s) => s.mode);
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const mapSeed = useGameStore((s) => s.mapSeed);
  const worldVersion = useGameStore((s) => s.worldVersion);
  const assetsById = useMapAssetStore((s) => s.byId);
  const assetsVersion = useMapAssetStore((s) => s.version);

  const [regionsVersion, setRegionsVersion] = useState(() => getLiveWorldRegionsVersion());
  useEffect(() => {
    return subscribeWorldRegions((_cfg, ver) => setRegionsVersion(ver));
  }, []);

  const enabled = mode !== 'PVP' && !tutorialMode;

  const instances = useMemo(() => {
    if (!enabled) {
      setActiveDynamicMapAssets([], 'disabled');
      return [];
    }
    const worldCfg = getLiveWorldRegions();
    const halfSize = getActiveWorldHalfSize();
    const cacheKey = `${mapSeed}_${worldVersion}_${regionsVersion}_${assetsVersion}_${halfSize}`;
    const generated = generateDynamicMapAssetsForWorld(worldCfg, assetsById, mapSeed, halfSize);
    setActiveDynamicMapAssets(generated, cacheKey);
    return generated;
  }, [enabled, mapSeed, worldVersion, regionsVersion, assetsVersion, assetsById]);

  const groupedByAsset = useMemo(() => {
    const map = new Map<string, DynamicMapAssetInstance[]>();
    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      let arr = map.get(inst.assetId);
      if (!arr) {
        arr = [];
        map.set(inst.assetId, arr);
      }
      arr.push(inst);
    }
    return Array.from(map.entries());
  }, [instances]);

  if (!enabled) return null;

  return (
    <group name="dynamic-map-assets-root">
      <DynamicAssetEffectController />
      <DynamicSolidColliders instances={instances} assetsById={assetsById} />

      {groupedByAsset.map(([assetId, list]) => {
        const asset = assetsById[assetId];
        if (!asset) return null;
        const needsAnimated =
          asset.animation.mode === 'GLB_CLIP_LOOP' ||
          asset.animation.mode === 'POOLED_TRIGGER' ||
          INTERACTIVE_OR_LIT_BEHAVIORS.has(asset.behaviorType);

        return (
          <AssetModelErrorBoundary key={`${assetId}-${asset.modelUrl}`}>
            <Suspense fallback={null}>
              {needsAnimated ? (
                <AnimatedDynamicAssetGroup asset={asset} instances={list} />
              ) : (
                <InstancedDynamicAssetGroup asset={asset} instances={list} />
              )}
            </Suspense>
          </AssetModelErrorBoundary>
        );
      })}
    </group>
  );
}
