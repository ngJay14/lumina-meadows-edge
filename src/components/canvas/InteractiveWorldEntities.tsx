import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import {
  AirdropChestEntity,
  BearTrapEntity,
  ExplosivePodEntity,
  ForgeAltarPlacement,
  SmokeCloudEntity,
  WindShrineEntity,
} from '../../types/game';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import {
  getActiveForgeAltars,
  getActiveWorldHalfSize,
  isPointBlockedBySolidObstacle,
} from '../../data/worldLayout';
import { multiplayerClient } from '../../net/multiplayerClient';
import { tr } from '../../i18n/translations';
import { getStreamConfig, isWithinStreamRadius } from '../../utils/mapStreamer';
import { detectTouchDevice } from '../../utils/mobile';
import { buildOpenWorldPortals, TeleportPortalNode } from '../../data/portals';

const IS_MOBILE_TOUCH = detectTouchDevice();

const FORGE_ALTAR_GLB = '/models/forge_altar.glb';
const AIRDROP_CHEST_GLB = '/models/airdrop_chest.glb';
const EXPLOSIVE_POD_GLB = '/models/explosive_pod.glb';
const WIND_SHRINE_GLB = '/models/wind_shrine.glb';
const BEAR_TRAP_GLB = '/models/bear_trap.glb';
const TELEPORT_PORTAL_GLB = '/models/teleport_portal.glb';
const VFX_SMOKE_GLB = '/models/vfx/vfx_smoke_cloud.glb';
const VFX_TRAP_ROOT_GLB = '/models/vfx/vfx_trap_root.glb';
const VFX_AIRDROP_BEAM_GLB = '/models/vfx/vfx_airdrop_beam.glb';
const VFX_WIND_BUFF_GLB = '/models/vfx/vfx_wind_buff.glb';

function prepareVfxMaterials(
  root: THREE.Object3D,
  opts: { transparent?: boolean; doubleSide?: boolean } = {}
): THREE.Material[] {
  const owned: THREE.Material[] = [];
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = false;
      m.receiveShadow = false;
      const cloneOne = (mat: THREE.Material) => {
        const copy = mat.clone();
        owned.push(copy);
        if (copy instanceof THREE.MeshStandardMaterial) {
          copy.flatShading = false;
          if (opts.doubleSide) copy.side = THREE.DoubleSide;
          if (opts.transparent) {
            copy.transparent = true;
            copy.depthWrite = false;
          }
          copy.needsUpdate = true;
        }
        return copy;
      };
      m.material = Array.isArray(m.material) ? m.material.map(cloneOne) : cloneOne(m.material);
    }
  });
  return owned;
}

