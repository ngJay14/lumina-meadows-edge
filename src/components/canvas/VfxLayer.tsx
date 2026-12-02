import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { MeshVfxEntity, MeshVfxKind, RingVfx, SlashVfx } from '../../types/game';

const MESH_VFX_PATHS: Record<MeshVfxKind, string> = {
  FORGE_UPGRADE: '/models/vfx/vfx_forge_upgrade.glb',
  DASH_SLASH: '/models/vfx/vfx_dash_slash.glb',
  SOLAR_WHIRLWIND: '/models/vfx/vfx_solar_whirlwind.glb',
  BLIGHT_EXPLOSION: '/models/vfx/vfx_blight_explosion.glb',
};

// Shared normalized GPU ring geometries (ZERO geometry creation/disposal per slash or shockwave!)
const SHARED_SLASH_OUTER_GEO = new THREE.RingGeometry(0.62, 1.0, 20, 1, -Math.PI * 0.46, Math.PI * 0.92);
const SHARED_SLASH_CORE_GEO = new THREE.RingGeometry(0.86, 1.03, 20, 1, -Math.PI * 0.42, Math.PI * 0.84);
const SHARED_SLASH_FINISHER_GEO = new THREE.RingGeometry(0.62, 1.06, 20, 1, -Math.PI * 0.52, Math.PI * 1.04);
const SHARED_RING_OUTER_GEO = new THREE.RingGeometry(0.84, 1.0, 24);
const SHARED_RING_INNER_GEO = new THREE.RingGeometry(0.42, 0.86, 20);

