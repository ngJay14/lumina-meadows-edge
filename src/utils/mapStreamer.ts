import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createRng,
  isInShrine,
  isOnRoad,
  PropPlacement,
  SIGNPOST_POS,
  START_CHEST_POS,
  StealthBush,
  WorldPropsData,
} from '../data/worldLayout';
import { MudPuddle } from '../types/game';
import { gameRefs } from '../store/gameRefs';
import { GraphicsQuality } from './graphicsQuality';
import {
  canGrowLiveFlowersAt,
  canGrowLiveGrassAt,
  canPlaceLiveSolidPropAt,
  getLiveWorldRegions,
  getLiveWorldRegionsVersion,
  sampleLiveBiomeAt,
  subscribeWorldRegions,
} from '../data/worldRegionsStore';
import {
  FALLBACK_COVER_ID,
  findTerrainMaterial,
  TerrainMaterial,
} from '../../shared/terrainMaterials.mjs';

/**
 * Spatial Chunk Streaming (Lazy Map Loader)
 * Divides large maps (72m - 120m+) into 24m x 24m spatial chunks.
 * Only chunks within the player's active streaming radius mount GPU meshes,
 * grass buffers, animations, and Rapier static colliders.
 * Grass & wildflower geometry buffers for distant chunks are lazily computed
 * only when the player first approaches them!
 */
export const MAP_CHUNK_SIZE = 24;

export interface StreamRadiusConfig {
  /** Chunks whose center is within this distance from focus load in visually */
  loadRadius: number;
  /** Hysteresis unload distance (> loadRadius) prevents border thrashing */
  unloadRadius: number;
  /** Tighter radius for mounting Rapier WASM static colliders (cuts mobile physics RAM ~65%!) */
  physicsRadius: number;
  /** Entity 3D mesh visibility cutoff distance */
  entityCullRadius: number;
}

export function getStreamConfig(
  quality: GraphicsQuality,
  isTouchDevice: boolean
): StreamRadiusConfig {
  if (quality === 'ECO') {
    return {
      loadRadius: isTouchDevice ? 36 : 38,
      unloadRadius: isTouchDevice ? 44 : 46,
      physicsRadius: isTouchDevice ? 24 : 28,
      entityCullRadius: 34,
    };
  }
  if (quality === 'BALANCED') {
    return {
      loadRadius: isTouchDevice ? 40 : 44,
      unloadRadius: isTouchDevice ? 48 : 52,
      physicsRadius: isTouchDevice ? 26 : 30,
      entityCullRadius: 40,
    };
  }
  // HIGH
  return {
    loadRadius: isTouchDevice ? 44 : 52,
    unloadRadius: isTouchDevice ? 52 : 60,
    physicsRadius: isTouchDevice ? 28 : 34,
    entityCullRadius: 48,
  };
}

export function getChunkCoords(x: number, z: number): [number, number] {
  return [Math.floor(x / MAP_CHUNK_SIZE), Math.floor(z / MAP_CHUNK_SIZE)];
}

export function makeChunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function getChunkCenter(cx: number, cz: number): [number, number] {
  return [(cx + 0.5) * MAP_CHUNK_SIZE, (cz + 0.5) * MAP_CHUNK_SIZE];
}

export interface WorldChunkData {
  key: string;
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
  trees: PropPlacement[];
  oakTrees: PropPlacement[];
  rocks: PropPlacement[];
  ruinArches: PropPlacement[];
  mushrooms: PropPlacement[];
  flowerBushes: PropPlacement[];
  fences: PropPlacement[];
  lanterns: PropPlacement[];
  shrinePillars: PropPlacement[];
  bushes: StealthBush[];
  mudPuddles: MudPuddle[];
}

export interface PartitionedWorldChunks {
  chunkMap: Map<string, WorldChunkData>;
  allChunks: WorldChunkData[];
}