function ForgeAltarInstance({
  altar,
  sourceScene,
  isNear,
}: {
  altar: ForgeAltarPlacement;
  sourceScene: THREE.Object3D;
  isNear: boolean;
}) {
  const language = useGameStore((s) => s.language);
  const groupRef = useRef<THREE.Group>(null);
  const forgeLightRef = useRef<THREE.PointLight>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const { cloned, coalMats, ownedMats } = useMemo(() => {
    const c = sourceScene.clone(true);
    const allMats: THREE.Material[] = [];
    const coals: THREE.MeshStandardMaterial[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          allMats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            if (copy.name.includes('Coal')) coals.push(copy);
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });
    return { cloned: c, coalMats: coals, ownedMats: allMats };
  }, [sourceScene]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  useFrame((state) => {
    const store = useGameStore.getState();
    const cullR = getStreamConfig(store.graphicsQuality, IS_MOBILE_TOUCH).entityCullRadius;
    const inRange = isWithinStreamRadius(altar.x, altar.z, cullR);
    if (groupRef.current) groupRef.current.visible = inRange;
    if (!inRange) {
      if (forgeLightRef.current) {
        forgeLightRef.current.intensity = 0;
        forgeLightRef.current.visible = false;
      }
      return;
    }

    const t = state.clock.elapsedTime;
    const nf = gameRefs.nightFactor;
    const pulse = 2.8 + Math.sin(t * 5.2 + altar.x) * 0.9;
    for (let i = 0; i < coalMats.length; i++) {
      coalMats[i].emissiveIntensity = pulse + nf * 1.6;
    }
    if (forgeLightRef.current) {
      const obs = gameRefs.playerVisualPosition;
      const dx = altar.x - obs.x;
      const dz = altar.z - obs.z;
      const lightNear = dx * dx + dz * dz <= 32 * 32;
      forgeLightRef.current.visible = lightNear;
      if (lightNear) {
        const flicker = Math.sin(t * 11.5 + altar.x) * 3.5 + Math.cos(t * 19.0 + altar.z) * 2.0;
        // Warm glowing forge firelight: subtle in daytime (~10), bright welcoming beacon at night (~46)!
        forgeLightRef.current.intensity = THREE.MathUtils.lerp(10, 46, nf) + flicker * (0.35 + nf * 0.65);
      }
    }
    if (haloRef.current) {
      const s = 1 + Math.sin(t * 3.2 + altar.z) * 0.05;
      haloRef.current.scale.set(s, s, 1);
      const mat = haloRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.lerp(0.24, 0.52, nf);
    }
  });

  return (
    <group ref={groupRef} position={[altar.x, 0, altar.z]} rotation={[0, altar.rotationY, 0]}>
      <primitive object={cloned} />
      {/* Warm Forge Fire PointLight — illuminates surrounding meadow & acts as a night beacon */}
      <pointLight
        ref={forgeLightRef}
        position={[0, 2.2, 0]}
        color="#ff7e29"
        intensity={10}
        distance={18}
        decay={1.35}
      />
      {/* Subtle glowing ember aura on the ground around the Forge Altar */}
      <mesh ref={haloRef} position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.65, 2.45, 28]} />
        <meshBasicMaterial
          color="#ff8c2b"
          transparent
          opacity={0.28}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {isNear && (
        <Html position={[0, 2.35, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
          <div className="px-2.5 py-1 rounded-md bg-stone-950/92 border border-amber-400/80 text-amber-200 text-xs font-semibold whitespace-nowrap shadow-lg">
            <span className="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-amber-500/30 border border-amber-400 text-amber-100 font-bold">
              F
            </span>
            {tr(language, 'Bàn Rèn Cổ (Tàn Lửa)', 'Ancient Forge (Embers)')}
          </div>
        </Html>
      )}
    </group>
  );
}

function WindShrineInstance({
  shrine,
  shrineScene,
  buffScene,
}: {
  shrine: WindShrineEntity;
  shrineScene: THREE.Object3D;
  buffScene: THREE.Object3D;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const ribbonRef = useRef<THREE.Group>(null);
  const { clonedShrine, ring1, ring2, ownedMats } = useMemo(() => {
    const c = shrineScene.clone(true);
    const mats: THREE.Material[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          mats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) copy.flatShading = false;
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });
    return {
      clonedShrine: c,
      ring1: c.getObjectByName('Wind_Ring_1') ?? null,
      ring2: c.getObjectByName('Wind_Ring_2') ?? null,
      ownedMats: mats,
    };
  }, [shrineScene]);

  const { ribbonOnly, ribbonMats } = useMemo(() => {
    const c = buffScene.clone(true);
    const foot = c.getObjectByName('Wind_FootRings');
    if (foot) foot.visible = false;
    const mats = prepareVfxMaterials(c, { transparent: true, doubleSide: true });
    return { ribbonOnly: c, ribbonMats: mats };
  }, [buffScene]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
      for (const m of ribbonMats) m.dispose();
    };
  }, [ownedMats, ribbonMats]);

  useFrame((state, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const ready = now >= shrine.cooldownUntil;
    const cullR = getStreamConfig(store.graphicsQuality, IS_MOBILE_TOUCH).entityCullRadius;
    const inRange = isWithinStreamRadius(shrine.x, shrine.z, cullR);
    if (rootRef.current) rootRef.current.visible = inRange;
    if (!inRange) return;

    if (ring1) {
      ring1.rotation.y += dt * (ready ? 1.8 : 0.3);
      ring1.position.y = 2.72 + Math.sin(t * 2.2 + shrine.x) * 0.08;
    }
    if (ring2) {
      ring2.rotation.y -= dt * (ready ? 2.5 : 0.4);
      ring2.position.y = 3.05 + Math.cos(t * 2.6 + shrine.z) * 0.08;
    }
    if (ribbonRef.current) {
      ribbonRef.current.visible = ready;
      if (ready) {
        ribbonRef.current.rotation.y += dt * 2.2;
      }
    }

    // Touch sensor (1.5m radius) grants +35% moveSpeed for 6s!
    if (
      ready &&
      store.started &&
      !store.gameOver &&
      !store.isSpectating &&
      store.playerState !== 'DOWNED'
    ) {
      const p = gameRefs.playerPosition;
      const dx = p.x - shrine.x;
      const dz = p.z - shrine.z;
      if (dx * dx + dz * dz <= 1.5 * 1.5) {
        store.activateWindShrine(shrine.id);
      }
    }
  });

  return (
    <group ref={rootRef} position={[shrine.x, 0, shrine.z]} rotation={[0, shrine.rotationY, 0]}>
      <primitive object={clonedShrine} />
      <group ref={ribbonRef}>
        <primitive object={ribbonOnly} />
      </group>
    </group>
  );
}

