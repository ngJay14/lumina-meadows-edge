import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  createNpcRuntimeState,
  endNpcInteraction,
  localizeText,
  startNpcInteraction,
  stepNpcRoam,
  type NpcRuntimeState,
} from '../../../shared/index.mjs';
import {
  getManifestNpcs,
  getManifestStores,
  getManifestZoneNpcPlacements,
  subscribeWorldManifest,
  type StoreDefinition,
} from '../../data/worldManifest';
import { gameRefs } from '../../store/gameRefs';
import { useGameStore } from '../../store/useGameStore';
import { usePhase6Store } from '../../store/usePhase6Store';

const INTERACT_RANGE_M = 4.2;

function NpcAvatarMesh({
  npc,
  lang,
  isNear,
}: {
  npc: NpcRuntimeState;
  lang: 'vi' | 'en';
  isNear: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Mesh>(null);
  const isMerchant = npc.npcRoles.includes('MERCHANT') || npc.npcRoles.includes('BLACKSMITH_REPAIR');

  useFrame((state) => {
    if (!groupRef.current) return;
    groupRef.current.position.set(npc.x, 0, npc.z);
    groupRef.current.rotation.y = npc.facingY;
    if (bodyRef.current) {
      const bob = npc.isMoving
        ? Math.abs(Math.sin(state.clock.elapsedTime * 7.5)) * 0.1
        : Math.sin(state.clock.elapsedTime * 2.2) * 0.03;
      bodyRef.current.position.y = 0.95 + bob;
    }
  });

  const cloakHex = isMerchant ? '#d97706' : '#0284c7';
  const badgeText = isMerchant
    ? lang === 'vi'
      ? '⚒️ Thương Nhân & Thợ Rèn'
      : '⚒️ Merchant & Blacksmith'
    : lang === 'vi'
    ? '📜 Học Giả & Sự Kiện'
    : '📜 Lore & Events';

  return (
    <group ref={groupRef} position={[npc.x, 0, npc.z]} rotation={[0, npc.facingY, 0]}>
      {/* Safe Aura Ring (safe_aura_radius_m) */}
      {npc.safeAuraRadiusM > 0 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
          <ringGeometry args={[Math.max(0.5, npc.safeAuraRadiusM - 0.14), npc.safeAuraRadiusM, 40]} />
          <meshBasicMaterial color={isMerchant ? '#fbbf24' : '#38bdf8'} transparent opacity={0.22} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Stylized Invulnerable NPC Figure */}
      <mesh ref={bodyRef} position={[0, 0.95, 0]} castShadow receiveShadow>
        <capsuleGeometry args={[0.34, 0.78, 8, 12]} />
        <meshStandardMaterial color={cloakHex} roughness={0.55} metalness={0.18} />
      </mesh>
      <mesh position={[0, 1.72, 0]} castShadow>
        <sphereGeometry args={[0.24, 12, 12]} />
        <meshStandardMaterial color="#fde68a" roughness={0.65} />
      </mesh>
      {/* Floating Invulnerable Nameplate */}
      <Html position={[0, 2.35, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
        <div
          className={`pointer-events-none select-none whitespace-nowrap rounded-lg border px-2 py-0.5 text-center shadow-md backdrop-blur-sm ${
            isNear
              ? 'bg-amber-950/90 border-amber-400 text-amber-100 scale-105'
              : 'bg-stone-950/75 border-stone-600/70 text-stone-100'
          }`}
        >
          <div className="text-[11px] font-bold leading-tight">{localizeText(npc.name, lang)}</div>
          <div className="text-[9px] text-amber-300/90 leading-tight">{badgeText}</div>
        </div>
      </Html>
    </group>
  );
}

function WorldStructureStoreMesh({
  store,
  lang,
  isNear,
}: {
  store: StoreDefinition;
  lang: 'vi' | 'en';
  isNear: boolean;
}) {
  const crystalRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (crystalRef.current) {
      crystalRef.current.rotation.y = state.clock.elapsedTime * 0.9;
      crystalRef.current.position.y = 1.8 + Math.sin(state.clock.elapsedTime * 2.5) * 0.14;
    }
  });

  return (
    <group position={[store.posX, 0, store.posZ]}>
      {/* Base Pedestal */}
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.85, 1.05, 1.1, 8]} />
        <meshStandardMaterial color="#44403c" roughness={0.75} metalness={0.2} />
      </mesh>
      {/* Floating Exchange Crystal */}
      <mesh ref={crystalRef} position={[0, 1.8, 0]} castShadow>
        <octahedronGeometry args={[0.52, 0]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={1.1}
          roughness={0.2}
          metalness={0.4}
        />
      </mesh>
      <Html position={[0, 2.75, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
        <div
          className={`pointer-events-none select-none whitespace-nowrap rounded-lg border px-2 py-0.5 text-center shadow-md backdrop-blur-sm ${
            isNear
              ? 'bg-amber-950/90 border-amber-400 text-amber-100'
              : 'bg-stone-950/75 border-amber-500/50 text-amber-100'
          }`}
        >
          <div className="text-[11px] font-bold">💎 {localizeText(store.name, lang)}</div>
        </div>
      </Html>
    </group>
  );
}

export function WorldNpcsAndStores() {
  const language = useGameStore((s) => s.language);
  const playerHp = useGameStore((s) => s.player.currentHp);
  const started = useGameStore((s) => s.started);
  const activeNpcPlacementId = usePhase6Store((s) => s.activeNpcPlacementId);
  const nearbyTarget = usePhase6Store((s) => s.nearbyTarget);
  const modalOpen = usePhase6Store((s) => s.modalOpen);

  const lang: 'vi' | 'en' = language === 'en' ? 'en' : 'vi';

  const [manifestTick, setManifestTick] = useState(0);
  useEffect(() => subscribeWorldManifest(() => setManifestTick((t) => t + 1)), []);

  // Build mutable NPC runtime states from compiled manifest
  const npcRuntimes = useMemo<NpcRuntimeState[]>(() => {
    void manifestTick;
    const npcs = getManifestNpcs();
    const placements = getManifestZoneNpcPlacements();
    const byId = new Map(npcs.map((n) => [n.id, n]));
    return placements.map((pl) => createNpcRuntimeState(pl, byId.get(pl.npcId) || { id: pl.npcId }));
  }, [manifestTick]);

  const worldStores = useMemo<StoreDefinition[]>(() => {
    void manifestTick;
    return getManifestStores().filter((s) => s.placementType === 'WORLD_STRUCTURE');
  }, [manifestTick]);

  // Auto-close NPC dialogue / Store immediately if player takes damage!
  const prevHpRef = useRef<number>(playerHp);
  useEffect(() => {
    if (playerHp < prevHpRef.current && usePhase6Store.getState().modalOpen) {
      usePhase6Store.getState().forceCloseOnPlayerDamage();
    }
    prevHpRef.current = playerHp;
  }, [playerHp]);

  // Pause & face player while interacting
  useEffect(() => {
    const px = gameRefs.playerVisualPosition.x;
    const pz = gameRefs.playerVisualPosition.z;
    for (let i = 0; i < npcRuntimes.length; i++) {
      const npc = npcRuntimes[i];
      if (modalOpen && activeNpcPlacementId === npc.placementId) {
        startNpcInteraction(npc, 'local', px, pz);
      } else {
        endNpcInteraction(npc, 'local');
      }
    }
  }, [modalOpen, activeNpcPlacementId, npcRuntimes]);

  // Bind [F] key to interact with nearest NPC or World Store
  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'KeyF' && !e.repeat) {
        const st = usePhase6Store.getState();
        if (st.modalOpen) return;
        const near = st.nearbyTarget;
        if (!near) return;
        if (near.kind === 'NPC' && near.placementId) {
          void st.openNpcInteraction(near.placementId, near.id, near.storeId ?? null);
        } else if (near.kind === 'WORLD_STORE') {
          st.openWorldStore(near.id);
        }
      } else if (e.code === 'Escape') {
        const st = usePhase6Store.getState();
        if (st.modalOpen) st.closeNpcOrStoreModal();
        if (st.eventsModalOpen) st.setEventsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started]);

  // Zero-allocation per-frame NPC roam stepping & proximity check
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const nowMs = Date.now();
    const px = gameRefs.playerVisualPosition.x;
    const pz = gameRefs.playerVisualPosition.z;

    let bestDistSq = INTERACT_RANGE_M * INTERACT_RANGE_M;
    let bestNpc: NpcRuntimeState | null = null;
    let bestStore: StoreDefinition | null = null;

    for (let i = 0; i < npcRuntimes.length; i++) {
      const npc = npcRuntimes[i];
      stepNpcRoam(npc, dt, nowMs);
      const dx = npc.x - px;
      const dz = npc.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        bestNpc = npc;
        bestStore = null;
      }
    }

    for (let i = 0; i < worldStores.length; i++) {
      const st = worldStores[i];
      const dx = st.posX - px;
      const dz = st.posZ - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        bestNpc = null;
        bestStore = st;
      }
    }

    const phase6 = usePhase6Store.getState();
    if (bestNpc) {
      phase6.setNearbyTarget({
        kind: 'NPC',
        id: bestNpc.npcId,
        placementId: bestNpc.placementId,
        name: bestNpc.name,
        storeId: bestNpc.storeId,
      });
    } else if (bestStore) {
      phase6.setNearbyTarget({
        kind: 'WORLD_STORE',
        id: bestStore.id,
        name: bestStore.name,
        storeId: bestStore.id,
      });
    } else if (phase6.nearbyTarget !== null) {
      phase6.setNearbyTarget(null);
    }
  });

  return (
    <group name="phase6-npcs-and-stores">
      {npcRuntimes.map((npc) => (
        <NpcAvatarMesh
          key={npc.placementId}
          npc={npc}
          lang={lang}
          isNear={nearbyTarget?.kind === 'NPC' && nearbyTarget.placementId === npc.placementId}
        />
      ))}
      {worldStores.map((st) => (
        <WorldStructureStoreMesh
          key={st.id}
          store={st}
          lang={lang}
          isNear={nearbyTarget?.kind === 'WORLD_STORE' && nearbyTarget.id === st.id}
        />
      ))}
    </group>
  );
}
