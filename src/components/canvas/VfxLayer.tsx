import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import {
  DAMAGE_TEXT_POOL_SIZE,
  MESH_VFX_PER_KIND,
  RING_POOL_SIZE,
  SLASH_POOL_SIZE,
  vfxPool,
} from '../../store/vfxPool';
import { MeshVfxKind } from '../../types/game';

const MESH_VFX_PATHS: Record<MeshVfxKind, string> = {
  FORGE_UPGRADE: '/models/vfx/vfx_forge_upgrade.glb',
  DASH_SLASH: '/models/vfx/vfx_dash_slash.glb',
  SOLAR_WHIRLWIND: '/models/vfx/vfx_solar_whirlwind.glb',
  BLIGHT_EXPLOSION: '/models/vfx/vfx_blight_explosion.glb',
};

const MESH_VFX_KINDS: MeshVfxKind[] = [
  'FORGE_UPGRADE',
  'DASH_SLASH',
  'SOLAR_WHIRLWIND',
  'BLIGHT_EXPLOSION',
];

// Shared normalized GPU ring geometries (allocated ONCE at module load)
// Centered on theta = -PI/2 so after rotation.x = -PI/2 the arc faces +Z (exact AimTelegraph forward direction!)
const SHARED_SLASH_OUTER_GEO = new THREE.RingGeometry(0.62, 1.0, 20, 1, -Math.PI * 0.5 - Math.PI * 0.46, Math.PI * 0.92);
const SHARED_SLASH_CORE_GEO = new THREE.RingGeometry(0.86, 1.03, 20, 1, -Math.PI * 0.5 - Math.PI * 0.42, Math.PI * 0.84);
const SHARED_SLASH_FINISHER_GEO = new THREE.RingGeometry(0.62, 1.06, 20, 1, -Math.PI * 0.5 - Math.PI * 0.52, Math.PI * 1.04);
const SHARED_RING_OUTER_GEO = new THREE.RingGeometry(0.84, 1.0, 24);
const SHARED_RING_INNER_GEO = new THREE.RingGeometry(0.42, 0.86, 20);

// Scratchpad vectors & colors (ZERO per-frame GC allocations!)
const _projVec = new THREE.Vector3();
const SLASH_SLOTS = Array.from({ length: SLASH_POOL_SIZE }, (_, i) => i);
const RING_SLOTS = Array.from({ length: RING_POOL_SIZE }, (_, i) => i);

interface PooledMeshVfxVisual {
  cloned: THREE.Object3D;
  ownedMats: { mat: THREE.MeshStandardMaterial; baseOpacity: number; baseEmissive: number }[];
  ringObj: THREE.Object3D | null;
  sparksObj: THREE.Object3D | null;
  spikesObj: THREE.Object3D | null;
  coreObj: THREE.Object3D | null;
}

function buildPooledMeshVisual(scene: THREE.Object3D): PooledMeshVfxVisual {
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
          copy.flatShading = false;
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
}

/**
 * Pooled Slash Arcs (16 fixed slots) — zero React mounts/unmounts during melee combos!
 */