function ExplosivePodInstance({
  pod,
  sourceScene,
}: {
  pod: ExplosivePodEntity;
  sourceScene: THREE.Object3D;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const explodedTriggeredRef = useRef(false);

  const { cloned, veinMats, ownedMats } = useMemo(() => {
    const c = sourceScene.clone(true);
    const mats: THREE.Material[] = [];
    const veins: THREE.MeshStandardMaterial[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          mats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            if (copy.name.includes('Vein')) veins.push(copy);
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });
    return { cloned: c, veinMats: veins, ownedMats: mats };
  }, [sourceScene]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  useFrame((state) => {
    if (pod.exploded) return;
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const cullR = getStreamConfig(store.graphicsQuality, IS_MOBILE_TOUCH).entityCullRadius;
    const inRange = isWithinStreamRadius(pod.x, pod.z, cullR);
    if (groupRef.current) groupRef.current.visible = inRange;

    if (pod.detonatingAt !== null) {
      const rem = pod.detonatingAt - now;
      if (inRange) {
        if (groupRef.current) {
          const swell = 1.0 + Math.max(0, 1 - rem / 150) * 0.45;
          groupRef.current.scale.set(swell, swell, swell);
        }
        for (let i = 0; i < veinMats.length; i++) {
          veinMats[i].emissiveIntensity = 8.0;
        }
      }
      const isHostOrSolo = store.mode === 'SOLO' || store.isHost;
      if (rem <= 0 && !explodedTriggeredRef.current && isHostOrSolo) {
        explodedTriggeredRef.current = true;
        store.completePodExplosion(pod.id);
      }
    } else if (inRange) {
      const pulse = 1 + Math.sin(t * 3.0 + pod.x) * 0.04;
      if (groupRef.current) groupRef.current.scale.set(pulse, pulse, pulse);
      const glow = 2.8 + Math.sin(t * 4.5 + pod.z) * 1.1;
      for (let i = 0; i < veinMats.length; i++) {
        veinMats[i].emissiveIntensity = glow;
      }
    }
  });

  if (pod.exploded) return null;

  return (
    <group ref={groupRef} position={[pod.x, 0, pod.z]}>
      <primitive object={cloned} />
    </group>
  );
}

function SmokeCloudInstance({
  cloud,
  sourceScene,
}: {
  cloud: SmokeCloudEntity;
  sourceScene: THREE.Object3D;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const { cloned, puffs, puffBaseY, coreObj, crestObj, ownedMats } = useMemo(() => {
    const c = sourceScene.clone(true);
    const mats: { mat: THREE.MeshStandardMaterial; isRing: boolean; isCrest: boolean; isCanister: boolean }[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          if (copy instanceof THREE.MeshStandardMaterial) {
            const n = copy.name || '';
            const isRing = n.includes('Ring');
            const isCrest = n.includes('Crest');
            const isCanister = n.includes('Canister');
            copy.flatShading = false;
            copy.transparent = true;
            // FrontSide + depthWrite eliminates muddy back-face overdraw for razor-sharp low-poly smoke!
            copy.side = isRing ? THREE.DoubleSide : THREE.FrontSide;
            copy.depthWrite = !isRing;
            copy.needsUpdate = true;
            mats.push({ mat: copy, isRing, isCrest, isCanister });
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });
    const puffNodes: THREE.Object3D[] = [];
    const baseYs: number[] = [];
    for (let i = 1; i <= 8; i++) {
      const n = c.getObjectByName(`Smoke_Puff_${i}`);
      if (n) {
        puffNodes.push(n);
        baseYs.push(n.position.y);
      }
    }
    return {
      cloned: c,
      puffs: puffNodes,
      puffBaseY: baseYs,
      coreObj: c.getObjectByName('Smoke_Core') ?? null,
      crestObj: c.getObjectByName('Smoke_Crest') ?? null,
      ownedMats: mats,
    };
  }, [sourceScene]);

  useEffect(() => {
    return () => {
      for (let i = 0; i < ownedMats.length; i++) ownedMats[i].mat.dispose();
    };
  }, [ownedMats]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;
    const elapsed = performance.now() - cloud.createdAt;
    const remaining = cloud.durationMs - elapsed;

    let scale = 1.0;
    let opacityMult = 1.0;
    if (elapsed < 200) {
      // Snappy pop-in: 0 -> 1.08 -> 1.0
      const k = Math.min(1, elapsed / 200);
      scale = k < 0.7 ? (k / 0.7) * 1.08 : 1.08 - ((k - 0.7) / 0.3) * 0.08;
    } else if (remaining < 600) {
      opacityMult = Math.max(0, remaining / 600);
      scale = 0.88 + opacityMult * 0.12;
    }

    if (groupRef.current) {
      const s = Math.max(0.01, scale * (cloud.radius / 3.2));
      groupRef.current.scale.set(s, s, s);
    }

    // Crisp undulating & counter-rotating smoke billows
    for (let i = 0; i < puffs.length; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      puffs[i].rotation.y += dt * 0.55 * dir;
      puffs[i].position.y = puffBaseY[i] + Math.sin(t * 2.4 + i * 0.9) * 0.07;
    }
    if (coreObj) {
      coreObj.rotation.y += dt * 0.28;
      const b = 1 + Math.sin(t * 2.2) * 0.03;
      coreObj.scale.set(b, 1 + Math.cos(t * 2.2) * 0.03, b);
    }
    if (crestObj) {
      crestObj.rotation.y -= dt * 0.42;
      crestObj.position.y = Math.sin(t * 1.8) * 0.08;
    }

    const writeDepth = opacityMult > 0.72;
    for (let i = 0; i < ownedMats.length; i++) {
      const entry = ownedMats[i];
      const baseOp = entry.isCanister ? 0.96 : entry.isRing ? 0.84 : entry.isCrest ? 0.88 : 0.93;
      entry.mat.opacity = baseOp * opacityMult;
      if (!entry.isRing) {
        entry.mat.depthWrite = writeDepth;
      }
    }
  });

  return (
    <group ref={groupRef} position={[cloud.x, 0.02, cloud.z]} scale={[0.01, 0.01, 0.01]}>
      <primitive object={cloned} />
    </group>
  );
}

function BearTrapInstance({
  trap,
  sourceScene,
}: {
  trap: BearTrapEntity;
  sourceScene: THREE.Object3D;
}) {
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const mode = useGameStore((s) => s.mode);

  // Hidden from PvP opponents when concealed inside a Stealth Bush until triggered!
  const isOwner = trap.ownerId === (myPlayerId ?? 'LOCAL');
  const hiddenForOpponent = mode === 'PVP' && trap.inBush && !isOwner && !trap.triggered;

  const { cloned, jawL, jawR, ownedMats } = useMemo(() => {
    const c = sourceScene.clone(true);
    const mats: THREE.Material[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          mats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            copy.transparent = true;
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });
    return {
      cloned: c,
      jawL: c.getObjectByName('Jaw_L') ?? null,
      jawR: c.getObjectByName('Jaw_R') ?? null,
      ownedMats: mats,
    };
  }, [sourceScene]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  useFrame(() => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const now = performance.now();

    if (trap.triggered && trap.triggeredAt !== null) {
      // Snap Jaw_L & Jaw_R shut by 90 deg in 0.08s!
      const snapK = Math.min(1, Math.max(0, (now - trap.triggeredAt) / 80));
      const angle = snapK * (Math.PI / 2);
      if (jawL) jawL.rotation.x = -angle;
      if (jawR) jawR.rotation.x = angle;

      // Fade out after 2.1s
      const fade = now - trap.triggeredAt > 2100 ? Math.max(0, 1 - (now - trap.triggeredAt - 2100) / 650) : 1;
      for (let i = 0; i < ownedMats.length; i++) {
        const m = ownedMats[i];
        if (m instanceof THREE.MeshStandardMaterial) m.opacity = fade;
      }
      return;
    }

    // Active proximity trigger check (0.9m radius)
    const isHostOrSolo = store.mode === 'SOLO' || store.isHost;

    // 1. Check enemies (Host/Solo authoritative)
    if (isHostOrSolo) {
      for (const enemy of store.enemies) {
        if (enemy.state === 'DEAD') continue;
        const ep = gameRefs.enemyPositions.get(enemy.id);
        if (!ep) continue;
        if (Math.hypot(ep.x - trap.x, ep.z - trap.z) <= 0.92) {
          store.triggerBearTrap(trap.id, 'ENEMY', enemy.id);
          return;
        }
      }
    }

    // 2. PvP: check rival local player stepping on opponent's trap
    if (
      store.mode === 'PVP' &&
      !isOwner &&
      !store.gameOver &&
      !store.isSpectating &&
      now >= gameRefs.spawnProtectionUntil
    ) {
      const lp = gameRefs.playerPosition;
      if (Math.hypot(lp.x - trap.x, lp.z - trap.z) <= 0.9) {
        store.triggerBearTrap(trap.id, 'LOCAL', store.myPlayerId ?? 'LOCAL');
      }
    }
  });

  if (hiddenForOpponent) return null;

  return (
    <group position={[trap.x, 0.02, trap.z]}>
      <primitive object={cloned} />
    </group>
  );
}

