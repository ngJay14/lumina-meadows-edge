import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createConfiguredGltfLoader } from './gltfLoaders';

const IDB_NAME = 'lumina_blob_cache_v1';
const IDB_STORE = 'blobs';
const IDB_VERSION = 1;

export interface CachedModelAsset {
  key: string;
  sha256: string | null;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  estimatedBytes: number;
  lastAccessAt: number;
}

export interface GpuCacheStats {
  entries: number;
  estimatedBytes: number;
  maxBytes: number;
  maxEntries: number;
  evictions: number;
  disposedCount: number;
}

/**
 * Recursively disposes all WebGL geometries, materials, and textures under an Object3D.
 */
export function disposeThreeObject(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh || (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      if (mesh.geometry) geometries.add(mesh.geometry);
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        materials.add(m);
        const std = m as unknown as Record<string, unknown>;
        for (const val of Object.values(std)) {
          if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
            textures.add(val as THREE.Texture);
          }
        }
      }
    }
  });

  for (const tex of textures) {
    try {
      tex.dispose();
    } catch {
      // ignore
    }
  }
  for (const mat of materials) {
    try {
      mat.dispose();
    } catch {
      // ignore
    }
  }
  for (const geo of geometries) {
    try {
      geo.dispose();
    } catch {
      // ignore
    }
  }
}

/**
 * Estimates VRAM footprint (geometries + textures) of a parsed Three.js scene in bytes.
 */
export function estimateObjectVramBytes(root: THREE.Object3D): number {
  let bytes = 0;
  const seenGeos = new Set<string>();
  const seenTex = new Set<string>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !seenGeos.has(mesh.geometry.uuid)) {
      seenGeos.add(mesh.geometry.uuid);
      if (mesh.geometry.index?.array) {
        bytes += mesh.geometry.index.array.byteLength;
      }
      for (const attr of Object.values(mesh.geometry.attributes)) {
        if (attr && 'array' in attr && attr.array) {
          bytes += (attr.array as ArrayBufferView).byteLength;
        }
      }
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      for (const val of Object.values(m as unknown as Record<string, unknown>)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          if (seenTex.has(tex.uuid)) continue;
          seenTex.add(tex.uuid);
          const img = tex.image as { width?: number; height?: number } | undefined;
          const w = img?.width || 256;
          const h = img?.height || 256;
          bytes += w * h * 4;
        }
      }
    }
  });

  return Math.max(4096, bytes);
}

/**
 * Layer 1: Persistent IndexedDB binary cache keyed by `sha256` (zero network fetch on repeat load).
 */
