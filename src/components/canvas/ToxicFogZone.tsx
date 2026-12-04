import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { getActiveWorldHalfSize } from '../../data/worldLayout';
import { getGraphicsConfig } from '../../utils/graphicsQuality';
import { useMobileEnv } from '../../utils/mobile';
import { ToxicFogState } from '../../types/game';
import { getLiveGameConfig } from '../../data/gameConfig';
import { useResolvedAssetScene } from '../../store/useAssetStore';

const TOXIC_CLOUD_GLB = '/models/toxic_fog_cloud.glb';

// Module-level pre-allocated transform helpers (zero per-frame GC allocations)
const _cloudDummy = new THREE.Object3D();
const _cloudComposed = new THREE.Matrix4();

interface FogStage {
  startSec: number;
  endSec: number;
  startFrac: number;
  endFrac: number;
  nextFrac: number;
  phase: number;
  shrinking: boolean;
  damagePerSec: number;
}

function buildLiveFogStages(): FogStage[] {
  const t = getLiveGameConfig().worldTimers;
  const dmgScale = Math.max(0.2, t.pvpFogDamageScale);
  const w1 = Math.max(5, t.pvpFogInitialWaitSec);
  const s1 = Math.max(5, t.pvpFogShrinkSec);
  const w2 = Math.max(5, t.pvpFogWaitSec);
  const s2 = Math.max(5, t.pvpFogShrinkSec);
  const w3 = Math.max(5, t.pvpFogWaitSec);
  const s3 = Math.max(5, t.pvpFogShrinkSec);
  const w4 = Math.max(5, t.pvpFogLateWaitSec);
  const s4 = Math.max(5, t.pvpFogLateShrinkSec);

  let cur = 0;
  const mk = (
    dur: number,
    startFrac: number,
    endFrac: number,
    nextFrac: number,
    phase: number,
    shrinking: boolean,
    baseDps: number
  ): FogStage => {
    const stage: FogStage = {
      startSec: cur,
      endSec: cur + dur,
      startFrac,
      endFrac,
      nextFrac,
      phase,
      shrinking,
      damagePerSec: Math.max(1, Math.round(baseDps * dmgScale)),
    };
    cur += dur;
    return stage;
  };

  return [
    mk(w1, 1.0, 1.0, 0.65, 1, false, 4),
    mk(s1, 1.0, 0.65, 0.65, 1, true, 5),
    mk(w2, 0.65, 0.65, 0.38, 2, false, 6),
    mk(s2, 0.65, 0.38, 0.38, 2, true, 7),
    mk(w3, 0.38, 0.38, 0.17, 3, false, 8),
    mk(s3, 0.38, 0.17, 0.17, 3, true, 10),
    mk(w4, 0.17, 0.17, 0.0, 4, false, 12),
    mk(s4, 0.17, 0.0, 0.0, 4, true, 15),
  ];
}

function getFogTimeScaleForPlayers(livingCount: number): number {
  const c = Math.max(2, Math.min(5, livingCount));
  if (c === 2) return 0.52;
  if (c === 3) return 0.7;
  if (c === 4) return 0.85;
  return 1.0;
}

function computeFogForElapsed(
  elapsedSec: number,
  centerX: number,
  centerZ: number,
  maxRadius: number
): ToxicFogState {
  const stages = buildLiveFogStages();
  const dmgScale = Math.max(0.2, getLiveGameConfig().worldTimers.pvpFogDamageScale);
  for (const stage of stages) {
    if (elapsedSec < stage.endSec) {
      const span = Math.max(1, stage.endSec - stage.startSec);
      const alpha = Math.max(0, Math.min(1, (elapsedSec - stage.startSec) / span));
      const frac = stage.startFrac + (stage.endFrac - stage.startFrac) * alpha;
      return {
        active: true,
        centerX,
        centerZ,
        radius: Number((maxRadius * frac).toFixed(2)),
        nextRadius: Number((maxRadius * stage.nextFrac).toFixed(2)),
        phase: stage.phase,
        shrinking: stage.shrinking,
        elapsedSec: Number(elapsedSec.toFixed(1)),
        damagePerSec: stage.damagePerSec,
      };
    }
  }

  return {
    active: true,
    centerX,
    centerZ,
    radius: 0,
    nextRadius: 0,
    phase: 5,
    shrinking: true,
    elapsedSec: Number(elapsedSec.toFixed(1)),
    damagePerSec: Math.max(1, Math.round(18 * dmgScale)),
  };
}