export function partitionWorldIntoChunks(
  halfSize: number,
  worldProps: WorldPropsData,
  bushes: StealthBush[],
  mudPuddles: MudPuddle[]
): PartitionedWorldChunks {
  const chunkMap = new Map<string, WorldChunkData>();

  const ensureChunk = (cx: number, cz: number): WorldChunkData => {
    const key = makeChunkKey(cx, cz);
    let existing = chunkMap.get(key);
    if (!existing) {
      const [centerX, centerZ] = getChunkCenter(cx, cz);
      existing = {
        key,
        cx,
        cz,
        centerX,
        centerZ,
        trees: [],
        oakTrees: [],
        rocks: [],
        ruinArches: [],
        mushrooms: [],
        flowerBushes: [],
        fences: [],
        lanterns: [],
        shrinePillars: [],
        bushes: [],
        mudPuddles: [],
      };
      chunkMap.set(key, existing);
    }
    return existing;
  };

  // Pre-register every chunk covering [-halfSize, +halfSize] so grass/flowers stream uniformly
  const minC = Math.floor(-halfSize / MAP_CHUNK_SIZE);
  const maxC = Math.floor((halfSize - 0.01) / MAP_CHUNK_SIZE);
  for (let cx = minC; cx <= maxC; cx++) {
    for (let cz = minC; cz <= maxC; cz++) {
      ensureChunk(cx, cz);
    }
  }

  for (const t of worldProps.trees) {
    const [cx, cz] = getChunkCoords(t.position[0], t.position[2]);
    ensureChunk(cx, cz).trees.push(t);
  }
  for (const oak of worldProps.oakTrees ?? []) {
    const [cx, cz] = getChunkCoords(oak.position[0], oak.position[2]);
    ensureChunk(cx, cz).oakTrees.push(oak);
  }
  for (const r of worldProps.rocks) {
    const [cx, cz] = getChunkCoords(r.position[0], r.position[2]);
    ensureChunk(cx, cz).rocks.push(r);
  }
  for (const arch of worldProps.ruinArches ?? []) {
    const [cx, cz] = getChunkCoords(arch.position[0], arch.position[2]);
    ensureChunk(cx, cz).ruinArches.push(arch);
  }
  for (const shroom of worldProps.mushrooms ?? []) {
    const [cx, cz] = getChunkCoords(shroom.position[0], shroom.position[2]);
    ensureChunk(cx, cz).mushrooms.push(shroom);
  }
  for (const fb of worldProps.flowerBushes ?? []) {
    const [cx, cz] = getChunkCoords(fb.position[0], fb.position[2]);
    ensureChunk(cx, cz).flowerBushes.push(fb);
  }
  for (const f of worldProps.fences) {
    const [cx, cz] = getChunkCoords(f.position[0], f.position[2]);
    ensureChunk(cx, cz).fences.push(f);
  }
  for (const l of worldProps.lanterns) {
    const [cx, cz] = getChunkCoords(l.position[0], l.position[2]);
    ensureChunk(cx, cz).lanterns.push(l);
  }
  for (const p of worldProps.shrinePillars) {
    const [cx, cz] = getChunkCoords(p.position[0], p.position[2]);
    ensureChunk(cx, cz).shrinePillars.push(p);
  }
  for (const b of bushes) {
    const [cx, cz] = getChunkCoords(b.x, b.z);
    ensureChunk(cx, cz).bushes.push(b);
  }
  for (const m of mudPuddles) {
    const [cx, cz] = getChunkCoords(m.x, m.z);
    ensureChunk(cx, cz).mudPuddles.push(m);
  }

  return {
    chunkMap,
    allChunks: Array.from(chunkMap.values()),
  };
}

/**
 * Returns the current world-space focus point (active player, spectated player, or tutorial focus).
 * Zero allocations — reads mutable gameRefs directly.
 */
export function getStreamFocusXZ(): [number, number] {
  if (gameRefs.tutorialCameraFocusPos) {
    return [gameRefs.tutorialCameraFocusPos[0], gameRefs.tutorialCameraFocusPos[2]];
  }
  if (gameRefs.isSpectating && gameRefs.spectatingPlayerId) {
    const target = gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId);
    if (target && target.alive) {
      return [target.currentPos.x, target.currentPos.z];
    }
  }
  const p = gameRefs.playerVisualPosition;
  return [p.x, p.z];
}

