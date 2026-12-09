import { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { BallCollider, CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { clone as cloneSkinnedScene } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  AssetAmbientVfxConfig,
  MapAssetDefinition,
  PlayerInteractionEffectConfig,
} from '../../../shared/mapAssetTypes.mjs';
import {
  DynamicMapAssetInstance,
  generateDynamicMapAssetsForWorld,
  getActiveDynamicMapAssets,
  setActiveDynamicMapAssets,
} from '../../data/dynamicMapAssets';
import { getActiveWorldHalfSize } from '../../data/worldLayout';
import {
  getLiveWorldRegions,
  getLiveWorldRegionsVersion,
  sampleLiveBiomeAt,
  subscribeWorldRegions,
} from '../../data/worldRegionsStore';
import { useMapAssetStore } from '../../store/useMapAssetStore';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs, triggerPlayerAssetEffect } from '../../store/gameRefs';
import { getStreamConfig, isWithinStreamRadius } from '../../utils/mapStreamer';
import { detectTouchDevice } from '../../utils/mobile';
import { soundEngine } from '../../utils/audio';

const IS_MOBILE_TOUCH = detectTouchDevice();
const SHARED_ASSET_VFX_GROUND_GEO = new THREE.RingGeometry(0.74, 0.92, 24);
const SHARED_ASSET_VFX_HALO_GEO = new THREE.RingGeometry(0.62, 0.72, 24);
const SHARED_ASSET_VFX_ORB_GEO = new THREE.OctahedronGeometry(0.08, 0);
const ASSET_VFX_ORB_SLOTS = [0, 1, 2, 3, 4, 5];

const INTERACTIVE_OR_LIT_BEHAVIORS = new Set([
  'SHOP_FORGE',
  'SPEED_BOOST',
  'HEAL_REST',
  'BOUNCE_PAD',
  'RESOURCE_NODE',
  'PORTAL_WAYPOINT',
  'EXPLOSIVE_BARREL',
  'LIGHT_BEACON',
  'STEALTH_HIDE',
]);

class AssetModelErrorBoundary extends Component<
  { fallback?: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback?: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback ?? null;
    return this.props.children;
  }
}

interface ExtractedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
  ownedMats: THREE.Material[];
}

function extractMeshPartsForInstancing(source: THREE.Object3D): ExtractedPart[] {
  const parts: ExtractedPart[] = [];
  source.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(source.matrixWorld).invert();

  source.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const localMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
    const ownedMats: THREE.Material[] = [];
    const cloneMat = (m: THREE.Material) => {
      const c = m.clone();
      if (c instanceof THREE.MeshStandardMaterial) {
        c.flatShading = false;
      }
      ownedMats.push(c);
      return c;
    };
    const mat = Array.isArray(mesh.material)
      ? mesh.material.map(cloneMat)
      : cloneMat(mesh.material);
    parts.push({
      geometry: mesh.geometry,
      material: mat,
      localMatrix,
      ownedMats,
    });
  });

  return parts;
}

/**
 * High-performance InstancedMesh renderer for static & shader-sway dynamic map assets.
 */
