import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BallCollider, CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  CHUNK_SIZE,
  SpecialAssetRuntime,
  collectChunksForTier,
  getChunkTierRadius,
  spawnWorldAssetsDeterministic,
  type SpawnedAssetInstance,
} from '../../../shared/index.mjs';
import { spawnPooledRing } from '../../store/vfxPool';
import {
  getWorldManifestState,
  subscribeWorldManifest,
  type AssetDefinition,
  type WorldManifestState,
} from '../../data/worldManifest';
import { gameRefs } from '../../store/gameRefs';
import { useGameStore } from '../../store/useGameStore';
import { initFogOfWarSession, revealFogAtWorldPos } from '../../store/useFogOfWarStore';
import { getActiveWorldHalfSize } from '../../data/worldLayout';
import type { GraphicsQuality } from '../../utils/graphicsQuality';

// =============================================================================
// ZERO-ALLOCATION MODULE-LEVEL SCRATCH OBJECTS & SHARED SWAY UNIFORM
// =============================================================================
const _scratchObj = new THREE.Object3D();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
const _swayUniforms = {
  uSwayTime: { value: 0 },
};

const POOLED_TRIGGER_POOL_SIZE = 4;
const DEFAULT_WORLD_SEED = 'lumina-meadows-edge-v1';

interface PooledTriggerSlot {
  active: boolean;
  instanceIndex: number;
  instanceId: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  elapsedSec: number;
  durationSec: number;
}

interface AssetBatchData {
  batchKey: string;
  chunkKey: string;
  skinId: string;
  assetId: string;
  animationMode: string;
  assetDef: AssetDefinition | null;
  instances: SpawnedAssetInstance[];
}

// Global trigger callback registry so sensors or gameplay interactions can fire POOLED_TRIGGER swaps
const activeTriggerDispatchers = new Map<string, () => boolean>();

export function triggerPooledAssetInstance(instanceId: string): boolean {
  const fn = activeTriggerDispatchers.get(instanceId);
  return fn ? fn() : false;
}

/**
 * Creates a lightweight procedural BufferGeometry matching the asset's collider primitive / theme.
 * Owned per batch and cleanly `.dispose()`d when the chunk unmounts.
 */
function buildBatchGeometry(assetDef: AssetDefinition | null): THREE.BufferGeometry {
  const cfg = (assetDef?.colliderConfig ?? {}) as Record<string, unknown>;
  const primitive = String(cfg.primitive || 'cylinder').toLowerCase();
  const animMode = assetDef?.animationMode ?? 'NONE';

  if (animMode === 'SHADER_SWAY') {
    // Tapered stylized pine/foliage cone with base at Y = 0
    const geo = new THREE.ConeGeometry(1.15, 3.6, 7, 3);
    geo.translate(0, 1.8, 0);
    return geo;
  }
  if (primitive === 'ball' || primitive === 'sphere') {
    const r = Math.max(0.35, Number(cfg.radius ?? 0.85));
    const geo = new THREE.DodecahedronGeometry(r, 1);
    geo.translate(0, r * 0.78, 0);
    return geo;
  }
  if (primitive === 'cuboid' || primitive === 'box') {
    const half = Array.isArray(cfg.halfExtents) ? cfg.halfExtents : [0.55, 0.9, 0.55];
    const hx = Math.max(0.25, Number(half[0] ?? 0.55));
    const hy = Math.max(0.35, Number(half[1] ?? 0.9));
    const hz = Math.max(0.25, Number(half[2] ?? 0.55));
    const geo = new THREE.OctahedronGeometry(Math.max(hx, hz) * 1.15, 0);
    geo.scale(1, hy / Math.max(hx, hz), 1);
    geo.translate(0, hy, 0);
    return geo;
  }
  const r = Math.max(0.35, Number(cfg.radius ?? 0.65));
  const h = Math.max(0.8, Number(cfg.halfHeight ?? 1.6) * 2);
  const geo = new THREE.CylinderGeometry(r * 0.85, r, h, 8);
  geo.translate(0, h * 0.5, 0);
  return geo;
}

