import { memo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { spawnPooledRing } from '../../store/vfxPool';

export interface ActiveSkillTelegraph {
  active: boolean;
  shape: string;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  radius: number;
  range: number;
  color: string;
  opacity: number;
  startedAtMs: number;
  durationMs: number;
  impactVfxId: string | null;
}

const TELEGRAPH_POOL_SIZE = 12;
const TELEGRAPH_SLOTS = Array.from({ length: TELEGRAPH_POOL_SIZE }, (_, i) => i);

const SHARED_RING_GEO = new THREE.RingGeometry(0.86, 1.0, 32);
const SHARED_DISC_GEO = new THREE.CircleGeometry(1.0, 32);
const SHARED_BEAM_GEO = new THREE.PlaneGeometry(1.0, 1.0);

const telegraphPool: ActiveSkillTelegraph[] = Array.from({ length: TELEGRAPH_POOL_SIZE }, () => ({
  active: false,
  shape: 'CIRCLE',
  x: 0,
  z: 0,
  dirX: 0,
  dirZ: 1,
  radius: 2,
  range: 4,
  color: '#ef4444',
  opacity: 0.45,
  startedAtMs: 0,
  durationMs: 600,
  impactVfxId: null,
}));
let telegraphCursor = 0;

/**
 * Pushes a data-driven skill telegraph into the fixed-size GPU pool (zero allocations).
 */
export function pushSkillTelegraph(params: {
  shape?: string;
  x: number;
  z: number;
  dirX?: number;
  dirZ?: number;
  radius?: number;
  range?: number;
  color?: string;
  opacity?: number;
  durationMs?: number;
  castVfxId?: string | null;
  impactVfxId?: string | null;
}): void {
  const slot = telegraphPool[telegraphCursor % TELEGRAPH_POOL_SIZE];
  telegraphCursor = (telegraphCursor + 1) % TELEGRAPH_POOL_SIZE;
  slot.active = true;
  slot.shape = String(params.shape || 'CIRCLE').toUpperCase();
  slot.x = params.x;
  slot.z = params.z;
  slot.dirX = params.dirX ?? 0;
  slot.dirZ = params.dirZ ?? 1;
  slot.radius = Math.max(0.25, params.radius ?? 2);
  slot.range = Math.max(0.5, params.range ?? 4);
  slot.color = params.color || '#ef4444';
  slot.opacity = Math.max(0.1, Math.min(0.85, params.opacity ?? 0.45));
  slot.startedAtMs = performance.now();
  slot.durationMs = Math.max(120, params.durationMs ?? 600);
  slot.impactVfxId = params.impactVfxId ?? null;

  if (params.castVfxId) {
    spawnPooledRing({
      position: [params.x, 0.16, params.z],
      maxRadius: Math.max(1.2, slot.radius * 0.7),
      color: slot.color,
      durationMs: 320,
    });
  }
}

/**
 * Zero-allocation 3D telegraph renderer for all data-driven SkillExecutor delivery shapes.
 */
export const SkillTelegraphLayer = memo(function SkillTelegraphLayer() {
  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const outerMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const fillMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const fillMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const beamMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const beamMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const lastColorRefs = useRef<string[]>(new Array(TELEGRAPH_POOL_SIZE).fill(''));

  useFrame(() => {
    const now = performance.now();
    for (let i = 0; i < TELEGRAPH_POOL_SIZE; i++) {
      const slot = telegraphPool[i];
      const grp = groupRefs.current[i];
      if (!grp) continue;

      if (!slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }

      const progress = (now - slot.startedAtMs) / slot.durationMs;
      if (progress >= 1) {
        slot.active = false;
        grp.visible = false;
        if (slot.impactVfxId) {
          spawnPooledRing({
            position: [slot.x, 0.16, slot.z],
            maxRadius: slot.radius,
            color: slot.color,
            durationMs: 380,
          });
        }
        continue;
      }

      grp.visible = true;
      grp.position.set(slot.x, 0.14, slot.z);

      const isLineLike = slot.shape === 'LINE' || slot.shape === 'BEAM' || slot.shape === 'DASH_STRIKE';
      const fillMesh = fillMeshRefs.current[i];
      const beamMesh = beamMeshRefs.current[i];
      const outerMat = outerMatRefs.current[i];
      const fillMat = fillMatRefs.current[i];
      const beamMat = beamMatRefs.current[i];

      if (lastColorRefs.current[i] !== slot.color) {
        lastColorRefs.current[i] = slot.color;
        outerMat?.color.set(slot.color);
        fillMat?.color.set(slot.color);
        beamMat?.color.set(slot.color);
      }

      if (isLineLike) {
        const yaw = Math.atan2(slot.dirX, slot.dirZ);
        grp.rotation.set(0, yaw, 0);
        if (fillMesh) fillMesh.visible = false;
        if (beamMesh) {
          beamMesh.visible = true;
          beamMesh.position.set(0, 0, slot.range * 0.5);
          beamMesh.scale.set(Math.max(0.5, slot.radius * 2), slot.range, 1);
        }
        if (beamMat) beamMat.opacity = slot.opacity * (0.45 + 0.55 * progress);
      } else {
        grp.rotation.set(0, 0, 0);
        if (beamMesh) beamMesh.visible = false;
        if (fillMesh) {
          fillMesh.visible = true;
          const fillScale = Math.max(0.08, slot.radius * progress);
          fillMesh.scale.set(fillScale, fillScale, 1);
        }
        if (outerMat) outerMat.opacity = Math.min(0.95, slot.opacity + 0.35);
        if (fillMat) fillMat.opacity = slot.opacity * 0.7;
      }
      grp.scale.set(isLineLike ? 1 : slot.radius, 1, isLineLike ? 1 : slot.radius);
    }
  });

  return (
    <group name="skill_telegraph_layer">
      {TELEGRAPH_SLOTS.map((idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          visible={false}
        >
          <mesh rotation={[-Math.PI / 2, 0, 0]} geometry={SHARED_RING_GEO}>
            <meshBasicMaterial
              ref={(el) => {
                outerMatRefs.current[idx] = el;
              }}
              color="#ef4444"
              transparent
              opacity={0.75}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh
            ref={(el) => {
              fillMeshRefs.current[idx] = el;
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={SHARED_DISC_GEO}
          >
            <meshBasicMaterial
              ref={(el) => {
                fillMatRefs.current[idx] = el;
              }}
              color="#ef4444"
              transparent
              opacity={0.35}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh
            ref={(el) => {
              beamMeshRefs.current[idx] = el;
            }}
            visible={false}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={SHARED_BEAM_GEO}
          >
            <meshBasicMaterial
              ref={(el) => {
                beamMatRefs.current[idx] = el;
              }}
              color="#facc15"
              transparent
              opacity={0.45}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
});