/** Fast zero-allocation distance check for streaming entities inside useFrame */
export function isWithinStreamRadius(
  x: number,
  z: number,
  radius: number
): boolean {
  const [fx, fz] = getStreamFocusXZ();
  const dx = x - fx;
  const dz = z - fz;
  return dx * dx + dz * dz <= radius * radius;
}

/**
 * Computes which spatial chunks should be mounted around the focus position
 * with hysteresis (loadRadius vs unloadRadius) to prevent mount/unmount flicker.
 */
function computeActiveChunkKeySet(
  allChunks: WorldChunkData[],
  prevActive: Set<string>,
  focusX: number,
  focusZ: number,
  loadRadius: number,
  unloadRadius: number
): string[] {
  const loadSq = loadRadius * loadRadius;
  const unloadSq = unloadRadius * unloadRadius;
  const next: string[] = [];

  for (let i = 0; i < allChunks.length; i++) {
    const ch = allChunks[i];
    const dx = ch.centerX - focusX;
    const dz = ch.centerZ - focusZ;
    const dSq = dx * dx + dz * dz;
    const wasActive = prevActive.has(ch.key);
    if (wasActive ? dSq <= unloadSq : dSq <= loadSq) {
      next.push(ch.key);
    }
  }
  next.sort();
  return next;
}

/**
 * Hook used by WorldEnvironment & InteractiveGrass.
 * Runs a lightweight throttled check (~6Hz) in useFrame and ONLY updates React state
 * when the player actually crosses into new chunks (typically once every 4-8 seconds).
 */
export function useStreamedChunkKeys(
  allChunks: WorldChunkData[],
  quality: GraphicsQuality,
  isTouchDevice: boolean,
  worldIdentityKey: string
): string[] {
  const cfg = getStreamConfig(quality, isTouchDevice);
  const activeSetRef = useRef<Set<string>>(new Set());
  const lastCheckAtRef = useRef(0);

  const [activeKeys, setActiveKeys] = useState<string[]>(() => {
    const [fx, fz] = getStreamFocusXZ();
    const initial = computeActiveChunkKeySet(
      allChunks,
      new Set(),
      fx,
      fz,
      cfg.loadRadius,
      cfg.unloadRadius
    );
    activeSetRef.current = new Set(initial);
    return initial;
  });

  // Immediately re-evaluate when a new map or quality preset loads
  useEffect(() => {
    const [fx, fz] = getStreamFocusXZ();
    const fresh = computeActiveChunkKeySet(
      allChunks,
      new Set(),
      fx,
      fz,
      cfg.loadRadius,
      cfg.unloadRadius
    );
    activeSetRef.current = new Set(fresh);
    setActiveKeys(fresh);
  }, [allChunks, cfg.loadRadius, cfg.unloadRadius, worldIdentityKey]);

  useFrame(() => {
    const now = performance.now();
    if (now - lastCheckAtRef.current < 160) return;
    lastCheckAtRef.current = now;

    const [fx, fz] = getStreamFocusXZ();
    const prev = activeSetRef.current;
    const next = computeActiveChunkKeySet(
      allChunks,
      prev,
      fx,
      fz,
      cfg.loadRadius,
      cfg.unloadRadius
    );

    if (next.length === prev.size) {
      let same = true;
      for (let i = 0; i < next.length; i++) {
        if (!prev.has(next[i])) {
          same = false;
          break;
        }
      }
      if (same) return;
    }

    activeSetRef.current = new Set(next);
    setActiveKeys(next);
  });

  return activeKeys;
}

// ---------------------------------------------------------------------------
// Lazy Per-Chunk Grass Buffer Cache (generated ONLY when player visits chunk!)
// ---------------------------------------------------------------------------
export const PEBBLE_VARIANTS = 3;

export interface CoverInstanceSet {
  /** 16 floats per instance */
  matrices: Float32Array;
  /** 3 floats per instance (RGB multiplier / colour) */
  colors: Float32Array;
  count: number;
}

export interface GroundCoverGroupBuffer {
  coverId: string;
  grass: CoverInstanceSet;
  pebbles: CoverInstanceSet[];
}

