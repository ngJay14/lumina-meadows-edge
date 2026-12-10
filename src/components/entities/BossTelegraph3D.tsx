import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BossTelegraphPlan } from '../../../shared/bossSkillEngine.mjs';

interface BossTelegraph3DProps {
  plan: BossTelegraphPlan | null | undefined;
  /** Optional explicit progress 0..1 (e.g., from 3D Demo); if omitted, auto-advances from startedAtMs */
  progressOverride?: number;
  startedAtMs?: number;
}

/**
 * Reusable 3D Boss Telegraph Renderer (Zero per-frame allocations).
 * Shared identically by:
 *   - Live Game Runtime (src/components/entities/Boss.tsx) for Solo & Multiplayer
 *   - Admin 3D Boss Skill Demo (src/components/admin/BossSkillPreview3D.tsx)
 * Supports all 5 geometric telegraph shapes: CIRCLE, MULTI_CIRCLE, CONE, LINE, RING_SELF.
 */
export const BossTelegraph3D = memo(function BossTelegraph3D({
  plan,
  progressOverride,
  startedAtMs = 0,
}: BossTelegraph3DProps) {
  const fillRefs = useRef<(THREE.Mesh | null)[]>([]);
  const lineFillRef = useRef<THREE.Mesh>(null);
  const coneFillRef = useRef<THREE.Mesh>(null);

  const color = plan?.colorHex || '#ef4444';
  const shape = plan?.shape || 'NONE';
  const radius = Math.max(0.5, plan?.radius || 3.5);
  const width = Math.max(0.8, plan?.width || 2.2);
  const length = Math.max(1.5, plan?.length || radius);
  const angleRad = ((Math.max(15, Math.min(359, plan?.angleDeg || 90))) * Math.PI) / 180;
  const yaw = plan?.yaw || 0;
  const origin = plan?.origin || [0, 0.16, 0];
  const targets = plan?.targets && plan.targets.length > 0 ? plan.targets : [origin];
  const telegraphMs = Math.max(200, (plan?.telegraphSec || 0.8) * 1000);

  // Memoize cone geometry only when radius or angle changes (never in useFrame)
  const coneGeos = useMemo(() => {
    if (shape !== 'CONE') return null;
    const startAngle = -angleRad / 2;
    const fillGeo = new THREE.CircleGeometry(radius, 28, startAngle, angleRad);
    const borderGeo = new THREE.RingGeometry(Math.max(0.1, radius - 0.18), radius, 28, 1, startAngle, angleRad);
    return { fillGeo, borderGeo };
  }, [shape, radius, angleRad]);

  useFrame(() => {
    if (!plan || shape === 'NONE') return;
    let p: number;
    if (typeof progressOverride === 'number') {
      p = Math.max(0.05, Math.min(1, progressOverride));
    } else if (startedAtMs > 0) {
      p = Math.max(0.05, Math.min(1, (Date.now() - startedAtMs) / telegraphMs));
    } else {
      p = 0.65;
    }

    if (shape === 'CIRCLE' || shape === 'MULTI_CIRCLE' || shape === 'RING_SELF') {
      for (let i = 0; i < fillRefs.current.length; i++) {
        const m = fillRefs.current[i];
        if (m) m.scale.set(p, p, 1);
      }
    } else if (shape === 'CONE' && coneFillRef.current) {
      coneFillRef.current.scale.set(p, p, 1);
    } else if (shape === 'LINE' && lineFillRef.current) {
      lineFillRef.current.scale.set(1, p, 1);
      lineFillRef.current.position.set(0, 0.01, (length * p) / 2);
    }
  });

  if (!plan || shape === 'NONE') return null;

  if (shape === 'CIRCLE' || shape === 'MULTI_CIRCLE' || shape === 'RING_SELF') {
    const drawTargets = shape === 'RING_SELF' ? [origin] : targets;
    return (
      <>
        {drawTargets.map((pos, idx) => (
          <group key={idx} position={[pos[0], 0.16, pos[2]]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[Math.max(0.1, radius - 0.18), radius, 32]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={0.92}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
            <mesh
              ref={(el) => {
                fillRefs.current[idx] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <circleGeometry args={[radius, 28]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={shape === 'RING_SELF' ? 0.24 : 0.35}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>
        ))}
      </>
    );
  }

  if (shape === 'CONE' && coneGeos) {
    // Rotate plane into XZ and align +X local sector center with +Z world forward rotated by yaw
    return (
      <group position={[origin[0], 0.16, origin[2]]} rotation={[0, yaw - Math.PI / 2, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} geometry={coneGeos.borderGeo}>
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh ref={coneFillRef} rotation={[-Math.PI / 2, 0, 0]} geometry={coneGeos.fillGeo}>
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.34}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>
    );
  }

  if (shape === 'LINE') {
    const borderThick = 0.14;
    return (
      <group position={[origin[0], 0.16, origin[2]]} rotation={[0, yaw, 0]}>
        {/* Outer lane floor outline */}
        <mesh position={[0, 0, length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[width, length]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.16}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        {/* Left & Right border rails */}
        <mesh position={[-width / 2, 0.005, length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[borderThick, length]} />
          <meshBasicMaterial color={color} transparent opacity={0.92} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        <mesh position={[width / 2, 0.005, length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[borderThick, length]} />
          <meshBasicMaterial color={color} transparent opacity={0.92} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        {/* Expanding fill bar advancing along +Z */}
        <mesh ref={lineFillRef} position={[0, 0.01, length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[width - borderThick, length]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.42}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>
    );
  }

  return null;
});