function AirdropChestInstance({
  chest,
  chestScene,
  beamScene,
  isNear,
}: {
  chest: AirdropChestEntity;
  chestScene: THREE.Object3D;
  beamScene: THREE.Object3D;
  isNear: boolean;
}) {
  const { clonedChest, chestMats } = useMemo(() => {
    const c = chestScene.clone(true);
    const mats: THREE.Material[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        const cloneOne = (mat: THREE.Material) => {
          const copy = mat.clone();
          mats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) copy.flatShading = false;
          return copy;
        };
        m.material = Array.isArray(m.material) ? m.material.map(cloneOne) : cloneOne(m.material);
      }
    });
    return { clonedChest: c, chestMats: mats };
  }, [chestScene]);

  const { clonedBeam, beamInner, beamOuter, beamMats } = useMemo(() => {
    const c = beamScene.clone(true);
    const mats = prepareVfxMaterials(c, { transparent: true, doubleSide: true });
    return {
      clonedBeam: c,
      beamInner: c.getObjectByName('Beam_Inner') ?? null,
      beamOuter: c.getObjectByName('Beam_Outer') ?? null,
      beamMats: mats,
    };
  }, [beamScene]);

  useEffect(() => {
    return () => {
      for (const m of chestMats) m.dispose();
      for (const m of beamMats) m.dispose();
    };
  }, [chestMats, beamMats]);

  useFrame((state, rawDelta) => {
    if (chest.opened) return;
    const dt = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 2.8) * 0.14;
    if (beamInner) {
      beamInner.rotation.y += dt * 0.8;
      beamInner.scale.set(pulse, 1, pulse);
    }
    if (beamOuter) {
      beamOuter.rotation.y -= dt * 0.55;
      const p2 = 1 + Math.cos(t * 2.1) * 0.18;
      beamOuter.scale.set(p2, 1, p2);
    }
  });

  return (
    <group position={[chest.x, 0, chest.z]}>
      <group scale={chest.opened ? [1, 0.65, 1] : [1, 1, 1]}>
        <primitive object={clonedChest} />
      </group>
      {!chest.opened && <primitive object={clonedBeam} />}
      {!chest.opened && isNear && (
        <Html position={[0, 2.45, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
          <div className="px-2.5 py-1 rounded-md bg-purple-950/92 border border-amber-400/90 text-amber-100 text-xs font-bold whitespace-nowrap shadow-lg">
            <span className="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-amber-500/35 border border-amber-300 text-amber-100">
              Giữ F (1.5s)
            </span>
            Mở Rương Thiên Thạch
          </div>
        </Html>
      )}
    </group>
  );
}

/**
 * Renders Wind Foot Rings (vfx_wind_buff.glb) & Trap Root Shackles (vfx_trap_root.glb)
 * attached cleanly to the local player + rooted mobs with zero React re-renders.
 */
function ActiveStatusMeshes({
  windScene,
  rootScene,
}: {
  windScene: THREE.Object3D;
  rootScene: THREE.Object3D;
}) {
  const windFootRef = useRef<THREE.Group>(null);
  const localRootRef = useRef<THREE.Group>(null);
  const enemyRootRefs = useRef<(THREE.Group | null)[]>([]);
  const ENEMY_ROOT_POOL = 4;

  const { footOnly, footMats } = useMemo(() => {
    const c = windScene.clone(true);
    const rib = c.getObjectByName('Wind_Ribbons');
    if (rib) rib.visible = false;
    const mats = prepareVfxMaterials(c, { transparent: true, doubleSide: true });
    return { footOnly: c, footMats: mats };
  }, [windScene]);

  const { localRootObj, enemyRootObjs, rootMats } = useMemo(() => {
    const allMats: THREE.Material[] = [];
    const lr = rootScene.clone(true);
    allMats.push(...prepareVfxMaterials(lr, { transparent: true, doubleSide: true }));
    const pool = Array.from({ length: ENEMY_ROOT_POOL }, () => {
      const e = rootScene.clone(true);
      allMats.push(...prepareVfxMaterials(e, { transparent: true, doubleSide: true }));
      return e;
    });
    return { localRootObj: lr, enemyRootObjs: pool, rootMats: allMats };
  }, [rootScene]);

  useEffect(() => {
    return () => {
      for (const m of footMats) m.dispose();
      for (const m of rootMats) m.dispose();
    };
  }, [footMats, rootMats]);

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const now = performance.now();
    const p = gameRefs.playerVisualPosition;

    if (windFootRef.current) {
      const hasWind =
        store.started &&
        !store.gameOver &&
        !store.isSpectating &&
        (now < gameRefs.windBuffUntil || now < gameRefs.windStepUntil);
      windFootRef.current.visible = hasWind;
      if (hasWind) {
        windFootRef.current.position.set(p.x, 0.04, p.z);
        windFootRef.current.rotation.y += dt * 5.2;
      }
    }

    if (localRootRef.current) {
      const rooted = store.started && !store.gameOver && !store.isSpectating && now < gameRefs.rootedUntil;
      localRootRef.current.visible = rooted;
      if (rooted) {
        localRootRef.current.position.set(p.x, 0.04, p.z);
        localRootRef.current.rotation.y -= dt * 2.8;
      }
    }

    let slot = 0;
    for (const [eid, until] of gameRefs.enemyRootUntil.entries()) {
      if (slot >= ENEMY_ROOT_POOL) break;
      if (now >= until) continue;
      const ep = gameRefs.enemyPositions.get(eid);
      const grp = enemyRootRefs.current[slot];
      if (ep && grp) {
        grp.visible = true;
        grp.position.set(ep.x, 0.04, ep.z);
        grp.rotation.y += dt * 3.0;
        slot++;
      }
    }
    for (let i = slot; i < ENEMY_ROOT_POOL; i++) {
      const grp = enemyRootRefs.current[i];
      if (grp) grp.visible = false;
    }
  });

  return (
    <group>
      <group ref={windFootRef} visible={false}>
        <primitive object={footOnly} />
      </group>
      <group ref={localRootRef} visible={false}>
        <primitive object={localRootObj} />
      </group>
      {enemyRootObjs.map((obj, idx) => (
        <group
          key={idx}
          ref={(el) => {
            enemyRootRefs.current[idx] = el;
          }}
          visible={false}
        >
          <primitive object={obj} />
        </group>
      ))}
    </group>
  );
}

