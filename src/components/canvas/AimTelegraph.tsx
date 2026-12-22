import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { gameRefs } from '../../store/gameRefs';
import { useGameStore } from '../../store/useGameStore';
import { evaluateLiveWorldSurface } from '../../data/worldRegionsStore';

const MELEE_HALF_ARC = 0.96; // ~110 deg melee swing cone centered on +Z
const MAX_FAN_RAYS = 7;
const FAN_SLOTS = [0, 1, 2, 3, 4, 5, 6];
const VOLLEY_SPREAD_RAD = 0.44; // -0.22 .. +0.22 for 3-arrow Starlight Volley

const CONE_VERT_SHADER = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CONE_FRAG_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uHalfAngle;
  uniform float uPulse;
  varying vec2 vPos;
  void main() {
    float r = length(vPos);
    if (r > 1.0) discard;
    // After rotation.x = -PI/2, local -Y maps to +Z (forward)
    float ang = abs(atan(vPos.x, -vPos.y));
    if (ang > uHalfAngle) discard;
    float outerRim = smoothstep(0.90, 0.95, r);
    float edgeDist = abs(uHalfAngle - ang) * max(r, 0.15);
    float sideRim = 1.0 - smoothstep(0.025, 0.055, edgeDist);
    float rim = max(outerRim, sideRim * step(0.12, r));
    float alpha = mix(0.20, 0.86, rim) * uPulse;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/**
 * 3D Ground Aim Range & Direction Telegraph
 * Driven purely from `gameRefs.aimPreview` inside `useFrame` (ZERO React setState, ZERO allocations).
 * Supports Melee sweep cone, Bow trajectory line, Dash/Wave corridor, Solar Whirlwind AoE ring,
 * Starlight Volley 3-arrow fan, AND all data-driven Character Skill (1..4) shapes (PROJECTILE fan,
 * CONE cleave, BOX/Dash corridor, CIRCLE/RING/SELF_BUFF ground AoE with directional pointer arrow)
 * on both PC (hold mouse/key) and Mobile (hold & drag button).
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
  const circleZoneRef = useRef<THREE.Group>(null);
  const circleArrowShaftRef = useRef<THREE.Mesh>(null);
  const circleArrowTipRef = useRef<THREE.Mesh>(null);

  const coneGroupRef = useRef<THREE.Group>(null);
  const coneRangeRingRef = useRef<THREE.Mesh>(null);
  const coneSectorRef = useRef<THREE.Mesh>(null);
  const coneArrowShaftRef = useRef<THREE.Mesh>(null);
  const coneArrowTipRef = useRef<THREE.Mesh>(null);

  const fanGroupRef = useRef<THREE.Group>(null);
  const fanRangeRingRef = useRef<THREE.Mesh>(null);
  const fanRayRefs = useRef<(THREE.Group | null)[]>([]);
  const fanShaftRefs = useRef<(THREE.Mesh | null)[]>([]);
  const fanTipRefs = useRef<(THREE.Mesh | null)[]>([]);

  const mats = useMemo(() => {
    const fillMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const rimMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const subtleRingMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const coneMat = new THREE.ShaderMaterial({
      vertexShader: CONE_VERT_SHADER,
      fragmentShader: CONE_FRAG_SHADER,
      uniforms: {
        uColor: { value: new THREE.Color('#facc15') },
        uHalfAngle: { value: Math.PI * 0.3 },
        uPulse: { value: 1.0 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    return { fillMat, rimMat, subtleRingMat, coneMat };
  }, []);

  useEffect(() => {
    return () => {
      mats.fillMat.dispose();
      mats.rimMat.dispose();
      mats.subtleRingMat.dispose();
      mats.coneMat.dispose();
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
    const curSurface =
      store.mode !== 'PVP' && !store.tutorialMode
        ? evaluateLiveWorldSurface(p.x, p.z)
        : null;
    // Stay cleanly above terrain (0.0), water (0.056), boss stone slabs (0.10..0.12), rune rings (0.13), and bridges (0.34)
    const surfaceY = Math.max(0.18, (curSurface?.elevationY ?? 0) + 0.14);
    root.visible = true;
    root.position.set(p.x, surfaceY, p.z);
    root.rotation.set(0, ap.yaw, 0);

    const pulse = 0.85 + Math.sin(state.clock.elapsedTime * 9.0) * 0.15;
    mats.fillMat.color.set(ap.colorHex);
    mats.rimMat.color.set(ap.colorHex);
    mats.subtleRingMat.color.set(ap.colorHex);
    mats.fillMat.opacity = 0.2 * pulse;
    mats.rimMat.opacity = 0.85 * pulse;
    mats.coneMat.uniforms.uColor.value.set(ap.colorHex);
    mats.coneMat.uniforms.uPulse.value = pulse;

    const isMelee = ap.kind === 'MELEE';
    const isSkill = ap.kind === 'SKILL';
    const isSkillFan = isSkill && ap.skillShape === 'PROJECTILE' && ap.skillProjectileCount > 1;
    const isSkillCone = isSkill && ap.skillShape === 'CONE';
    const isSkillCircle =
      isSkill &&
      (ap.skillShape === 'CIRCLE' || ap.skillShape === 'RING' || ap.skillShape === 'SELF_BUFF') &&
      Math.abs(ap.skillDashDistance) <= 0.6;

    const isWhirlwind = ap.kind === 'ART' && ap.artKind === 'SOLAR_WHIRLWIND';
    const isVolley = ap.kind === 'ART' && ap.artKind === 'STARLIGHT_VOLLEY';

    const showCircle = isWhirlwind || isSkillCircle;
    const showFan = isVolley || isSkillFan;
    const showCone = isSkillCone;
    const showLine = !isMelee && !showCircle && !showFan && !showCone;

    if (meleeGroupRef.current) {
      meleeGroupRef.current.visible = isMelee;
      if (isMelee) {
        const r = Math.max(1.6, ap.range);
        meleeGroupRef.current.scale.set(r, 1, r);
      }
    }

    if (circleGroupRef.current) {
      circleGroupRef.current.visible = showCircle;
      if (showCircle) {
        const r = Math.max(1.6, ap.range);
        const ox = isSkill ? ap.skillOffsetX : 0;
        const oz = isSkill ? ap.skillOffsetZ : 0;
        if (circleZoneRef.current) {
          circleZoneRef.current.position.set(ox, 0, oz);
          circleZoneRef.current.scale.set(r, 1, r);
        }
        const offDist = Math.hypot(ox, oz);
        if (circleArrowShaftRef.current && circleArrowTipRef.current) {
          if (offDist > 0.4) {
            const ang = Math.atan2(ox, oz);
            const shaftLen = Math.max(0.4, offDist - 0.55);
            circleArrowShaftRef.current.visible = true;
            circleArrowShaftRef.current.position.set(
              Math.sin(ang) * (shaftLen * 0.5 + 0.15),
              0.012,
              Math.cos(ang) * (shaftLen * 0.5 + 0.15)
            );
            circleArrowShaftRef.current.rotation.set(-Math.PI / 2, 0, -ang);
            circleArrowShaftRef.current.scale.set(0.28, shaftLen, 1);

            circleArrowTipRef.current.visible = true;
            circleArrowTipRef.current.position.set(ox, 0.018, oz);
            circleArrowTipRef.current.rotation.set(Math.PI / 2, 0, -ang);
            circleArrowTipRef.current.scale.set(0.42, 0.62, 1);
          } else {
            // Self-centered AoE: show subtle forward facing pointer chevron
            circleArrowShaftRef.current.visible = false;
            circleArrowTipRef.current.visible = isSkill;
            circleArrowTipRef.current.position.set(0, 0.018, r * 0.78);
            circleArrowTipRef.current.rotation.set(Math.PI / 2, 0, 0);
            circleArrowTipRef.current.scale.set(0.36, 0.52, 1);
          }
        }
      }
    }

    if (coneGroupRef.current) {
      coneGroupRef.current.visible = showCone;
      if (showCone) {
        const r = Math.max(2.0, ap.range);
        const halfAng = Math.max(0.08, Math.min(Math.PI, ap.skillAngleRad * 0.5));
        mats.coneMat.uniforms.uHalfAngle.value = halfAng;
        if (coneSectorRef.current) {
          coneSectorRef.current.scale.set(r, r, 1);
        }
        if (coneRangeRingRef.current) {
          coneRangeRingRef.current.scale.set(r, r, 1);
        }
        const shaftLen = Math.max(0.8, r - 0.65);
        if (coneArrowShaftRef.current) {
          coneArrowShaftRef.current.scale.set(0.26, shaftLen, 1);
          coneArrowShaftRef.current.position.set(0, 0.012, shaftLen * 0.5 + 0.2);
        }
        if (coneArrowTipRef.current) {
          coneArrowTipRef.current.scale.set(0.48, 0.68, 1);
          coneArrowTipRef.current.position.set(0, 0.018, shaftLen + 0.52);
        }
      }
    }

    if (lineGroupRef.current) {
      lineGroupRef.current.visible = showLine;
      if (showLine) {
        const len = Math.max(2.4, ap.range);
        const beamW =
          isSkill
            ? ap.skillShape === 'PROJECTILE'
              ? 0.42
              : Math.max(0.55, Math.min(3.2, ap.skillWidth || 1.25))
            : ap.kind === 'ART' && ap.artKind === 'RADIANT_WAVE'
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
          const tipW = Math.max(0.44, beamW * 0.72);
          lineTipRef.current.scale.set(tipW, 0.72, 1);
          lineTipRef.current.position.set(0, 0.012, shaftLen + 0.52);
        }
        if (lineRangeRingRef.current) {
          lineRangeRingRef.current.scale.set(len, len, 1);
        }
      }
    }

    if (fanGroupRef.current) {
      fanGroupRef.current.visible = showFan;
      if (showFan) {
        const len = Math.max(4.5, ap.range);
        const count = isVolley
          ? 3
          : Math.max(2, Math.min(MAX_FAN_RAYS, Math.round(ap.skillProjectileCount || 3)));
        const spreadRad = isVolley
          ? VOLLEY_SPREAD_RAD
          : Math.max(0.14, Math.min(Math.PI * 1.4, ap.skillAngleRad || 0.65));
        const shaftLen = Math.max(1.2, len - 0.6);

        if (fanRangeRingRef.current) {
          fanRangeRingRef.current.scale.set(len, len, 1);
        }
        for (let i = 0; i < MAX_FAN_RAYS; i++) {
          const g = fanRayRefs.current[i];
          if (!g) continue;
          const active = i < count;
          g.visible = active;
          if (!active) continue;
          const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
          g.rotation.set(0, frac * spreadRad, 0);
          const shaft = fanShaftRefs.current[i];
          if (shaft) {
            shaft.scale.set(0.24, shaftLen, 1);
            shaft.position.set(0, 0.006, shaftLen * 0.5 + 0.25);
          }
          const tip = fanTipRefs.current[i];
          if (tip) {
            tip.scale.set(0.42, 0.68, 1);
            tip.position.set(0, 0.014, shaftLen + 0.52);
          }
        }
      }
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      {/* 1. MELEE CONE TELEGRAPH */}
      <group ref={meleeGroupRef} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.subtleRingMat} renderOrder={25}>
          <ringGeometry args={[0.96, 1.0, 40]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} material={mats.fillMat} renderOrder={25}>
          <circleGeometry args={[1, 28, -Math.PI / 2 - MELEE_HALF_ARC, MELEE_HALF_ARC * 2]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={mats.rimMat} renderOrder={26}>
          <ringGeometry args={[0.91, 1.0, 28, 1, -Math.PI / 2 - MELEE_HALF_ARC, MELEE_HALF_ARC * 2]} />
        </mesh>
        <mesh position={[0, 0.015, 0.72]} rotation={[Math.PI / 2, 0, 0]} material={mats.rimMat} renderOrder={26}>
          <coneGeometry args={[0.16, 0.34, 3]} />
        </mesh>
      </group>

      {/* 2. BOW / DASH / RADIANT WAVE / SKILL BOX LINE TELEGRAPH */}
      <group ref={lineGroupRef} visible={false}>
        <mesh ref={lineRangeRingRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.subtleRingMat} renderOrder={25}>
          <ringGeometry args={[0.985, 1.0, 48]} />
        </mesh>
        <mesh ref={lineBodyRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.fillMat} renderOrder={25}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <mesh ref={lineEdgeLRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.rimMat} renderOrder={26}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <mesh ref={lineEdgeRRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.rimMat} renderOrder={26}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <mesh ref={lineTipRef} rotation={[Math.PI / 2, 0, 0]} material={mats.rimMat} renderOrder={26}>
          <coneGeometry args={[0.5, 1, 3]} />
        </mesh>
      </group>

      {/* 3. AoE CIRCLE / RING (SOLAR WHIRLWIND + SKILL CIRCLE/RING/SELF_BUFF + DIRECTIONAL POINTER) */}
      <group ref={circleGroupRef} visible={false}>
        <group ref={circleZoneRef}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.fillMat} renderOrder={25}>
            <circleGeometry args={[1, 36]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={mats.rimMat} renderOrder={26}>
            <ringGeometry args={[0.93, 1.0, 36]} />
          </mesh>
        </group>
        <mesh ref={circleArrowShaftRef} visible={false} rotation={[-Math.PI / 2, 0, 0]} material={mats.fillMat} renderOrder={25}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <mesh ref={circleArrowTipRef} visible={false} rotation={[Math.PI / 2, 0, 0]} material={mats.rimMat} renderOrder={26}>
          <coneGeometry args={[0.5, 1, 3]} />
        </mesh>
      </group>

      {/* 4. DYNAMIC-ANGLE SKILL CONE + FORWARD DIRECTIONAL ARROW */}
      <group ref={coneGroupRef} visible={false}>
        <mesh ref={coneRangeRingRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.subtleRingMat} renderOrder={25}>
          <ringGeometry args={[0.985, 1.0, 44]} />
        </mesh>
        <mesh ref={coneSectorRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} material={mats.coneMat} renderOrder={25}>
          <circleGeometry args={[1, 40]} />
        </mesh>
        <mesh ref={coneArrowShaftRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.fillMat} renderOrder={25}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <mesh ref={coneArrowTipRef} rotation={[Math.PI / 2, 0, 0]} material={mats.rimMat} renderOrder={26}>
          <coneGeometry args={[0.5, 1, 3]} />
        </mesh>
      </group>

      {/* 5. MULTI-ARROW FAN (STARLIGHT VOLLEY & SKILL PROJECTILE FAN 2..7 ARROWS) */}
      <group ref={fanGroupRef} visible={false}>
        <mesh ref={fanRangeRingRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.subtleRingMat} renderOrder={25}>
          <ringGeometry args={[0.985, 1.0, 48]} />
        </mesh>
        {FAN_SLOTS.map((idx) => (
          <group
            key={idx}
            visible={false}
            ref={(el) => {
              fanRayRefs.current[idx] = el;
            }}
          >
            <mesh
              ref={(el) => {
                fanShaftRefs.current[idx] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
              material={mats.fillMat}
              renderOrder={25}
            >
              <planeGeometry args={[1, 1]} />
            </mesh>
            <mesh
              ref={(el) => {
                fanTipRefs.current[idx] = el;
              }}
              rotation={[Math.PI / 2, 0, 0]}
              material={mats.rimMat}
              renderOrder={26}
            >
              <coneGeometry args={[0.5, 1, 3]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