const MeshVfxInstance = memo(function MeshVfxInstance({ vfx }: { vfx: MeshVfxEntity }) {
  const { scene } = useGLTF(MESH_VFX_PATHS[vfx.kind]);
  const groupRef = useRef<THREE.Group>(null);

  const { cloned, ownedMats, ringObj, sparksObj, spikesObj, coreObj } = useMemo(() => {
    const c = scene.clone(true);
    const mats: { mat: THREE.MeshStandardMaterial; baseOpacity: number; baseEmissive: number }[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = true;
            copy.side = THREE.DoubleSide;
            copy.transparent = true;
            copy.depthWrite = false;
            const n = copy.name || '';
            const isSoftShell = n.includes('Shell') || n.includes('Pillar');
            const isAdditive =
              n.includes('Core') ||
              n.includes('Spark') ||
              n.includes('Edge') ||
              n.includes('Ring') ||
              n.includes('Wing') ||
              n.includes('Flame') ||
              n.includes('Ribbon');
            if (isAdditive) {
              copy.blending = THREE.AdditiveBlending;
            }
            const baseOpacity = isSoftShell ? 0.56 : 0.94;
            const baseEmissive = Math.max(copy.emissiveIntensity || 1.8, isSoftShell ? 1.8 : 2.8);
            copy.opacity = baseOpacity;
            copy.emissiveIntensity = baseEmissive;
            copy.needsUpdate = true;
            mats.push({ mat: copy, baseOpacity, baseEmissive });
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
      ownedMats: mats,
      ringObj: c.getObjectByName('Explosion_Ring') ?? null,
      sparksObj: c.getObjectByName('Vfx_Sparks') ?? null,
      spikesObj: c.getObjectByName('Vfx_Spikes') ?? null,
      coreObj: c.getObjectByName('Vfx_Core') ?? null,
    };
  }, [scene]);

  useEffect(() => {
    return () => {
      for (let i = 0; i < ownedMats.length; i++) {
        ownedMats[i].mat.dispose();
      }
    };
  }, [ownedMats]);

  useFrame((_, rawDelta) => {
    if (useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const elapsed = performance.now() - vfx.createdAt;
    const progress = Math.min(1, Math.max(0, elapsed / Math.max(1, vfx.durationMs)));
    const baseScale = vfx.scale ?? 1;

    if (groupRef.current) {
      if (vfx.kind === 'BLIGHT_EXPLOSION') {
        const popT = Math.min(1, elapsed / 220);
        const eased = 1 - Math.pow(1 - popT, 3);
        const sc = (0.14 + eased * 1.28) * baseScale;
        groupRef.current.scale.set(sc, sc * (0.92 + Math.sin(progress * Math.PI) * 0.18), sc);
        groupRef.current.rotation.y += dt * 1.8;
        if (ringObj) {
          const ringS = 0.85 + progress * 1.35;
          ringObj.scale.set(ringS, 1, ringS);
        }
        if (spikesObj) {
          const spikeS = 0.75 + eased * 0.65;
          spikesObj.scale.set(spikeS, spikeS, spikeS);
          spikesObj.rotation.y -= dt * 3.2;
        }
      } else if (vfx.kind === 'SOLAR_WHIRLWIND') {
        const pop = Math.sin(Math.min(1, progress * 1.15) * Math.PI);
        const sc = (0.68 + pop * 0.44) * baseScale;
        groupRef.current.scale.set(sc, (0.78 + pop * 0.35) * baseScale, sc);
        groupRef.current.rotation.y += dt * 18.5;
        if (coreObj) {
          coreObj.rotation.y -= dt * 24;
        }
        if (sparksObj) {
          sparksObj.rotation.y -= dt * 9.5;
          sparksObj.position.y = progress * 0.85;
        }
      } else if (vfx.kind === 'DASH_SLASH') {
        const stretchZ = (0.62 + (1 - Math.pow(1 - progress, 3)) * 0.58) * baseScale;
        const widthX = (1.12 - progress * 0.24) * baseScale;
        groupRef.current.scale.set(widthX, baseScale, stretchZ);
        if (sparksObj) {
          sparksObj.position.z = progress * 0.9;
        }
      } else if (vfx.kind === 'FORGE_UPGRADE') {
        const eased = 1 - Math.pow(1 - progress, 2);
        const sc = (0.72 + eased * 0.48) * baseScale;
        groupRef.current.scale.set(sc, (0.8 + eased * 0.35) * baseScale, sc);
        groupRef.current.rotation.y += dt * 4.2;
        groupRef.current.position.y = vfx.position[1] + progress * 0.55;
        if (sparksObj) {
          sparksObj.rotation.y -= dt * 6.5;
          sparksObj.position.y = progress * 1.2;
        }
      }
    }

    const alpha = progress < 0.2 ? 1 : Math.max(0, 1 - Math.pow((progress - 0.2) / 0.8, 1.35));
    const pulse = progress < 0.18 ? 1.45 : 1.0;
    for (let i = 0; i < ownedMats.length; i++) {
      const entry = ownedMats[i];
      entry.mat.opacity = alpha * entry.baseOpacity;
      entry.mat.emissiveIntensity = entry.baseEmissive * pulse * (0.55 + 0.45 * alpha);
    }
  });

  return (
    <group
      ref={groupRef}
      position={vfx.position}
      rotation={[0, vfx.yaw, 0]}
      scale={[
        vfx.kind === 'BLIGHT_EXPLOSION' ? 0.14 : 1,
        vfx.kind === 'BLIGHT_EXPLOSION' ? 0.14 : 1,
        vfx.kind === 'BLIGHT_EXPLOSION' ? 0.14 : 1,
      ]}
    >
      <primitive object={cloned} />
    </group>
  );
});

const SlashArcMesh = memo(function SlashArcMesh({ slash }: { slash: SlashVfx }) {
  const outerRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const finisherRef = useRef<THREE.Mesh>(null);
  const outerMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const coreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const finisherMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const isFinisher = slash.comboStep === 3;
  const dir = slash.comboStep % 2 === 1 ? 1 : -1;
  const outerR = slash.range * (isFinisher ? 1.2 : 1.0);

  useFrame((_, rawDelta) => {
    if (useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const dur = isFinisher ? 270 : 225;
    const progress = Math.min(1, (performance.now() - slash.createdAt) / dur);
    const eased = 1 - Math.pow(1 - progress, 3);
    const targetScale = (0.68 + eased * (isFinisher ? 0.52 : 0.42)) * outerR;
    const sweepZ = THREE.MathUtils.lerp(-0.55 * dir, 0.62 * dir, eased);
    const fade = Math.max(0, 1 - Math.pow(progress, 1.45));

    if (outerRef.current) {
      const s = THREE.MathUtils.damp(outerRef.current.scale.x, targetScale, 30, dt);
      outerRef.current.scale.set(s, s, s);
      outerRef.current.rotation.z = sweepZ;
    }
    if (coreRef.current) {
      const s = THREE.MathUtils.damp(coreRef.current.scale.x, targetScale * 1.02, 34, dt);
      coreRef.current.scale.set(s, s, s);
      coreRef.current.rotation.z = sweepZ + 0.08 * dir;
    }
    if (finisherRef.current) {
      const fs = (0.65 + eased * 0.72) * outerR;
      finisherRef.current.scale.set(fs, fs, fs);
      finisherRef.current.rotation.z = -sweepZ * 0.85;
    }

    if (outerMatRef.current) outerMatRef.current.opacity = fade * 0.78;
    if (coreMatRef.current) coreMatRef.current.opacity = fade * 0.96;
    if (finisherMatRef.current) finisherMatRef.current.opacity = fade * 0.68;
  });

  const tiltX = -Math.PI / 2 + (slash.comboStep === 2 ? -0.18 : 0.14);
  const arcColor = isFinisher ? '#facc15' : slash.color === '#bdc3c7' ? '#7dd3fc' : slash.color;

  return (
    <group position={slash.position} rotation={[0, slash.yaw, 0]}>
      {/* Layer 1: Wide luminous energy trail (shared static geometry) */}
      <mesh
        ref={outerRef}
        rotation={[tiltX, 0, Math.PI * 0.12]}
        scale={[outerR * 0.68, outerR * 0.68, outerR * 0.68]}
        geometry={SHARED_SLASH_OUTER_GEO}
      >
        <meshBasicMaterial
          ref={outerMatRef}
          color={arcColor}
          transparent
          opacity={0.78}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Layer 2: Razor-bright incandescent leading blade edge (shared static geometry) */}
      <mesh
        ref={coreRef}
        position={[0, 0.04, 0]}
        rotation={[tiltX, 0, Math.PI * 0.12]}
        scale={[outerR * 0.68, outerR * 0.68, outerR * 0.68]}
        geometry={SHARED_SLASH_CORE_GEO}
      >
        <meshBasicMaterial
          ref={coreMatRef}
          color={isFinisher ? '#fffbeb' : '#ffffff'}
          transparent
          opacity={0.96}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Layer 3: Cross-slashed golden shockwave arc on Combo 3 finisher */}
      {isFinisher && (
        <mesh
          ref={finisherRef}
          position={[0, 0.08, 0]}
          rotation={[-Math.PI / 2 - 0.22, 0, 0]}
          scale={[outerR * 0.65, outerR * 0.65, outerR * 0.65]}
          geometry={SHARED_SLASH_FINISHER_GEO}
        >
          <meshBasicMaterial
            ref={finisherMatRef}
            color="#fde047"
            transparent
            opacity={0.68}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
});

const ExpandingRingMesh = memo(function ExpandingRingMesh({ ring }: { ring: RingVfx }) {
  const outerRef = useRef<THREE.Mesh>(null);
  const innerRef = useRef<THREE.Mesh>(null);
  const outerMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const innerMatRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame((_, rawDelta) => {
    if (useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const progress = Math.min(1, (performance.now() - ring.createdAt) / Math.max(1, ring.durationMs));
    const eased = 1 - Math.pow(1 - progress, 3);
    const targetR = Math.max(0.2, eased * ring.maxRadius);
    const fade = Math.max(0, 1 - Math.pow(progress, 1.3));

    if (outerRef.current) {
      const r = THREE.MathUtils.damp(outerRef.current.scale.x, targetR, 28, dt);
      outerRef.current.scale.set(r, r, 1);
    }
    if (innerRef.current) {
      const ir = THREE.MathUtils.damp(innerRef.current.scale.x, targetR * 0.88, 24, dt);
      innerRef.current.scale.set(ir, ir, 1);
    }
    if (outerMatRef.current) outerMatRef.current.opacity = fade * 0.92;
    if (innerMatRef.current) innerMatRef.current.opacity = fade * 0.42;
  });

  return (
    <group position={ring.position}>
      <mesh ref={outerRef} rotation={[-Math.PI / 2, 0, 0]} geometry={SHARED_RING_OUTER_GEO}>
        <meshBasicMaterial
          ref={outerMatRef}
          color={ring.color}
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh
        ref={innerRef}
        position={[0, 0.015, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={SHARED_RING_INNER_GEO}
      >
        <meshBasicMaterial
          ref={innerMatRef}
          color={ring.color}
          transparent
          opacity={0.42}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
});

const SlashVfxLayer = memo(function SlashVfxLayer() {
  const slashEffects = useGameStore((s) => s.slashEffects);
  return (
    <>
      {slashEffects.map((slash) => (
        <SlashArcMesh key={slash.id} slash={slash} />
      ))}
    </>
  );
});

const RingVfxLayer = memo(function RingVfxLayer() {
  const ringEffects = useGameStore((s) => s.ringEffects);
  return (
    <>
      {ringEffects.map((ring) => (
        <ExpandingRingMesh key={ring.id} ring={ring} />
      ))}
    </>
  );
});

const MeshVfxLayer = memo(function MeshVfxLayer() {
  const meshEffects = useGameStore((s) => s.meshEffects);
  return (
    <>
      {meshEffects.map((vfx) => (
        <MeshVfxInstance key={vfx.id} vfx={vfx} />
      ))}
    </>
  );
});

const FloatingDamageLayer = memo(function FloatingDamageLayer() {
  const floatingDamages = useGameStore((s) => s.floatingDamages);
  const pvpMatchEnded = useGameStore((s) => s.pvpMatchEnded);
  if (pvpMatchEnded || floatingDamages.length === 0) return null;
  return (
    <>
      {floatingDamages.map((dmg) => (
        <Html
          key={dmg.id}
          position={dmg.position}
          center
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            className="animate-float-up font-bold whitespace-nowrap select-none"
            style={{
              color: dmg.color,
              fontSize: dmg.isLevelUp ? '1.65rem' : dmg.isCrit ? '1.35rem' : '0.98rem',
              fontFamily: dmg.isLevelUp
                ? '"Playfair Display", Georgia, serif'
                : '"Be Vietnam Pro", system-ui, sans-serif',
              letterSpacing: dmg.isLevelUp ? '0.08em' : 'normal',
              textShadow: '0 2px 4px rgba(0,0,0,0.95)',
            }}
          >
            {dmg.text}
          </div>
        </Html>
      ))}
    </>
  );
});

export function VfxLayer() {
  return (
    <group>
      <SlashVfxLayer />
      <RingVfxLayer />
      <MeshVfxLayer />
      <FloatingDamageLayer />
    </group>
  );
}

useGLTF.preload(MESH_VFX_PATHS.FORGE_UPGRADE);
useGLTF.preload(MESH_VFX_PATHS.DASH_SLASH);
useGLTF.preload(MESH_VFX_PATHS.SOLAR_WHIRLWIND);
useGLTF.preload(MESH_VFX_PATHS.BLIGHT_EXPLOSION);
