import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CharacterSkinVfxConfig } from '../../../shared/characterTypes.mjs';

// Shared immutable low-poly geometries (zero per-frame / per-instance allocation)
const GROUND_SIGIL_OUTER_GEO = new THREE.RingGeometry(0.62, 0.84, 6);
const GROUND_SIGIL_INNER_GEO = new THREE.RingGeometry(0.36, 0.48, 8);
const HALO_RING_GEO = new THREE.TorusGeometry(0.62, 0.028, 6, 18);
const BACK_CREST_RING_GEO = new THREE.TorusGeometry(0.46, 0.032, 6, 12);
const CRYSTAL_MOTE_GEO = new THREE.OctahedronGeometry(0.085, 0);
const SHARD_MOTE_GEO = new THREE.ConeGeometry(0.055, 0.22, 4);
const TRAIL_MOTE_GEO = new THREE.OctahedronGeometry(0.075, 0);

const MOTE_INDICES = [0, 1, 2, 3, 4, 5, 6, 7];
const TRAIL_INDICES = [0, 1, 2, 3];

export interface CharacterSkinVfxRigProps {
  skinVfx?: CharacterSkinVfxConfig | null;
  scale?: number;
  baseYOffset?: number;
  /** Optional live movement/dodge state getter to boost trail motes without React re-renders */
  getMotionState?: () => { isMoving: boolean; isDodging: boolean };
}

/**
 * Zero-allocation multi-layer 3D Character Skin VFX Rig.
 * Renders 10 distinct stylized low-poly character auras:
 *   SOLAR_AURA, OBSIDIAN_FLAME, BLOODMOON_ECLIPSE, STARLIGHT_CONSTELLATION,
 *   SHADOW_PHANTOM, ARCANE_RUNES, ASHFALL_PHOENIX, FROST_CROWN, EMERALD_BLOOM
 * plus dynamic movement/dodge trail motes.
 */