/**
 * Builds a MeshStandardMaterial or MeshLambertMaterial, injecting Vertex Shader wind sway
 * when `animationMode === 'SHADER_SWAY'`.
 */
function buildBatchMaterial(
  assetDef: AssetDefinition | null,
  useLightMaterials: boolean
): THREE.Material {
  const cfg = (assetDef?.colliderConfig ?? {}) as Record<string, unknown>;
  const color = typeof cfg.color === 'string' ? cfg.color : '#52b788';
  const emissive = typeof cfg.emissive === 'string' ? cfg.emissive : '#000000';
  const emissiveIntensity = typeof cfg.emissive === 'string' ? 0.55 : 0;

  const mat = useLightMaterials
    ? new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity })
    : new THREE.MeshStandardMaterial({
        color,
        emissive,
        emissiveIntensity,
        roughness: 0.78,
        metalness: 0.08,
      });

  if (assetDef?.animationMode === 'SHADER_SWAY') {
    const amp = Math.max(0.02, Math.min(0.6, Number(cfg.swayAmplitude ?? 0.16)));
    const freq = Math.max(0.2, Math.min(5.0, Number(cfg.swayFrequency ?? 1.35)));
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSwayTime = _swayUniforms.uSwayTime;
      shader.vertexShader =
        `uniform float uSwayTime;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float swayPhase = uSwayTime * ${freq.toFixed(3)};
          #ifdef USE_INSTANCING
            swayPhase += instanceMatrix[3].x * 0.17 + instanceMatrix[3].z * 0.23;
          #endif
          float heightFactor = max(0.0, position.y) * 0.35;
          transformed.x += sin(swayPhase) * ${amp.toFixed(3)} * heightFactor;
          transformed.z += cos(swayPhase * 0.85) * ${(amp * 0.65).toFixed(3)} * heightFactor;
          `
        );
    };
    mat.customProgramCacheKey = () => `lumina_sway_${amp.toFixed(2)}_${freq.toFixed(2)}`;
  }

  return mat;
}

/**
 * Renders one `(chunkKey, skinId, animationMode)` InstancedMesh batch, plus an optional
 * `POOLED_TRIGGER` reusable animated rig pool for interactive props.
 */
