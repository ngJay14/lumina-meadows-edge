import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SkillFieldVfxStyle, SkillVfxPreset } from '../../../shared/characterTypes.mjs';

// Shared module-level GPU geometries (zero per-cast / per-frame allocations)
const SHURIKEN_BLADE_GEO = new THREE.ConeGeometry(0.065, 0.28, 4);
const SHURIKEN_CORE_GEO = new THREE.OctahedronGeometry(0.085, 0);
const SHURIKEN_TRAIL_GEO = new THREE.ConeGeometry(0.065, 0.52, 6);
const ARCANE_ORB_GEO = new THREE.IcosahedronGeometry(0.2, 1);
const ARCANE_HALO_GEO = new THREE.TorusGeometry(0.31, 0.036, 6, 16);
const ARCANE_TAIL_GEO = new THREE.ConeGeometry(0.14, 0.85, 7);
const SLASH_ARC_GEO = new THREE.TorusGeometry(1.0, 0.085, 6, 22, Math.PI * 0.78);
const WHIRL_ARC_GEO = new THREE.TorusGeometry(1.0, 0.07, 6, 28, Math.PI * 1.15);
const NOVA_TORUS_GEO = new THREE.TorusGeometry(1.0, 0.09, 8, 32);
const ICE_SPIKE_GEO = new THREE.ConeGeometry(0.18, 1.35, 5);
const SPARK_GEO = new THREE.OctahedronGeometry(0.09, 0);
const SMOKE_PUFF_GEO = new THREE.DodecahedronGeometry(0.34, 0);
const PILLAR_BEAM_GEO = new THREE.CylinderGeometry(0.26, 0.55, 3.6, 12, 1, true);
const STREAK_GEO = new THREE.BoxGeometry(0.06, 0.06, 1.45);
const FIELD_DISC_GEO = new THREE.RingGeometry(0.15, 1.0, 28);
const FIELD_EDGE_TORUS_GEO = new THREE.TorusGeometry(1.0, 0.045, 6, 36);
const FIELD_INNER_RING_GEO = new THREE.RingGeometry(0.68, 0.78, 24);
const HEAL_PLUS_V_GEO = new THREE.BoxGeometry(0.08, 0.28, 0.08);
const HEAL_PLUS_H_GEO = new THREE.BoxGeometry(0.28, 0.08, 0.08);
const FLAME_CONE_GEO = new THREE.ConeGeometry(0.2, 0.95, 5);

const STEEL_MAT = new THREE.MeshStandardMaterial({
  color: '#e2e8f0',
  metalness: 0.85,
  roughness: 0.22,
  flatShading: true,
});

const SHARD_SLOTS_8 = [0, 1, 2, 3, 4, 5, 6, 7];
const SHARD_SLOTS_6 = [0, 1, 2, 3, 4, 5];

export interface CharacterSkillVfx3DProps {
  preset: Exclude<SkillVfxPreset, 'AUTO' | 'NONE'>;
  colorHex: string;
  /** Controlled progress 0..1 (for Preview); if omitted, computes from createdAt..expiresAt */
  progress?: number;
  createdAt?: number;
  expiresAt?: number;
  radius?: number;
  length?: number;
  angleDeg?: number;
  offsetZ?: number;
  projectileCount?: number;
  /** True in Admin/Locker preview so projectiles visibly fly out; false in live world where ProjectileManager flies them */
  renderProjectiles?: boolean;
}

/**
 * Concrete, zero-allocation 3D Skill VFX renderer shared between Live World and 3D Preview.
 * Never draws flat colored debug circles/planes — every preset renders concrete 3D geometry
 * (spinning shurikens, glowing magic orbs, ice spikes, crescent sword arcs, smoke plumes, sparks).
 */