/**
 * Host-authoritative PvP Airdrop Scheduler:
 * Spawns Meteor Airdrop Chest #1 at 3:00 (180s) and #2 at 6:00 (360s) inside the safe zone!
 */
function PvpAirdropScheduler() {
  const resetCounter = useGameStore((s) => s.resetCounter);
  const droppedMilestonesRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    droppedMilestonesRef.current.clear();
  }, [resetCounter]);

  useFrame(() => {
    const store = useGameStore.getState();
    if (store.mode !== 'PVP' || !store.isHost || !store.started || store.pvpMatchEnded) return;
    const elapsed = store.pvpFog.elapsedSec;

    for (const milestoneSec of [180, 360]) {
      if (elapsed >= milestoneSec && !droppedMilestonesRef.current.has(milestoneSec)) {
        droppedMilestonesRef.current.add(milestoneSec);

        // Pick a valid landing point inside safe zone >= 2m from solid obstacles
        const fog = store.pvpFog;
        const maxR = Math.max(4, Math.min(fog.radius * 0.68, getActiveWorldHalfSize() - 6));
        let ax = fog.centerX;
        let az = fog.centerZ;
        for (let attempt = 0; attempt < 40; attempt++) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * maxR;
          const cx = fog.centerX + Math.cos(ang) * r;
          const cz = fog.centerZ + Math.sin(ang) * r;
          if (!isPointBlockedBySolidObstacle(cx, cz, 2.0)) {
            ax = cx;
            az = cz;
            break;
          }
        }

        const created = store.spawnAirdropChest(ax, az);
        multiplayerClient.sendGameEvent(
          'SPAWN_AIRDROP',
          { id: created.id, x: created.x, z: created.z },
          'OTHERS'
        );
      }
    }
  });

  return null;
}