function InstancedDynamicAssetGroup({
  asset,
  instances,
}: {
  asset: MapAssetDefinition;
  instances: DynamicMapAssetInstance[];
}) {
  const gltf = useGLTF(asset.modelUrl || asset.defaultModelPath);
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  const parts = useMemo(() => extractMeshPartsForInstancing(gltf.scene), [gltf.scene]);

  useEffect(() => {
    return () => {
      for (const p of parts) {
        for (const m of p.ownedMats) m.dispose();
      }
    };
  }, [parts]);

  useEffect(() => {
    if (instances.length === 0 || parts.length === 0) return;
    const dummy = new THREE.Object3D();
    const composed = new THREE.Matrix4();
    const white = new THREE.Color('#ffffff');
    const tmpColor = new THREE.Color();
    const tintable = Boolean(asset.transform.foliageTintable);

    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const imesh = meshRefs.current[pIdx];
      if (!imesh) continue;
      const localMat = parts[pIdx].localMatrix;

      for (let i = 0; i < instances.length; i++) {
        const inst = instances[i];
        dummy.position.set(inst.x, inst.y, inst.z);
        dummy.rotation.set(0, inst.rotationY, 0);
        dummy.scale.set(inst.scale, inst.scale, inst.scale);
        dummy.updateMatrix();
        composed.multiplyMatrices(dummy.matrix, localMat);
        imesh.setMatrixAt(i, composed);

        if (tintable) {
          const b = sampleLiveBiomeAt(inst.x, inst.z);
          tmpColor.set(b.primaryRegion.theme.foliageTint || '#ffffff');
          tmpColor.lerp(white, 0.42);
          imesh.setColorAt(i, tmpColor);
        }
      }
      imesh.count = instances.length;
      imesh.instanceMatrix.needsUpdate = true;
      if (tintable && imesh.instanceColor) {
        imesh.instanceColor.needsUpdate = true;
      }
      imesh.computeBoundingSphere();
    }
  }, [parts, instances, asset.transform.foliageTintable]);

  if (instances.length === 0 || parts.length === 0) return null;

  return (
    <group>
      {parts.map((part, idx) => (
        <instancedMesh
          key={`${asset.id}-p${idx}-${instances.length}`}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[part.geometry, part.material, instances.length]}
          castShadow={asset.transform.castShadow}
          receiveShadow={asset.transform.receiveShadow}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}

/**
 * Single animated/interactive dynamic asset instance using SkeletonUtils.clone + THREE.AnimationMixer.
 * Safely falls back to subtle procedural animation when no clip is embedded.
 */
function AnimatedDynamicAssetItem({
  asset,
  instance,
  sourceScene,
  clips,
}: {
  asset: MapAssetDefinition;
  instance: DynamicMapAssetInstance;
  sourceScene: THREE.Object3D;
  clips: THREE.AnimationClip[];
}) {
  const language = useGameStore((s) => s.language);
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isDepleted, setIsDepleted] = useState(false);
  const lastTriggerPlayedRef = useRef(0);
  const procTriggerStartRef = useRef(0);
  const flameNodeRef = useRef<THREE.Object3D | null>(null);
  const vfxOriginOffsetRef = useRef<[number, number, number]>([0, 0, 0]);
  const vfxGroupRef = useRef<THREE.Group>(null);
  const vfxGroundRef = useRef<THREE.Mesh>(null);
  const vfxGroundMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const vfxHaloRef = useRef<THREE.Mesh>(null);
  const vfxHaloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const vfxOrbRefs = useRef<(THREE.Mesh | null)[]>([]);
  const vfxOrbMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const isStealthCover = asset.behaviorType === 'STEALTH_HIDE';

  const { cloned, stealthFadeMats } = useMemo(() => {
    const c = cloneSkinnedScene(sourceScene);
    const fadeMats: THREE.Material[] = [];
    let foundFlame: THREE.Object3D | null = null;
    let foundVfxOrigin: THREE.Object3D | null = null;
    c.traverse((obj) => {
      if (!foundFlame && obj.name === 'Flame') foundFlame = obj;
      if (!foundVfxOrigin && obj.name === 'VFX_Origin') foundVfxOrigin = obj;
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = asset.transform.castShadow;
        m.receiveShadow = asset.transform.receiveShadow;
        if (isStealthCover && m.material) {
          const cloneForFade = (mat: THREE.Material) => {
            const copy = mat.clone();
            copy.transparent = true;
            copy.opacity = 0.96;
            copy.depthWrite = true;
            fadeMats.push(copy);
            return copy;
          };
          if (Array.isArray(m.material)) {
            m.material = m.material.map(cloneForFade);
          } else {
            m.material = cloneForFade(m.material);
          }
        }
      }
    });
    flameNodeRef.current = foundFlame;
    if (foundVfxOrigin) {
      const vo = foundVfxOrigin as THREE.Object3D;
      vfxOriginOffsetRef.current = [vo.position.x, vo.position.y, vo.position.z];
    } else {
      vfxOriginOffsetRef.current = [0, 0, 0];
    }
    return { cloned: c, stealthFadeMats: fadeMats };
  }, [sourceScene, asset.transform.castShadow, asset.transform.receiveShadow, isStealthCover]);

  useEffect(() => {
    return () => {
      for (let i = 0; i < stealthFadeMats.length; i++) {
        stealthFadeMats[i].dispose();
      }
    };
  }, [stealthFadeMats]);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const idleActionRef = useRef<THREE.AnimationAction | null>(null);
  const triggerActionRef = useRef<THREE.AnimationAction | null>(null);

  useEffect(() => {
    if (!clips || clips.length === 0) {
      mixerRef.current = null;
      idleActionRef.current = null;
      triggerActionRef.current = null;
      return;
    }
    const mixer = new THREE.AnimationMixer(cloned);
    mixerRef.current = mixer;

    const findClip = (wanted: string, fallbacks: string[]): THREE.AnimationClip | null => {
      if (wanted) {
        const exact = clips.find((c) => c.name === wanted);
        if (exact) return exact;
      }
      for (const fb of fallbacks) {
        const hit = clips.find((c) => c.name.toLowerCase() === fb);
        if (hit) return hit;
      }
      return null;
    };

    const idleClip = findClip(asset.animation.idleClip, ['idle', 'loop']);
    const trigClip = findClip(
      asset.animation.triggerClip || asset.animation.interactClip,
      ['trigger_activate', 'interact', 'harvest_shake']
    );

    if (idleClip && (asset.animation.mode === 'GLB_CLIP_LOOP' || asset.animation.loopIdle)) {
      const act = mixer.clipAction(idleClip);
      act.timeScale = asset.animation.animSpeed || 1.0;
      act.setLoop(THREE.LoopRepeat, Infinity);
      act.play();
      idleActionRef.current = act;
    }
    if (trigClip) {
      const act = mixer.clipAction(trigClip);
      act.timeScale = asset.animation.animSpeed || 1.0;
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = false;
      triggerActionRef.current = act;
    }

    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      mixerRef.current = null;
    };
  }, [
    cloned,
    clips,
    asset.animation.idleClip,
    asset.animation.triggerClip,
    asset.animation.interactClip,
    asset.animation.animSpeed,
    asset.animation.mode,
    asset.animation.loopIdle,
  ]);

  const hasInteractPrompt =
    asset.behaviorType === 'SHOP_FORGE' ||
    asset.behaviorType === 'RESOURCE_NODE' ||
    asset.behaviorType === 'PORTAL_WAYPOINT' ||
    asset.behaviorType === 'EXPLOSIVE_BARREL';

  const hasLight =
    asset.behaviorType === 'LIGHT_BEACON' ||
    asset.behaviorType === 'HEAL_REST' ||
    asset.behaviorType === 'SHOP_FORGE';

  const assetVfxCfg = asset.behaviorConfig?.assetVfx as Partial<AssetAmbientVfxConfig> | undefined;
  const assetVfxPreset = assetVfxCfg?.preset && assetVfxCfg.preset !== 'NONE' ? assetVfxCfg.preset : 'NONE';
  const assetVfxColor = typeof assetVfxCfg?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(assetVfxCfg.color)
    ? assetVfxCfg.color
    : '#34d399';
  const assetVfxIntensity = Math.max(0.2, Math.min(2.5, Number(assetVfxCfg?.intensity ?? 1.0)));
  const assetVfxSpeed = Math.max(0.2, Math.min(3.0, Number(assetVfxCfg?.speed ?? 1.0)));
  const assetVfxRadius = Math.max(0.4, Math.min(4.5, Number(assetVfxCfg?.radius ?? 1.4)));

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = useGameStore.getState();
    const cullR = getStreamConfig(store.graphicsQuality, IS_MOBILE_TOUCH).entityCullRadius;
    const inRange = isWithinStreamRadius(instance.x, instance.z, cullR);

    if (groupRef.current) {
      groupRef.current.visible = inRange;
    }
    if (!inRange) {
      if (lightRef.current) lightRef.current.visible = false;
      if (vfxGroupRef.current) vfxGroupRef.current.visible = false;
      if (showPrompt) setShowPrompt(false);
      return;
    }

    const now = performance.now();
    const t = state.clock.elapsedTime;
    const cooldownUntil = gameRefs.dynamicAssetCooldownUntil.get(instance.instanceId) ?? 0;
    const depletedNow =
      (asset.behaviorType === 'RESOURCE_NODE' || asset.behaviorType === 'EXPLOSIVE_BARREL') &&
      now < cooldownUntil;
    if (depletedNow !== isDepleted) {
      setIsDepleted(depletedNow);
    }

    // Play triggered animation clip if fired
    const lastTrig = gameRefs.dynamicAssetTriggerAt.get(instance.instanceId) ?? 0;
    if (lastTrig > lastTriggerPlayedRef.current) {
      lastTriggerPlayedRef.current = lastTrig;
      procTriggerStartRef.current = now;
      if (triggerActionRef.current) {
        triggerActionRef.current.reset().play();
      }
    }

    const baseScale = depletedNow ? instance.scale * 0.35 : instance.scale;
    if (mixerRef.current) {
      mixerRef.current.update(dt);
    } else if (groupRef.current) {
      // Safe lightweight procedural fallbacks when no embedded AnimationClip exists
      if (flameNodeRef.current && asset.behaviorType === 'LIGHT_BEACON') {
        const flickY = 1 + Math.sin(t * 15.5 + instance.x) * 0.16 + Math.cos(t * 23.0 + instance.z) * 0.08;
        const flickXZ = 1 + Math.cos(t * 13.0 + instance.z) * 0.1;
        flameNodeRef.current.scale.set(flickXZ, flickY, flickXZ);
        flameNodeRef.current.rotation.y += dt * 2.2;
      } else if (asset.animation.mode === 'GLB_CLIP_LOOP') {
        if (asset.behaviorType === 'HEAL_REST' || asset.behaviorType === 'SHOP_FORGE' || asset.behaviorType === 'PORTAL_WAYPOINT') {
          const breathe = 1 + Math.sin(t * 2.4 + instance.x) * 0.028;
          groupRef.current.scale.set(baseScale * breathe, baseScale * (1 + Math.sin(t * 2.4 + instance.x) * 0.04), baseScale * breathe);
        } else {
          groupRef.current.position.y =
            instance.y + Math.sin(t * 2.2 + instance.x) * 0.06;
        }
      }

      // Procedural trigger squash-and-stretch pulse (650ms) when POOLED_TRIGGER has no clip
      if (procTriggerStartRef.current > 0) {
        const elapsedTrig = now - procTriggerStartRef.current;
        if (elapsedTrig < 650) {
          const p = elapsedTrig / 650;
          const damp = Math.exp(-p * 3.8);
          const wave = Math.sin(p * Math.PI * 3.0) * damp;
          const sx = baseScale * (1 + wave * 0.18);
          const sy = baseScale * (1 - wave * 0.16);
          groupRef.current.scale.set(sx, sy, sx);
        } else {
          procTriggerStartRef.current = 0;
          groupRef.current.scale.set(baseScale, baseScale, baseScale);
        }
      }
    }

    // Pooled 3D Asset Self / Ambient VFX (zero allocations!)
    if (vfxGroupRef.current && assetVfxPreset !== 'NONE') {
      const showVfx = !depletedNow;
      vfxGroupRef.current.visible = showVfx;
      if (showVfx) {
        const vt = t * assetVfxSpeed;
        const invScale = 1 / Math.max(0.25, baseScale);
        const rad = assetVfxRadius * invScale;
        const gMesh = vfxGroundRef.current;
        const gMat = vfxGroundMatRef.current;
        const hMesh = vfxHaloRef.current;
        const hMat = vfxHaloMatRef.current;
        const alpha = Math.min(1, 0.72 * assetVfxIntensity);

        if (assetVfxPreset === 'HEAL_MOTES') {
          if (gMesh && gMat) {
            const gs = rad * (0.94 + Math.sin(vt * 2.4) * 0.08);
            gMesh.visible = true;
            gMesh.position.y = 0.08 * invScale;
            gMesh.scale.set(gs, gs, 1);
            gMat.opacity = alpha * 0.52;
          }
          if (hMesh && hMat) {
            const rise = (vt * 0.55) % 1;
            hMesh.visible = true;
            hMesh.position.y = (0.2 + rise * 2.2) * invScale;
            hMesh.rotation.set(-Math.PI / 2, 0, vt * 1.4);
            const hs = rad * (0.82 - rise * 0.22);
            hMesh.scale.set(hs, hs, 1);
            hMat.opacity = Math.sin(rise * Math.PI) * alpha * 0.65;
          }
          for (let i = 0; i < ASSET_VFX_ORB_SLOTS.length; i++) {
            const orb = vfxOrbRefs.current[i];
            const oMat = vfxOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const phase = (vt * 0.48 + i / 6) % 1;
            const ang = vt * 1.25 + i * ((Math.PI * 2) / 6);
            const r = rad * (0.68 - phase * 0.16);
            orb.position.set(Math.cos(ang) * r, (0.25 + phase * 2.35) * invScale, Math.sin(ang) * r);
            const os = (0.75 + Math.sin(phase * Math.PI) * 0.55) * invScale * Math.min(1.4, assetVfxIntensity);
            orb.scale.set(os, os, os);
            orb.rotation.set(vt * 1.8, vt * 2.4, 0);
            oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.92;
          }
        } else if (assetVfxPreset === 'WIND_SWIRL') {
          if (gMesh && gMat) {
            gMesh.visible = true;
            gMesh.position.y = 0.1 * invScale;
            const gs = rad * (0.9 + ((vt * 1.1) % 1) * 0.35);
            gMesh.scale.set(gs, gs, 1);
            gMat.opacity = (1 - ((vt * 1.1) % 1)) * alpha * 0.58;
          }
          if (hMesh && hMat) {
            hMesh.visible = true;
            hMesh.position.y = (1.05 + Math.sin(vt * 3.5) * 0.25) * invScale;
            hMesh.rotation.set(-Math.PI / 2 + 0.34, 0.2, vt * 4.5);
            hMesh.scale.set(rad * 0.9, rad * 0.9, 1);
            hMat.opacity = alpha * 0.65;
          }
          for (let i = 0; i < ASSET_VFX_ORB_SLOTS.length; i++) {
            const orb = vfxOrbRefs.current[i];
            const oMat = vfxOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const ang = vt * 4.2 + i * ((Math.PI * 2) / 6);
            const r = rad * (0.72 + Math.sin(vt * 2 + i) * 0.15);
            orb.position.set(Math.cos(ang) * r, (0.55 + (i % 3) * 0.58) * invScale, Math.sin(ang) * r);
            const os = 0.85 * invScale * Math.min(1.3, assetVfxIntensity);
            orb.scale.set(os * 0.65, os * 0.65, os * 1.65);
            orb.rotation.set(0, -ang, 0);
            oMat.opacity = alpha * 0.85;
          }
        } else if (assetVfxPreset === 'FIRE_EMBERS') {
          if (gMesh) gMesh.visible = false;
          if (hMesh) hMesh.visible = false;
          const vo = vfxOriginOffsetRef.current;
          const baseY = vo[1] > 0.05 ? vo[1] : (asset.behaviorType === 'LIGHT_BEACON' ? 1.15 : 0.35) * invScale;
          for (let i = 0; i < ASSET_VFX_ORB_SLOTS.length; i++) {
            const orb = vfxOrbRefs.current[i];
            const oMat = vfxOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const phase = (vt * 0.95 + i * 0.17) % 1;
            const ang = i * 1.1 + Math.sin(vt * 2.5 + i) * 0.5;
            const r = rad * (0.28 + phase * 0.42);
            orb.position.set(vo[0] + Math.cos(ang) * r, baseY + phase * 1.55 * invScale, vo[2] + Math.sin(ang) * r);
            const os = (1 - phase * 0.55) * 0.78 * invScale * Math.min(1.3, assetVfxIntensity);
            orb.scale.set(os, os * 1.35, os);
            oMat.opacity = (1 - phase) * alpha * 0.92;
          }
        } else if (assetVfxPreset === 'ARCANE_ORBS') {
          if (gMesh && gMat) {
            gMesh.visible = true;
            gMesh.position.y = 0.08 * invScale;
            gMesh.scale.set(rad * 0.95, rad * 0.95, 1);
            gMat.opacity = alpha * 0.5;
          }
          if (hMesh && hMat) {
            hMesh.visible = true;
            hMesh.position.y = 1.25 * invScale;
            hMesh.rotation.set(-Math.PI / 2 + 0.55, vt * 1.5, vt * 2.2);
            hMesh.scale.set(rad * 0.85, rad * 0.85, 1);
            hMat.opacity = alpha * 0.62;
          }
          for (let i = 0; i < ASSET_VFX_ORB_SLOTS.length; i++) {
            const orb = vfxOrbRefs.current[i];
            const oMat = vfxOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const ang = vt * 2.1 + i * ((Math.PI * 2) / 6);
            const r = rad * 0.82;
            const tiltY = Math.sin(ang * 2 + i) * 0.48;
            orb.position.set(Math.cos(ang) * r, (1.25 + tiltY) * invScale, Math.sin(ang) * r);
            const os = 0.95 * invScale * Math.min(1.35, assetVfxIntensity);
            orb.scale.set(os, os, os);
            orb.rotation.set(vt * 2, vt * 3, 0);
            oMat.opacity = alpha * 0.9;
          }
        } else if (assetVfxPreset === 'TOXIC_SPORES') {
          if (gMesh && gMat) {
            gMesh.visible = true;
            gMesh.position.y = 0.06 * invScale;
            const gs = rad * (0.88 + Math.sin(vt * 2.0) * 0.1);
            gMesh.scale.set(gs, gs, 1);
            gMat.opacity = alpha * 0.42;
          }
          if (hMesh) hMesh.visible = false;
          for (let i = 0; i < ASSET_VFX_ORB_SLOTS.length; i++) {
            const orb = vfxOrbRefs.current[i];
            const oMat = vfxOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const phase = (vt * 0.52 + i / 6) % 1;
            const ang = vt * 0.5 + i * 1.05;
            const r = rad * (0.35 + (i % 3) * 0.22);
            orb.position.set(Math.cos(ang) * r, (0.08 + phase * 0.68) * invScale, Math.sin(ang) * r);
            const os = Math.sin(phase * Math.PI) * 0.85 * invScale;
            orb.scale.set(os, os, os);
            oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.78;
          }
        } else {
          // GOLDEN_SPARKLE
          if (gMesh && gMat) {
            gMesh.visible = true;
            gMesh.position.y = 0.08 * invScale;
            gMesh.scale.set(rad * 0.9, rad * 0.9, 1);
            gMat.opacity = alpha * 0.42;
          }
          if (hMesh) hMesh.visible = false;
          for (let i = 0; i < ASSET_VFX_ORB_SLOTS.length; i++) {
            const orb = vfxOrbRefs.current[i];
            const oMat = vfxOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const phase = (vt * 0.65 + i / 6) % 1;
            const ang = vt * 1.1 + i * ((Math.PI * 2) / 6);
            const r = rad * (0.52 + Math.sin(i * 1.9) * 0.22);
            const twinkle = 0.5 + 0.5 * Math.sin(vt * 8.0 + i * 2.1);
            orb.position.set(Math.cos(ang) * r, (0.45 + phase * 1.65) * invScale, Math.sin(ang) * r);
            const os = (0.55 + twinkle * 0.65) * invScale * Math.min(1.3, assetVfxIntensity);
            orb.scale.set(os, os, os);
            orb.rotation.set(vt * 3, vt * 4, 0);
            oMat.opacity = Math.sin(phase * Math.PI) * twinkle * alpha * 0.95;
          }
        }
      }
    }

    // Local/Spectated Stealth Cover Bush Fade: smoothly turn translucent & disable depthWrite so the stealthed player stays clearly visible!
    if (isStealthCover && stealthFadeMats.length > 0) {
      const specTarget =
        gameRefs.isSpectating && gameRefs.spectatingPlayerId
          ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
          : undefined;
      const obs = specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerVisualPosition;
      const effR = Number(asset.behaviorConfig?.triggerRadius ?? 1.85) * instance.scale;
      const dx = obs.x - instance.x;
      const dz = obs.z - instance.z;
      const inside = dx * dx + dz * dz <= effR * effR;
      const targetOpacity = inside ? 0.26 : 0.96;
      for (let i = 0; i < stealthFadeMats.length; i++) {
        const mat = stealthFadeMats[i];
        mat.opacity = THREE.MathUtils.damp(mat.opacity, targetOpacity, 10, dt);
        mat.depthWrite = mat.opacity >= 0.85;
      }
    }

    // Proximity prompt check
    if (hasInteractPrompt) {
      const p = gameRefs.playerPosition;
      const interactR = Number(asset.behaviorConfig?.interactRadius ?? 3.0);
      const dx = p.x - instance.x;
      const dz = p.z - instance.z;
      const near =
        !depletedNow && store.playerState !== 'DOWNED' && dx * dx + dz * dz <= interactR * interactR;
      if (near !== showPrompt) setShowPrompt(near);
    }

    // Adaptive point light culling
    if (lightRef.current && hasLight) {
      const obs = gameRefs.playerVisualPosition;
      const dx = instance.x - obs.x;
      const dz = instance.z - obs.z;
      const lightNear = dx * dx + dz * dz <= 32 * 32;
      lightRef.current.visible = lightNear && !depletedNow;
      if (lightNear && !depletedNow) {
        const nf = gameRefs.nightFactor;
        const baseInt = Number(asset.behaviorConfig?.lightIntensity ?? 2.0);
        const flicker = 0.88 + Math.sin(state.clock.elapsedTime * 5.2 + instance.x) * 0.12;
        lightRef.current.intensity = baseInt * (0.45 + nf * 0.95) * flicker;
      }
    }
  });

  const promptRaw = asset.behaviorConfig?.promptLabel as { vi?: string; en?: string } | undefined;
  const promptText =
    language === 'vi'
      ? promptRaw?.vi || asset.name.vi
      : promptRaw?.en || asset.name.en;
  const lightColor = String(asset.behaviorConfig?.lightColor || '#ffaa44');
  const lightDistance = Number(asset.behaviorConfig?.lightDistance ?? 14);

  return (
    <group
      ref={groupRef}
      position={[instance.x, instance.y, instance.z]}
      rotation={[0, instance.rotationY, 0]}
      scale={isDepleted ? instance.scale * 0.35 : instance.scale}
    >
      <primitive object={cloned} />
      {assetVfxPreset !== 'NONE' && (
        <group ref={vfxGroupRef} visible={true}>
          <mesh
            ref={vfxGroundRef}
            position={[0, 0.08, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={SHARED_ASSET_VFX_GROUND_GEO}
            renderOrder={3}
          >
            <meshBasicMaterial
              ref={vfxGroundMatRef}
              color={assetVfxColor}
              transparent
              opacity={0.45}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh
            ref={vfxHaloRef}
            position={[0, 0.8, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={SHARED_ASSET_VFX_HALO_GEO}
            renderOrder={3}
          >
            <meshBasicMaterial
              ref={vfxHaloMatRef}
              color={assetVfxColor}
              transparent
              opacity={0.6}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          {ASSET_VFX_ORB_SLOTS.map((idx) => (
            <mesh
              key={idx}
              ref={(el) => {
                vfxOrbRefs.current[idx] = el;
              }}
              geometry={SHARED_ASSET_VFX_ORB_GEO}
              renderOrder={4}
            >
              <meshBasicMaterial
                ref={(el) => {
                  vfxOrbMatRefs.current[idx] = el;
                }}
                color={assetVfxColor}
                transparent
                opacity={0.85}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>
      )}
      {hasLight && (
        <pointLight
          ref={lightRef}
          position={[0, 1.8, 0]}
          color={lightColor}
          intensity={1.6}
          distance={lightDistance}
          decay={2}
        />
      )}
      {showPrompt && (
        <Html position={[0, 2.35, 0]} center distanceFactor={14} zIndexRange={[20, 0]}>
          <div className="pointer-events-none select-none whitespace-nowrap rounded-lg border border-amber-300/70 bg-stone-950/90 px-2.5 py-1 text-[11px] font-bold text-amber-200 shadow-lg">
            <span className="mr-1.5 inline-block rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
              E
            </span>
            {promptText}
          </div>
        </Html>
      )}
    </group>
  );
}

function AnimatedDynamicAssetGroup({
  asset,
  instances,
}: {
  asset: MapAssetDefinition;
  instances: DynamicMapAssetInstance[];
}) {
  const gltf = useGLTF(asset.modelUrl || asset.defaultModelPath);
  return (
    <group>
      {instances.map((inst) => (
        <AnimatedDynamicAssetItem
          key={inst.instanceId}
          asset={asset}
          instance={inst}
          sourceScene={gltf.scene}
          clips={gltf.animations ?? []}
        />
      ))}
    </group>
  );
}

/**
 * Primitive Rapier colliders for solid dynamic map assets (never trimesh!).
 */
function DynamicSolidColliders({
  instances,
  assetsById,
}: {
  instances: DynamicMapAssetInstance[];
  assetsById: Record<string, MapAssetDefinition>;
}) {
  const solidInstances = useMemo(
    () => instances.filter((i) => i.isSolid),
    [instances]
  );

  if (solidInstances.length === 0) return null;

  return (
    <group>
      {solidInstances.map((inst) => {
        const asset = assetsById[inst.assetId];
        if (!asset) return null;
        const c = asset.collider;
        const s = inst.scale;
        if (c.type === 'SOLID_CYLINDER') {
          const halfH = Math.max(0.3, (c.height * s) / 2);
          const rad = Math.max(0.2, c.radius * s);
          return (
            <RigidBody key={inst.instanceId} type="fixed" colliders={false} position={[inst.x, halfH, inst.z]}>
              <CylinderCollider args={[halfH, rad]} />
            </RigidBody>
          );
        }
        if (c.type === 'SOLID_BOX') {
          const hw = Math.max(0.25, c.halfWidth * s);
          const hh = Math.max(0.3, (c.height * s) / 2);
          const hd = Math.max(0.25, c.halfDepth * s);
          return (
            <RigidBody
              key={inst.instanceId}
              type="fixed"
              colliders={false}
              position={[inst.x, hh, inst.z]}
              rotation={[0, inst.rotationY, 0]}
            >
              <CuboidCollider args={[hw, hh, hd]} />
            </RigidBody>
          );
        }
        if (c.type === 'SOLID_SPHERE') {
          const rad = Math.max(0.25, c.radius * s);
          return (
            <RigidBody key={inst.instanceId} type="fixed" colliders={false} position={[inst.x, rad * 0.65, inst.z]}>
              <BallCollider args={[rad]} />
            </RigidBody>
          );
        }
        return null;
      })}
    </group>
  );
}

/**
 * Unified Data-Driven EffectTrigger Loop for all 12 Map Asset Behavior Types.
 * Zero allocations inside useFrame!
 */
function DynamicAssetEffectController() {
  const lastHealTickRef = useRef(0);
  const lastHazardTickRef = useRef(0);
  const lastSlowDotTickRef = useRef(0);
  const interactPressedRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyE' && !e.repeat) {
        interactPressedRef.current = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useFrame(() => {
    const store = useGameStore.getState();
    const consumeE = interactPressedRef.current;
    interactPressedRef.current = false;

    if (
      !store.started ||
      store.pauseOpen ||
      store.gameOver ||
      store.isSpectating ||
      store.playerState === 'DOWNED'
    ) {
      return;
    }

    const instances = getActiveDynamicMapAssets();
    if (instances.length === 0) return;

    const byId = useMapAssetStore.getState().byId;
    const p = gameRefs.playerPosition;
    const now = performance.now();

    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const def = byId[inst.assetId];
      if (!def) continue;

      const dx = p.x - inst.x;
      const dz = p.z - inst.z;
      const distSq = dx * dx + dz * dz;

      const pe = def.behaviorConfig?.playerEffect as Partial<PlayerInteractionEffectConfig> | undefined;

      switch (inst.behaviorType) {
        case 'HEAL_REST': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 3.4) * inst.scale;
          if (distSq <= r * r && now - lastHealTickRef.current >= 1000) {
            lastHealTickRef.current = now;
            const healAmt = Number(def.behaviorConfig?.healPerSec ?? 8);
            store.healPlayerAmount(healAmt, [p.x, p.y + 1.8, p.z]);
            triggerPlayerAssetEffect(pe);
          }
          break;
        }

        case 'DAMAGE_HAZARD': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 1.8) * inst.scale;
          const intervalMs = Math.max(250, Number(def.behaviorConfig?.tickIntervalSec ?? 1.0) * 1000);
          if (distSq <= r * r && now - lastHazardTickRef.current >= intervalMs) {
            lastHazardTickRef.current = now;
            const dmg = Number(def.behaviorConfig?.damagePerTick ?? 6);
            store.applyBossMudDotDamage(dmg, 'BURN');
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            triggerPlayerAssetEffect(pe);
          }
          break;
        }

        case 'SLOW_ZONE': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 1.35) * inst.scale;
          if (distSq <= r * r) {
            triggerPlayerAssetEffect(pe, true);
            const dot = Number(def.behaviorConfig?.dotDamagePerSec ?? 0);
            if (dot > 0 && now - lastSlowDotTickRef.current >= 1000) {
              lastSlowDotTickRef.current = now;
              store.applyBossMudDotDamage(dot, 'BOSS_MUD');
            }
          }
          break;
        }

        case 'STEALTH_HIDE': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 1.85) * inst.scale;
          if (distSq <= r * r) {
            triggerPlayerAssetEffect(pe, true);
          }
          break;
        }

        case 'SPEED_BOOST': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 2.6) * inst.scale;
          const cdUntil = gameRefs.dynamicAssetCooldownUntil.get(inst.instanceId) ?? 0;
          if (distSq <= r * r && now >= cdUntil) {
            const cdMs = Number(def.behaviorConfig?.cooldownSec ?? 18) * 1000;
            const durMs = Number(def.behaviorConfig?.boostDurationSec ?? 6) * 1000;
            gameRefs.dynamicAssetCooldownUntil.set(inst.instanceId, now + cdMs);
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            store.applyLocalWindBuff(durMs);
            triggerPlayerAssetEffect(pe);
            soundEngine.playLevelUp();
            store.addRingVfx({
              position: [inst.x, 0.2, inst.z],
              maxRadius: 3.4,
              color: '#06b6d4',
              durationMs: 520,
            });
          }
          break;
        }

        case 'BOUNCE_PAD': {
          const r = Number(def.behaviorConfig?.triggerRadius ?? 1.5) * inst.scale;
          const cdUntil = gameRefs.dynamicAssetCooldownUntil.get(inst.instanceId) ?? 0;
          if (distSq <= r * r && now >= cdUntil) {
            const cdMs = Number(def.behaviorConfig?.cooldownSec ?? 1.5) * 1000;
            const force = Number(def.behaviorConfig?.impulseForce ?? 18);
            gameRefs.dynamicAssetCooldownUntil.set(inst.instanceId, now + cdMs);
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            const yaw = gameRefs.playerYaw;
            gameRefs.dynamicAssetBounceImpulse.set(Math.sin(yaw) * force, 0, Math.cos(yaw) * force);
            triggerPlayerAssetEffect(pe);
            soundEngine.playDodge();
            store.addRingVfx({
              position: [inst.x, 0.2, inst.z],
              maxRadius: 2.6,
              color: '#a855f7',
              durationMs: 420,
            });
          }
          break;
        }

        case 'RESOURCE_NODE': {
          if (!consumeE) break;
          const r = Number(def.behaviorConfig?.interactRadius ?? 2.5);
          const cdUntil = gameRefs.dynamicAssetCooldownUntil.get(inst.instanceId) ?? 0;
          if (distSq <= r * r && now >= cdUntil) {
            const respawnMs = Number(def.behaviorConfig?.respawnSec ?? 45) * 1000;
            gameRefs.dynamicAssetCooldownUntil.set(inst.instanceId, now + respawnMs);
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            const gold = Number(def.behaviorConfig?.goldReward ?? 25);
            const xp = Number(def.behaviorConfig?.xpReward ?? 15);
            const label = store.language === 'vi' ? def.name.vi : def.name.en;
            store.grantResourceHarvestReward(gold, xp, label, [inst.x, inst.y, inst.z]);
            triggerPlayerAssetEffect(pe);
          }
          break;
        }

        case 'EXPLOSIVE_BARREL': {
          if (!consumeE) break;
          const r = Number(def.behaviorConfig?.interactRadius ?? 2.6);
          const cdUntil = gameRefs.dynamicAssetCooldownUntil.get(inst.instanceId) ?? 0;
          if (distSq <= r * r && now >= cdUntil) {
            const respawnMs = Number(def.behaviorConfig?.respawnSec ?? 30) * 1000;
            const expR = Number(def.behaviorConfig?.explosionRadius ?? 5.5);
            const expDmg = Number(def.behaviorConfig?.explosionDamage ?? 35);
            gameRefs.dynamicAssetCooldownUntil.set(inst.instanceId, now + respawnMs);
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            triggerPlayerAssetEffect(pe);
            soundEngine.playHit(true);
            store.addRingVfx({
              position: [inst.x, 0.2, inst.z],
              maxRadius: expR,
              color: '#f97316',
              durationMs: 520,
            });
            // Damage nearby enemies within explosion radius
            for (const [enemyId, ePos] of gameRefs.enemyPositions.entries()) {
              const edx = ePos.x - inst.x;
              const edz = ePos.z - inst.z;
              if (edx * edx + edz * edz <= expR * expR) {
                store.applyAuthoritativeEnemyDamage(enemyId, expDmg, true, [edx, edz], 8);
              }
            }
          }
          break;
        }

        case 'SHOP_FORGE':
        case 'PORTAL_WAYPOINT': {
          if (!consumeE) break;
          const r = Number(def.behaviorConfig?.interactRadius ?? 3.4);
          if (distSq <= r * r) {
            gameRefs.dynamicAssetTriggerAt.set(inst.instanceId, now);
            triggerPlayerAssetEffect(pe);
          }
          break;
        }

        default:
          break;
      }
    }
  });

  return null;
}

