import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MAX_CACHED_WEAPON_GLBS = 48;
const weaponGlbCache = new Map<string, Promise<THREE.Object3D>>();
const sharedWeaponGlbLoader = new GLTFLoader();

/**
 * Loads and caches standalone weapon/item .glb scenes by URL with a bounded LRU map.
 * Callers MUST clone the returned Object3D before mutating transforms/materials.
 */
export function loadCachedWeaponGlb(url: string): Promise<THREE.Object3D> {
  const existing = weaponGlbCache.get(url);
  if (existing) {
    // Refresh LRU order
    weaponGlbCache.delete(url);
    weaponGlbCache.set(url, existing);
    return existing;
  }

  const promise = new Promise<THREE.Object3D>((resolve, reject) => {
    sharedWeaponGlbLoader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => {
        weaponGlbCache.delete(url);
        reject(err);
      }
    );
  });

  if (weaponGlbCache.size >= MAX_CACHED_WEAPON_GLBS) {
    const oldestKey = weaponGlbCache.keys().next().value;
    if (oldestKey !== undefined) {
      weaponGlbCache.delete(oldestKey);
    }
  }
  weaponGlbCache.set(url, promise);
  return promise;
}

export interface ClonedWeaponScene {
  clone: THREE.Object3D;
  materials: THREE.Material[];
  stdMaterials: THREE.MeshStandardMaterial[];
  meshes: THREE.Mesh[];
}

/**
 * Deep-clones a cached weapon/item GLB scene along with owned materials so callers can
 * safely adjust opacity/emissive/shadows and dispose every cloned material on swap/unmount.
 */
export function cloneWeaponSceneWithMaterials(
  source: THREE.Object3D,
  options?: {
    castShadows?: boolean;
    transparent?: boolean;
    tintHex?: string;
    emissiveHex?: string;
    emissiveIntensity?: number;
  }
): ClonedWeaponScene {
  const castShadows = options?.castShadows ?? true;
  const transparent = options?.transparent ?? false;
  const tintHex = options?.tintHex?.trim() || '';
  const emissiveHex = options?.emissiveHex?.trim() || '';
  const emissiveIntensity = options?.emissiveIntensity;

  const clone = source.clone(true);
  const materials: THREE.Material[] = [];
  const stdMaterials: THREE.MeshStandardMaterial[] = [];
  const meshes: THREE.Mesh[] = [];

  clone.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = castShadows;
      mesh.receiveShadow = castShadows;
      meshes.push(mesh);

      const cloneOne = (m: THREE.Material) => {
        const copy = m.clone();
        materials.push(copy);
        if (copy instanceof THREE.MeshStandardMaterial) {
          copy.flatShading = false;
          if (transparent) {
            copy.transparent = true;
            copy.opacity = 1.0;
          }
          if (tintHex) {
            copy.color.set(tintHex);
          }
          if (emissiveHex) {
            copy.emissive.set(emissiveHex);
            if (typeof emissiveIntensity === 'number') {
              copy.emissiveIntensity = Math.max(copy.emissiveIntensity, emissiveIntensity);
            }
          }
          copy.needsUpdate = true;
          stdMaterials.push(copy);
        }
        return copy;
      };

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneOne);
      } else if (mesh.material) {
        mesh.material = cloneOne(mesh.material);
      }
    }
  });

  return { clone, materials, stdMaterials, meshes };
}

export function disposeClonedWeaponMaterials(materials: THREE.Material[]): void {
  for (let i = 0; i < materials.length; i++) {
    materials[i].dispose();
  }
}
