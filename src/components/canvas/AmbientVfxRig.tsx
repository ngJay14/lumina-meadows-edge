import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { AssetAmbientVfxConfig } from '../../../shared/mapAssetTypes.mjs';

const SHARED_GROUND_RING_GEO = new THREE.RingGeometry(0.68, 0.92, 24);
const SHARED_HALO_RING_GEO = new THREE.RingGeometry(0.58, 0.72, 24);
const SHARED_ORB_GEO = new THREE.OctahedronGeometry(0.095, 0);
const ORB_SLOTS = [0, 1, 2, 3, 4, 5];

export interface AmbientVfxRigProps {
  vfx?: AssetAmbientVfxConfig | null;
  scale?: number;
  baseYOffset?: number;
}

/**
 * Reusable zero-allocation 3D ambient VFX rig (ARCANE_ORBS, FIRE_EMBERS, HEALING_AURA,
 * WIND_SWIRL, TOXIC_SPORES, GOLDEN_SPARKLE) shared by Enemies, Bosses, and Dropped Items.
 */
export function AmbientVfxRig({ vfx, scale = 1, baseYOffset = 0 }: AmbientVfxRigProps) {
  const groundRef = useRef<THREE.Mesh>(null);
  const groundMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const orbRefs = useRef<(THREE.Mesh | null)[]>([]);
  const orbMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const preset = vfx?.preset ?? 'NONE';
  const color = vfx?.color || '#a855f7';
  const intensity = Math.max(0.2, Math.min(2.5, Number(vfx?.intensity) || 1));
  const speed = Math.max(0.2, Math.min(3.0, Number(vfx?.speed) || 1));
  const radius = Math.max(0.35, Math.min(6.0, Number(vfx?.radius) || 1.1)) * Math.max(0.5, scale);

  useFrame((state) => {
    if (preset === 'NONE') return;
    const vt = state.clock.elapsedTime * speed;
    const alpha = Math.min(1, 0.78 * intensity);
    const gMesh = groundRef.current;
    const gMat = groundMatRef.current;
    const hMesh = haloRef.current;
    const hMat = haloMatRef.current;

    if (preset === 'HEAL_MOTES') {
      if (gMesh && gMat) {
        gMesh.visible = true;
        gMesh.position.y = baseYOffset + 0.08;
        const gs = radius * (0.94 + Math.sin(vt * 2.4) * 0.08);
        gMesh.scale.set(gs, gs, 1);
        gMat.opacity = alpha * 0.5;
      }
      if (hMesh && hMat) {
        const rise = (vt * 0.55) % 1;
        hMesh.visible = true;
        hMesh.position.y = baseYOffset + 0.2 + rise * 2.0 * scale;
        hMesh.rotation.set(-Math.PI / 2, 0, vt * 1.4);
        const hs = radius * (0.82 - rise * 0.22);
        hMesh.scale.set(hs, hs, 1);
        hMat.opacity = Math.sin(rise * Math.PI) * alpha * 0.62;
      }
      for (let i = 0; i < ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (vt * 0.48 + i / 6) % 1;
        const ang = vt * 1.25 + i * ((Math.PI * 2) / 6);
        const r = radius * (0.68 - phase * 0.16);
        orb.position.set(Math.cos(ang) * r, baseYOffset + (0.25 + phase * 2.1) * scale, Math.sin(ang) * r);
        const os = (0.72 + Math.sin(phase * Math.PI) * 0.5) * Math.min(1.35, intensity) * Math.max(0.65, scale);
        orb.scale.set(os, os, os);
        orb.rotation.set(vt * 1.8, vt * 2.4, 0);
        oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.9;
      }
    } else if (preset === 'WIND_SWIRL') {
      if (gMesh && gMat) {
        gMesh.visible = true;
        gMesh.position.y = baseYOffset + 0.1;
        const gs = radius * (0.9 + ((vt * 1.1) % 1) * 0.35);
        gMesh.scale.set(gs, gs, 1);
        gMat.opacity = (1 - ((vt * 1.1) % 1)) * alpha * 0.55;
      }
      if (hMesh && hMat) {
        hMesh.visible = true;
        hMesh.position.y = baseYOffset + (1.0 + Math.sin(vt * 3.5) * 0.22) * scale;
        hMesh.rotation.set(-Math.PI / 2 + 0.34, 0.2, vt * 4.5);
        hMesh.scale.set(radius * 0.9, radius * 0.9, 1);
        hMat.opacity = alpha * 0.62;
      }
      for (let i = 0; i < ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const ang = vt * 4.2 + i * ((Math.PI * 2) / 6);
        const r = radius * (0.72 + Math.sin(vt * 2 + i) * 0.15);
        orb.position.set(Math.cos(ang) * r, baseYOffset + (0.45 + (i % 3) * 0.52) * scale, Math.sin(ang) * r);
        const os = 0.85 * Math.min(1.3, intensity) * Math.max(0.65, scale);
        orb.scale.set(os * 0.65, os * 0.65, os * 1.65);
        orb.rotation.set(0, -ang, 0);
        oMat.opacity = alpha * 0.85;
      }
    } else if (preset === 'FIRE_EMBERS') {
      if (gMesh) gMesh.visible = false;
      if (hMesh) hMesh.visible = false;
      for (let i = 0; i < ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (vt * 0.95 + i * 0.17) % 1;
        const ang = i * 1.1 + Math.sin(vt * 2.5 + i) * 0.5;
        const r = radius * (0.28 + phase * 0.42);
        orb.position.set(Math.cos(ang) * r, baseYOffset + (0.35 + phase * 1.5) * scale, Math.sin(ang) * r);
        const os = (1 - phase * 0.55) * 0.78 * Math.min(1.3, intensity) * Math.max(0.65, scale);
        orb.scale.set(os, os * 1.35, os);
        oMat.opacity = (1 - phase) * alpha * 0.92;
      }
    } else if (preset === 'ARCANE_ORBS') {
      if (gMesh && gMat) {
        gMesh.visible = true;
        gMesh.position.y = baseYOffset + 0.08;
        gMesh.scale.set(radius * 0.95, radius * 0.95, 1);
        gMat.opacity = alpha * 0.48;
      }
      if (hMesh && hMat) {
        hMesh.visible = true;
        hMesh.position.y = baseYOffset + 1.15 * scale;
        hMesh.rotation.set(-Math.PI / 2 + 0.55, vt * 1.5, vt * 2.2);
        hMesh.scale.set(radius * 0.85, radius * 0.85, 1);
        hMat.opacity = alpha * 0.6;
      }
      for (let i = 0; i < ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const ang = vt * 2.1 + i * ((Math.PI * 2) / 6);
        const r = radius * 0.82;
        const tiltY = Math.sin(ang * 2 + i) * 0.42;
        orb.position.set(Math.cos(ang) * r, baseYOffset + (1.15 + tiltY) * scale, Math.sin(ang) * r);
        const os = 0.92 * Math.min(1.35, intensity) * Math.max(0.65, scale);
        orb.scale.set(os, os, os);
        orb.rotation.set(vt * 2, vt * 3, 0);
        oMat.opacity = alpha * 0.9;
      }
    } else if (preset === 'TOXIC_SPORES') {
      if (gMesh && gMat) {
        gMesh.visible = true;
        gMesh.position.y = baseYOffset + 0.06;
        const gs = radius * (0.88 + Math.sin(vt * 2.0) * 0.1);
        gMesh.scale.set(gs, gs, 1);
        gMat.opacity = alpha * 0.42;
      }
      if (hMesh) hMesh.visible = false;
      for (let i = 0; i < ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (vt * 0.52 + i / 6) % 1;
        const ang = vt * 0.5 + i * 1.05;
        const r = radius * (0.35 + (i % 3) * 0.22);
        orb.position.set(Math.cos(ang) * r, baseYOffset + (0.1 + phase * 0.75) * scale, Math.sin(ang) * r);
        const os = Math.sin(phase * Math.PI) * 0.85 * Math.max(0.65, scale);
        orb.scale.set(os, os, os);
        oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.78;
      }
    } else {
      // GOLDEN_SPARKLE
      if (gMesh && gMat) {
        gMesh.visible = true;
        gMesh.position.y = baseYOffset + 0.08;
        gMesh.scale.set(radius * 0.9, radius * 0.9, 1);
        gMat.opacity = alpha * 0.4;
      }
      if (hMesh) hMesh.visible = false;
      for (let i = 0; i < ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (vt * 0.65 + i / 6) % 1;
        const ang = vt * 1.1 + i * ((Math.PI * 2) / 6);
        const r = radius * (0.52 + Math.sin(i * 1.9) * 0.22);
        const twinkle = 0.5 + 0.5 * Math.sin(vt * 8.0 + i * 2.1);
        orb.position.set(Math.cos(ang) * r, baseYOffset + (0.4 + phase * 1.5) * scale, Math.sin(ang) * r);
        const os = (0.55 + twinkle * 0.62) * Math.min(1.3, intensity) * Math.max(0.65, scale);
        orb.scale.set(os, os, os);
        orb.rotation.set(vt * 3, vt * 4, 0);
        oMat.opacity = Math.sin(phase * Math.PI) * (0.55 + twinkle * 0.45) * alpha;
      }
    }
  });

  if (preset === 'NONE') return null;

  return (
    <group>
      <mesh
        ref={groundRef}
        geometry={SHARED_GROUND_RING_GEO}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, baseYOffset + 0.08, 0]}
      >
        <meshBasicMaterial
          ref={groundMatRef}
          color={color}
          transparent
          opacity={0.45}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh
        ref={haloRef}
        geometry={SHARED_HALO_RING_GEO}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, baseYOffset + 1.0, 0]}
      >
        <meshBasicMaterial
          ref={haloMatRef}
          color={color}
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      {ORB_SLOTS.map((slotIdx) => (
        <mesh
          key={slotIdx}
          ref={(el) => {
            orbRefs.current[slotIdx] = el;
          }}
          geometry={SHARED_ORB_GEO}
        >
          <meshBasicMaterial
            ref={(el) => {
              orbMatRefs.current[slotIdx] = el;
            }}
            color={color}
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
