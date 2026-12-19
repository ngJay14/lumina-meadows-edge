import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AlertTriangle, CircleDot, Film, Pause, Play, RotateCw, Sparkles } from 'lucide-react';
import { ModelDownloadButtons } from './ModelDownloadButtons';
import type {
  AssetAmbientVfxConfig,
  PlayerInteractionEffectConfig,
} from '../../../shared/mapAssetTypes.mjs';
import {
  applyProceduralSkinPreview,
  restoreInitialPose,
  ScenePoseSnapshot,
  snapshotInitialPose,
} from './skinPreviewAnimations';

// Shared module-level geometries for live 3D VFX & radius preview (zero per-frame allocations)
const SHARED_PREVIEW_GROUND_RING_GEO = new THREE.RingGeometry(0.76, 0.94, 28);
const SHARED_PREVIEW_HALO_RING_GEO = new THREE.RingGeometry(0.6, 0.72, 24);
const SHARED_PREVIEW_PILLAR_GEO = new THREE.CylinderGeometry(0.5, 0.65, 1.85, 12, 1, true);
const SHARED_PREVIEW_ORB_GEO = new THREE.OctahedronGeometry(0.085, 0);
const SHARED_PREVIEW_RADIUS_RING_GEO = new THREE.RingGeometry(0.95, 1.0, 48);
const PREVIEW_ORB_SLOTS = [0, 1, 2, 3, 4, 5];

export interface GlbInspectAnimation {
  name: string;
  durationSec: number;
}

export interface GlbInspectStats {
  meshCount: number;
  triangleCount: number;
  nodeNames: string[];
  animations?: GlbInspectAnimation[];
}

interface GlbPreview3DProps {
  url: string;
  scale: number;
  offsetY: number;
  rotationYDeg: number;
  label?: string;
  preferredClipName?: string;
  /** Controlled procedural engine animation ID (e.g. 'PLAYER_RUN', 'TORCH_FLICKER'); mutually exclusive with preferredClipName */
  proceduralAnimId?: string | null;
  /** When true, overrides internal play/pause state */
  isPlayingOverride?: boolean;
  /** When true, hides the compact bottom bar (used when parent renders ModelAnimationListPanel) */
  hideBottomAnimBar?: boolean;
  /** Live Asset Self / Ambient VFX preview */
  assetVfx?: Partial<AssetAmbientVfxConfig> | null;
  /** Live Player Interaction VFX preview */
  playerVfx?: Partial<PlayerInteractionEffectConfig> | null;
  /** Live PointLight preview (for LIGHT_BEACON / HEAL_REST / SHOP_FORGE) */
  lightPreview?: { color: string; intensity: number; distance?: number } | null;
  /** Live Trigger / Interact radius ring preview on the 1m grid */
  radiusPreview?: { radius: number; color?: string; label?: string } | null;
  animSpeed?: number;
  /** Optional container height/layout class (defaults to 'h-64 sm:h-72') */
  className?: string;
  onStats?: (stats: GlbInspectStats | null) => void;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose?.();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose?.());
      } else {
        mesh.material?.dispose?.();
      }
    }
  });
}

function LoadedPreviewMesh({
  scene,
  poseSnapshot,
  clips,
  activeClipName,
  proceduralAnimId,
  isPlaying,
  playbackSpeed,
  scale,
  offsetY,
  rotationYDeg,
  autoRotate,
}: {
  scene: THREE.Object3D;
  poseSnapshot: ScenePoseSnapshot | null;
  clips: THREE.AnimationClip[];
  activeClipName: string;
  proceduralAnimId: string | null;
  isPlaying: boolean;
  playbackSpeed: number;
  scale: number;
  offsetY: number;
  rotationYDeg: number;
  autoRotate: boolean;
}) {
  const spinRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const procTimeRef = useRef(0);
  const rotYRad = (rotationYDeg * Math.PI) / 180;

  // Always restore clean rest pose when switching between GLB clip, procedural anim, or static pose
  useEffect(() => {
    restoreInitialPose(poseSnapshot);
    procTimeRef.current = 0;

    if (proceduralAnimId || !clips || clips.length === 0 || !activeClipName) {
      mixerRef.current = null;
      return;
    }
    const clip = clips.find((c) => c.name === activeClipName);
    if (!clip) {
      mixerRef.current = null;
      return;
    }
    const mixer = new THREE.AnimationMixer(scene);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    mixerRef.current = mixer;

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
      mixerRef.current = null;
      restoreInitialPose(poseSnapshot);
    };
  }, [scene, poseSnapshot, clips, activeClipName, proceduralAnimId]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (spinRef.current && autoRotate) {
      spinRef.current.rotation.y += dt * 0.55;
    }
    if (mixerRef.current && isPlaying) {
      mixerRef.current.update(dt * playbackSpeed);
    } else if (proceduralAnimId && poseSnapshot) {
      if (isPlaying) {
        procTimeRef.current += dt * playbackSpeed;
      }
      restoreInitialPose(poseSnapshot);
      applyProceduralSkinPreview(poseSnapshot, proceduralAnimId, procTimeRef.current, dt * playbackSpeed);
    }
  });

  useEffect(() => {
    if (spinRef.current) spinRef.current.rotation.y = 0;
  }, [scene]);

  return (
    <group ref={spinRef}>
      <group position={[0, offsetY, 0]} rotation={[0, rotYRad, 0]} scale={scale}>
        <primitive object={scene} />
      </group>
    </group>
  );
}