function ChunkInstancedBatch({
  batch,
  castShadow,
  useLightMaterials,
}: {
  batch: AssetBatchData;
  castShadow: boolean;
  useLightMaterials: boolean;
}) {
  const instancedRef = useRef<THREE.InstancedMesh | null>(null);
  const poolGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const poolSlotsRef = useRef<PooledTriggerSlot[]>([]);

  const isPooledTrigger = batch.animationMode === 'POOLED_TRIGGER';
  const triggerDurationSec = useMemo(() => {
    const ms = Number(
      (batch.assetDef?.colliderConfig as Record<string, unknown> | undefined)?.triggerDurationMs ?? 800
    );
    return Math.max(0.2, Math.min(4.0, ms / 1000));
  }, [batch.assetDef]);

  // Create & cleanly dispose batch geometry + material when chunk unmounts
  const { geometry, material } = useMemo(() => {
    return {
      geometry: buildBatchGeometry(batch.assetDef),
      material: buildBatchMaterial(batch.assetDef, useLightMaterials),
    };
  }, [batch.assetDef, useLightMaterials]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Initialize pooled trigger slots once (zero allocations inside useFrame)
  useEffect(() => {
    if (!isPooledTrigger) {
      poolSlotsRef.current = [];
      return;
    }
    const slots: PooledTriggerSlot[] = [];
    for (let i = 0; i < POOLED_TRIGGER_POOL_SIZE; i++) {
      slots.push({
        active: false,
        instanceIndex: -1,
        instanceId: '',
        x: 0,
        y: 0,
        z: 0,
        rotationY: 0,
        scale: 1,
        elapsedSec: 0,
        durationSec: triggerDurationSec,
      });
    }
    poolSlotsRef.current = slots;
  }, [isPooledTrigger, triggerDurationSec]);

  // Bake all instance transforms into the InstancedMesh
  useEffect(() => {
    const mesh = instancedRef.current;
    if (!mesh) return;
    const list = batch.instances;
    for (let i = 0; i < list.length; i++) {
      const inst = list[i];
      _scratchObj.position.set(inst.x, inst.y, inst.z);
      _scratchObj.rotation.set(0, inst.rotationY, 0);
      _scratchObj.scale.set(inst.scale, inst.scale, inst.scale);
      _scratchObj.updateMatrix();
      mesh.setMatrixAt(i, _scratchObj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [batch.instances]);

  // Register trigger dispatchers for POOLED_TRIGGER instances in this batch
  useEffect(() => {
    if (!isPooledTrigger) return;
    const list = batch.instances;
    for (let i = 0; i < list.length; i++) {
      const inst = list[i];
      const idx = i;
      activeTriggerDispatchers.set(inst.instanceId, () => {
        const mesh = instancedRef.current;
        const slots = poolSlotsRef.current;
        if (!mesh || slots.length === 0) return false;
        // Reuse slot if this instance is already animating
        let targetSlot: PooledTriggerSlot | null = null;
        for (let s = 0; s < slots.length; s++) {
          if (slots[s].active && slots[s].instanceIndex === idx) {
            slots[s].elapsedSec = 0;
            return true;
          }
          if (!slots[s].active && !targetSlot) {
            targetSlot = slots[s];
          }
        }
        if (!targetSlot) return false;

        // Hide instance in InstancedMesh and swap to pooled animated rig
        mesh.setMatrixAt(idx, _zeroMatrix);
        mesh.instanceMatrix.needsUpdate = true;

        targetSlot.active = true;
        targetSlot.instanceIndex = idx;
        targetSlot.instanceId = inst.instanceId;
        targetSlot.x = inst.x;
        targetSlot.y = inst.y;
        targetSlot.z = inst.z;
        targetSlot.rotationY = inst.rotationY;
        targetSlot.scale = inst.scale;
        targetSlot.elapsedSec = 0;
        targetSlot.durationSec = triggerDurationSec;
        return true;
      });
    }
    return () => {
      for (let i = 0; i < list.length; i++) {
        activeTriggerDispatchers.delete(list[i].instanceId);
      }
    };
  }, [isPooledTrigger, batch.instances, triggerDurationSec]);

  // Animate active POOLED_TRIGGER slots with zero object allocations and clamped dt <= 0.05s
  useFrame((_, rawDt) => {
    if (!isPooledTrigger) return;
    const dt = Math.min(rawDt, 0.05);
    const slots = poolSlotsRef.current;
    const mesh = instancedRef.current;
    let restoredAny = false;

    for (let s = 0; s < slots.length; s++) {
      const slot = slots[s];
      const group = poolGroupRefs.current[s];
      if (!slot.active) {
        if (group && group.visible) group.visible = false;
        continue;
      }

      slot.elapsedSec += dt;
      if (slot.elapsedSec >= slot.durationSec) {
        // Return instance back to InstancedMesh
        slot.active = false;
        if (group) group.visible = false;
        if (mesh && slot.instanceIndex >= 0) {
          _scratchObj.position.set(slot.x, slot.y, slot.z);
          _scratchObj.rotation.set(0, slot.rotationY, 0);
          _scratchObj.scale.set(slot.scale, slot.scale, slot.scale);
          _scratchObj.updateMatrix();
          mesh.setMatrixAt(slot.instanceIndex, _scratchObj.matrix);
          restoredAny = true;
        }
        continue;
      }

      if (group) {
        const progress = slot.elapsedSec / slot.durationSec;
        const decay = 1 - progress;
        const shake = Math.sin(progress * Math.PI * 6) * 0.16 * decay;
        const pulse = 1 + Math.sin(progress * Math.PI * 2) * 0.08 * decay;
        group.visible = true;
        group.position.set(slot.x, slot.y, slot.z);
        group.rotation.set(shake, slot.rotationY, shake * 0.75);
        group.scale.set(slot.scale * pulse, slot.scale * pulse, slot.scale * pulse);
      }
    }

    if (restoredAny && mesh) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh
        ref={instancedRef}
        args={[geometry, material, batch.instances.length]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
      />
      {isPooledTrigger &&
        Array.from({ length: POOLED_TRIGGER_POOL_SIZE }).map((_, idx) => (
          <group
            key={idx}
            ref={(el) => {
              poolGroupRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh geometry={geometry} material={material} castShadow={castShadow} receiveShadow />
          </group>
        ))}
    </group>
  );
}

/**
 * Renders one active 64x64m Chunk: batched InstancedMeshes + scaled Rapier primitive/sensor colliders.
 * Unmounting this component automatically unmounts all Rapier RigidBodies and disposes GPU resources.
 */
function StreamedManifestChunk({
  chunkKey,
  instances,
  assetById,
  castShadow,
  useLightMaterials,
}: {
  chunkKey: string;
  instances: SpawnedAssetInstance[];
  assetById: Map<string, AssetDefinition>;
  castShadow: boolean;
  useLightMaterials: boolean;
}) {
  const batches = useMemo<AssetBatchData[]>(() => {
    const grouped = new Map<string, AssetBatchData>();
    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const batchKey = `${chunkKey}|${inst.skinId}|${inst.animationMode}`;
      let entry = grouped.get(batchKey);
      if (!entry) {
        entry = {
          batchKey,
          chunkKey,
          skinId: inst.skinId,
          assetId: inst.assetId,
          animationMode: inst.animationMode,
          assetDef: assetById.get(inst.assetId) ?? null,
          instances: [],
        };
        grouped.set(batchKey, entry);
      }
      entry.instances.push(inst);
    }
    return Array.from(grouped.values());
  }, [chunkKey, instances, assetById]);

  const collidableInstances = useMemo(
    () => instances.filter((inst) => inst.colliderType !== 'NONE' && inst.collider !== null),
    [instances]
  );

  return (
    <group name={`manifest_chunk_${chunkKey}`}>
      {batches.map((batch) => (
        <ChunkInstancedBatch
          key={batch.batchKey}
          batch={batch}
          castShadow={castShadow}
          useLightMaterials={useLightMaterials}
        />
      ))}

      {collidableInstances.map((inst) => {
        const col = inst.collider!;
        const isSensor = inst.colliderType === 'SENSOR_TRIGGER';
        const onEnter =
          inst.animationMode === 'POOLED_TRIGGER'
            ? () => {
                triggerPooledAssetInstance(inst.instanceId);
              }
            : undefined;

        return (
          <RigidBody
            key={inst.instanceId}
            type="fixed"
            colliders={false}
            position={[inst.x, inst.y, inst.z]}
            rotation={[0, inst.rotationY, 0]}
          >
            {col.primitive === 'ball' ? (
              <BallCollider
                args={[col.radius ?? 0.65]}
                position={[0, col.offsetY, 0]}
                sensor={isSensor}
                onIntersectionEnter={onEnter}
              />
            ) : col.primitive === 'cuboid' ? (
              <CuboidCollider
                args={col.halfExtents ?? [0.5, 0.75, 0.5]}
                position={[0, col.offsetY, 0]}
                sensor={isSensor}
                onIntersectionEnter={onEnter}
              />
            ) : (
              <CylinderCollider
                args={[col.halfHeight ?? 1.2, col.radius ?? 0.5]}
                position={[0, col.offsetY, 0]}
                sensor={isSensor}
                onIntersectionEnter={onEnter}
              />
            )}
          </RigidBody>
        );
      })}
    </group>
  );
}

/**
 * Phase 4A 64x64m Manifest Chunk Streamer:
 * - Mounts/unmounts exact Chebyshev rings by GraphicsQuality:
 *   ECO = 1 (3x3 = 9 chunks), BALANCED = 2 (5x5 = 25 chunks), HIGH = 3 (7x7 = 49 chunks).
 * - Zero object allocations in useFrame, hard dt <= 0.05s clamp.
 * - Renders deterministic mulberry32 assets from world_releases.manifest_json.
 */
export function ManifestChunkStreamer({
  activeMapId = 'map_meadows_edge',
  worldSeed = DEFAULT_WORLD_SEED,
}: {
  activeMapId?: string;
  worldSeed?: string;
}) {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality) as GraphicsQuality;
  const mode = useGameStore((s) => s.mode);
  const started = useGameStore((s) => s.started);
  const [manifestState, setManifestState] = useState<WorldManifestState>(() =>
    getWorldManifestState()
  );

  useEffect(() => {
    setManifestState(getWorldManifestState());
    return subscribeWorldManifest((next) => setManifestState(next));
  }, []);

  // Initialize / switch Fog of War 8x8m bitmask session per (player, mode, mapId)
  useEffect(() => {
    if (!started) return;
    const halfSize = Math.max(192, getActiveWorldHalfSize());
    void initFogOfWarSession({
      gameMode: mode,
      mapId: activeMapId,
      worldHalfSize: halfSize,
      initialRevealPos: [gameRefs.playerPosition.x, gameRefs.playerPosition.z],
    });
  }, [started, mode, activeMapId]);

  const assetById = useMemo(() => {
    const map = new Map<string, AssetDefinition>();
    const defs = manifestState.manifest?.assetDefinitions ?? [];
    for (let i = 0; i < defs.length; i++) {
      map.set(defs[i].id, defs[i]);
    }
    return map;
  }, [manifestState.manifest]);

  // Deterministic placement computed once per manifest/map/seed change
  const specialRuntimeRef = useRef<SpecialAssetRuntime | null>(null);
  const lastSpecialEvalRef = useRef<number>(0);

  const spawnedByChunk = useMemo(() => {
    const manifest = manifestState.manifest;
    if (!manifest) return new Map<string, SpawnedAssetInstance[]>();
    const zones = (manifest.zones ?? []) as unknown as Array<Record<string, unknown>>;
    const assetDefinitions = (manifest.assetDefinitions ?? []) as unknown as Array<Record<string, unknown>>;
    const zoneAssetSpawns = (manifest.zoneAssetSpawns ?? manifest.propSpawns ?? []) as unknown as Array<Record<string, unknown>>;
    if (zones.length === 0 || zoneAssetSpawns.length === 0) {
      return new Map<string, SpawnedAssetInstance[]>();
    }
    const { allInstances, byChunk } = spawnWorldAssetsDeterministic({
      worldSeed,
      mapId: activeMapId,
      zones,
      assetDefinitions,
      zoneAssetSpawns,
      chunkSize: CHUNK_SIZE,
      biomeMaps: (manifest.maps ?? []) as unknown as Array<Record<string, unknown>>,
    });
    if (!specialRuntimeRef.current) {
      specialRuntimeRef.current = new SpecialAssetRuntime(CHUNK_SIZE);
    }
    specialRuntimeRef.current.loadInstances(
      allInstances as unknown as Array<Record<string, unknown>>,
      assetDefinitions
    );
    return byChunk;
  }, [manifestState.manifest, activeMapId, worldSeed]);

  // Press F to harvest nearby RESOURCE_NODE (Solo / Client feedback + POOLED_TRIGGER animation)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'f') return;
      const runtime = specialRuntimeRef.current;
      if (!runtime) return;
      const px = gameRefs.playerPosition.x;
      const pz = gameRefs.playerPosition.z;
      const evalRes = runtime.evaluatePlayerAt({ id: 'local', x: px, z: pz }, Date.now());
      if (!evalRes.nearbyResourceNode) return;
      const node = evalRes.nearbyResourceNode;
      const lootTables = (manifestState.manifest?.lootTables ?? []) as unknown as Array<{
        id: string;
        entries?: Array<Record<string, unknown>>;
      }>;
      const harvest = runtime.harvestResourceNode(
        { id: 'local', x: px, z: pz },
        node.instanceId,
        { lootTables, nowMs: Date.now() }
      );
      if (harvest.ok) {
        triggerPooledAssetInstance(node.instanceId);
        spawnPooledRing({
          position: [px, 0.2, pz],
          maxRadius: Math.max(1.2, node.scaledRadius),
          color: '#facc15',
          durationMs: 420,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [manifestState.manifest]);

  // Active 64x64m chunk ring tracking & Fog of War movement reveal (zero allocations in useFrame)
  const lastCxRef = useRef<number>(Number.NaN);
  const lastCzRef = useRef<number>(Number.NaN);
  const lastTierRef = useRef<string>('');
  const lastFowXRef = useRef<number>(Number.NaN);
  const lastFowZRef = useRef<number>(Number.NaN);
  const ringSetRef = useRef<Set<string>>(new Set());
  const [activeChunkKeys, setActiveChunkKeys] = useState<string[]>(() => {
    const px = gameRefs.playerPosition?.x ?? 0;
    const pz = gameRefs.playerPosition?.z ?? 0;
    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);
    const initial = collectChunksForTier(cx, cz, graphicsQuality, new Set<string>());
    return Array.from(initial);
  });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    _swayUniforms.uSwayTime.value += dt;

    const px = gameRefs.playerPosition.x;
    const pz = gameRefs.playerPosition.z;

    // Reveal 8x8m Fog of War cells around player every >= 2.0m moved
    const dfx = px - lastFowXRef.current;
    const dfz = pz - lastFowZRef.current;
    if (Number.isNaN(dfx) || dfx * dfx + dfz * dfz >= 4.0) {
      lastFowXRef.current = px;
      lastFowZRef.current = pz;
      revealFogAtWorldPos(px, pz);
    }

    // Phase 5A: Evaluate Special Interactive Assets at ~10Hz (zero-alloc) & fire POOLED_TRIGGER + VFX
    const nowMs = performance.now();
    if (specialRuntimeRef.current && nowMs - lastSpecialEvalRef.current >= 100) {
      lastSpecialEvalRef.current = nowMs;
      const saRes = specialRuntimeRef.current.evaluatePlayerAt(
        { id: 'local', x: px, z: pz },
        Date.now()
      );
      for (let i = 0; i < saRes.triggeredEvents.length; i++) {
        const ev = saRes.triggeredEvents[i];
        const instId = String(ev.instanceId || '');
        if (instId) triggerPooledAssetInstance(instId);
        if (
          ev.triggerVfxId ||
          ev.effectType === 'BOUNCE_PAD' ||
          ev.effectType === 'HEAL_REST' ||
          ev.effectType === 'PERIODIC_HAZARD'
        ) {
          const color =
            ev.effectType === 'HEAL_REST'
              ? '#34d399'
              : ev.effectType === 'SPEED_BOOST'
                ? '#38bdf8'
                : ev.effectType === 'BOUNCE_PAD'
                  ? '#f472b6'
                  : ev.effectType === 'PUZZLE_TRIGGER'
                    ? '#facc15'
                    : '#ef4444';
          spawnPooledRing({
            position: [px, 0.18, pz],
            maxRadius: Number(ev.scaledRadius || 1.6),
            color,
            durationMs: 380,
          });
        }
      }
    }

    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);

    if (
      cx !== lastCxRef.current ||
      cz !== lastCzRef.current ||
      graphicsQuality !== lastTierRef.current
    ) {
      lastCxRef.current = cx;
      lastCzRef.current = cz;
      lastTierRef.current = graphicsQuality;
      collectChunksForTier(cx, cz, graphicsQuality, ringSetRef.current);
      setActiveChunkKeys(Array.from(ringSetRef.current));
    }
  });

  // Expose lightweight runtime telemetry for diagnostics (no hot-loop overhead)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    (window as unknown as Record<string, unknown>).__LUMINA_CHUNK_STREAMER__ = {
      chunkSize: CHUNK_SIZE,
      tier: graphicsQuality,
      ringRadius: getChunkTierRadius(graphicsQuality),
      activeChunkCount: activeChunkKeys.length,
      activeChunkKeys,
      triggerInstance: triggerPooledAssetInstance,
    };
  }, [graphicsQuality, activeChunkKeys]);

  const castShadow = graphicsQuality === 'HIGH';
  const useLightMaterials = graphicsQuality === 'ECO';

  return (
    <group name="manifest_chunk_streamer">
      {activeChunkKeys.map((key) => {
        const instances = spawnedByChunk.get(key);
        if (!instances || instances.length === 0) return null;
        return (
          <StreamedManifestChunk
            key={key}
            chunkKey={key}
            instances={instances}
            assetById={assetById}
            castShadow={castShadow}
            useLightMaterials={useLightMaterials}
          />
        );
      })}
    </group>
  );
}