export interface LazyGrassChunkBuffer {
  key: string;
  groups: GroundCoverGroupBuffer[];
  /** total instances (grass + pebbles) */
  count: number;
  center: [number, number, number];
  radius: number;
}

const grassCacheByWorld = new Map<string, Map<string, LazyGrassChunkBuffer>>();
const MAX_CACHED_GRASS_CHUNKS = 28; // Bounded LRU cap prevents RAM growth across 240x240m+ Open World on mobile!

export function clearLazyGrassCacheExcept(activeWorldKey: string): void {
  for (const key of grassCacheByWorld.keys()) {
    if (key !== activeWorldKey) {
      grassCacheByWorld.delete(key);
    }
  }
}

// Automatically invalidate cached grass & flower chunks whenever Admin updates rivers/lakes/regions
subscribeWorldRegions(() => {
  grassCacheByWorld.clear();
  flowerCacheByWorld.clear();
});

function hexToRgb01(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  if (!Number.isFinite(n)) return [0.5, 0.5, 0.5];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

interface CoverBuilder {
  coverId: string;
  grassM: number[];
  grassC: number[];
  pebM: number[][];
  pebC: number[][];
  pebbleRgb: [number, number, number];
  grassDensity: number;
  grassScaleMin: number;
  grassScaleMax: number;
  grassHeightMult: number;
  pebbleDensity: number;
  pebMin: number;
  pebMax: number;
}

function toSet(m: number[], c: number[]): CoverInstanceSet {
  return { matrices: new Float32Array(m), colors: new Float32Array(c), count: m.length / 16 };
}

/**
 * Builds one streamed chunk of Ground Cover (grass tufts + pebbles) in a single pass.
 * Per-point cover settings come from the region's `groundCoverId` (Blender .glb or built-in preset);
 * deterministic per (seed, chunk) so Server/Clients agree and revisits are identical.
 */
export function getOrBuildLazyGrassChunk(
  worldKey: string,
  seed: number,
  halfSize: number,
  cx: number,
  cz: number,
  densityScale: number
): LazyGrassChunkBuffer {
  const versionedKey = `${worldKey}-r${getLiveWorldRegionsVersion()}`;
  let worldMap = grassCacheByWorld.get(versionedKey);
  if (!worldMap) {
    clearLazyGrassCacheExcept(versionedKey);
    worldMap = new Map();
    grassCacheByWorld.set(versionedKey, worldMap);
  }

  const chunkKey = makeChunkKey(cx, cz);
  const cached = worldMap.get(chunkKey);
  if (cached) {
    // Refresh LRU position
    worldMap.delete(chunkKey);
    worldMap.set(chunkKey, cached);
    return cached;
  }

  // Deterministic per-chunk RNG seed so revisiting yields identical grass blades
  const chunkSeed = ((seed ^ Math.imul(cx + 1024, 374761393) ^ Math.imul(cz + 1024, 668265263)) >>> 0) || 1;
  const rng = createRng(chunkSeed);

  const minX = Math.max(-halfSize + 1.5, cx * MAP_CHUNK_SIZE);
  const maxX = Math.min(halfSize - 1.5, (cx + 1) * MAP_CHUNK_SIZE);
  const minZ = Math.max(-halfSize + 1.5, cz * MAP_CHUNK_SIZE);
  const maxZ = Math.min(halfSize - 1.5, (cz + 1) * MAP_CHUNK_SIZE);

  const materials = getLiveWorldRegions().terrainMaterials as TerrainMaterial[];
  const builders = new Map<string, CoverBuilder>();
  const builderAt = (x: number, z: number): CoverBuilder | null => {
    const region = sampleLiveBiomeAt(x, z).primaryRegion;
    if (!region.groundCoverId) return null;
    const id = region.groundCoverId;
    let b = builders.get(id);
    if (!b) {
      const mat =
        findTerrainMaterial(materials, id, 'GROUND_COVER') ||
        findTerrainMaterial(materials, FALLBACK_COVER_ID, 'GROUND_COVER');
      const p = mat?.params || {};
      const gMin = p.grassScaleMin ?? 0.72;
      const gMax = Math.max(gMin, p.grassScaleMax ?? 1.3);
      b = {
        coverId: mat?.id || id,
        grassM: [],
        grassC: [],
        pebM: Array.from({ length: PEBBLE_VARIANTS }, () => []),
        pebC: Array.from({ length: PEBBLE_VARIANTS }, () => []),
        pebbleRgb: hexToRgb01(mat?.accentColor || '#8a8f86'),
        grassDensity: p.grassDensity ?? 1,
        grassScaleMin: gMin,
        grassScaleMax: gMax,
        grassHeightMult: p.grassHeightMult ?? 1.0,
        pebbleDensity: p.pebbleDensity ?? 0.25,
        pebMin: p.pebbleScaleMin ?? 0.07,
        pebMax: Math.max(p.pebbleScaleMin ?? 0.07, p.pebbleScaleMax ?? 0.19),
      };
      builders.set(id, b);
    }
    return b;
  };

  if (maxX > minX && maxZ > minZ) {
    const dummy = new THREE.Object3D();
    const pushMat = (arr: number[]) => {
      dummy.updateMatrix();
      for (let k = 0; k < 16; k++) arr.push(dummy.matrix.elements[k]);
    };

    // --- Grass tufts (one attempt budget per chunk, scaled by quality) ---
    const grassAttempts = Math.max(80, Math.round(460 * densityScale));
    for (let i = 0; i < grassAttempts; i++) {
      const x = minX + rng() * (maxX - minX);
      const z = minZ + rng() * (maxZ - minZ);

      if (isOnRoad(x, z, 0.5)) continue;
      if (!canGrowLiveGrassAt(x, z)) continue;
      if (isInShrine(x, z, 0.9)) continue;
      if (Math.hypot(x, z - 28) < 6.8) continue;
      if (Math.hypot(x - START_CHEST_POS[0], z - START_CHEST_POS[2]) < 1.9) continue;
      if (Math.hypot(x - SIGNPOST_POS[0], z - SIGNPOST_POS[2]) < 1.5) continue;

      const b = builderAt(x, z);
      if (!b) continue;
      const gd = b.grassDensity;
      const roll = rng();
      if (roll > Math.min(1, gd)) continue;
      const copies = gd > 1 && rng() < gd - 1 ? 2 : 1;
      for (let c = 0; c < copies; c++) {
        const scale = b.grassScaleMin + rng() * (b.grassScaleMax - b.grassScaleMin);
        dummy.position.set(x + (c > 0 ? (rng() - 0.5) * 0.7 : 0), 0, z + (c > 0 ? (rng() - 0.5) * 0.7 : 0));
        dummy.rotation.set(0, rng() * Math.PI * 2, 0);
        dummy.scale.set(scale, scale * b.grassHeightMult * (0.85 + rng() * 0.35), scale);
        pushMat(b.grassM);
        const j = 0.88 + rng() * 0.24;
        b.grassC.push(j, j, j);
      }
    }

    // --- Pebbles (allowed on banks/shore, never on trails / water / shrine) ---
    const pebbleAttempts = Math.max(24, Math.round(120 * densityScale));
    for (let i = 0; i < pebbleAttempts; i++) {
      const x = minX + rng() * (maxX - minX);
      const z = minZ + rng() * (maxZ - minZ);
      if (isOnRoad(x, z, 0.2)) continue;
      if (isInShrine(x, z, 0.6)) continue;
      if (Math.hypot(x, z - 28) < 3.2) continue;
      if (!canPlaceLiveSolidPropAt(x, z, 0.15)) continue;
      const b = builderAt(x, z);
      if (!b) continue;
      const pd = b.pebbleDensity;
      if (rng() > Math.min(1, pd)) continue;
      const copies = pd > 1 && rng() < pd - 1 ? 3 : rng() < 0.35 ? 2 : 1; // pebbles cluster
      for (let c = 0; c < copies; c++) {
        const v = Math.min(PEBBLE_VARIANTS - 1, Math.floor(rng() * PEBBLE_VARIANTS));
        const size = b.pebMin + rng() * (b.pebMax - b.pebMin);
        dummy.position.set(x + (rng() - 0.5) * 0.9, -0.015, z + (rng() - 0.5) * 0.9);
        dummy.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
        dummy.scale.set(size, size * (0.7 + rng() * 0.5), size * (0.8 + rng() * 0.4));
        pushMat(b.pebM[v]);
        const j = 0.78 + rng() * 0.44;
        b.pebC[v].push(b.pebbleRgb[0] * j, b.pebbleRgb[1] * j, b.pebbleRgb[2] * j);
      }
    }
  }

  const groups: GroundCoverGroupBuffer[] = [];
  let total = 0;
  builders.forEach((b) => {
    const grass = toSet(b.grassM, b.grassC);
    const pebbles = b.pebM.map((m, i) => toSet(m, b.pebC[i]));
    const n = grass.count + pebbles.reduce((a, p) => a + p.count, 0);
    if (n === 0) return;
    total += n;
    groups.push({ coverId: b.coverId, grass, pebbles });
  });

  const [centerX, centerZ] = getChunkCenter(cx, cz);
  const built: LazyGrassChunkBuffer = {
    key: chunkKey,
    groups,
    count: total,
    center: [centerX, 0.5, centerZ],
    radius: MAP_CHUNK_SIZE * 0.78,
  };
  worldMap.set(chunkKey, built);
  while (worldMap.size > MAX_CACHED_GRASS_CHUNKS) {
    const oldest = worldMap.keys().next().value;
    if (oldest) worldMap.delete(oldest);
    else break;
  }
  return built;
}

// ---------------------------------------------------------------------------
// Lazy Per-Chunk Wildflower Cache (Bounded LRU)
// ---------------------------------------------------------------------------
export interface LazyFlowerItem {
  x: number;
  z: number;
  colorIndex: number;
  scale: number;
}

const flowerCacheByWorld = new Map<string, Map<string, LazyFlowerItem[]>>();
const MAX_CACHED_FLOWER_CHUNKS = 32;

export function getOrBuildLazyFlowerChunk(
  worldKey: string,
  seed: number,
  halfSize: number,
  cx: number,
  cz: number
): LazyFlowerItem[] {
  const versionedKey = `${worldKey}-r${getLiveWorldRegionsVersion()}`;
  let worldMap = flowerCacheByWorld.get(versionedKey);
  if (!worldMap) {
    flowerCacheByWorld.clear();
    worldMap = new Map();
    flowerCacheByWorld.set(versionedKey, worldMap);
  }
  const chunkKey = makeChunkKey(cx, cz);
  const cached = worldMap.get(chunkKey);
  if (cached) {
    worldMap.delete(chunkKey);
    worldMap.set(chunkKey, cached);
    return cached;
  }

  const chunkSeed = ((seed ^ Math.imul(cx + 512, 1597334677) ^ Math.imul(cz + 512, 3812015801)) >>> 0) || 7;
  const rng = createRng(chunkSeed);

  const minX = Math.max(-halfSize + 2.5, cx * MAP_CHUNK_SIZE);
  const maxX = Math.min(halfSize - 2.5, (cx + 1) * MAP_CHUNK_SIZE);
  const minZ = Math.max(-halfSize + 2.5, cz * MAP_CHUNK_SIZE);
  const maxZ = Math.min(halfSize - 2.5, (cz + 1) * MAP_CHUNK_SIZE);

  const items: LazyFlowerItem[] = [];
  if (maxX > minX && maxZ > minZ) {
    for (let i = 0; i < 14; i++) {
      const x = minX + rng() * (maxX - minX);
      const z = minZ + rng() * (maxZ - minZ);
      if (isOnRoad(x, z, 1.4) || !canGrowLiveFlowersAt(x, z) || isInShrine(x, z, 2.2)) continue;
      items.push({
        x,
        z,
        colorIndex: i % 4,
        scale: 0.75 + rng() * 0.65,
      });
    }
  }
  worldMap.set(chunkKey, items);
  while (worldMap.size > MAX_CACHED_FLOWER_CHUNKS) {
    const oldest = worldMap.keys().next().value;
    if (oldest) worldMap.delete(oldest);
    else break;
  }
  return items;
}