/**
 * Live 3D Asset Self / Ambient VFX preview layer (zero per-frame heap allocations).
 */
function PreviewAssetVfxLayer({
  assetVfx,
  vfxOrigin,
  scale,
  isPlaying,
}: {
  assetVfx: Partial<AssetAmbientVfxConfig>;
  vfxOrigin: [number, number, number];
  scale: number;
  isPlaying: boolean;
}) {
  const groundRef = useRef<THREE.Mesh>(null);
  const groundMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const orbRefs = useRef<(THREE.Mesh | null)[]>([]);
  const orbMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const timeRef = useRef(0);

  const preset = assetVfx.preset && assetVfx.preset !== 'NONE' ? assetVfx.preset : 'NONE';
  const color = typeof assetVfx.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(assetVfx.color)
    ? assetVfx.color
    : '#34d399';
  const intensity = Math.max(0.2, Math.min(2.5, Number(assetVfx.intensity ?? 1.0)));
  const speed = Math.max(0.2, Math.min(3.0, Number(assetVfx.speed ?? 1.0)));
  const radius = Math.max(0.4, Math.min(4.5, Number(assetVfx.radius ?? 1.4)));

  useFrame((_, rawDelta) => {
    if (preset === 'NONE') return;
    const dt = Math.min(rawDelta, 0.05);
    if (isPlaying) timeRef.current += dt * speed;
    const vt = timeRef.current;
    const alpha = Math.min(1, 0.78 * intensity);
    const gMesh = groundRef.current;
    const gMat = groundMatRef.current;
    const hMesh = haloRef.current;
    const hMat = haloMatRef.current;

    if (preset === 'HEAL_MOTES') {
      if (gMesh && gMat) {
        gMesh.visible = true;
        const gs = radius * (0.94 + Math.sin(vt * 2.4) * 0.08);
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.06;
        gMat.opacity = alpha * 0.55;
      }
      if (hMesh && hMat) {
        const rise = (vt * 0.55) % 1;
        hMesh.visible = true;
        hMesh.position.y = 0.18 + rise * 2.1;
        hMesh.rotation.set(-Math.PI / 2, 0, vt * 1.4);
        const hs = radius * (0.85 - rise * 0.22);
        hMesh.scale.set(hs, hs, 1);
        hMat.opacity = Math.sin(rise * Math.PI) * alpha * 0.72;
      }
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (vt * 0.48 + i / 6) % 1;
        const ang = vt * 1.25 + i * ((Math.PI * 2) / 6);
        const r = radius * (0.68 - phase * 0.16);
        orb.position.set(Math.cos(ang) * r, 0.22 + phase * 2.2, Math.sin(ang) * r);
        const os = (0.78 + Math.sin(phase * Math.PI) * 0.55) * Math.min(1.4, intensity);
        orb.scale.set(os, os, os);
        orb.rotation.set(vt * 1.8, vt * 2.4, 0);
        oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.94;
      }
    } else if (preset === 'WIND_SWIRL') {
      if (gMesh && gMat) {
        gMesh.visible = true;
        const p = (vt * 1.1) % 1;
        const gs = radius * (0.88 + p * 0.38);
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.08;
        gMat.opacity = (1 - p) * alpha * 0.62;
      }
      if (hMesh && hMat) {
        hMesh.visible = true;
        hMesh.position.y = 1.0 + Math.sin(vt * 3.5) * 0.25;
        hMesh.rotation.set(-Math.PI / 2 + 0.34, 0.2, vt * 4.5);
        hMesh.scale.set(radius * 0.9, radius * 0.9, 1);
        hMat.opacity = alpha * 0.7;
      }
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const ang = vt * 4.2 + i * ((Math.PI * 2) / 6);
        const r = radius * (0.72 + Math.sin(vt * 2 + i) * 0.14);
        orb.position.set(Math.cos(ang) * r, 0.45 + (i % 3) * 0.55, Math.sin(ang) * r);
        const os = 0.85 * Math.min(1.3, intensity);
        orb.scale.set(os * 0.65, os * 0.65, os * 1.65);
        orb.rotation.set(0, -ang, 0);
        oMat.opacity = alpha * 0.88;
      }
    } else if (preset === 'FIRE_EMBERS') {
      if (gMesh) gMesh.visible = false;
      if (hMesh) hMesh.visible = false;
      const ox = vfxOrigin[0] * scale;
      const oy = vfxOrigin[1] > 0.05 ? vfxOrigin[1] * scale : 0.7;
      const oz = vfxOrigin[2] * scale;
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (vt * 0.95 + i * 0.17) % 1;
        const ang = i * 1.1 + Math.sin(vt * 2.5 + i) * 0.5;
        const r = radius * (0.28 + phase * 0.42);
        orb.position.set(ox + Math.cos(ang) * r, oy + phase * 1.55, oz + Math.sin(ang) * r);
        const os = (1 - phase * 0.5) * 0.85 * Math.min(1.35, intensity);
        orb.scale.set(os, os * 1.35, os);
        oMat.opacity = (1 - phase) * alpha * 0.94;
      }
    } else if (preset === 'ARCANE_ORBS') {
      if (gMesh && gMat) {
        gMesh.visible = true;
        gMesh.scale.set(radius * 0.95, radius * 0.95, 1);
        gMesh.position.y = 0.06;
        gMat.opacity = alpha * 0.52;
      }
      if (hMesh && hMat) {
        hMesh.visible = true;
        hMesh.position.y = 1.2;
        hMesh.rotation.set(-Math.PI / 2 + 0.55, vt * 1.5, vt * 2.2);
        hMesh.scale.set(radius * 0.85, radius * 0.85, 1);
        hMat.opacity = alpha * 0.65;
      }
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const ang = vt * 2.1 + i * ((Math.PI * 2) / 6);
        const r = radius * 0.82;
        orb.position.set(Math.cos(ang) * r, 1.2 + Math.sin(ang * 2 + i) * 0.45, Math.sin(ang) * r);
        const os = 0.95 * Math.min(1.35, intensity);
        orb.scale.set(os, os, os);
        orb.rotation.set(vt * 2, vt * 3, 0);
        oMat.opacity = alpha * 0.92;
      }
    } else if (preset === 'TOXIC_SPORES') {
      if (gMesh && gMat) {
        gMesh.visible = true;
        const gs = radius * (0.88 + Math.sin(vt * 2.0) * 0.1);
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.05;
        gMat.opacity = alpha * 0.45;
      }
      if (hMesh) hMesh.visible = false;
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (vt * 0.52 + i / 6) % 1;
        const ang = vt * 0.5 + i * 1.05;
        const r = radius * (0.35 + (i % 3) * 0.22);
        orb.position.set(Math.cos(ang) * r, 0.08 + phase * 0.68, Math.sin(ang) * r);
        const os = Math.sin(phase * Math.PI) * 0.9;
        orb.scale.set(os, os, os);
        oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.82;
      }
    } else {
      // GOLDEN_SPARKLE
      if (gMesh && gMat) {
        gMesh.visible = true;
        gMesh.scale.set(radius * 0.9, radius * 0.9, 1);
        gMesh.position.y = 0.06;
        gMat.opacity = alpha * 0.45;
      }
      if (hMesh) hMesh.visible = false;
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (vt * 0.65 + i / 6) % 1;
        const ang = vt * 1.1 + i * ((Math.PI * 2) / 6);
        const r = radius * (0.52 + Math.sin(i * 1.9) * 0.22);
        const twinkle = 0.5 + 0.5 * Math.sin(vt * 8.0 + i * 2.1);
        orb.position.set(Math.cos(ang) * r, 0.4 + phase * 1.65, Math.sin(ang) * r);
        const os = (0.55 + twinkle * 0.65) * Math.min(1.3, intensity);
        orb.scale.set(os, os, os);
        orb.rotation.set(vt * 3, vt * 4, 0);
        oMat.opacity = Math.sin(phase * Math.PI) * twinkle * alpha * 0.95;
      }
    }
  });

  if (preset === 'NONE') return null;

  return (
    <group>
      <mesh
        ref={groundRef}
        position={[0, 0.06, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={SHARED_PREVIEW_GROUND_RING_GEO}
        renderOrder={3}
      >
        <meshBasicMaterial
          ref={groundMatRef}
          color={color}
          transparent
          opacity={0.5}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh
        ref={haloRef}
        position={[0, 0.8, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={SHARED_PREVIEW_HALO_RING_GEO}
        renderOrder={3}
      >
        <meshBasicMaterial
          ref={haloMatRef}
          color={color}
          transparent
          opacity={0.65}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {PREVIEW_ORB_SLOTS.map((idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            orbRefs.current[idx] = el;
          }}
          geometry={SHARED_PREVIEW_ORB_GEO}
          renderOrder={4}
        >
          <meshBasicMaterial
            ref={(el) => {
              orbMatRefs.current[idx] = el;
            }}
            color={color}
            transparent
            opacity={0.85}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Live 3D Player Interaction VFX preview layer (zero per-frame heap allocations).
 */
function PreviewPlayerVfxLayer({
  playerVfx,
  isPlaying,
}: {
  playerVfx: Partial<PlayerInteractionEffectConfig>;
  isPlaying: boolean;
}) {
  const groundRef = useRef<THREE.Mesh>(null);
  const groundMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const pillarRef = useRef<THREE.Mesh>(null);
  const pillarMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const orbRefs = useRef<(THREE.Mesh | null)[]>([]);
  const orbMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const timeRef = useRef(0);

  const preset = playerVfx.preset && playerVfx.preset !== 'NONE' ? playerVfx.preset : 'NONE';
  const color = typeof playerVfx.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(playerVfx.color)
    ? playerVfx.color
    : '#34d399';
  const intensity = Math.max(0.2, Math.min(2.5, Number(playerVfx.intensity ?? 1.0)));

  useFrame((_, rawDelta) => {
    if (preset === 'NONE') return;
    const dt = Math.min(rawDelta, 0.05);
    if (isPlaying) timeRef.current += dt;
    const t = timeRef.current;
    const alpha = Math.min(1, 0.85 * intensity);
    const gMesh = groundRef.current;
    const gMat = groundMatRef.current;
    const hMesh = haloRef.current;
    const hMat = haloMatRef.current;
    const pMesh = pillarRef.current;
    const pMat = pillarMatRef.current;

    if (preset === 'HEAL_AURA') {
      if (gMesh && gMat) {
        const gs = 0.95 + Math.sin(t * 4.5) * 0.12;
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.07;
        gMat.opacity = alpha * 0.62;
      }
      if (hMesh && hMat) {
        const rise = (t * 1.0) % 1;
        hMesh.visible = true;
        hMesh.position.y = 0.15 + rise * 1.75;
        hMesh.rotation.set(-Math.PI / 2, 0, t * 2.2);
        const hs = 0.95 - rise * 0.25;
        hMesh.scale.set(hs, hs, 1);
        hMat.opacity = (1 - rise) * alpha * 0.85;
      }
      if (pMesh && pMat) {
        pMesh.visible = true;
        pMesh.position.y = 0.95;
        pMat.opacity = alpha * 0.18;
      }
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (t * 0.9 + i / 6) % 1;
        const ang = t * 2.6 + i * ((Math.PI * 2) / 6);
        const r = 0.65 - phase * 0.18;
        orb.position.set(Math.cos(ang) * r, 0.2 + phase * 1.75, Math.sin(ang) * r);
        const os = (0.7 + Math.sin(phase * Math.PI) * 0.65) * Math.min(1.4, intensity);
        orb.scale.set(os, os, os);
        orb.rotation.set(t * 2, t * 3, 0);
        oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.92;
      }
    } else if (preset === 'SPEED_SURGE') {
      if (gMesh && gMat) {
        const p = (t * 2.0) % 1;
        const gs = 1.0 + p * 0.48;
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.1;
        gMat.opacity = (1 - p) * alpha * 0.68;
      }
      if (hMesh && hMat) {
        hMesh.visible = true;
        hMesh.position.y = 0.85 + Math.sin(t * 8) * 0.18;
        hMesh.rotation.set(-Math.PI / 2 + 0.32, 0.18, t * 7.5);
        hMesh.scale.set(1.12, 1.12, 1);
        hMat.opacity = alpha * 0.72;
      }
      if (pMesh) pMesh.visible = false;
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const ang = t * 6.5 + i * ((Math.PI * 2) / 6);
        const r = 0.75 + Math.sin(t * 4 + i) * 0.12;
        orb.position.set(Math.cos(ang) * r, 0.45 + (i % 3) * 0.42, Math.sin(ang) * r);
        const os = 0.85 * Math.min(1.4, intensity);
        orb.scale.set(os * 0.7, os * 0.7, os * 1.6);
        orb.rotation.set(0, -ang, 0);
        oMat.opacity = alpha * 0.88;
      }
    } else if (preset === 'DAMAGE_BURN') {
      if (gMesh && gMat) {
        const gs = 0.92 + Math.sin(t * 14) * 0.15;
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.07;
        gMat.opacity = alpha * 0.75;
      }
      if (hMesh) hMesh.visible = false;
      if (pMesh && pMat) {
        pMesh.visible = true;
        pMesh.position.y = 0.9;
        const ps = 0.82 + Math.sin(t * 16) * 0.12;
        pMesh.scale.set(ps, 1.05, ps);
        pMat.opacity = alpha * 0.28;
      }
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (t * 1.9 + i * 0.17) % 1;
        const ang = i * 1.05 + Math.sin(t * 6 + i) * 0.4;
        const r = 0.45 + phase * 0.25;
        orb.position.set(Math.cos(ang) * r, 0.2 + phase * 1.7, Math.sin(ang) * r);
        const os = (1 - phase * 0.5) * Math.min(1.4, intensity);
        orb.scale.set(os, os * 1.35, os);
        oMat.opacity = (1 - phase) * alpha * 0.95;
      }
    } else if (preset === 'SLOW_MIRE' || preset === 'STEALTH_VEIL') {
      const isStealth = preset === 'STEALTH_VEIL';
      if (gMesh && gMat) {
        const gs = (isStealth ? 1.05 : 0.92) + Math.sin(t * 3.2) * 0.08;
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.06;
        gMat.opacity = alpha * (isStealth ? 0.48 : 0.68);
      }
      if (hMesh) hMesh.visible = false;
      if (pMesh) pMesh.visible = false;
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const phase = (t * (isStealth ? 0.55 : 0.75) + i / 6) % 1;
        const ang = t * (isStealth ? 0.9 : 0.4) + i * ((Math.PI * 2) / 6);
        const r = 0.62 + Math.sin(i * 2.1) * 0.14;
        orb.position.set(Math.cos(ang) * r, 0.08 + phase * (isStealth ? 0.85 : 0.42), Math.sin(ang) * r);
        const os = Math.sin(phase * Math.PI) * 0.95;
        orb.scale.set(os, os, os);
        oMat.opacity = Math.sin(phase * Math.PI) * alpha * (isStealth ? 0.6 : 0.8);
      }
    } else if (preset === 'BOUNCE_LAUNCH') {
      const burst = (t * 1.15) % 1;
      if (gMesh && gMat) {
        const gs = 0.72 + burst * 1.55;
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.08;
        gMat.opacity = (1 - burst) * alpha * 0.9;
      }
      if (hMesh && hMat) {
        hMesh.visible = true;
        hMesh.position.y = 0.25 + burst * 1.35;
        hMesh.rotation.set(-Math.PI / 2, 0, t * 5);
        const hs = 0.85 + burst * 0.85;
        hMesh.scale.set(hs, hs, 1);
        hMat.opacity = (1 - burst) * alpha * 0.85;
      }
      if (pMesh) pMesh.visible = false;
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const ang = i * ((Math.PI * 2) / 6) + burst * 1.2;
        const r = 0.45 + burst * 0.75;
        orb.position.set(Math.cos(ang) * r, 0.15 + burst * 1.9, Math.sin(ang) * r);
        const os = (1 - burst * 0.6) * 1.1;
        orb.scale.set(os * 0.7, os * 1.6, os * 0.7);
        oMat.opacity = (1 - burst) * alpha * 0.95;
      }
    } else {
      // HARVEST_SPARKLE & SHIELD_BLESS
      const isBless = preset === 'SHIELD_BLESS';
      const cyc = (t * 0.9) % 1;
      if (gMesh && gMat) {
        const gs = 0.95 + Math.sin(t * 5) * 0.12;
        gMesh.scale.set(gs, gs, 1);
        gMesh.position.y = 0.07;
        gMat.opacity = alpha * 0.62;
      }
      if (hMesh && hMat) {
        hMesh.visible = true;
        hMesh.position.y = isBless ? 1.05 + Math.sin(t * 4) * 0.12 : 0.35 + cyc * 1.5;
        hMesh.rotation.set(-Math.PI / 2, 0, t * 3.2);
        const hs = isBless ? 1.05 : 0.85 + cyc * 0.55;
        hMesh.scale.set(hs, hs, 1);
        hMat.opacity = (isBless ? 1 : 1 - cyc) * alpha * 0.8;
      }
      if (pMesh && pMat) {
        pMesh.visible = isBless;
        if (isBless) {
          pMesh.position.y = 1.0;
          pMat.opacity = alpha * 0.22;
        }
      }
      for (let i = 0; i < PREVIEW_ORB_SLOTS.length; i++) {
        const orb = orbRefs.current[i];
        const oMat = orbMatRefs.current[i];
        if (!orb || !oMat) continue;
        const ang = t * 3.4 + i * ((Math.PI * 2) / 6);
        const r = isBless ? 0.78 : 0.35 + cyc * 0.85;
        const yPos = isBless ? 0.8 + Math.sin(t * 4 + i) * 0.45 : 0.45 + cyc * 1.6 + (i % 2) * 0.22;
        orb.position.set(Math.cos(ang) * r, yPos, Math.sin(ang) * r);
        const os = (0.85 + Math.sin(t * 10 + i) * 0.25) * Math.min(1.4, intensity);
        orb.scale.set(os, os, os);
        orb.rotation.set(t * 3, t * 4, 0);
        oMat.opacity = (isBless ? 1 : Math.sin(cyc * Math.PI)) * alpha * 0.92;
      }
    }
  });

  if (preset === 'NONE') return null;

  return (
    <group>
      <mesh
        ref={groundRef}
        position={[0, 0.07, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={SHARED_PREVIEW_GROUND_RING_GEO}
        renderOrder={4}
      >
        <meshBasicMaterial
          ref={groundMatRef}
          color={color}
          transparent
          opacity={0.6}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh
        ref={haloRef}
        position={[0, 0.9, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={SHARED_PREVIEW_HALO_RING_GEO}
        renderOrder={4}
      >
        <meshBasicMaterial
          ref={haloMatRef}
          color={color}
          transparent
          opacity={0.75}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh
        ref={pillarRef}
        position={[0, 0.95, 0]}
        geometry={SHARED_PREVIEW_PILLAR_GEO}
        renderOrder={3}
      >
        <meshBasicMaterial
          ref={pillarMatRef}
          color={color}
          transparent
          opacity={0.18}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {PREVIEW_ORB_SLOTS.map((idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            orbRefs.current[idx] = el;
          }}
          geometry={SHARED_PREVIEW_ORB_GEO}
          renderOrder={5}
        >
          <meshBasicMaterial
            ref={(el) => {
              orbMatRefs.current[idx] = el;
            }}
            color={color}
            transparent
            opacity={0.85}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

export function GlbPreview3D({
  url,
  scale,
  offsetY,
  rotationYDeg,
  label,
  preferredClipName,
  proceduralAnimId = null,
  isPlayingOverride,
  hideBottomAnimBar = false,
  assetVfx = null,
  playerVfx = null,
  lightPreview = null,
  radiusPreview = null,
  animSpeed = 1.0,
  className = 'h-64 sm:h-72',
  onStats,
}: GlbPreview3DProps) {
  const [loadedScene, setLoadedScene] = useState<THREE.Object3D | null>(null);
  const [poseSnapshot, setPoseSnapshot] = useState<ScenePoseSnapshot | null>(null);
  const [vfxOrigin, setVfxOrigin] = useState<[number, number, number]>([0, 0, 0]);
  const [loadedClips, setLoadedClips] = useState<THREE.AnimationClip[]>([]);
  const [activeClipName, setActiveClipName] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(animSpeed);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showRadiusRing, setShowRadiusRing] = useState(false);
  const [cameraDist, setCameraDist] = useState(4.2);

  const effectivePlaying = isPlayingOverride !== undefined ? isPlayingOverride : isPlaying;

  useEffect(() => {
    setPlaybackSpeed(animSpeed);
  }, [animSpeed]);

  useEffect(() => {
    if (preferredClipName === '') {
      setActiveClipName('');
    } else if (preferredClipName && loadedClips.some((c) => c.name === preferredClipName)) {
      setActiveClipName(preferredClipName);
    }
  }, [preferredClipName, loadedClips]);

  useEffect(() => {
    let cancelled = false;
    let currentScene: THREE.Object3D | null = null;
    setLoading(true);
    setError(null);

    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }
        currentScene = gltf.scene;
        let meshCount = 0;
        let triangleCount = 0;
        const nodeNames: string[] = [];

        gltf.scene.traverse((obj) => {
          if (obj.name && nodeNames.length < 40) nodeNames.push(obj.name);
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            meshCount += 1;
            const geo = m.geometry;
            if (geo) {
              if (geo.index) {
                triangleCount += Math.round(geo.index.count / 3);
              } else if (geo.attributes?.position) {
                triangleCount += Math.round(geo.attributes.position.count / 3);
              }
            }
          }
        });

        const clips = Array.isArray(gltf.animations) ? gltf.animations : [];
        const animStats: GlbInspectAnimation[] = clips.map((c, idx) => ({
          name: c.name || `Clip_${idx + 1}`,
          durationSec: Math.round((c.duration || 0) * 100) / 100,
        }));

        const box = new THREE.Box3().setFromObject(gltf.scene);
        const sphere = new THREE.Sphere();
        box.getBoundingSphere(sphere);
        const r = Math.max(0.8, Math.min(8, sphere.radius || 1.2));
        setCameraDist(Number((r * 2.6 + 1.2).toFixed(2)));

        // Ensure Leg_L & Leg_R follow Body (pelvis) even on legacy custom player .glb skins
        const bodyNode = gltf.scene.getObjectByName('Body');
        if (bodyNode) {
          gltf.scene.updateMatrixWorld(true);
          const legLNode = gltf.scene.getObjectByName('Leg_L');
          const legRNode = gltf.scene.getObjectByName('Leg_R');
          if (legLNode && legLNode.parent !== bodyNode) bodyNode.attach(legLNode);
          if (legRNode && legRNode.parent !== bodyNode) bodyNode.attach(legRNode);
        }

        const snap = snapshotInitialPose(gltf.scene);
        const vo = snap.byName.get('VFX_Origin');
        setVfxOrigin(vo ? [vo.px, vo.py, vo.pz] : [0, 0, 0]);
        setLoadedScene(gltf.scene);
        setPoseSnapshot(snap);
        setLoadedClips(clips);
        if (clips.length > 0 && preferredClipName !== '') {
          const pref = preferredClipName && clips.find((c) => c.name === preferredClipName);
          setActiveClipName(pref ? pref.name : clips[0].name);
        } else {
          setActiveClipName('');
        }
        setLoading(false);
        onStats?.({ meshCount, triangleCount, nodeNames, animations: animStats });
      },
      undefined,
      (err) => {
        if (cancelled) return;
        setLoadedScene(null);
        setPoseSnapshot(null);
        setLoadedClips([]);
        setActiveClipName('');
        setLoading(false);
        setError(
          err instanceof Error
            ? `Không thể đọc model .glb: ${err.message}`
            : 'Không thể hiển thị model .glb này.'
        );
        onStats?.(null);
      }
    );

    return () => {
      cancelled = true;
      if (currentScene) disposeObject3D(currentScene);
    };
  }, [url, onStats]);

  const camPos = useMemo<[number, number, number]>(
    () => [cameraDist * 0.72, cameraDist * 0.62, cameraDist * 0.85],
    [cameraDist]
  );

  return (
    <div className={`relative w-full ${className} rounded-2xl overflow-hidden bg-gradient-to-b from-stone-900 via-[#1b1917] to-stone-950 border border-stone-700/90 shadow-inner`}>
      {/* Top Overlay Badge */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <span className="px-2.5 py-1 rounded-lg bg-stone-950/85 border border-stone-700/80 text-[11px] font-bold text-amber-200 truncate max-w-[70%]">
          {label || 'Xem trước 3D'}
        </span>
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {radiusPreview && radiusPreview.radius > 0 && (
            <button
              type="button"
              onClick={() => setShowRadiusRing((v) => !v)}
              title={`Hiện/ẩn vòng bán kính (${radiusPreview.radius.toFixed(1)}m)`}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
                showRadiusRing
                  ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
                  : 'bg-stone-950/80 border-stone-700 text-stone-400'
              }`}
            >
              <CircleDot className="w-3 h-3" />
              {radiusPreview.radius.toFixed(1)}m
            </button>
          )}
          {url && !error && <ModelDownloadButtons modelUrl={url} filenameBase={label} compact />}
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
              autoRotate
                ? 'bg-amber-500/25 border-amber-400/70 text-amber-200'
                : 'bg-stone-950/80 border-stone-700 text-stone-400'
            }`}
          >
            <RotateCw className={`w-3 h-3 ${autoRotate ? 'animate-spin' : ''}`} />
            Xoay
          </button>
        </div>
      </div>

      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-stone-950/60 text-xs font-semibold text-amber-200">
          Đang tải model 3D...
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-4 text-center bg-stone-950/85 text-xs text-rose-300 gap-2">
          <AlertTriangle className="w-6 h-6 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <Canvas camera={{ position: camPos, fov: 42 }} dpr={[1, 1.5]}>
        <color attach="background" args={['#141210']} />
        <ambientLight intensity={0.85} />
        <hemisphereLight args={['#fff5dc', '#334155', 0.75]} />
        <directionalLight position={[6, 10, 6]} intensity={1.35} />
        <directionalLight position={[-5, 4, -5]} intensity={0.45} color="#93c5fd" />

        <gridHelper args={[10, 10, '#78716c', '#292524']} position={[0, 0, 0]} />

        {loadedScene && (
          <LoadedPreviewMesh
            scene={loadedScene}
            poseSnapshot={poseSnapshot}
            clips={loadedClips}
            activeClipName={activeClipName}
            proceduralAnimId={proceduralAnimId}
            isPlaying={effectivePlaying}
            playbackSpeed={playbackSpeed}
            scale={scale}
            offsetY={offsetY}
            rotationYDeg={rotationYDeg}
            autoRotate={autoRotate}
          />
        )}

        {/* Live Asset Ambient Self-VFX Preview */}
        {assetVfx && assetVfx.preset && assetVfx.preset !== 'NONE' && (
          <PreviewAssetVfxLayer
            assetVfx={assetVfx}
            vfxOrigin={vfxOrigin}
            scale={scale}
            isPlaying={effectivePlaying}
          />
        )}

        {/* Live Player Interaction VFX Preview */}
        {playerVfx && playerVfx.preset && playerVfx.preset !== 'NONE' && (
          <PreviewPlayerVfxLayer playerVfx={playerVfx} isPlaying={effectivePlaying} />
        )}

        {/* Live Point Light Preview */}
        {lightPreview && lightPreview.intensity > 0 && (
          <pointLight
            position={[0, 1.8 * Math.max(0.5, scale), 0]}
            color={lightPreview.color || '#ffaa44'}
            intensity={Math.min(6, lightPreview.intensity * 1.35)}
            distance={Math.max(4, lightPreview.distance ?? 14)}
            decay={2}
          />
        )}

        {/* Optional Trigger / Interact Radius Ring on 1m Grid */}
        {showRadiusRing && radiusPreview && radiusPreview.radius > 0 && (
          <mesh
            position={[0, 0.03, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[radiusPreview.radius, radiusPreview.radius, 1]}
            geometry={SHARED_PREVIEW_RADIUS_RING_GEO}
            renderOrder={2}
          >
            <meshBasicMaterial
              color={radiusPreview.color || '#34d399'}
              transparent
              opacity={0.72}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        )}

        <OrbitControls enableDamping dampingFactor={0.08} target={[0, 0.8, 0]} />
      </Canvas>

      {/* Bottom Bar: Animation Controls (when clips exist and not hidden by parent list) OR clean non-overlapping VFX badges + orbit hint */}
      {!hideBottomAnimBar && loadedClips.length > 0 ? (
        <div className="absolute bottom-2 left-2.5 right-2.5 z-10 flex flex-wrap items-center gap-1.5 rounded-xl bg-stone-950/90 border border-stone-700/80 px-2 py-1.5">
          <Film className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <select
            value={activeClipName}
            onChange={(e) => setActiveClipName(e.target.value)}
            className="flex-1 min-w-[110px] rounded-md bg-stone-900 border border-stone-700 px-1.5 py-0.5 text-[11px] text-amber-100 outline-none"
          >
            {loadedClips.map((c, idx) => (
              <option key={`${c.name}-${idx}`} value={c.name}>
                {c.name} ({c.duration.toFixed(2)}s)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex items-center gap-1 rounded-md border border-cyan-500/50 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/30"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {isPlaying ? 'Tạm dừng' : 'Chạy'}
          </button>
          <select
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
            className="rounded-md bg-stone-900 border border-stone-700 px-1 py-0.5 text-[10px] text-stone-200 outline-none"
            title="Tốc độ phát animation"
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1.0×</option>
            <option value={1.5}>1.5×</option>
            <option value={2}>2.0×</option>
          </select>
        </div>
      ) : (
        <div className="absolute bottom-2 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {hideBottomAnimBar && assetVfx?.preset && assetVfx.preset !== 'NONE' && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-stone-950/85 px-2 py-0.5 text-[10px] font-bold text-emerald-200 truncate">
                <Sparkles className="w-3 h-3 shrink-0" style={{ color: assetVfx.color || '#34d399' }} />
                Asset VFX: {assetVfx.preset}
              </span>
            )}
            {hideBottomAnimBar && playerVfx?.preset && playerVfx.preset !== 'NONE' && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-stone-950/85 px-2 py-0.5 text-[10px] font-bold text-cyan-200 truncate">
                <Sparkles className="w-3 h-3 shrink-0" style={{ color: playerVfx.color || '#06b6d4' }} />
                Player VFX: {playerVfx.preset}
              </span>
            )}
          </div>
          <span className="hidden sm:inline-block shrink-0 rounded-md bg-stone-950/75 px-2 py-0.5 text-[10px] text-stone-400">
            Kéo xoay 360° • Cuộn zoom
          </span>
        </div>
      )}
    </div>
  );
}
