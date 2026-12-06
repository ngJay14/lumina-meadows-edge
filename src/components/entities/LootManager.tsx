import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { DroppedItem, WeaponData } from '../../types/game';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { RARITY_COLORS } from '../../data/weapons';
import { getWeaponDisplayName } from '../../data/perks';
import { useResolvedAssetScene } from '../../store/useAssetStore';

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

  const nearbyLootId = useGameStore((s) => s.nearbyLootId);
  const language = useGameStore((s) => s.language);

  const beamColor =
    item.type === 'WEAPON' && item.weapon
      ? RARITY_COLORS[item.weapon.rarity]
      : item.type === 'ITEM'
      ? '#38bdf8'
      : item.type === 'POTION'
      ? '#4ade80'
      : '#fb923c';

  useFrame((state, rawDelta) => {
    if (pickedRef.current) return;
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const now = performance.now();
    const age = (now - item.createdAt) / 1000;
    const p = gameRefs.playerVisualPosition;

    const canMagnet = !store.gameOver && !store.isSpectating && !store.pvpMatchEnded;

    // Parabolic drop arc over first 0.45s
    if (age < 0.45 && item.spawnOrigin) {
      const k = age / 0.45;
      const x = THREE.MathUtils.lerp(item.spawnOrigin[0], item.position[0], k);
      const z = THREE.MathUtils.lerp(item.spawnOrigin[2], item.position[2], k);
      const arcY = Math.sin(k * Math.PI) * 2.1 + 0.35;
      posRef.current.set(x, arcY, z);
    } else {
      // Smooth damped magnet pull for Embers & Potions within 2.5m (living player only)
      if (canMagnet && (item.type === 'EMBER' || item.type === 'POTION')) {
        const dx = p.x - posRef.current.x;
        const dz = p.z - posRef.current.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.5) {
          posRef.current.x = THREE.MathUtils.damp(posRef.current.x, p.x, 12, dt);
          posRef.current.z = THREE.MathUtils.damp(posRef.current.z, p.z, 12, dt);
          posRef.current.y = THREE.MathUtils.damp(posRef.current.y, 0.9, 12, dt);
          if (dist < 0.7) {
            pickedRef.current = true;
            useGameStore.getState().pickupItem(item.id);
            return;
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
    }
    if (meshRef.current) {
      meshRef.current.rotation.y += dt * 2.1;
    }
  });

  const isWeapon = item.type === 'WEAPON' && item.weapon;
  const isBagItem = item.type === 'ITEM';
  const showPrompt = (isWeapon || isBagItem) && nearbyLootId === item.id;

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
        {item.type === 'EMBER' && (
          <mesh>
            <octahedronGeometry args={[0.22, 0]} />
            <meshStandardMaterial
              color="#fb923c"
              emissive="#f97316"
              emissiveIntensity={2.2}
              flatShading
            />
          </mesh>
        )}

        {item.type === 'POTION' && (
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
        )}

        {isWeapon && item.weapon && (
          <DroppedWeaponGlb weapon={item.weapon} beamColor={beamColor} />
        )}

        {isBagItem && (
          <mesh>
            <icosahedronGeometry args={[0.26, 0]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#0284c7"
              emissiveIntensity={1.5}
              flatShading
            />
          </mesh>
        )}
      </group>

      {/* Pickup Tooltip for nearby weapon or dropped item (< 2.0m) */}
      {showPrompt && (item.weapon || isBagItem) && (
        <Html position={[0, 1.55, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div
            className="px-2.5 py-1.5 rounded-lg bg-stone-950/92 border text-xs font-semibold whitespace-nowrap shadow-xl backdrop-blur-sm"
            style={{ borderColor: beamColor }}
          >
            <span className="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-amber-500/25 border border-amber-400 text-amber-200 font-bold">
              F
            </span>
            {item.weapon ? (
              <>
                <span style={{ color: beamColor }}>{getWeaponDisplayName(item.weapon, language)}</span>
                <span className="ml-1.5 text-stone-300">(+{item.weapon.damageBonus} ATK)</span>
                {item.weapon.maxDurability ? (
                  <span className="ml-1.5 text-amber-300">
                    [{item.weapon.currentDurability ?? item.weapon.maxDurability}/{item.weapon.maxDurability}]
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <span style={{ color: beamColor }}>{item.itemId || 'Item'}</span>
                <span className="ml-1.5 text-stone-200">×{item.qty ?? item.amount ?? 1}</span>
              </>
            )}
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
      if (item.type !== 'WEAPON' && item.type !== 'ITEM') continue;
      const d = Math.hypot(p.x - item.position[0], p.z - item.position[2]);
      if (d < bestDist) {
        bestDist = d;
        closestId = item.id;
      }
    }

    // Solo despawn sweep for expired world drops
    if (store.mode === 'SOLO') {
      const nowEpoch = Date.now();
      const hasExpired = store.droppedItems.some((it) => it.despawnAt && nowEpoch >= it.despawnAt);
      if (hasExpired) {
        useGameStore.setState((s) => ({
          droppedItems: s.droppedItems.filter((it) => !it.despawnAt || nowEpoch < it.despawnAt),
        }));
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