export function DynamicMapAssetsRenderer() {
  const mode = useGameStore((s) => s.mode);
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const mapSeed = useGameStore((s) => s.mapSeed);
  const worldVersion = useGameStore((s) => s.worldVersion);
  const assetsById = useMapAssetStore((s) => s.byId);
  const assetsVersion = useMapAssetStore((s) => s.version);

  const [regionsVersion, setRegionsVersion] = useState(() => getLiveWorldRegionsVersion());
  useEffect(() => {
    return subscribeWorldRegions((_cfg, ver) => setRegionsVersion(ver));
  }, []);

  const enabled = mode !== 'PVP' && !tutorialMode;

  const instances = useMemo(() => {
    if (!enabled) {
      setActiveDynamicMapAssets([], 'disabled');
      return [];
    }
    const worldCfg = getLiveWorldRegions();
    const halfSize = getActiveWorldHalfSize();
    const cacheKey = `${mapSeed}_${worldVersion}_${regionsVersion}_${assetsVersion}_${halfSize}`;
    const generated = generateDynamicMapAssetsForWorld(worldCfg, assetsById, mapSeed, halfSize);
    setActiveDynamicMapAssets(generated, cacheKey);
    return generated;
  }, [enabled, mapSeed, worldVersion, regionsVersion, assetsVersion, assetsById]);

  const groupedByAsset = useMemo(() => {
    const map = new Map<string, DynamicMapAssetInstance[]>();
    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      let arr = map.get(inst.assetId);
      if (!arr) {
        arr = [];
        map.set(inst.assetId, arr);
      }
      arr.push(inst);
    }
    return Array.from(map.entries());
  }, [instances]);

  if (!enabled) return null;

  return (
    <group name="dynamic-map-assets-root">
      <DynamicAssetEffectController />
      <DynamicSolidColliders instances={instances} assetsById={assetsById} />

      {groupedByAsset.map(([assetId, list]) => {
        const asset = assetsById[assetId];
        if (!asset) return null;
        const hasAssetVfx =
          Boolean((asset.behaviorConfig?.assetVfx as Partial<AssetAmbientVfxConfig> | undefined)?.preset) &&
          (asset.behaviorConfig?.assetVfx as Partial<AssetAmbientVfxConfig> | undefined)?.preset !== 'NONE';
        const needsAnimated =
          asset.animation.mode === 'GLB_CLIP_LOOP' ||
          asset.animation.mode === 'POOLED_TRIGGER' ||
          INTERACTIVE_OR_LIT_BEHAVIORS.has(asset.behaviorType) ||
          hasAssetVfx;

        return (
          <AssetModelErrorBoundary key={`${assetId}-${asset.modelUrl}`}>
            <Suspense fallback={null}>
              {needsAnimated ? (
                <AnimatedDynamicAssetGroup asset={asset} instances={list} />
              ) : (
                <InstancedDynamicAssetGroup asset={asset} instances={list} />
              )}
            </Suspense>
          </AssetModelErrorBoundary>
        );
      })}
    </group>
  );
}