function TeleportPortalInstance({
  portal,
  sourceScene,
  isNear,
}: {
  portal: TeleportPortalNode;
  sourceScene: THREE.Object3D;
  isNear: boolean;
}) {
  const language = useGameStore((s) => s.language);
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  const { cloned, ringObj, vortexObj, ownedMats } = useMemo(() => {
    const c = sourceScene.clone(true);
    const mats: THREE.Material[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          mats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            if (copy.name.includes('Rune') || copy.name.includes('Vortex')) {
              copy.color.set(portal.accentColor);
              copy.emissive.set(portal.accentColor);
              copy.emissiveIntensity = copy.name.includes('Vortex') ? 1.85 : 2.1;
            }
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });
    return {
      cloned: c,
      ringObj: c.getObjectByName('Portal_Ring') ?? null,
      vortexObj: c.getObjectByName('Portal_Vortex') ?? null,
      ownedMats: mats,
    };
  }, [sourceScene, portal.accentColor]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  useFrame((state, rawDelta) => {
    const store = useGameStore.getState();
    const cullR = getStreamConfig(store.graphicsQuality, IS_MOBILE_TOUCH).entityCullRadius;
    const inRange = isWithinStreamRadius(portal.x, portal.z, cullR);
    if (groupRef.current) groupRef.current.visible = inRange;
    if (lightRef.current) {
      lightRef.current.visible = inRange && !IS_MOBILE_TOUCH && isWithinStreamRadius(portal.x, portal.z, 20);
    }
    if (!inRange) return;
    const dt = Math.min(rawDelta, 0.08);
    const t = state.clock.elapsedTime;
    if (ringObj) ringObj.rotation.z += dt * 1.15;
    if (vortexObj) {
      vortexObj.rotation.z -= dt * 1.9;
      const pulse = 0.94 + Math.sin(t * 3.4) * 0.08;
      vortexObj.scale.set(pulse, pulse, 1);
    }
  });

  return (
    <group ref={groupRef} position={[portal.x, 0, portal.z]}>
      <primitive object={cloned} />
      <pointLight
        ref={lightRef}
        position={[0, 1.9, 0.35]}
        color={portal.accentColor}
        intensity={4.5}
        distance={9}
        decay={1.8}
      />
      {isNear && (
        <Html position={[0, 3.85, 0]} center distanceFactor={14} zIndexRange={[12, 0]}>
          <div className="px-2.5 py-1 rounded-lg bg-stone-950/92 border border-sky-400/80 text-sky-100 text-xs font-bold whitespace-nowrap shadow-xl pointer-events-none">
            <span className="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-sky-500/30 border border-sky-300 text-sky-100 font-extrabold">
              F
            </span>
            {tr(language, 'Mở Cổng Dịch Chuyển', 'Open Teleport Portal')}
          </div>
        </Html>
      )}
    </group>
  );
}

