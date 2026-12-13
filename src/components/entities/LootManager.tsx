import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { DroppedItem, WeaponData } from '../../types/game';
import { canPlayerFitDroppedItem, useGameStore } from '../../store/useGameStore';
import { getLiveGameConfig } from '../../data/gameConfig';
import { gameRefs } from '../../store/gameRefs';
import { RARITY_COLORS } from '../../data/weapons';
import { getWeaponDisplayName } from '../../data/perks';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import {
  getLiveItemAssetById,
  getLivePrimaryCurrency,
  resolveItemDefForWeapon,
} from '../../store/useItemAssetStore';
import { AmbientVfxRig } from '../canvas/AmbientVfxRig';
import {
  cloneWeaponSceneWithMaterials,
  disposeClonedWeaponMaterials,
  loadCachedWeaponGlb,
} from '../../utils/weaponGlbCache';

function CustomDroppedGlb({ url, scale = 0.85, colorHex }: { url: string; scale?: number; colorHex?: string }) {
  const [loaded, setLoaded] = useState<THREE.Object3D | null>(null);
  useEffect(() => {
    let alive = true;
    let ownedMats: THREE.Material[] = [];
    loadCachedWeaponGlb(url)
      .then((s) => {
        if (!alive) return;
        const cloned = cloneWeaponSceneWithMaterials(s, { castShadows: true });
        ownedMats = cloned.materials;
        setLoaded(cloned.clone);
      })
      .catch(() => {
        if (alive) setLoaded(null);
      });
    return () => {
      alive = false;
      disposeClonedWeaponMaterials(ownedMats);
    };
  }, [url]);

  if (!loaded) {
    return (
      <mesh>
        <octahedronGeometry args={[0.24, 0]} />
        <meshStandardMaterial color={colorHex || '#c084fc'} emissive={colorHex || '#a855f7'} emissiveIntensity={1.6} />
      </mesh>
    );
  }
  return (
    <group scale={scale}>
      <primitive object={loaded} />
    </group>
  );
}

function DroppedWeaponGlb({ weapon, beamColor }: { weapon: WeaponData; beamColor: string }) {
  const scene = useResolvedAssetScene(weapon.type === 'BOW' ? 'weapon_bow' : 'weapon_sword');

  const { cloned, ownedMats } = useMemo(() => {
    const c = scene.clone(true);
    const mats: THREE.Material[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          mats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            if (copy.name.startsWith('Mat_Sword_Silver') || copy.name.startsWith('Mat_Bow_Wood')) {
              copy.color.set(weapon.colorHex);
              copy.emissive.set(beamColor);
              copy.emissiveIntensity = 0.85;
            }
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });
    return { cloned: c, ownedMats: mats };
  }, [scene, weapon.colorHex, beamColor]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  const scale = weapon.type === 'GREATSWORD' ? 1.1 : weapon.type === 'BOW' ? 0.88 : 0.85;
  return (
    <group rotation={[0, 0, Math.PI / 5]} scale={scale}>
      <primitive object={cloned} />
    </group>
  );
}

