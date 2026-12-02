import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';

const _projVec = new THREE.Vector3();

/**
 * 3D Tutorial Beacon & Screen-Space Projector
 * - Renders a pulsing golden beacon ring + floating vertical arrow over the active 3D landmark.
 * - Projects the 3D landmark to 2D screen pixels into `gameRefs.tutorialScreenTarget`
 *   so TutorialOverlay can draw a crisp 2D spotlight circle around it with ZERO React re-renders!
 */
export function TutorialBeacon() {
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const { camera, size } = useThree();

  const rootRef = useRef<THREE.Group>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const arrowRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const target = gameRefs.tutorialWorldTargetPos;
    if (!tutorialMode || !target) {
      if (rootRef.current) rootRef.current.visible = false;
      gameRefs.tutorialScreenTarget.visible = false;
      return;
    }

    const t = state.clock.elapsedTime;
    if (rootRef.current) {
      rootRef.current.visible = true;
      rootRef.current.position.set(target[0], 0.08, target[2]);
    }
    if (outerRingRef.current) {
      const pulse = 1 + Math.sin(t * 4.2) * 0.16;
      outerRingRef.current.scale.set(pulse, pulse, 1);
      outerRingRef.current.rotation.z = t * 1.1;
    }
    if (arrowRef.current) {
      arrowRef.current.position.y = Math.max(1.8, target[1] + 1.5) + Math.sin(t * 5.0) * 0.35;
      arrowRef.current.rotation.y = t * 2.2;
    }

    // Project 3D world landmark into 2D viewport pixel coordinates (zero heap allocations)
    _projVec.set(target[0], target[1], target[2]).project(camera);
    const inFront = _projVec.z >= -1 && _projVec.z <= 1;
    const rawX = (_projVec.x * 0.5 + 0.5) * size.width;
    const rawY = (-_projVec.y * 0.5 + 0.5) * size.height;
    const margin = 44;
    const clampedX = Math.max(margin, Math.min(size.width - margin, rawX));
    const clampedY = Math.max(margin, Math.min(size.height - margin, rawY));

    gameRefs.tutorialScreenTarget.visible = inFront;
    gameRefs.tutorialScreenTarget.x = clampedX;
    gameRefs.tutorialScreenTarget.y = clampedY;
    gameRefs.tutorialScreenTarget.clamped =
      Math.abs(clampedX - rawX) > 2 || Math.abs(clampedY - rawY) > 2;
  });

  if (!tutorialMode) return null;

  return (
    <group ref={rootRef} visible={false}>
      {/* Ground glowing target circle */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.45, 1.85, 32]} />
        <meshBasicMaterial
          color="#facc15"
          transparent
          opacity={0.85}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {/* Pulsing outer halo */}
      <mesh ref={outerRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[2.0, 2.25, 24]} />
        <meshBasicMaterial
          color="#fde047"
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {/* Vertical beacon shaft */}
      <mesh position={[0, 2.6, 0]}>
        <cylinderGeometry args={[0.08, 0.35, 5.2, 10, 1, true]} />
        <meshBasicMaterial
          color="#facc15"
          transparent
          opacity={0.22}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {/* Floating downward arrow cone */}
      <mesh ref={arrowRef} position={[0, 2.6, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.45, 0.95, 6]} />
        <meshStandardMaterial
          color="#fef08a"
          emissive="#f59e0b"
          emissiveIntensity={2.8}
          flatShading
        />
      </mesh>
    </group>
  );
}