const SlashPoolLayer = memo(function SlashPoolLayer() {
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const outerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const coreRefs = useRef<(THREE.Mesh | null)[]>([]);
  const finisherRefs = useRef<(THREE.Mesh | null)[]>([]);
  const outerMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const coreMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const finisherMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const lastColorHexRef = useRef<string[]>(new Array(SLASH_POOL_SIZE).fill(''));

  useFrame((_, rawDelta) => {
    const ended = useGameStore.getState().pvpMatchEnded;
    const now = performance.now();
    const dt = Math.min(rawDelta, 0.1);

    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      const slot = vfxPool.slashes[i];
      const grp = groupRefs.current[i];
      if (!grp) continue;

      if (ended || !slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }

      const isFinisher = slot.comboStep === 3;
      const dur = isFinisher ? 270 : 225;
      const elapsed = now - slot.createdAt;
      if (elapsed >= dur) {
        slot.active = false;
        grp.visible = false;
        continue;
      }

      const progress = Math.max(0, Math.min(1, elapsed / dur));
      const eased = 1 - Math.pow(1 - progress, 3);
      const dir = slot.comboStep % 2 === 1 ? 1 : -1;
      const outerR = (slot.range + 0.65) * (isFinisher ? 1.12 : 1.0);
      const targetScale = (0.68 + eased * (isFinisher ? 0.52 : 0.42)) * outerR;
      const sweepZ = THREE.MathUtils.lerp(-0.55 * dir, 0.62 * dir, eased);
      const fade = Math.max(0, 1 - Math.pow(progress, 1.45));
      const tiltX = -Math.PI / 2 + (slot.comboStep === 2 ? -0.18 : 0.14);

      if (!grp.visible) grp.visible = true;
      grp.position.set(slot.position[0], slot.position[1], slot.position[2]);
      grp.rotation.set(0, slot.yaw, 0);

      const arcColor = isFinisher ? '#facc15' : slot.color === '#bdc3c7' ? '#7dd3fc' : slot.color;
      if (lastColorHexRef.current[i] !== arcColor) {
        lastColorHexRef.current[i] = arcColor;
        outerMatRefs.current[i]?.color.set(arcColor);
        coreMatRefs.current[i]?.color.set(isFinisher ? '#fffbeb' : '#ffffff');
      }

      const outer = outerRefs.current[i];
      if (outer) {
        const s = elapsed < 24 ? outerR * 0.68 : THREE.MathUtils.damp(outer.scale.x, targetScale, 30, dt);
        outer.scale.set(s, s, s);
        outer.rotation.set(tiltX, 0, sweepZ);
      }

      const core = coreRefs.current[i];
      if (core) {
        const s =
          elapsed < 24 ? outerR * 0.68 : THREE.MathUtils.damp(core.scale.x, targetScale * 1.02, 34, dt);
        core.scale.set(s, s, s);
        core.rotation.set(tiltX, 0, sweepZ + 0.08 * dir);
      }

      const fin = finisherRefs.current[i];
      if (fin) {
        fin.visible = isFinisher;
        if (isFinisher) {
          const fs = (0.65 + eased * 0.72) * outerR;
          fin.scale.set(fs, fs, fs);
          fin.rotation.set(-Math.PI / 2 - 0.22, 0, -sweepZ * 0.85);
        }
      }

      const oMat = outerMatRefs.current[i];
      const cMat = coreMatRefs.current[i];
      const fMat = finisherMatRefs.current[i];
      if (oMat) oMat.opacity = fade * 0.78;
      if (cMat) cMat.opacity = fade * 0.96;
      if (fMat && isFinisher) fMat.opacity = fade * 0.68;
    }
  });

  return (
    <group>
      {SLASH_SLOTS.map((idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          visible={false}
        >
          <mesh
            ref={(el) => {
              outerRefs.current[idx] = el;
            }}
            geometry={SHARED_SLASH_OUTER_GEO}
            frustumCulled={false}
          >
            <meshBasicMaterial
              ref={(el) => {
                outerMatRefs.current[idx] = el;
              }}
              color="#7dd3fc"
              transparent
              opacity={0.78}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh
            ref={(el) => {
              coreRefs.current[idx] = el;
            }}
            position={[0, 0.04, 0]}
            geometry={SHARED_SLASH_CORE_GEO}
            frustumCulled={false}
          >
            <meshBasicMaterial
              ref={(el) => {
                coreMatRefs.current[idx] = el;
              }}
              color="#ffffff"
              transparent
              opacity={0.96}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh
            ref={(el) => {
              finisherRefs.current[idx] = el;
            }}
            visible={false}
            position={[0, 0.08, 0]}
            geometry={SHARED_SLASH_FINISHER_GEO}
            frustumCulled={false}
          >
            <meshBasicMaterial
              ref={(el) => {
                finisherMatRefs.current[idx] = el;
              }}
              color="#fde047"
              transparent
              opacity={0.68}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
});

/**
 * Pooled Expanding Shockwave Rings (20 fixed slots) — zero React mounts/unmounts!
 */
const RingPoolLayer = memo(function RingPoolLayer() {
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const outerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const innerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const outerMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const innerMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const lastColorHexRef = useRef<string[]>(new Array(RING_POOL_SIZE).fill(''));

  useFrame((_, rawDelta) => {
    const ended = useGameStore.getState().pvpMatchEnded;
    const now = performance.now();
    const dt = Math.min(rawDelta, 0.1);

    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const slot = vfxPool.rings[i];
      const grp = groupRefs.current[i];
      if (!grp) continue;

      if (ended || !slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }

      const elapsed = now - slot.createdAt;
      const dur = Math.max(1, slot.durationMs);
      if (elapsed >= dur) {
        slot.active = false;
        grp.visible = false;
        continue;
      }

      const progress = Math.max(0, Math.min(1, elapsed / dur));
      const eased = 1 - Math.pow(1 - progress, 3);
      const targetR = Math.max(0.2, eased * slot.maxRadius);
      const fade = Math.max(0, 1 - Math.pow(progress, 1.3));

      if (!grp.visible) grp.visible = true;
      grp.position.set(slot.position[0], slot.position[1], slot.position[2]);

      if (lastColorHexRef.current[i] !== slot.color) {
        lastColorHexRef.current[i] = slot.color;
        outerMatRefs.current[i]?.color.set(slot.color);
        innerMatRefs.current[i]?.color.set(slot.color);
      }

      const outer = outerRefs.current[i];
      if (outer) {
        const r = elapsed < 24 ? 0.2 : THREE.MathUtils.damp(outer.scale.x, targetR, 28, dt);
        outer.scale.set(r, r, 1);
      }
      const inner = innerRefs.current[i];
      if (inner) {
        const ir = elapsed < 24 ? 0.18 : THREE.MathUtils.damp(inner.scale.x, targetR * 0.88, 24, dt);
        inner.scale.set(ir, ir, 1);
      }
      const oMat = outerMatRefs.current[i];
      const iMat = innerMatRefs.current[i];
      if (oMat) oMat.opacity = fade * 0.92;
      if (iMat) iMat.opacity = fade * 0.42;
    }
  });

  return (
    <group>
      {RING_SLOTS.map((idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          visible={false}
        >
          <mesh
            ref={(el) => {
              outerRefs.current[idx] = el;
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={SHARED_RING_OUTER_GEO}
            frustumCulled={false}
          >
            <meshBasicMaterial
              ref={(el) => {
                outerMatRefs.current[idx] = el;
              }}
              color="#ffffff"
              transparent
              opacity={0.92}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh
            ref={(el) => {
              innerRefs.current[idx] = el;
            }}
            position={[0, 0.015, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={SHARED_RING_INNER_GEO}
            frustumCulled={false}
          >
            <meshBasicMaterial
              ref={(el) => {
                innerMatRefs.current[idx] = el;
              }}
              color="#ffffff"
              transparent
              opacity={0.42}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
});

/**
 * Pooled GLB Mesh VFX (4 pre-cloned instances × 4 Weapon Art / Explosion kinds = 16 permanent slots).
 * Cloned ONCE at startup — ZERO clone/dispose/shader-compile hitch when spamming skills!
 */
const MeshVfxPoolLayer = memo(function MeshVfxPoolLayer() {
  const forgeScene = useResolvedAssetScene('vfx_forge_upgrade');
  const dashScene = useResolvedAssetScene('vfx_dash_slash');
  const whirlScene = useResolvedAssetScene('vfx_solar_whirlwind');
  const blightScene = useResolvedAssetScene('vfx_blight_explosion');

  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const lastStartedAtRef = useRef<number[]>(new Array(MESH_VFX_KINDS.length * MESH_VFX_PER_KIND).fill(0));

  const visuals = useMemo<PooledMeshVfxVisual[]>(() => {
    const scenes: Record<MeshVfxKind, THREE.Object3D> = {
      FORGE_UPGRADE: forgeScene,
      DASH_SLASH: dashScene,
      SOLAR_WHIRLWIND: whirlScene,
      BLIGHT_EXPLOSION: blightScene,
    };
    const out: PooledMeshVfxVisual[] = [];
    for (let k = 0; k < MESH_VFX_KINDS.length; k++) {
      const kind = MESH_VFX_KINDS[k];
      for (let i = 0; i < MESH_VFX_PER_KIND; i++) {
        out.push(buildPooledMeshVisual(scenes[kind]));
      }
    }
    return out;
  }, [forgeScene, dashScene, whirlScene, blightScene]);

  useEffect(() => {
    return () => {
      for (let i = 0; i < visuals.length; i++) {
        const mats = visuals[i].ownedMats;
        for (let m = 0; m < mats.length; m++) mats[m].mat.dispose();
      }
    };
  }, [visuals]);

  useFrame((_, rawDelta) => {
    const ended = useGameStore.getState().pvpMatchEnded;
    const now = performance.now();
    const dt = Math.min(rawDelta, 0.1);

    for (let i = 0; i < vfxPool.meshVfx.length; i++) {
      const slot = vfxPool.meshVfx[i];
      const grp = groupRefs.current[i];
      const vis = visuals[i];
      if (!grp || !vis) continue;

      if (ended || !slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }

      const elapsed = now - slot.createdAt;
      const dur = Math.max(1, slot.durationMs);
      if (elapsed >= dur) {
        slot.active = false;
        grp.visible = false;
        continue;
      }

      const isFresh = lastStartedAtRef.current[i] !== slot.createdAt;
      if (isFresh) {
        lastStartedAtRef.current[i] = slot.createdAt;
        grp.position.set(slot.position[0], slot.position[1], slot.position[2]);
        grp.rotation.set(0, slot.yaw, 0);
        if (vis.sparksObj) {
          vis.sparksObj.position.set(0, 0, 0);
          vis.sparksObj.rotation.set(0, 0, 0);
        }
        if (vis.ringObj) vis.ringObj.scale.set(1, 1, 1);
        if (vis.spikesObj) {
          vis.spikesObj.scale.set(1, 1, 1);
          vis.spikesObj.rotation.set(0, 0, 0);
        }
        if (vis.coreObj) vis.coreObj.rotation.set(0, 0, 0);
      }

      if (!grp.visible) grp.visible = true;
      const progress = Math.min(1, Math.max(0, elapsed / dur));
      const baseScale = slot.scale;

      if (slot.kind === 'BLIGHT_EXPLOSION') {
        const popT = Math.min(1, elapsed / 220);
        const eased = 1 - Math.pow(1 - popT, 3);
        const sc = (0.14 + eased * 1.28) * baseScale;
        grp.scale.set(sc, sc * (0.92 + Math.sin(progress * Math.PI) * 0.18), sc);
        grp.rotation.y += dt * 1.8;
        if (vis.ringObj) {
          const ringS = 0.85 + progress * 1.35;
          vis.ringObj.scale.set(ringS, 1, ringS);
        }
        if (vis.spikesObj) {
          const spikeS = 0.75 + eased * 0.65;
          vis.spikesObj.scale.set(spikeS, spikeS, spikeS);
          vis.spikesObj.rotation.y -= dt * 3.2;
        }
      } else if (slot.kind === 'SOLAR_WHIRLWIND') {
        const pop = Math.sin(Math.min(1, progress * 1.15) * Math.PI);
        const sc = (0.68 + pop * 0.44) * baseScale;
        grp.scale.set(sc, (0.78 + pop * 0.35) * baseScale, sc);
        grp.rotation.y += dt * 18.5;
        if (vis.coreObj) vis.coreObj.rotation.y -= dt * 24;
        if (vis.sparksObj) {
          vis.sparksObj.rotation.y -= dt * 9.5;
          vis.sparksObj.position.y = progress * 0.85;
        }
      } else if (slot.kind === 'DASH_SLASH') {
        const stretchZ = (0.62 + (1 - Math.pow(1 - progress, 3)) * 0.58) * baseScale;
        const widthX = (1.12 - progress * 0.24) * baseScale;
        grp.scale.set(widthX, baseScale, stretchZ);
        if (vis.sparksObj) vis.sparksObj.position.z = progress * 0.9;
      } else if (slot.kind === 'FORGE_UPGRADE') {
        const eased = 1 - Math.pow(1 - progress, 2);
        const sc = (0.72 + eased * 0.48) * baseScale;
        grp.scale.set(sc, (0.8 + eased * 0.35) * baseScale, sc);
        grp.rotation.y += dt * 4.2;
        grp.position.y = slot.position[1] + progress * 0.55;
        if (vis.sparksObj) {
          vis.sparksObj.rotation.y -= dt * 6.5;
          vis.sparksObj.position.y = progress * 1.2;
        }
      }

      const alpha = progress < 0.2 ? 1 : Math.max(0, 1 - Math.pow((progress - 0.2) / 0.8, 1.35));
      const pulse = progress < 0.18 ? 1.45 : 1.0;
      const mats = vis.ownedMats;
      for (let m = 0; m < mats.length; m++) {
        const entry = mats[m];
        entry.mat.opacity = alpha * entry.baseOpacity;
        entry.mat.emissiveIntensity = entry.baseEmissive * pulse * (0.55 + 0.45 * alpha);
      }
    }
  });

  return (
    <group>
      {visuals.map((vis, idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          visible={false}
        >
          <primitive object={vis.cloned} />
        </group>
      ))}
    </group>
  );
});

/**
 * Projects pooled Floating Damage slots onto the fixed 24-node DOM overlay in App.tsx.
 * Eliminates 100% of @react-three/drei <Html> portal mounts/unmounts during combat!
 */
const FloatingDamageProjector = memo(function FloatingDamageProjector() {
  const { camera, size } = useThree();

  useFrame(() => {
    const ended = useGameStore.getState().pvpMatchEnded;
    const now = performance.now();
    const halfW = size.width * 0.5;
    const halfH = size.height * 0.5;

    for (let i = 0; i < DAMAGE_TEXT_POOL_SIZE; i++) {
      const slot = vfxPool.floatingDamages[i];
      const node = vfxPool.damageDomNodes[i];
      if (!node) continue;

      if (ended || !slot.active) {
        if (node.style.display !== 'none') node.style.display = 'none';
        continue;
      }

      const elapsed = now - slot.createdAt;
      if (elapsed >= slot.durationMs) {
        slot.active = false;
        node.style.display = 'none';
        continue;
      }

      if (slot.dirtyDom) {
        slot.dirtyDom = false;
        node.textContent = slot.text;
        node.style.color = slot.color;
        node.style.fontSize = slot.isLevelUp ? '1.55rem' : slot.isCrit ? '1.3rem' : '0.96rem';
        node.style.fontFamily = slot.isLevelUp
          ? '"Playfair Display", Georgia, serif'
          : '"Be Vietnam Pro", system-ui, sans-serif';
        node.style.letterSpacing = slot.isLevelUp ? '0.08em' : 'normal';
      }

      const progress = Math.max(0, Math.min(1, elapsed / slot.durationMs));
      const floatUpY = slot.y + progress * (slot.isLevelUp ? 1.55 : 1.15);
      _projVec.set(slot.x, floatUpY, slot.z).project(camera);

      // Behind camera or offscreen cull
      if (_projVec.z > 1 || _projVec.x < -1.15 || _projVec.x > 1.15 || _projVec.y < -1.15 || _projVec.y > 1.15) {
        if (node.style.display !== 'none') node.style.display = 'none';
        continue;
      }

      const sx = _projVec.x * halfW + halfW;
      const sy = -_projVec.y * halfH + halfH;
      const popScale =
        progress < 0.14
          ? 0.72 + (progress / 0.14) * (slot.isCrit || slot.isLevelUp ? 0.5 : 0.34)
          : 1.0 + (slot.isCrit ? 0.08 : 0);
      const opacity = progress < 0.62 ? 1 : Math.max(0, 1 - (progress - 0.62) / 0.38);

      if (node.style.display !== 'block') node.style.display = 'block';
      node.style.opacity = opacity.toFixed(2);
      node.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${popScale.toFixed(2)})`;
    }
  });

  return null;
});

export function VfxLayer() {
  return (
    <group>
      <SlashPoolLayer />
      <RingPoolLayer />
      <MeshVfxPoolLayer />
      <FloatingDamageProjector />
    </group>
  );
}

useGLTF.preload(MESH_VFX_PATHS.FORGE_UPGRADE);
useGLTF.preload(MESH_VFX_PATHS.DASH_SLASH);
useGLTF.preload(MESH_VFX_PATHS.SOLAR_WHIRLWIND);
useGLTF.preload(MESH_VFX_PATHS.BLIGHT_EXPLOSION);
