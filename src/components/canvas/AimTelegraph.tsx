import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { gameRefs } from '../../store/gameRefs';
import { useGameStore } from '../../store/useGameStore';

const MELEE_HALF_ARC = 0.96; // ~110 deg melee swing cone centered on +Z
const FAN_ANGLES = [-0.22, 0, 0.22];

/**
 * 3D Ground Aim Range & Direction Telegraph
 * Driven purely from `gameRefs.aimPreview` inside `useFrame` (ZERO React setState, ZERO allocations).
 * Supports Melee sweep cone, Bow trajectory line, Dash/Wave corridor, Solar Whirlwind AoE ring,
 * and Starlight Volley 3-arrow fan on both PC (hold mouse/key) and Mobile (hold & drag button).
 */
export function AimTelegraph() {
  const rootRef = useRef<THREE.Group>(null);
  const meleeGroupRef = useRef<THREE.Group>(null);
  const lineGroupRef = useRef<THREE.Group>(null);
  const lineBodyRef = useRef<THREE.Mesh>(null);
  const lineEdgeLRef = useRef<THREE.Mesh>(null);
  const lineEdgeRRef = useRef<THREE.Mesh>(null);
  const lineTipRef = useRef<THREE.Mesh>(null);
  const lineRangeRingRef = useRef<THREE.Mesh>(null);
  const circleGroupRef = useRef<THREE.Group>(null);
  const fanGroupRef = useRef<THREE.Group>(null);
  const fanRangeRingRef = useRef<THREE.Mesh>(null);
  const fanRayRefs = useRef<(THREE.Group | null)[]>([]);

  const mats = useMemo(() => {
    const fillMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rimMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const subtleRingMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    return { fillMat, rimMat, subtleRingMat };
  }, []);

  useEffect(() => {
    return () => {
      mats.fillMat.dispose();
      mats.rimMat.dispose();
      mats.subtleRingMat.dispose();
    };
  }, [mats]);

  useFrame((state) => {
    const root = rootRef.current;
    if (!root) return;
    const ap = gameRefs.aimPreview;
    const store = useGameStore.getState();

    if (
      !ap.active ||
      !store.started ||
      store.gameOver ||
      store.isSpectating ||
      store.pvpMatchEnded ||
      store.inventoryOpen ||
      store.forgeOpen ||
      store.pauseOpen ||
      store.playerState === 'DOWNED'
    ) {
      root.visible = false;
      return;
    }

    const p = gameRefs.playerVisualPosition;
    root.visible = true;
    root.position.set(p.x, 0.09, p.z);
    root.rotation.set(0, ap.yaw, 0);

    const pulse = 0.85 + Math.sin(state.clock.elapsedTime * 9.0) * 0.15;
    mats.fillMat.color.set(ap.colorHex);
    mats.rimMat.color.set(ap.colorHex);
    mats.subtleRingMat.color.set(ap.colorHex);
    mats.fillMat.opacity = 0.2 * pulse;
    mats.rimMat.opacity = 0.85 * pulse;

    const isMelee = ap.kind === 'MELEE';
    const isWhirlwind = ap.kind === 'ART' && ap.artKind === 'SOLAR_WHIRLWIND';
    const isVolley = ap.kind === 'ART' && ap.artKind === 'STARLIGHT_VOLLEY';
    const isLine = !isMelee && !isWhirlwind && !isVolley;

    if (meleeGroupRef.current) {
      meleeGroupRef.current.visible = isMelee;
      if (isMelee) {
        const r = Math.max(1.6, ap.range);
        meleeGroupRef.current.scale.set(r, 1, r);
      }
    }

    if (circleGroupRef.current) {
      circleGroupRef.current.visible = isWhirlwind;
      if (isWhirlwind) {
        const r = Math.max(2.0, ap.range);
        circleGroupRef.current.scale.set(r, 1, r);
      }
    }

    if (lineGroupRef.current) {
      lineGroupRef.current.visible = isLine;
      if (isLine) {
        const len = Math.max(2.5, ap.range);
        const beamW =
          ap.kind === 'ART' && ap.artKind === 'RADIANT_WAVE'
            ? 1.45
            : ap.kind === 'ART' && ap.artKind === 'DASH_SLASH'
            ? 1.05
            : 0.36;
        const shaftLen = Math.max(1.0, len - 0.55);

        if (lineBodyRef.current) {
          lineBodyRef.current.scale.set(beamW, shaftLen, 1);
          lineBodyRef.current.position.set(0, 0, shaftLen * 0.5 + 0.2);
        }
        if (lineEdgeLRef.current) {
          lineEdgeLRef.current.scale.set(0.07, shaftLen, 1);
          lineEdgeLRef.current.position.set(-beamW * 0.5, 0.005, shaftLen * 0.5 + 0.2);
        }
        if (lineEdgeRRef.current) {
          lineEdgeRRef.current.scale.set(0.07, shaftLen, 1);
          lineEdgeRRef.current.position.set(beamW * 0.5, 0.005, shaftLen * 0.5 + 0.2);
        }
        if (lineTipRef.current) {
          const tipW = Math.max(0.42, beamW * 0.72);
          lineTipRef.current.scale.set(tipW, 0.72, 1);
          lineTipRef.current.position.set(0, 0.01, shaftLen + 0.52);
        }
        if (lineRangeRingRef.current) {
          lineRangeRingRef.current.scale.set(len, len, 1);
        }
      }
    }

    if (fanGroupRef.current) {
      fanGroupRef.current.visible = isVolley;
      if (isVolley) {
        const len = Math.max(6.0, ap.range);
        if (fanRangeRingRef.current) {
          fanRangeRingRef.current.scale.set(len, len, 1);
        }
        for (let i = 0; i < FAN_ANGLES.length; i++) {
          const g = fanRayRefs.current[i];
          if (g) {
            g.scale.set(1, 1, len);
          }
        }
      }
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      {/* 1. MELEE CONE TELEGRAPH */}
      <group ref={meleeGroupRef} visible={false}>
        {/* Faint full-radius reach ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.subtleRingMat}>
          <ringGeometry args={[0.96, 1.0, 40]} />
        </mesh>
        {/* Translucent sweep sector centered on +Z */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} material={mats.fillMat}>
          <circleGeometry args={[1, 28, -Math.PI / 2 - MELEE_HALF_ARC, MELEE_HALF_ARC * 2]} />
        </mesh>
        {/* Crisp outer glowing arc border */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={mats.rimMat}>
          <ringGeometry args={[0.91, 1.0, 28, 1, -Math.PI / 2 - MELEE_HALF_ARC, MELEE_HALF_ARC * 2]} />
        </mesh>
        {/* Forward direction pointer chevron */}
        <mesh position={[0, 0.015, 0.72]} rotation={[Math.PI / 2, 0, 0]} material={mats.rimMat}>
          <coneGeometry args={[0.16, 0.34, 3]} />
        </mesh>
      </group>

      {/* 2. BOW / DASH / RADIANT WAVE LINE TELEGRAPH */}
      <group ref={lineGroupRef} visible={false}>
        <mesh ref={lineRangeRingRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.subtleRingMat}>
          <ringGeometry args={[0.985, 1.0, 48]} />
        </mesh>
        <mesh ref={lineBodyRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.fillMat}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <mesh ref={lineEdgeLRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.rimMat}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <mesh ref={lineEdgeRRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.rimMat}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <mesh ref={lineTipRef} rotation={[Math.PI / 2, 0, 0]} material={mats.rimMat}>
          <coneGeometry args={[0.5, 1, 3]} />
        </mesh>
      </group>

      {/* 3. 360-DEGREE AoE CIRCLE (SOLAR WHIRLWIND) */}
      <group ref={circleGroupRef} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.fillMat}>
          <circleGeometry args={[1, 36]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={mats.rimMat}>
          <ringGeometry args={[0.93, 1.0, 36]} />
        </mesh>
      </group>

      {/* 4. 3-ARROW FAN (STARLIGHT VOLLEY) */}
      <group ref={fanGroupRef} visible={false}>
        <mesh ref={fanRangeRingRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.subtleRingMat}>
          <ringGeometry args={[0.985, 1.0, 48]} />
        </mesh>
        {FAN_ANGLES.map((angle, idx) => (
          <group
            key={idx}
            rotation={[0, angle, 0]}
            ref={(el) => {
              fanRayRefs.current[idx] = el;
            }}
          >
            <mesh position={[0, 0.005, 0.5]} rotation={[-Math.PI / 2, 0, 0]} material={mats.fillMat}>
              <planeGeometry args={[0.26, 0.96]} />
            </mesh>
            <mesh position={[0, 0.01, 0.98]} rotation={[Math.PI / 2, 0, 0]} material={mats.rimMat}>
              <coneGeometry args={[0.22, 0.06, 3]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