interface CloudMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
  ownedMats: THREE.Material[];
}

export function ToxicFogZone() {
  const cloudScene = useResolvedAssetScene('toxic_fog_cloud');
  const mode = useGameStore((s) => s.mode);
  const started = useGameStore((s) => s.started);
  const resetCounter = useGameStore((s) => s.resetCounter);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const { isTouchDevice } = useMobileEnv();
  const qualityConfig = getGraphicsConfig(graphicsQuality, isTouchDevice);

  const cloudRingCount = qualityConfig.cloudRingCount;
  const cloudOuterCount = qualityConfig.cloudOuterCount;
  const totalCloudCount = cloudRingCount + cloudOuterCount;

  const rootRef = useRef<THREE.Group>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);
  const outerHazeRef = useRef<THREE.Mesh>(null);
  const fullMistRef = useRef<THREE.Mesh>(null);
  const partInstancedRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  const elapsedRef = useRef(0);
  const visualRadiusRef = useRef(56);
  const maxRadiusRef = useRef(56);
  const lastStoreSyncRef = useRef(0);
  const lastExposureUiSyncRef = useRef(0);
  const poisonTickAccRef = useRef(0);

  // Extract sub-mesh parts of toxic_fog_cloud.glb ONCE -> renders all 20-40 clouds in ~2 GPU draw calls!
  const cloudParts = useMemo<CloudMeshPart[]>(() => {
    cloudScene.updateWorldMatrix(true, true);
    const rootInv = cloudScene.matrixWorld.clone().invert();
    const parts: CloudMeshPart[] = [];

    cloudScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const ownedMats: THREE.Material[] = [];
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          ownedMats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            copy.transparent = true;
            copy.depthWrite = false;
            const isMist = copy.name.includes('Mist');
            copy.color.set(isMist ? '#bbf7d0' : '#86efac');
            copy.emissive.set(isMist ? '#6ee7b7' : '#4ade80');
            copy.emissiveIntensity = isMist ? 0.55 : 0.38;
            copy.opacity = isMist ? 0.34 : 0.46;
            copy.roughness = 0.94;
          }
          return copy;
        };
        const material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
        parts.push({
          geometry: mesh.geometry,
          material,
          localMatrix: rootInv.clone().multiply(mesh.matrixWorld),
          ownedMats,
        });
      }
    });

    return parts;
  }, [cloudScene]);

  useEffect(() => {
    return () => {
      for (const p of cloudParts) {
        for (const m of p.ownedMats) m.dispose();
      }
    };
  }, [cloudParts]);

  const cloudSpecs = useMemo(() => {
    const inner = Array.from({ length: cloudRingCount }, (_, i) => ({
      angle: (i / cloudRingCount) * Math.PI * 2,
      phase: i * 1.13,
      scaleBase: 0.95 + (i % 4) * 0.22,
      yOff: (i % 3) * 0.45,
    }));
    const outer = Array.from({ length: cloudOuterCount }, (_, i) => ({
      angle: (i / cloudOuterCount) * Math.PI * 2,
      phase: (i + 17) * 1.13,
      scaleBase: 1.0 + (i % 4) * 0.22,
      yOff: (i % 3) * 0.45,
    }));
    return { inner, outer };
  }, [cloudRingCount, cloudOuterCount]);

  // Reset timers & scale maxRadius whenever a new match/map starts
  useEffect(() => {
    const halfSize = getActiveWorldHalfSize();
    const maxR = Math.round(halfSize * 1.32);
    maxRadiusRef.current = maxR;
    const fog = useGameStore.getState().pvpFog;
    elapsedRef.current = fog.elapsedSec;
    visualRadiusRef.current = fog.radius > 0 ? fog.radius : maxR;
    lastStoreSyncRef.current = 0;
    lastExposureUiSyncRef.current = 0;
    poisonTickAccRef.current = 0;
    gameRefs.fogExposureSec = 0;
  }, [resetCounter, mode]);

  useFrame((state, rawDelta) => {
    const store = useGameStore.getState();
    if (store.mode !== 'PVP' || !store.started || store.pvpMatchEnded) return;

    const dt = Math.min(rawDelta, 0.1);
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const currentFog = store.pvpFog;

    // Host advances authoritative Toxic Fog timeline ONLY in fallback mode; in Server-Authoritative mode, Server drives fog!
    if (store.isHost && !gameRefs.serverAuthoritativeSim && !store.pvpMatchEnded) {
      const livingPlayers = store.roomPlayers.filter((p) => p.alive !== false).length || 2;
      const speedMult = 1 / getFogTimeScaleForPlayers(livingPlayers);
      elapsedRef.current += dt * speedMult;
      const computed = computeFogForElapsed(
        elapsedRef.current,
        currentFog.centerX,
        currentFog.centerZ,
        maxRadiusRef.current
      );

      visualRadiusRef.current = THREE.MathUtils.damp(
        visualRadiusRef.current,
        computed.radius,
        6,
        dt
      );

      if (now - lastStoreSyncRef.current >= 200) {
        lastStoreSyncRef.current = now;
        store.updatePvpFog(computed);
      }
    } else {
      visualRadiusRef.current = THREE.MathUtils.damp(
        visualRadiusRef.current,
        currentFog.radius,
        6,
        dt
      );
    }

    const activeRadius = Math.max(0.05, visualRadiusRef.current);

    if (rootRef.current) {
      rootRef.current.position.set(currentFog.centerX, 0, currentFog.centerZ);
    }

    // Update GPU-instanced billowing pale-green Blender toxic cloud ring (zero allocations!)
    const circumScale = Math.max(
      0.8,
      Math.min(2.8, (activeRadius * Math.PI * 2) / (Math.max(1, cloudRingCount) * 3.8))
    );
    const outerRadius = activeRadius + 7.5;
    const outerScale = Math.max(
      1.25,
      Math.min(3.4, (outerRadius * Math.PI * 2) / (Math.max(1, cloudOuterCount) * 4.0))
    );

    const innerLen = cloudSpecs.inner.length;
    const outerLen = cloudSpecs.outer.length;

    for (let pIdx = 0; pIdx < cloudParts.length; pIdx++) {
      const imesh = partInstancedRefs.current[pIdx];
      if (!imesh) continue;
      const localMat = cloudParts[pIdx].localMatrix;

      for (let i = 0; i < innerLen; i++) {
        const spec = cloudSpecs.inner[i];
        const angle = spec.angle + t * 0.045;
        const r = activeRadius + 1.4 + Math.sin(t * 0.7 + spec.phase) * 0.55;
        const pulse = spec.scaleBase * (1 + Math.sin(t * 0.9 + spec.phase) * 0.07);
        _cloudDummy.position.set(
          Math.cos(angle) * r,
          spec.yOff + Math.sin(t * 1.1 + spec.phase) * 0.35,
          Math.sin(angle) * r
        );
        _cloudDummy.rotation.set(0, -angle + Math.PI / 2, 0);
        _cloudDummy.scale.set(pulse * circumScale, pulse * 1.05, pulse * 1.05);
        _cloudDummy.updateMatrix();
        _cloudComposed.multiplyMatrices(_cloudDummy.matrix, localMat);
        imesh.setMatrixAt(i, _cloudComposed);
      }

      for (let i = 0; i < outerLen; i++) {
        const spec = cloudSpecs.outer[i];
        const angle = spec.angle - t * 0.032;
        const pulse = spec.scaleBase * (1 + Math.cos(t * 0.75 + spec.phase) * 0.08);
        _cloudDummy.position.set(
          Math.cos(angle) * outerRadius,
          0.5 + spec.yOff + Math.cos(t * 0.85 + spec.phase) * 0.42,
          Math.sin(angle) * outerRadius
        );
        _cloudDummy.rotation.set(0, -angle, 0);
        _cloudDummy.scale.set(pulse * outerScale, pulse * 1.35, pulse * 1.25);
        _cloudDummy.updateMatrix();
        _cloudComposed.multiplyMatrices(_cloudDummy.matrix, localMat);
        imesh.setMatrixAt(innerLen + i, _cloudComposed);
      }

      imesh.count = innerLen + outerLen;
      imesh.instanceMatrix.needsUpdate = true;
    }

    if (innerRingRef.current) {
      innerRingRef.current.visible = visualRadiusRef.current > 0.15;
      innerRingRef.current.scale.set(activeRadius, activeRadius, 1);
    }

    if (outerHazeRef.current) {
      outerHazeRef.current.visible = visualRadiusRef.current < 120;
      outerHazeRef.current.scale.set(activeRadius, activeRadius, 1);
    }

    if (fullMistRef.current) {
      fullMistRef.current.visible = visualRadiusRef.current <= 1.2;
    }

    // Toxic Fog exposure & 2-second grace rule for local living player (skips during 5s spawn protection)
    const isProtected = now < gameRefs.spawnProtectionUntil;
    if (!store.gameOver && !store.isSpectating && !store.pvpMatchEnded && !isProtected) {
      const lp = gameRefs.playerPosition;
      const distFromCenter = Math.hypot(lp.x - currentFog.centerX, lp.z - currentFog.centerZ);
      const inFog = distFromCenter > visualRadiusRef.current;

      if (inFog) {
        gameRefs.fogExposureSec += dt;
        if (now - lastExposureUiSyncRef.current >= 100) {
          lastExposureUiSyncRef.current = now;
          store.setFogExposureSec(Number(gameRefs.fogExposureSec.toFixed(1)));
        }

        if (gameRefs.fogExposureSec > 2.0) {
          poisonTickAccRef.current += dt;
          if (poisonTickAccRef.current >= 0.5) {
            poisonTickAccRef.current -= 0.5;
            const dmgTick = Math.max(1, Math.round(currentFog.damagePerSec * 0.5));
            store.applyFogTickDamage(dmgTick);
          }
        }
      } else if (gameRefs.fogExposureSec > 0 || store.fogExposureSec > 0) {
        gameRefs.fogExposureSec = 0;
        poisonTickAccRef.current = 0;
        store.setFogExposureSec(0);
      }
    } else if (gameRefs.fogExposureSec > 0) {
      gameRefs.fogExposureSec = 0;
      poisonTickAccRef.current = 0;
      if (store.fogExposureSec > 0) {
        store.setFogExposureSec(0);
      }
    }
  });

  if (mode !== 'PVP' || !started) return null;

  return (
    <group ref={rootRef}>
      {/* GPU-Instanced Blender Stylized Low-Poly Pale-Green Billowing Toxic Poison Clouds */}
      {cloudParts.map((part, pIdx) => (
        <instancedMesh
          key={`tc-part-${pIdx}-${totalCloudCount}`}
          ref={(el) => {
            partInstancedRefs.current[pIdx] = el;
          }}
          args={[part.geometry, part.material, totalCloudCount]}
          frustumCulled={false}
        />
      ))}

      {/* Pale Poison-Green Glowing Perimeter Ground Line */}
      <mesh ref={innerRingRef} position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.98, 1.015, 64]} />
        <meshBasicMaterial
          color="#86efac"
          transparent
          opacity={0.85}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Soft Translucent Pale Toxic-Green Ground Mist Outside Safe Circle */}
      <mesh ref={outerHazeRef} position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.0, 32.0, 56]} />
        <meshBasicMaterial
          color="#4ade80"
          transparent
          opacity={0.22}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Full-Arena Sudden Death Toxic Blanket when radius reaches 0 */}
      <mesh ref={fullMistRef} visible={false} position={[0, 0.18, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[150, 40]} />
        <meshBasicMaterial
          color="#4ade80"
          transparent
          opacity={0.3}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

useGLTF.preload(TOXIC_CLOUD_GLB);