function LootItemMesh({ item }: { item: DroppedItem }) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Group>(null);
  const posRef = useRef(
    new THREE.Vector3(...(item.spawnOrigin ?? item.position))
  );
  const pickedRef = useRef(false);
  const blockedUntilRef = useRef(0);

  const nearbyLootId = useGameStore((s) => s.nearbyLootId);
  const language = useGameStore((s) => s.language);

  const itemDef =
    item.itemId
      ? getLiveItemAssetById(item.itemId)
      : item.type === 'WEAPON' && item.weapon
        ? resolveItemDefForWeapon(item.weapon)
        : item.type === 'POTION'
          ? getLiveItemAssetById('item_health_potion')
          : undefined;
  const resolvedWeaponModelUrl =
    item.type === 'WEAPON' && item.weapon
      ? item.weapon.modelUrl || itemDef?.modelUrl || itemDef?.defaultModelPath || undefined
      : undefined;
  const primaryCur = getLivePrimaryCurrency();
  const beamColor =
    item.type === 'WEAPON' && item.weapon
      ? RARITY_COLORS[item.weapon.rarity]
      : item.type === 'POTION'
      ? '#4ade80'
      : item.type === 'MANA_STONE' || item.type === 'ITEM'
      ? itemDef?.colorHex || item.colorHex || '#c084fc'
      : primaryCur.colorHex || '#facc15';

  useFrame((state, rawDelta) => {
    if (pickedRef.current) return;
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.05);
    const now = performance.now();
    const age = (now - item.createdAt) / 1000;
    const p = gameRefs.playerVisualPosition;

    const canMagnet = !store.gameOver && !store.isSpectating && !store.pvpMatchEnded;
    const isAutoMagnetType =
      item.type === 'EMBER' ||
      item.type === 'CURRENCY' ||
      item.type === 'POTION' ||
      item.type === 'MANA_STONE' ||
      item.type === 'ITEM';

    // If inventory slot just freed up (e.g. player dropped an item), clear retry cooldown immediately
    // so nearby Mana Stones / consumables fly straight into the bag without waiting!
    if (blockedUntilRef.current > 0 && isAutoMagnetType && canPlayerFitDroppedItem(store.player, item)) {
      blockedUntilRef.current = 0;
    }

    // Parabolic drop arc (extends smoothly when drifting from water onto dry shore!)
    const travelDist = item.spawnOrigin
      ? Math.hypot(item.position[0] - item.spawnOrigin[0], item.position[2] - item.spawnOrigin[2])
      : 0;
    const arcDuration = Math.min(1.25, Math.max(0.45, 0.45 + Math.max(0, travelDist - 1.8) * 0.085));
    const arcPeakY = 2.1 + Math.min(1.6, Math.max(0, travelDist - 1.8) * 0.14);

    if (age < arcDuration && item.spawnOrigin) {
      const k = age / arcDuration;
      const x = THREE.MathUtils.lerp(item.spawnOrigin[0], item.position[0], k);
      const z = THREE.MathUtils.lerp(item.spawnOrigin[2], item.position[2], k);
      const arcY = Math.sin(k * Math.PI) * arcPeakY + 0.35;
      posRef.current.set(x, arcY, z);
    } else {
      // Smooth damped magnet pull for Currency, Mana Stones, Potions & Consumable Items within 2.6m
      if (canMagnet && isAutoMagnetType && now >= blockedUntilRef.current) {
        const dx = p.x - posRef.current.x;
        const dz = p.z - posRef.current.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.6) {
          posRef.current.x = THREE.MathUtils.damp(posRef.current.x, p.x, 12, dt);
          posRef.current.z = THREE.MathUtils.damp(posRef.current.z, p.z, 12, dt);
          posRef.current.y = THREE.MathUtils.damp(posRef.current.y, 0.9, 12, dt);
          if (dist < 0.7) {
            const picked = store.pickupItem(item.id);
            if (picked) {
              pickedRef.current = true;
              return;
            }
            // Inventory full: do NOT permanently lock pickedRef; back off briefly until a slot is freed
            blockedUntilRef.current = now + 2200;
          }
        } else {
          posRef.current.x = THREE.MathUtils.damp(posRef.current.x, item.position[0], 10, dt);
          posRef.current.z = THREE.MathUtils.damp(posRef.current.z, item.position[2], 10, dt);
          const targetY = 0.42 + Math.sin(state.clock.elapsedTime * 3.2 + item.position[0]) * 0.14;
          posRef.current.y = THREE.MathUtils.damp(posRef.current.y, targetY, 12, dt);
        }
      } else {
        posRef.current.x = THREE.MathUtils.damp(posRef.current.x, item.position[0], 10, dt);
        posRef.current.z = THREE.MathUtils.damp(posRef.current.z, item.position[2], 10, dt);
        const targetY = 0.52 + Math.sin(state.clock.elapsedTime * 2.8 + item.position[2]) * 0.16;
        posRef.current.y = THREE.MathUtils.damp(posRef.current.y, targetY, 12, dt);
      }
    }

    if (groupRef.current) {
      groupRef.current.position.copy(posRef.current);
      // Zero-allocation blink warning during final seconds before despawn
      const despawnSec = getLiveGameConfig().inventory.dropDespawnSec;
      if (despawnSec > 0) {
        const remaining = despawnSec - age;
        const warnWindow = Math.min(10, despawnSec * 0.25);
        if (remaining > 0 && remaining <= warnWindow) {
          const freq = remaining < 3 ? 28 : 14;
          groupRef.current.visible = Math.sin(age * freq) > -0.35;
        } else {
          groupRef.current.visible = true;
        }
      } else {
        groupRef.current.visible = true;
      }
    }
    if (meshRef.current) {
      meshRef.current.rotation.y += dt * 2.1;
    }
  });

  const isWeapon = item.type === 'WEAPON' && item.weapon;
  const showPrompt = isWeapon && nearbyLootId === item.id;

  return (
    <group ref={groupRef} position={item.position}>
      {/* Vertical Loot Beam */}
      <mesh position={[0, isWeapon ? 2.1 : 1.0, 0]}>
        <cylinderGeometry args={[isWeapon ? 0.08 : 0.04, isWeapon ? 0.24 : 0.12, isWeapon ? 4.4 : 2.1, 8, 1, true]} />
        <meshBasicMaterial
          color={beamColor}
          transparent
          opacity={isWeapon ? 0.42 : 0.26}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Base halo ring */}
      <mesh position={[0, -0.32, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.25, isWeapon ? 0.56 : 0.38, 16]} />
        <meshBasicMaterial color={beamColor} transparent opacity={0.65} side={THREE.DoubleSide} />
      </mesh>

      <group ref={meshRef}>
        {(item.type === 'EMBER' || item.type === 'CURRENCY') && (
          primaryCur.modelUrl ? (
            <CustomDroppedGlb
              url={primaryCur.modelUrl}
              scale={primaryCur.transform?.defaultScale ?? 0.85}
              colorHex={primaryCur.colorHex}
            />
          ) : (
            <mesh>
              <octahedronGeometry args={[0.24, 0]} />
              <meshStandardMaterial
                color={primaryCur.colorHex || '#facc15'}
                emissive={primaryCur.colorHex || '#f59e0b'}
                emissiveIntensity={2.0}
                flatShading
              />
            </mesh>
          )
        )}

        {(item.type === 'MANA_STONE' || item.type === 'ITEM') && (
          (itemDef?.modelUrl || item.modelUrl) ? (
            <CustomDroppedGlb
              url={itemDef?.modelUrl || item.modelUrl || ''}
              scale={itemDef?.transform?.defaultScale ?? 0.85}
              colorHex={beamColor}
            />
          ) : item.type === 'MANA_STONE' ? (
            <group>
              <mesh>
                <octahedronGeometry args={[0.26, 0]} />
                <meshStandardMaterial
                  color={beamColor}
                  emissive={beamColor}
                  emissiveIntensity={1.8}
                  roughness={0.2}
                  metalness={0.35}
                />
              </mesh>
            </group>
          ) : (
            <group>
              <mesh>
                <dodecahedronGeometry args={[0.22, 0]} />
                <meshStandardMaterial
                  color={beamColor}
                  emissive={beamColor}
                  emissiveIntensity={1.2}
                  flatShading
                />
              </mesh>
              <mesh position={[0, 0.22, 0]}>
                <cylinderGeometry args={[0.07, 0.09, 0.12, 6]} />
                <meshStandardMaterial color="#e5e7eb" flatShading />
              </mesh>
            </group>
          )
        )}

        {item.type === 'POTION' && (
          (itemDef?.modelUrl || item.modelUrl) ? (
            <CustomDroppedGlb
              url={itemDef?.modelUrl || item.modelUrl || ''}
              scale={itemDef?.transform?.defaultScale ?? 0.85}
              colorHex={itemDef?.colorHex || '#ef4444'}
            />
          ) : (
            <group>
              <mesh>
                <dodecahedronGeometry args={[0.24, 0]} />
                <meshStandardMaterial
                  color="#ef4444"
                  emissive="#dc2626"
                  emissiveIntensity={1.2}
                  flatShading
                />
              </mesh>
              <mesh position={[0, 0.24, 0]}>
                <cylinderGeometry args={[0.08, 0.1, 0.14, 6]} />
                <meshStandardMaterial color="#e5e7eb" flatShading />
              </mesh>
            </group>
          )
        )}

        {isWeapon && item.weapon && (
          resolvedWeaponModelUrl ? (
            <CustomDroppedGlb
              url={resolvedWeaponModelUrl}
              scale={itemDef?.transform?.defaultScale ?? (item.weapon.type === 'GREATSWORD' ? 1.05 : 0.88)}
              colorHex={item.weapon.colorHex || beamColor}
            />
          ) : (
            <DroppedWeaponGlb weapon={item.weapon} beamColor={beamColor} />
          )
        )}
      </group>

      {itemDef?.ambientVfx && itemDef.ambientVfx.preset !== 'NONE' && (
        <AmbientVfxRig vfx={itemDef.ambientVfx} scale={0.55} baseYOffset={-0.35} />
      )}

      {/* Pickup Tooltip for nearby weapon (< 2.0m) */}
      {showPrompt && item.weapon && (
        <Html position={[0, 1.55, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div
            className="px-2.5 py-1.5 rounded-lg bg-stone-950/92 border text-xs font-semibold whitespace-nowrap shadow-xl backdrop-blur-sm"
            style={{ borderColor: beamColor }}
          >
            <span className="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-amber-500/25 border border-amber-400 text-amber-200 font-bold">
              F
            </span>
            <span style={{ color: beamColor }}>{getWeaponDisplayName(item.weapon, language)}</span>
            <span className="ml-1.5 text-stone-300">(+{item.weapon.damageBonus} ATK)</span>
          </div>
        </Html>
      )}
    </group>
  );
}

export function LootManager() {
  const droppedItems = useGameStore((s) => s.droppedItems);
  const lastScanRef = useRef(0);

  // Throttled nearest-weapon scan (12.5Hz) for [F] pickup prompt — zero unnecessary work per frame
  useFrame(() => {
    const now = performance.now();
    if (now - lastScanRef.current < 80) return;
    lastScanRef.current = now;

    const store = useGameStore.getState();
    if (store.gameOver || store.isSpectating || store.pvpMatchEnded) {
      if (store.nearbyLootId !== null) store.setNearbyLootId(null);
      return;
    }
    const p = gameRefs.playerPosition;
    let closestId: string | null = null;
    let bestDist = 2.05;

    for (const item of store.droppedItems) {
      if (item.type !== 'WEAPON') continue;
      const d = Math.hypot(p.x - item.position[0], p.z - item.position[2]);
      if (d < bestDist) {
        bestDist = d;
        closestId = item.id;
      }
    }

    store.setNearbyLootId(closestId);
  });

  return (
    <group>
      {droppedItems.map((item) => (
        <LootItemMesh key={item.id} item={item} />
      ))}
    </group>
  );
}