export function InteractiveWorldEntities() {
  const worldVersion = useGameStore((s) => s.worldVersion);
  const mapSeed = useGameStore((s) => s.mapSeed);
  const mode = useGameStore((s) => s.mode);
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const bossArenas = useGameStore((s) => s.bossArenas);
  // Primitive selector: only re-render world entities when a boss is defeated (portal unlock), NEVER on boss HP ticks!
  const defeatedBossIdsKey = useGameStore((s) =>
    s.bosses.filter((b) => b.defeated).map((b) => b.id).join(',')
  );
  const unlockedPortals = useGameStore((s) => s.unlockedPortals);
  const nearbyForge = useGameStore((s) => s.nearbyForge);
  const nearbyPortalId = useGameStore((s) => s.nearbyPortalId);
  const nearbyAirdropId = useGameStore((s) => s.nearbyAirdropId);
  const windShrines = useGameStore((s) => s.windShrines);
  const explosivePods = useGameStore((s) => s.explosivePods);
  const smokeClouds = useGameStore((s) => s.smokeClouds);
  const bearTraps = useGameStore((s) => s.bearTraps);
  const airdropChests = useGameStore((s) => s.airdropChests);

  const forgeScene = useResolvedAssetScene('forge_altar');
  const airdropScene = useResolvedAssetScene('airdrop_chest');
  const podScene = useResolvedAssetScene('explosive_pod');
  const windScene = useResolvedAssetScene('wind_shrine');
  const trapScene = useResolvedAssetScene('bear_trap');
  const portalScene = useResolvedAssetScene('teleport_portal');
  const smokeScene = useResolvedAssetScene('vfx_smoke_cloud');
  const rootScene = useResolvedAssetScene('vfx_trap_root');
  const beamScene = useResolvedAssetScene('vfx_airdrop_beam');
  const windBuffScene = useResolvedAssetScene('vfx_wind_buff');

  const forgeAltars = useMemo(() => getActiveForgeAltars(), [worldVersion, mapSeed]);
  const activePortals = useMemo(
    () =>
      buildOpenWorldPortals(
        mode,
        tutorialMode,
        bossArenas,
        useGameStore.getState().bosses,
        unlockedPortals
      ).filter((p) => p.visibleInWorld),
    [mode, tutorialMode, bossArenas, defeatedBossIdsKey, unlockedPortals]
  );

  return (
    <group>
      <PvpAirdropScheduler />

      {/* Open World Boss Teleport Portals (appear after each Boss is defeated + Sanctuary Hub) */}
      {activePortals.map((portal) => (
        <TeleportPortalInstance
          key={`portal-${portal.id}`}
          portal={portal}
          sourceScene={portalScene}
          isNear={nearbyPortalId === portal.id}
        />
      ))}

      {/* 1-2 Ancient Forge Altars */}
      {forgeAltars.map((altar) => (
        <ForgeAltarInstance
          key={altar.id}
          altar={altar}
          sourceScene={forgeScene}
          isNear={nearbyForge}
        />
      ))}

      {/* 2-3 Wind Shrines with swirling cyan ribbons */}
      {windShrines.map((shrine) => (
        <WindShrineInstance
          key={shrine.id}
          shrine={shrine}
          shrineScene={windScene}
          buffScene={windBuffScene}
        />
      ))}

      {/* 5-8 Explosive Blight Pods */}
      {explosivePods.map((pod) => (
        <ExplosivePodInstance key={pod.id} pod={pod} sourceScene={podScene} />
      ))}

      {/* Active Smoke Clouds (5s stealth cover) */}
      {smokeClouds.map((cloud) => (
        <SmokeCloudInstance key={cloud.id} cloud={cloud} sourceScene={smokeScene} />
      ))}

      {/* Active Bear Traps (90 deg jaw snap + 2s Root) */}
      {bearTraps.map((trap) => (
        <BearTrapInstance key={trap.id} trap={trap} sourceScene={trapScene} />
      ))}

      {/* PvP Meteor Airdrop Chests + 25m Light Beams */}
      {airdropChests.map((chest) => (
        <AirdropChestInstance
          key={chest.id}
          chest={chest}
          chestScene={airdropScene}
          beamScene={beamScene}
          isNear={nearbyAirdropId === chest.id}
        />
      ))}

      {/* Active Wind Foot Rings + Trap Root Shackles */}
      <ActiveStatusMeshes windScene={windBuffScene} rootScene={rootScene} />
    </group>
  );
}

useGLTF.preload(FORGE_ALTAR_GLB);
useGLTF.preload(AIRDROP_CHEST_GLB);
useGLTF.preload(EXPLOSIVE_POD_GLB);
useGLTF.preload(WIND_SHRINE_GLB);
useGLTF.preload(BEAR_TRAP_GLB);
useGLTF.preload(TELEPORT_PORTAL_GLB);
useGLTF.preload(VFX_SMOKE_GLB);
useGLTF.preload(VFX_TRAP_ROOT_GLB);
useGLTF.preload(VFX_AIRDROP_BEAM_GLB);
useGLTF.preload(VFX_WIND_BUFF_GLB);