export class IndexedDbBlobCache {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryFallback = new Map<string, ArrayBuffer>();

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  public async get(sha256: string): Promise<ArrayBuffer | null> {
    const key = sha256.toLowerCase();
    const db = await this.openDb();
    if (!db) {
      return this.memoryFallback.get(key) ?? null;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(key);
        req.onsuccess = () => {
          const res = req.result;
          resolve(res instanceof ArrayBuffer ? res : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async put(sha256: string, data: ArrayBuffer): Promise<void> {
    const key = sha256.toLowerCase();
    const db = await this.openDb();
    if (!db) {
      this.memoryFallback.set(key, data.slice(0));
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(data, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async delete(sha256: string): Promise<void> {
    const key = sha256.toLowerCase();
    const db = await this.openDb();
    if (!db) {
      this.memoryFallback.delete(key);
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

/**
 * Layer 2: Bounded GPU LRU Cache for parsed GLTF scenes.
 * Automatically evicts oldest entries when VRAM byte budget or entry count is exceeded,
 * calling `.dispose()` on evicted geometries/materials/textures.
 * Always clones rigged/skinned scenes via `SkeletonUtils.clone()`.
 */
export class GpuModelLruCache {
  private readonly cache = new Map<string, CachedModelAsset>();
  private readonly inflight = new Map<string, Promise<CachedModelAsset>>();
  private currentBytes = 0;
  private evictions = 0;
  private disposedCount = 0;
  public readonly maxBytes: number;
  public readonly maxEntries: number;
  public readonly idb: IndexedDbBlobCache;

  constructor({
    maxBytes = 96 * 1024 * 1024, // 96 MB VRAM budget
    maxEntries = 48,
    idb = new IndexedDbBlobCache(),
  }: {
    maxBytes?: number;
    maxEntries?: number;
    idb?: IndexedDbBlobCache;
  } = {}) {
    this.maxBytes = Math.max(64 * 1024, maxBytes);
    this.maxEntries = Math.max(2, maxEntries);
    this.idb = idb;
  }

  private touch(key: string, entry: CachedModelAsset): void {
    this.cache.delete(key);
    entry.lastAccessAt = Date.now();
    this.cache.set(key, entry);
  }

  private evictIfNeeded(incomingBytes: number): void {
    while (
      this.cache.size > 0 &&
      (this.currentBytes + incomingBytes > this.maxBytes || this.cache.size >= this.maxEntries)
    ) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      const oldest = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (oldest) {
        this.currentBytes = Math.max(0, this.currentBytes - oldest.estimatedBytes);
        disposeThreeObject(oldest.scene);
        this.evictions += 1;
        this.disposedCount += 1;
      }
    }
  }

  /**
   * Inserts a pre-parsed model directly into the GPU LRU cache.
   */
  public putParsed(
    key: string,
    scene: THREE.Group,
    animations: THREE.AnimationClip[] = [],
    sha256: string | null = null,
    explicitBytes?: number
  ): CachedModelAsset {
    const existing = this.cache.get(key);
    if (existing) {
      this.currentBytes = Math.max(0, this.currentBytes - existing.estimatedBytes);
      disposeThreeObject(existing.scene);
      this.disposedCount += 1;
      this.cache.delete(key);
    }

    const estimatedBytes = explicitBytes ?? estimateObjectVramBytes(scene);
    this.evictIfNeeded(estimatedBytes);

    const asset: CachedModelAsset = {
      key,
      sha256,
      scene,
      animations,
      estimatedBytes,
      lastAccessAt: Date.now(),
    };
    this.cache.set(key, asset);
    this.currentBytes += estimatedBytes;
    return asset;
  }

  /**
   * Loads a `.glb` by URL + optional `sha256` through the 2-layer cache:
   * 1) GPU LRU hit -> instant return
   * 2) IndexedDB hit (by sha256) -> 0 network fetch -> parse with local Draco/Meshopt GLTFLoader
   * 3) Network fetch -> store ArrayBuffer in IndexedDB -> parse -> store in GPU LRU
   */
  public async loadAsset(
    url: string,
    sha256?: string | null,
    fetchImpl: typeof fetch = fetch
  ): Promise<{ asset: CachedModelAsset; source: 'gpu_lru' | 'indexeddb' | 'network' }> {
    const key = sha256 ? `sha:${sha256.toLowerCase()}` : `url:${url}`;
    const gpuHit = this.cache.get(key);
    if (gpuHit) {
      this.touch(key, gpuHit);
      return { asset: gpuHit, source: 'gpu_lru' };
    }

    const pending = this.inflight.get(key);
    if (pending) {
      const asset = await pending;
      return { asset, source: 'gpu_lru' };
    }

    let source: 'indexeddb' | 'network' = 'network';
    const promise = (async () => {
      let arrayBuffer: ArrayBuffer | null = null;
      if (sha256) {
        arrayBuffer = await this.idb.get(sha256);
        if (arrayBuffer) {
          source = 'indexeddb';
        }
      }

      if (!arrayBuffer) {
        const res = await fetchImpl(url);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} loading 3D asset ${url}`);
        }
        arrayBuffer = await res.arrayBuffer();
        if (sha256) {
          await this.idb.put(sha256, arrayBuffer.slice(0));
        }
      }

      const loader = createConfiguredGltfLoader();
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        loader.parse(arrayBuffer as ArrayBuffer, '', resolve, reject);
      });

      return this.putParsed(key, gltf.scene, gltf.animations || [], sha256 || null);
    })();

    this.inflight.set(key, promise);
    try {
      const asset = await promise;
      return { asset, source };
    } finally {
      this.inflight.delete(key);
    }
  }

  /**
   * Clones a cached scene safely using `SkeletonUtils.clone()` so multiple rigged/skinned
   * instances maintain completely independent skeletons and AnimationMixers.
   */
  public cloneRiggedInstance(asset: CachedModelAsset): {
    scene: THREE.Object3D;
    animations: THREE.AnimationClip[];
  } {
    const cloned = SkeletonUtils.clone(asset.scene);
    return {
      scene: cloned,
      animations: asset.animations,
    };
  }

  public clearAll(): void {
    for (const entry of this.cache.values()) {
      disposeThreeObject(entry.scene);
      this.disposedCount += 1;
    }
    this.cache.clear();
    this.currentBytes = 0;
  }

  public getStats(): GpuCacheStats {
    return {
      entries: this.cache.size,
      estimatedBytes: this.currentBytes,
      maxBytes: this.maxBytes,
      maxEntries: this.maxEntries,
      evictions: this.evictions,
      disposedCount: this.disposedCount,
    };
  }
}

export const globalModelCache = new GpuModelLruCache();

/**
 * Registers `webglcontextlost` and `webglcontextrestored` listeners on a WebGL canvas.
 * Prevents browser default permanent context death and flushes stale GPU resources cleanly.
 */
export function registerWebGLContextLossHandler(
  canvas: HTMLCanvasElement,
  options: {
    onLost?: (ev: Event) => void;
    onRestored?: (ev: Event) => void;
    cache?: GpuModelLruCache;
  } = {}
): () => void {
  const cache = options.cache ?? globalModelCache;
  const handleLost = (ev: Event) => {
    ev.preventDefault();
    cache.clearAll();
    options.onLost?.(ev);
  };
  const handleRestored = (ev: Event) => {
    options.onRestored?.(ev);
  };

  canvas.addEventListener('webglcontextlost', handleLost, false);
  canvas.addEventListener('webglcontextrestored', handleRestored, false);

  return () => {
    canvas.removeEventListener('webglcontextlost', handleLost, false);
    canvas.removeEventListener('webglcontextrestored', handleRestored, false);
  };
}