export const CharacterSkillVfx3D = memo(function CharacterSkillVfx3D({
  preset,
  colorHex,
  progress: controlledProgress,
  createdAt = 0,
  expiresAt = 1,
  radius = 3.2,
  length = 6.0,
  angleDeg = 45,
  offsetZ = 0,
  projectileCount = 3,
  renderProjectiles = false,
}: CharacterSkillVfx3DProps) {
  const rootRef = useRef<THREE.Group>(null);
  const subRefs = useRef<(THREE.Object3D | null)[]>([]);
  const spinRefs = useRef<(THREE.Object3D | null)[]>([]);
  const matRefs = useRef<(THREE.Material | null)[]>([]);

  const color = useMemo(() => colorHex || '#38bdf8', [colorHex]);
  const secondaryColor = useMemo(() => {
    const c = new THREE.Color(color);
    c.offsetHSL(0.06, 0.08, 0.18);
    return `#${c.getHexString()}`;
  }, [color]);

  const projCount = Math.max(1, Math.min(7, Math.round(projectileCount || 3)));
  const projIndices = useMemo(() => Array.from({ length: projCount }, (_, i) => i), [projCount]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    let p = 0;
    if (typeof controlledProgress === 'number') {
      p = Math.max(0, Math.min(1, controlledProgress));
    } else {
      const dur = Math.max(120, expiresAt - createdAt);
      p = Math.max(0, Math.min(1, (Date.now() - createdAt) / dur));
    }

    const easeOut = 1 - Math.pow(1 - p, 3);
    const fade = p < 0.12 ? p / 0.12 : Math.max(0, 1 - Math.pow((p - 0.12) / 0.88, 1.6));

    // Update shared opacity on tracked additive materials
    for (let i = 0; i < matRefs.current.length; i++) {
      const m = matRefs.current[i];
      if (m && 'opacity' in m) {
        (m as THREE.MeshBasicMaterial).opacity = Math.max(0.02, fade * 0.92);
      }
    }

    if (preset === 'SHURIKEN_FAN') {
      const spreadRad = ((angleDeg || 48) * Math.PI) / 180;
      const travelDist = Math.min(7.5, Math.max(3.6, length * 0.55));
      for (let i = 0; i < projCount; i++) {
        const node = subRefs.current[i];
        const spin = spinRefs.current[i];
        if (!node) continue;
        const frac = projCount === 1 ? 0 : i / (projCount - 1) - 0.5;
        const yaw = frac * spreadRad;
        // Release after 18% windup in preview
        const flyP = Math.max(0, Math.min(1, (p - 0.14) / 0.78));
        const d = renderProjectiles ? 0.55 + flyP * travelDist : 0.45 + flyP * 1.4;
        node.visible = flyP > 0.01 && flyP < 0.98;
        node.position.set(Math.sin(yaw) * d, 1.05, Math.cos(yaw) * d);
        node.rotation.set(0, yaw, 0);
        if (spin) spin.rotation.y += dt * 30;
      }
      return;
    }

    if (preset === 'ARCANE_BOLT') {
      const spreadRad = ((angleDeg || 26) * Math.PI) / 180;
      const travelDist = Math.min(8.2, Math.max(4.0, length * 0.52));
      for (let i = 0; i < projCount; i++) {
        const node = subRefs.current[i];
        const spin = spinRefs.current[i];
        if (!node) continue;
        const frac = projCount === 1 ? 0 : i / (projCount - 1) - 0.5;
        const yaw = frac * spreadRad;
        const flyP = Math.max(0, Math.min(1, (p - 0.16) / 0.76));
        const d = renderProjectiles ? 0.65 + flyP * travelDist : 0.55 + flyP * 1.5;
        node.visible = flyP > 0.01 && flyP < 0.98;
        node.position.set(Math.sin(yaw) * d, 1.15 + Math.sin(flyP * Math.PI * 2 + i) * 0.12, Math.cos(yaw) * d);
        node.rotation.set(0, yaw, 0);
        const s = 0.7 + Math.sin(flyP * Math.PI) * 0.45;
        node.scale.set(s, s, s);
        if (spin) {
          spin.rotation.x += dt * 12;
          spin.rotation.z += dt * 9;
        }
      }
      return;
    }

    if (preset === 'BLADE_WHIRLWIND') {
      const r = Math.max(1.4, Math.min(3.8, radius * 0.78));
      const arc1 = subRefs.current[0];
      const arc2 = subRefs.current[1];
      if (arc1) {
        arc1.rotation.set(Math.PI / 2, 0, p * Math.PI * 5.2);
        const s = r * (0.65 + easeOut * 0.42);
        arc1.scale.set(s, s, s);
      }
      if (arc2) {
        arc2.rotation.set(Math.PI / 2 + 0.16, 0, -p * Math.PI * 4.4 + 1.5);
        const s = r * (0.55 + easeOut * 0.35);
        arc2.scale.set(s, s, s);
      }
      for (let i = 0; i < 6; i++) {
        const sp = subRefs.current[2 + i];
        if (!sp) continue;
        const ang = (i / 6) * Math.PI * 2 + p * Math.PI * 3.5;
        const sr = r * (0.5 + easeOut * 0.6);
        sp.position.set(Math.cos(ang) * sr, 0.35 + p * 1.5 + (i % 2) * 0.25, Math.sin(ang) * sr);
        sp.rotation.set(p * 8, p * 6, 0);
      }
      return;
    }

    if (preset === 'CRESCENT_WAVE') {
      const wave = subRefs.current[0];
      const dist = Math.min(6.2, Math.max(3.2, radius));
      if (wave) {
        const flyP = Math.max(0, Math.min(1, (p - 0.12) / 0.85));
        wave.position.set(0, 1.0, 0.5 + flyP * dist);
        const s = 0.85 + flyP * 0.95;
        wave.scale.set(s * 1.3, s, s);
      }
      for (let i = 0; i < 6; i++) {
        const sp = subRefs.current[1 + i];
        if (!sp) continue;
        const spread = ((i - 2.5) / 2.5) * 1.3;
        sp.position.set(spread * (0.7 + easeOut), 0.75 + Math.sin(p * Math.PI + i) * 0.45, 0.4 + easeOut * dist * 0.85);
        sp.rotation.set(p * 10, p * 8, 0);
      }
      return;
    }

    if (preset === 'BLADE_DASH' || preset === 'SHADOW_LUNGE') {
      const dashLen = Math.min(5.2, Math.max(2.6, length * 0.65));
      for (let i = 0; i < 6; i++) {
        const st = subRefs.current[i];
        if (!st) continue;
        const laneX = ((i % 3) - 1) * 0.55;
        const laneY = 0.55 + Math.floor(i / 3) * 0.55;
        st.position.set(laneX, laneY, -0.5 + easeOut * dashLen - (i % 2) * 0.6);
        st.scale.set(1, 1, 0.7 + (1 - p) * 1.2);
      }
      const slash = subRefs.current[6];
      if (slash) {
        slash.position.set(0, 1.05, 0.6 + easeOut * dashLen * 0.55);
        slash.rotation.set(Math.PI / 2 - 0.35, 0.2, -0.9 + easeOut * 2.2);
        const s = 1.15 + easeOut * 0.65;
        slash.scale.set(s, s, s);
      }
      return;
    }

    if (preset === 'TWIN_FLURRY') {
      const s1 = subRefs.current[0];
      const s2 = subRefs.current[1];
      if (s1) {
        s1.position.set(0, 1.05, 0.95 + easeOut * 0.7);
        s1.rotation.set(Math.PI / 2 + 0.55, 0.45, -1.2 + easeOut * 2.8);
        const sc = 1.0 + easeOut * 0.7;
        s1.scale.set(sc, sc, sc);
      }
      if (s2) {
        s2.position.set(0, 1.05, 1.05 + easeOut * 0.75);
        s2.rotation.set(Math.PI / 2 - 0.55, -0.45, 1.2 - easeOut * 2.8);
        const sc = 0.95 + easeOut * 0.75;
        s2.scale.set(sc, sc, sc);
      }
      for (let i = 0; i < 6; i++) {
        const sp = subRefs.current[2 + i];
        if (!sp) continue;
        const ang = ((i - 2.5) / 3) * 1.1;
        const d = 0.8 + easeOut * 2.2;
        sp.position.set(Math.sin(ang) * d, 0.85 + Math.sin(p * Math.PI * 2 + i) * 0.45, Math.cos(ang) * d);
        sp.rotation.set(p * 12, p * 9, 0);
      }
      return;
    }

    if (preset === 'HOLY_SLAM') {
      const pillar = subRefs.current[0];
      const ring = subRefs.current[1];
      const zOff = Math.min(2.2, Math.max(0, offsetZ));
      if (pillar) {
        const dropP = Math.min(1, p * 2.1);
        pillar.position.set(0, 1.85 + (1 - dropP) * 2.2, zOff);
        const w = 0.55 + easeOut * 1.15;
        pillar.scale.set(w, 1.0, w);
      }
      if (ring) {
        const r = Math.max(1.5, Math.min(3.8, radius * 0.75));
        ring.position.set(0, 0.16, zOff);
        ring.rotation.set(Math.PI / 2, 0, p * 2.5);
        const s = 0.25 + easeOut * r;
        ring.scale.set(s, s, 1);
      }
      for (let i = 0; i < 8; i++) {
        const sh = subRefs.current[2 + i];
        if (!sh) continue;
        const ang = (i / 8) * Math.PI * 2;
        const dist = 0.4 + easeOut * Math.min(3.2, radius * 0.7);
        sh.position.set(Math.cos(ang) * dist, 0.25 + Math.sin(p * Math.PI) * 1.65, zOff + Math.sin(ang) * dist);
        sh.rotation.set(p * 6 + i, ang, p * 4);
      }
      return;
    }

    if (preset === 'SHADOW_VEIL') {
      const r = Math.max(1.6, Math.min(3.6, radius * 0.75));
      for (let i = 0; i < 8; i++) {
        const puff = subRefs.current[i];
        if (!puff) continue;
        const ang = (i / 8) * Math.PI * 2 + p * 1.8;
        const d = 0.45 + easeOut * r;
        puff.position.set(Math.cos(ang) * d, 0.45 + Math.sin(p * Math.PI + i) * 0.55 + p * 0.6, Math.sin(ang) * d);
        const s = 0.6 + easeOut * 1.1;
        puff.scale.set(s, s * 0.85, s);
        puff.rotation.set(p * 3, ang, p * 2);
      }
      return;
    }

    if (preset === 'ARCANE_NOVA' || preset === 'BLINK_SURGE') {
      const zOff = preset === 'BLINK_SURGE' ? Math.min(2.0, Math.max(0, offsetZ * 0.5)) : 0;
      const r = Math.max(1.8, Math.min(4.0, radius * 0.78));
      const t1 = subRefs.current[0];
      const t2 = subRefs.current[1];
      if (t1) {
        t1.position.set(0, 0.85, zOff);
        t1.rotation.set(Math.PI / 2, 0, p * 4.5);
        const s = 0.35 + easeOut * r;
        t1.scale.set(s, s, 1);
      }
      if (t2) {
        t2.position.set(0, 1.15, zOff);
        t2.rotation.set(Math.PI / 2 + 0.38, p * 3.2, -p * 5.0);
        const s = 0.25 + easeOut * r * 0.82;
        t2.scale.set(s, s, 1);
      }
      for (let i = 0; i < 8; i++) {
        const sh = subRefs.current[2 + i];
        if (!sh) continue;
        const ang = (i / 8) * Math.PI * 2 + p * 3.0;
        const d = 0.4 + easeOut * r;
        sh.position.set(Math.cos(ang) * d, 0.9 + Math.sin(p * Math.PI * 2 + i) * 0.45, zOff + Math.sin(ang) * d);
        sh.rotation.set(p * 9, ang, p * 7);
      }
      return;
    }

    if (preset === 'FROST_TEMPEST') {
      const zOff = renderProjectiles ? Math.min(2.6, Math.max(1.2, offsetZ * 0.55)) : offsetZ;
      const r = Math.max(1.6, Math.min(3.4, radius * 0.72));
      for (let i = 0; i < 8; i++) {
        const spike = subRefs.current[i];
        if (!spike) continue;
        const ang = (i / 8) * Math.PI * 2;
        const dist = (i % 2 === 0 ? 0.55 : 1.0) * r * 0.72;
        const erupt = Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5);
        spike.position.set(Math.cos(ang) * dist, erupt * 0.55, zOff + Math.sin(ang) * dist);
        spike.rotation.set((i % 2 === 0 ? 0.18 : -0.22) * Math.cos(ang), ang, (i % 2 === 0 ? -0.18 : 0.22) * Math.sin(ang));
        const h = 0.2 + erupt * (i % 2 === 0 ? 1.15 : 0.85);
        spike.scale.set(0.85, h, 0.85);
      }
      const swirl = subRefs.current[8];
      if (swirl) {
        swirl.position.set(0, 1.2 + p * 0.8, zOff);
        swirl.rotation.set(Math.PI / 2, 0, p * Math.PI * 5);
        const s = 0.5 + easeOut * r * 0.85;
        swirl.scale.set(s, s, 1);
      }
    }
  });

  if (preset === 'SHURIKEN_FAN') {
    return (
      <group ref={rootRef}>
        {projIndices.map((idx) => (
          <group
            key={idx}
            ref={(el) => {
              subRefs.current[idx] = el;
            }}
          >
            <group
              ref={(el) => {
                spinRefs.current[idx] = el;
              }}
            >
              <mesh position={[0, 0, 0.17]} rotation={[Math.PI / 2, 0, 0]} geometry={SHURIKEN_BLADE_GEO} material={STEEL_MAT} />
              <mesh position={[0, 0, -0.17]} rotation={[-Math.PI / 2, 0, 0]} geometry={SHURIKEN_BLADE_GEO} material={STEEL_MAT} />
              <mesh position={[0.17, 0, 0]} rotation={[0, 0, -Math.PI / 2]} geometry={SHURIKEN_BLADE_GEO} material={STEEL_MAT} />
              <mesh position={[-0.17, 0, 0]} rotation={[0, 0, Math.PI / 2]} geometry={SHURIKEN_BLADE_GEO} material={STEEL_MAT} />
              <mesh geometry={SHURIKEN_CORE_GEO}>
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={3.2} flatShading />
              </mesh>
            </group>
            <mesh position={[0, 0, -0.3]} rotation={[-Math.PI / 2, 0, 0]} geometry={SHURIKEN_TRAIL_GEO}>
              <meshBasicMaterial
                ref={(el) => {
                  matRefs.current[idx] = el;
                }}
                color={color}
                transparent
                opacity={0.55}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (preset === 'ARCANE_BOLT') {
    return (
      <group ref={rootRef}>
        {projIndices.map((idx) => (
          <group
            key={idx}
            ref={(el) => {
              subRefs.current[idx] = el;
            }}
          >
            <mesh geometry={ARCANE_ORB_GEO}>
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={3.5} roughness={0.15} />
            </mesh>
            <mesh
              ref={(el) => {
                spinRefs.current[idx] = el;
              }}
              geometry={ARCANE_HALO_GEO}
            >
              <meshBasicMaterial
                ref={(el) => {
                  matRefs.current[idx] = el;
                }}
                color={secondaryColor}
                transparent
                opacity={0.85}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <mesh position={[0, 0, -0.45]} rotation={[-Math.PI / 2, 0, 0]} geometry={ARCANE_TAIL_GEO}>
              <meshBasicMaterial
                color={secondaryColor}
                transparent
                opacity={0.45}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (preset === 'BLADE_WHIRLWIND') {
    return (
      <group ref={rootRef}>
        <mesh
          ref={(el) => {
            subRefs.current[0] = el;
          }}
          position={[0, 0.95, 0]}
          geometry={WHIRL_ARC_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[0] = el;
            }}
            color={color}
            transparent
            opacity={0.88}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        <mesh
          ref={(el) => {
            subRefs.current[1] = el;
          }}
          position={[0, 1.25, 0]}
          geometry={WHIRL_ARC_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[1] = el;
            }}
            color={secondaryColor}
            transparent
            opacity={0.75}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        {SHARD_SLOTS_6.map((i) => (
          <mesh
            key={i}
            ref={(el) => {
              subRefs.current[2 + i] = el;
            }}
            geometry={SPARK_GEO}
          >
            <meshBasicMaterial
              ref={(el) => {
                matRefs.current[2 + i] = el;
              }}
              color={secondaryColor}
              transparent
              opacity={0.9}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'CRESCENT_WAVE') {
    return (
      <group ref={rootRef}>
        <mesh
          ref={(el) => {
            subRefs.current[0] = el;
          }}
          rotation={[Math.PI / 2, 0, Math.PI * 0.11]}
          geometry={SLASH_ARC_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[0] = el;
            }}
            color={color}
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        {SHARD_SLOTS_6.map((i) => (
          <mesh
            key={i}
            ref={(el) => {
              subRefs.current[1 + i] = el;
            }}
            geometry={SPARK_GEO}
          >
            <meshBasicMaterial
              ref={(el) => {
                matRefs.current[1 + i] = el;
              }}
              color={secondaryColor}
              transparent
              opacity={0.85}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'BLADE_DASH' || preset === 'SHADOW_LUNGE') {
    return (
      <group ref={rootRef}>
        {SHARD_SLOTS_6.map((i) => (
          <mesh
            key={i}
            ref={(el) => {
              subRefs.current[i] = el;
            }}
            geometry={STREAK_GEO}
          >
            <meshBasicMaterial
              ref={(el) => {
                matRefs.current[i] = el;
              }}
              color={i % 2 === 0 ? color : secondaryColor}
              transparent
              opacity={0.78}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
        <mesh
          ref={(el) => {
            subRefs.current[6] = el;
          }}
          geometry={SLASH_ARC_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[6] = el;
            }}
            color={color}
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    );
  }

  if (preset === 'TWIN_FLURRY') {
    return (
      <group ref={rootRef}>
        <mesh
          ref={(el) => {
            subRefs.current[0] = el;
          }}
          geometry={SLASH_ARC_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[0] = el;
            }}
            color={color}
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        <mesh
          ref={(el) => {
            subRefs.current[1] = el;
          }}
          geometry={SLASH_ARC_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[1] = el;
            }}
            color={secondaryColor}
            transparent
            opacity={0.92}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        {SHARD_SLOTS_6.map((i) => (
          <mesh
            key={i}
            ref={(el) => {
              subRefs.current[2 + i] = el;
            }}
            geometry={SPARK_GEO}
          >
            <meshBasicMaterial
              ref={(el) => {
                matRefs.current[2 + i] = el;
              }}
              color={secondaryColor}
              transparent
              opacity={0.9}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'HOLY_SLAM') {
    return (
      <group ref={rootRef}>
        <mesh
          ref={(el) => {
            subRefs.current[0] = el;
          }}
          geometry={PILLAR_BEAM_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[0] = el;
            }}
            color={color}
            transparent
            opacity={0.62}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        <mesh
          ref={(el) => {
            subRefs.current[1] = el;
          }}
          geometry={NOVA_TORUS_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[1] = el;
            }}
            color={secondaryColor}
            transparent
            opacity={0.85}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        {SHARD_SLOTS_8.map((i) => (
          <mesh
            key={i}
            ref={(el) => {
              subRefs.current[2 + i] = el;
            }}
            geometry={SPARK_GEO}
          >
            <meshBasicMaterial
              ref={(el) => {
                matRefs.current[2 + i] = el;
              }}
              color={i % 2 === 0 ? '#fef08a' : color}
              transparent
              opacity={0.9}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'SHADOW_VEIL') {
    return (
      <group ref={rootRef}>
        {SHARD_SLOTS_8.map((i) => (
          <mesh
            key={i}
            ref={(el) => {
              subRefs.current[i] = el;
            }}
            geometry={SMOKE_PUFF_GEO}
          >
            <meshStandardMaterial
              ref={(el) => {
                matRefs.current[i] = el;
              }}
              color="#1e1b4b"
              emissive={color}
              emissiveIntensity={1.6}
              transparent
              opacity={0.72}
              depthWrite={false}
              flatShading
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (preset === 'FROST_TEMPEST') {
    return (
      <group ref={rootRef}>
        {SHARD_SLOTS_8.map((i) => (
          <mesh
            key={i}
            ref={(el) => {
              subRefs.current[i] = el;
            }}
            geometry={ICE_SPIKE_GEO}
          >
            <meshStandardMaterial
              ref={(el) => {
                matRefs.current[i] = el;
              }}
              color="#e0f2fe"
              emissive={color}
              emissiveIntensity={1.9}
              roughness={0.15}
              metalness={0.25}
              transparent
              opacity={0.88}
              flatShading
            />
          </mesh>
        ))}
        <mesh
          ref={(el) => {
            subRefs.current[8] = el;
          }}
          geometry={WHIRL_ARC_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[8] = el;
            }}
            color={secondaryColor}
            transparent
            opacity={0.8}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    );
  }

  // ARCANE_NOVA / BLINK_SURGE
  return (
    <group ref={rootRef}>
      <mesh
        ref={(el) => {
          subRefs.current[0] = el;
        }}
        geometry={NOVA_TORUS_GEO}
      >
        <meshBasicMaterial
          ref={(el) => {
            matRefs.current[0] = el;
          }}
          color={color}
          transparent
          opacity={0.9}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh
        ref={(el) => {
          subRefs.current[1] = el;
        }}
        geometry={WHIRL_ARC_GEO}
      >
        <meshBasicMaterial
          ref={(el) => {
            matRefs.current[1] = el;
          }}
          color={secondaryColor}
          transparent
          opacity={0.78}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      {SHARD_SLOTS_8.map((i) => (
        <mesh
          key={i}
          ref={(el) => {
            subRefs.current[2 + i] = el;
          }}
          geometry={SPARK_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              matRefs.current[2 + i] = el;
            }}
            color={secondaryColor}
            transparent
            opacity={0.9}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
    </group>
  );
});

export interface SkillFieldVfx3DProps {
  style: Exclude<SkillFieldVfxStyle, 'AUTO'>;
  colorHex: string;
  radius: number;
  createdAt?: number;
  expiresAt?: number;
  previewLoop?: boolean;
}

/**
 * Zero-allocation 3D Persistent Skill Field renderer shared between Live World and Admin 3D Preview.
 * Renders distinct ground & volumetric cues for Heal Sanctuary, Frost Field, Poison Cloud,
 * Flame Ground, Buff Banner, Vortex Well, Curse Sigil, and Shockwave zones.
 */
export const SkillFieldVfx3D = memo(function SkillFieldVfx3D({
  style,
  colorHex,
  radius,
  createdAt = 0,
  expiresAt = 1,
  previewLoop = false,
}: SkillFieldVfx3DProps) {
  const outerRingRef = useRef<THREE.Mesh>(null);
  const innerRingRef = useRef<THREE.Mesh>(null);
  const discRef = useRef<THREE.Mesh>(null);
  const itemRefs = useRef<(THREE.Object3D | null)[]>([]);
  const phaseRef = useRef(0);

  const safeRadius = Math.max(0.6, Math.min(14, radius || 3.4));
  const color = useMemo(() => colorHex || '#38bdf8', [colorHex]);
  const accentColor = useMemo(() => {
    const c = new THREE.Color(color);
    c.offsetHSL(0.04, 0.08, 0.22);
    return `#${c.getHexString()}`;
  }, [color]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    phaseRef.current += dt;
    const t = phaseRef.current;

    let fade = 1.0;
    if (!previewLoop) {
      const now = Date.now();
      const total = Math.max(200, expiresAt - createdAt);
      const elapsed = now - createdAt;
      const p = Math.max(0, Math.min(1, elapsed / total));
      if (p < 0.08) fade = p / 0.08;
      else if (p > 0.84) fade = Math.max(0, (1 - p) / 0.16);
    }

    const pulse = 1 + Math.sin(t * 3.8) * 0.035;
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = (style === 'VORTEX_WELL' ? -2.6 : 0.75) * t;
      const s = safeRadius * pulse;
      outerRingRef.current.scale.set(s, s, 1);
      const m = outerRingRef.current.material as THREE.MeshBasicMaterial;
      m.opacity = 0.78 * fade;
    }
    if (innerRingRef.current) {
      innerRingRef.current.rotation.z = (style === 'VORTEX_WELL' ? -4.2 : -1.2) * t;
      const s = safeRadius * (0.88 + Math.sin(t * 2.6) * 0.05);
      innerRingRef.current.scale.set(s, s, 1);
      const m = innerRingRef.current.material as THREE.MeshBasicMaterial;
      m.opacity = 0.5 * fade;
    }
    if (discRef.current) {
      discRef.current.scale.set(safeRadius, safeRadius, 1);
      const m = discRef.current.material as THREE.MeshBasicMaterial;
      m.opacity = (style === 'HEAL_SANCTUARY' || style === 'BUFF_BANNER' ? 0.16 : 0.2) * fade;
    }

    for (let i = 0; i < 8; i++) {
      const node = itemRefs.current[i];
      if (!node) continue;
      const baseAng = (i / 8) * Math.PI * 2;

      if (style === 'HEAL_SANCTUARY' || style === 'BUFF_BANNER') {
        const cycle = (t * 0.85 + i * 0.17) % 1;
        const ang = baseAng + t * 0.65;
        const dist = safeRadius * (0.3 + (i % 3) * 0.22);
        node.position.set(Math.cos(ang) * dist, 0.25 + cycle * 2.1, Math.sin(ang) * dist);
        node.rotation.set(0, t * 2.2 + i, 0);
        const sc = Math.sin(cycle * Math.PI) * 1.15 * fade;
        node.scale.set(sc, sc, sc);
      } else if (style === 'FROST_FIELD') {
        const ang = baseAng + 0.2;
        const dist = safeRadius * (0.68 + (i % 2) * 0.18);
        const h = (0.75 + Math.sin(t * 3.2 + i) * 0.15) * fade;
        node.position.set(Math.cos(ang) * dist, 0.45 * h, Math.sin(ang) * dist);
        node.rotation.set(Math.sin(ang) * 0.2, ang, -Math.cos(ang) * 0.2);
        node.scale.set(0.85 * fade, h, 0.85 * fade);
      } else if (style === 'POISON_CLOUD') {
        const cycle = (t * 0.55 + i * 0.23) % 1;
        const ang = baseAng + t * 0.4;
        const dist = safeRadius * (0.28 + (i % 3) * 0.24);
        node.position.set(Math.cos(ang) * dist, 0.25 + Math.sin(cycle * Math.PI) * 1.05, Math.sin(ang) * dist);
        const sc = (0.65 + Math.sin(cycle * Math.PI) * 0.65) * fade;
        node.scale.set(sc, sc * 0.78, sc);
        node.rotation.set(t * 0.7, ang, t * 0.5);
      } else if (style === 'FLAME_GROUND') {
        const ang = baseAng + Math.sin(t * 2 + i) * 0.08;
        const dist = safeRadius * (0.45 + (i % 2) * 0.32);
        const flicker = (0.75 + Math.sin(t * 14 + i * 2.1) * 0.28) * fade;
        node.position.set(Math.cos(ang) * dist, 0.4 * flicker, Math.sin(ang) * dist);
        node.scale.set(0.95 * fade, flicker * 1.25, 0.95 * fade);
        node.rotation.set(0, t * 3 + i, 0);
      } else if (style === 'VORTEX_WELL') {
        const cycle = (t * 1.1 + i * 0.125) % 1;
        const inv = 1 - cycle;
        const ang = baseAng - t * 3.8 + cycle * 2.6;
        const dist = Math.max(0.2, safeRadius * inv);
        node.position.set(Math.cos(ang) * dist, 0.2 + cycle * 0.75, Math.sin(ang) * dist);
        node.rotation.set(t * 5, ang, t * 4);
        const sc = Math.sin(cycle * Math.PI) * 1.3 * fade;
        node.scale.set(sc, sc, sc);
      } else {
        // CURSE_SIGIL / SHOCKWAVE
        const ang = baseAng + t * 1.1;
        const dist = safeRadius * 0.78;
        node.position.set(Math.cos(ang) * dist, 0.55 + Math.sin(t * 4.5 + i) * 0.25, Math.sin(ang) * dist);
        node.rotation.set(Math.PI, ang, 0);
        const sc = (0.8 + Math.sin(t * 4 + i) * 0.2) * fade;
        node.scale.set(sc, sc, sc);
      }
    }
  });

  return (
    <group>
      {/* Translucent ground field disc */}
      <mesh ref={discRef} geometry={FIELD_DISC_GEO} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.18}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      {/* Outer glowing torus boundary */}
      <mesh ref={outerRingRef} geometry={FIELD_EDGE_TORUS_GEO} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
        <meshBasicMaterial
          color={accentColor}
          transparent
          opacity={0.78}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      {/* Counter-rotating inner sigil ring */}
      <mesh ref={innerRingRef} geometry={FIELD_INNER_RING_GEO} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.5}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Style-specific 3D volumetric elements (8 pooled slots) */}
      {SHARD_SLOTS_8.map((i) => {
        if (style === 'HEAL_SANCTUARY') {
          return (
            <group
              key={i}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
            >
              <mesh geometry={HEAL_PLUS_V_GEO}>
                <meshBasicMaterial color={accentColor} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
              </mesh>
              <mesh geometry={HEAL_PLUS_H_GEO}>
                <meshBasicMaterial color={accentColor} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} />
              </mesh>
            </group>
          );
        }
        const geo =
          style === 'FROST_FIELD'
            ? ICE_SPIKE_GEO
            : style === 'POISON_CLOUD'
              ? SMOKE_PUFF_GEO
              : style === 'FLAME_GROUND'
                ? FLAME_CONE_GEO
                : SPARK_GEO;
        return (
          <mesh
            key={i}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            geometry={geo}
          >
            <meshBasicMaterial
              color={i % 2 === 0 ? color : accentColor}
              transparent
              opacity={style === 'POISON_CLOUD' ? 0.55 : 0.85}
              depthWrite={false}
              blending={style === 'POISON_CLOUD' ? THREE.NormalBlending : THREE.AdditiveBlending}
            />
          </mesh>
        );
      })}
    </group>
  );
});
