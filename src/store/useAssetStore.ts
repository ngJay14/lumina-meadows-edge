import { useMemo } from 'react';
import { create } from 'zustand';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ensureLocalDreiDecoders } from '../utils/gltfLoaders';
import {
  ASSET_DEFAULT_PATHS,
  AssetKey,
  AssetOverrideEntry,
} from '../data/assetCatalog';

ensureLocalDreiDecoders();

export interface ResolvedAssetModel {
  url: string;
  scale: number;
  offsetY: number;
  rotationYRad: number;
  isCustom: boolean;
  versionId: number | null;
}

interface AssetStoreState {
  overrides: Partial<Record<AssetKey, AssetOverrideEntry>>;
  manifestVersion: number;
  applyManifest: (raw: Record<string, AssetOverrideEntry> | null | undefined) => void;
}

export const useAssetStore = create<AssetStoreState>((set, get) => ({
  overrides: {},
  manifestVersion: 0,

  applyManifest: (raw) => {
    const prev = get().overrides;
    const next: Partial<Record<AssetKey, AssetOverrideEntry>> = {};

    if (raw && typeof raw === 'object') {
      for (const [k, entry] of Object.entries(raw)) {
        if (k in ASSET_DEFAULT_PATHS && entry && typeof entry.url === 'string') {
          next[k as AssetKey] = entry;
        }
      }
    }

    // Release previously cached custom GLB URLs that are no longer active
    for (const [k, oldEntry] of Object.entries(prev)) {
      const nextEntry = next[k as AssetKey];
      if (oldEntry?.url && oldEntry.url !== nextEntry?.url) {
        try {
          useGLTF.clear(oldEntry.url);
        } catch {
          // ignore cache clear errors
        }
      }
    }

    // Preload newly activated custom GLB URLs so swap happens cleanly without hitching
    for (const [k, nextEntry] of Object.entries(next)) {
      const oldEntry = prev[k as AssetKey];
      if (nextEntry?.url && nextEntry.url !== oldEntry?.url) {
        try {
          useGLTF.preload(nextEntry.url);
        } catch {
          // ignore preload errors
        }
      }
    }

    set((s) => ({
      overrides: next,
      manifestVersion: s.manifestVersion + 1,
    }));
  },
}));

export function applyAssetManifest(raw: Record<string, AssetOverrideEntry> | null | undefined): void {
  useAssetStore.getState().applyManifest(raw);
}

export async function fetchAndApplyAssetManifest(): Promise<void> {
  try {
    const res = await fetch('/api/assets/manifest', { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as {
      ok?: boolean;
      overrides?: Record<string, AssetOverrideEntry>;
    };
    if (data?.overrides) {
      applyAssetManifest(data.overrides);
    }
  } catch {
    // Offline fallback uses built-in /models/*.glb
  }
}

export function resolveAssetModelFromEntry(
  assetKey: AssetKey,
  entry?: AssetOverrideEntry
): ResolvedAssetModel {
  if (entry && entry.url) {
    return {
      url: entry.url,
      scale: Number.isFinite(entry.scale) && entry.scale > 0 ? entry.scale : 1,
      offsetY: Number.isFinite(entry.offsetY) ? entry.offsetY : 0,
      rotationYRad: ((Number.isFinite(entry.rotationY) ? entry.rotationY : 0) * Math.PI) / 180,
      isCustom: true,
      versionId: entry.versionId,
    };
  }
  return {
    url: ASSET_DEFAULT_PATHS[assetKey],
    scale: 1,
    offsetY: 0,
    rotationYRad: 0,
    isCustom: false,
    versionId: null,
  };
}

/**
 * React hook returning the currently active .glb URL & custom transform for any AssetKey.
 * Automatically triggers a clean re-render when Admin swaps or resets that asset live!
 */
export function useAssetModel(assetKey: AssetKey): ResolvedAssetModel {
  const entry = useAssetStore((s) => s.overrides[assetKey]);
  return resolveAssetModelFromEntry(assetKey, entry);
}

/**
 * Wraps a loaded GLTF scene with the Admin-configured custom scale / offsetY / rotationY
 * ONLY when a custom non-identity transform is active (0 overhead for default models).
 * Works uniformly for both <primitive> clones and InstancedMesh part extractors!
 */
export function applyCustomSceneTransform(
  scene: THREE.Object3D,
  model: ResolvedAssetModel
): THREE.Object3D {
  if (
    !model.isCustom ||
    (Math.abs(model.scale - 1) < 0.0005 &&
      Math.abs(model.offsetY) < 0.0005 &&
      Math.abs(model.rotationYRad) < 0.0005)
  ) {
    return scene;
  }
  const wrapper = new THREE.Group();
  const child = SkeletonUtils.clone(scene);
  child.position.y += model.offsetY;
  child.rotation.y += model.rotationYRad;
  child.scale.multiplyScalar(model.scale);
  wrapper.add(child);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

/**
 * Loads the active .glb (default or live Admin skin override) and applies any configured
 * custom scale / offsetY / rotationY in one memoized hook call.
 */
export function useResolvedAssetScene(assetKey: AssetKey): THREE.Object3D {
  const model = useAssetModel(assetKey);
  const { scene } = useGLTF(model.url);
  return useMemo(
    () => applyCustomSceneTransform(scene, model),
    [scene, model.isCustom, model.scale, model.offsetY, model.rotationYRad]
  );
}