export function CharacterSkinVfxRig({
  skinVfx,
  scale = 1.0,
  baseYOffset = 0,
  getMotionState,
}: CharacterSkinVfxRigProps) {
  const groundOuterRef = useRef<THREE.Mesh>(null);
  const groundOuterMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const groundInnerRef = useRef<THREE.Mesh>(null);
  const groundInnerMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const backCrestRef = useRef<THREE.Mesh>(null);
  const backCrestMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const moteRefs = useRef<(THREE.Mesh | null)[]>([]);
  const moteMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const trailRefs = useRef<(THREE.Mesh | null)[]>([]);
  const trailMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const preset = skinVfx?.auraPreset ?? 'NONE';
  const primaryColor = skinVfx?.primaryColor || '#38bdf8';
  const secondaryColor = skinVfx?.secondaryColor || '#94a3b8';
  const intensity = Math.max(0.2, Math.min(2.5, Number(skinVfx?.intensity) || 1.0));
  const speed = Math.max(0.2, Math.min(3.0, Number(skinVfx?.speed) || 1.0));
  const radius = Math.max(0.4, Math.min(3.0, Number(skinVfx?.radius) || 1.0)) * Math.max(0.5, scale);
  const trailEnabled = Boolean(skinVfx?.trailEnabled);
  const trailColor = skinVfx?.trailColor || primaryColor;

  useFrame((state) => {
    if (preset === 'NONE') return;
    const t = state.clock.elapsedTime * speed;
    const alpha = Math.min(1.0, 0.72 * intensity);
    const motion = getMotionState ? getMotionState() : { isMoving: false, isDodging: false };

    const gOut = groundOuterRef.current;
    const gOutMat = groundOuterMatRef.current;
    const gIn = groundInnerRef.current;
    const gInMat = groundInnerMatRef.current;
    const halo = haloRef.current;
    const haloMat = haloMatRef.current;
    const crest = backCrestRef.current;
    const crestMat = backCrestMatRef.current;

    // 1. Ground Sigil Layer
    if (gOut && gOutMat) {
      gOut.visible = true;
      gOut.position.y = baseYOffset + 0.05;
      const pulse = 0.94 + Math.sin(t * 2.4) * 0.07;
      gOut.scale.set(radius * pulse, radius * pulse, 1);
      gOut.rotation.set(-Math.PI / 2, 0, t * (preset === 'ARCANE_RUNES' ? 0.95 : 0.45));
      gOutMat.opacity = alpha * (preset === 'SHADOW_PHANTOM' ? 0.35 : 0.48);
    }
    if (gIn && gInMat) {
      const showInner =
        preset === 'ARCANE_RUNES' ||
        preset === 'SOLAR_AURA' ||
        preset === 'STARLIGHT_CONSTELLATION' ||
        preset === 'BLOODMOON_ECLIPSE' ||
        preset === 'FROST_CROWN';
      gIn.visible = showInner;
      if (showInner) {
        gIn.position.y = baseYOffset + 0.065;
        gIn.scale.set(radius * 0.95, radius * 0.95, 1);
        gIn.rotation.set(-Math.PI / 2, 0, -t * 1.15);
        gInMat.opacity = alpha * 0.56;
      }
    }

    // 2. Orbiting / Tilted Halo Ring Layer
    if (halo && haloMat) {
      const showHalo = preset !== 'EMERALD_BLOOM';
      halo.visible = showHalo;
      if (showHalo) {
        if (preset === 'SOLAR_AURA' || preset === 'FROST_CROWN') {
          halo.position.set(0, baseYOffset + (1.38 + Math.sin(t * 2.6) * 0.05) * scale, 0);
          halo.rotation.set(Math.PI / 2, 0, t * 1.1);
          halo.scale.setScalar(radius * 0.72);
          haloMat.opacity = alpha * 0.72;
        } else if (preset === 'OBSIDIAN_FLAME' || preset === 'SHADOW_PHANTOM') {
          const rise = (t * 0.7) % 1;
          halo.position.set(0, baseYOffset + (0.18 + rise * 1.15) * scale, 0);
          halo.rotation.set(Math.PI / 2 + 0.22 * Math.sin(t * 2), 0, t * 2.2);
          halo.scale.setScalar(radius * (0.95 - rise * 0.32));
          haloMat.opacity = Math.sin(rise * Math.PI) * alpha * 0.68;
        } else {
          // Tilted celestial/arcane orbit ring
          halo.position.set(0, baseYOffset + 0.82 * scale, 0);
          halo.rotation.set(Math.PI / 2 + 0.42, t * 0.9, t * 1.35);
          halo.scale.setScalar(radius * 0.95);
          haloMat.opacity = alpha * 0.62;
        }
      }
    }

    // 3. Back Crest / Eclipse / Phoenix Wing Halo behind shoulders
    if (crest && crestMat) {
      const showCrest =
        preset === 'BLOODMOON_ECLIPSE' ||
        preset === 'ASHFALL_PHOENIX' ||
        preset === 'SOLAR_AURA' ||
        preset === 'STARLIGHT_CONSTELLATION';
      crest.visible = showCrest;
      if (showCrest) {
        crest.position.set(0, baseYOffset + (0.96 + Math.sin(t * 2.2) * 0.04) * scale, -0.34 * scale);
        if (preset === 'ASHFALL_PHOENIX') {
          crest.rotation.set(0.15, 0, Math.sin(t * 3.0) * 0.14);
          crest.scale.set(radius * 1.25, radius * 0.78, 1);
        } else {
          crest.rotation.set(0.08, 0, t * 0.85);
          crest.scale.setScalar(radius * 0.88);
        }
        crestMat.opacity = alpha * 0.74;
      }
    }

    // 4. 8 Pooled Orbiting / Rising Crystal & Shard Motes
    for (let i = 0; i < MOTE_INDICES.length; i++) {
      const m = moteRefs.current[i];
      const mat = moteMatRefs.current[i];
      if (!m || !mat) continue;

      const phase = (t * 0.62 + i / 8) % 1;
      const baseAngle = i * ((Math.PI * 2) / 8);

      if (preset === 'OBSIDIAN_FLAME' || preset === 'ASHFALL_PHOENIX') {
        // Swirling rising ember/flame shards
        const ang = t * 1.9 + baseAngle;
        const r = radius * (0.42 + (1 - phase) * 0.38);
        m.position.set(Math.cos(ang) * r, baseYOffset + (0.12 + phase * 1.45) * scale, Math.sin(ang) * r);
        const s = (0.7 + Math.sin(phase * Math.PI) * 0.65) * Math.min(1.4, intensity) * scale;
        m.scale.set(s * 0.75, s * 1.45, s * 0.75);
        m.rotation.set(0.25, -ang, t * 2.4);
        mat.opacity = Math.sin(phase * Math.PI) * alpha * 0.95;
      } else if (preset === 'BLOODMOON_ECLIPSE' || preset === 'STARLIGHT_CONSTELLATION') {
        // Dual-plane orbiting celestial shards / crimson petals
        const ang = t * 1.65 + baseAngle;
        const r = radius * (0.76 + (i % 2) * 0.14);
        const yOff = 0.78 + Math.sin(ang * 2 + i) * 0.36;
        m.position.set(Math.cos(ang) * r, baseYOffset + yOff * scale, Math.sin(ang) * r);
        const twinkle = 0.65 + 0.45 * Math.sin(t * 6.0 + i * 1.7);
        const s = twinkle * Math.min(1.35, intensity) * scale;
        m.scale.set(s, s * 1.15, s);
        m.rotation.set(t * 2.2, ang, t * 1.4);
        mat.opacity = (0.55 + 0.45 * twinkle) * alpha;
      } else if (preset === 'FROST_CROWN' || preset === 'ARCANE_RUNES') {
        // Hovering crystalline prisms orbiting smoothly
        const ang = t * 1.35 + baseAngle;
        const r = radius * 0.78;
        const yOff = 0.62 + (i % 2) * 0.42 + Math.sin(t * 3.0 + i) * 0.1;
        m.position.set(Math.cos(ang) * r, baseYOffset + yOff * scale, Math.sin(ang) * r);
        const s = 0.88 * Math.min(1.3, intensity) * scale;
        m.scale.set(s * 0.8, s * 1.35, s * 0.8);
        m.rotation.set(0, t * 2.0 + i, 0);
        mat.opacity = alpha * 0.88;
      } else if (preset === 'SHADOW_PHANTOM') {
        // Low swirling shadow wisps rising softly
        const ang = t * 1.5 + baseAngle;
        const r = radius * (0.55 + Math.sin(t * 2.1 + i) * 0.18);
        m.position.set(Math.cos(ang) * r, baseYOffset + (0.18 + phase * 1.05) * scale, Math.sin(ang) * r);
        const s = Math.sin(phase * Math.PI) * 1.05 * scale;
        m.scale.set(s * 1.1, s * 0.8, s * 1.1);
        m.rotation.set(t, ang, 0);
        mat.opacity = Math.sin(phase * Math.PI) * alpha * 0.82;
      } else {
        // SOLAR_AURA / EMERALD_BLOOM: gentle ascending fireflies / golden motes
        const ang = t * 1.15 + baseAngle;
        const r = radius * (0.52 + Math.sin(i * 2.1 + t) * 0.24);
        m.position.set(Math.cos(ang) * r, baseYOffset + (0.25 + phase * 1.35) * scale, Math.sin(ang) * r);
        const twinkle = 0.55 + 0.55 * Math.sin(t * 7.0 + i * 2.3);
        const s = twinkle * 0.85 * Math.min(1.3, intensity) * scale;
        m.scale.setScalar(s);
        m.rotation.set(t * 2.5, t * 3.1, 0);
        mat.opacity = Math.sin(phase * Math.PI) * alpha * 0.92;
      }
    }

    // 5. Dynamic Movement / Dodge Trail Motes behind character (-Z in local space)
    for (let i = 0; i < TRAIL_INDICES.length; i++) {
      const tm = trailRefs.current[i];
      const tMat = trailMatRefs.current[i];
      if (!tm || !tMat) continue;
      if (!trailEnabled || (!motion.isMoving && !motion.isDodging)) {
        tm.visible = false;
        continue;
      }
      tm.visible = true;
      const p = (t * (motion.isDodging ? 3.8 : 2.2) + i / 4) % 1;
      const spreadX = Math.sin(i * 2.4 + t * 5.0) * 0.28 * scale;
      tm.position.set(spreadX, baseYOffset + (0.25 + p * 0.85) * scale, -(0.28 + p * (motion.isDodging ? 1.55 : 0.95)) * scale);
      const s = (1 - p) * (motion.isDodging ? 1.35 : 0.92) * scale;
      tm.scale.set(s, s, s * 1.8);
      tm.rotation.set(0, 0, t * 4 + i);
      tMat.opacity = (1 - p) * (motion.isDodging ? 0.95 : 0.72) * Math.min(1.2, intensity);
    }
  });

  if (preset === 'NONE') return null;
  const useShardGeo = preset === 'OBSIDIAN_FLAME' || preset === 'ASHFALL_PHOENIX' || preset === 'FROST_CROWN';

  return (
    <group>
      {/* Outer Ground Sigil */}
      <mesh ref={groundOuterRef} geometry={GROUND_SIGIL_OUTER_GEO} rotation={[-Math.PI / 2, 0, 0]}>
        <meshBasicMaterial
          ref={groundOuterMatRef}
          color={primaryColor}
          transparent
          opacity={0.45}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Inner Counter-Rotating Rune Ring */}
      <mesh ref={groundInnerRef} geometry={GROUND_SIGIL_INNER_GEO} rotation={[-Math.PI / 2, 0, 0]}>
        <meshBasicMaterial
          ref={groundInnerMatRef}
          color={secondaryColor}
          transparent
          opacity={0.5}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Orbiting / Rising Halo Ring */}
      <mesh ref={haloRef} geometry={HALO_RING_GEO}>
        <meshBasicMaterial
          ref={haloMatRef}
          color={primaryColor}
          transparent
          opacity={0.6}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Back Crest / Eclipse / Phoenix Halo */}
      <mesh ref={backCrestRef} geometry={BACK_CREST_RING_GEO}>
        <meshBasicMaterial
          ref={backCrestMatRef}
          color={secondaryColor}
          transparent
          opacity={0.7}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* 8 Pooled Aura Motes */}
      {MOTE_INDICES.map((idx) => (
        <mesh
          key={`mote_${idx}`}
          ref={(el) => {
            moteRefs.current[idx] = el;
          }}
          geometry={useShardGeo ? SHARD_MOTE_GEO : CRYSTAL_MOTE_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              moteMatRefs.current[idx] = el;
            }}
            color={idx % 2 === 0 ? primaryColor : secondaryColor}
            transparent
            opacity={0.85}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

      {/* 4 Pooled Movement/Dodge Trail Motes */}
      {TRAIL_INDICES.map((idx) => (
        <mesh
          key={`trail_${idx}`}
          ref={(el) => {
            trailRefs.current[idx] = el;
          }}
          geometry={TRAIL_MOTE_GEO}
          visible={false}
        >
          <meshBasicMaterial
            ref={(el) => {
              trailMatRefs.current[idx] = el;
            }}
            color={trailColor}
            transparent
            opacity={0.75}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
    </group>
  );
}
