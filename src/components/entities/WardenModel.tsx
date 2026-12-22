import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Rarity, WeaponType } from '../../types/game';
import type { CharacterSkinVfxConfig } from '../../../shared/characterTypes.mjs';
import { CharacterSkinVfxRig } from '../shared/CharacterSkinVfxRig';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import { useGameStore } from '../../store/useGameStore';
import type {
  AssetAmbientVfxConfig,
  PlayerEffectBodyAnim,
  PlayerEffectPreset,
} from '../../../shared/mapAssetTypes.mjs';
import {
  cloneWeaponSceneWithMaterials,
  disposeClonedWeaponMaterials,
  loadCachedWeaponGlb,
} from '../../utils/weaponGlbCache';

const PLAYER_GLB_PATH = '/models/player.glb';
const BOW_GLB_PATH = '/models/weapon_bow.glb';
const TORCH_GLB_PATH = '/models/torch.glb';

// Bounded module-level cache for loaded character skin GLBs (scene + animation clips)
const CHAR_SKIN_CACHE = new Map<string, { scene: THREE.Group; animations: THREE.AnimationClip[] }>();
const CHAR_SKIN_PENDING = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>>();

function loadCachedCharacterSkinGlb(
  url: string
): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null> {
  const cached = CHAR_SKIN_CACHE.get(url);
  if (cached) return Promise.resolve(cached);
  const pending = CHAR_SKIN_PENDING.get(url);
  if (pending) return pending;
  const loader = new GLTFLoader();
  const prom = new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const entry = { scene: gltf.scene, animations: gltf.animations || [] };
        if (CHAR_SKIN_CACHE.size >= 16) {
          const oldest = CHAR_SKIN_CACHE.keys().next().value;
          if (oldest) CHAR_SKIN_CACHE.delete(oldest);
        }
        CHAR_SKIN_CACHE.set(url, entry);
        CHAR_SKIN_PENDING.delete(url);
        resolve(entry);
      },
      undefined,
      () => {
        CHAR_SKIN_PENDING.delete(url);
        resolve(null);
      }
    );
  });
  CHAR_SKIN_PENDING.set(url, prom);
  return prom;
}

// Module-level pre-allocated colors & shared rescue-beacon geometries (zero per-frame allocations)
const COLOR_WHITE = new THREE.Color('#ffffff');
const COLOR_BLACK = new THREE.Color('#000000');
const COLOR_PROTECTED = new THREE.Color('#38bdf8');
const COLOR_DODGE = new THREE.Color('#60a5fa');
const COLOR_DOWNED_RED = new THREE.Color('#ff2d55');
const COLOR_DOWNED_GOLD = new THREE.Color('#fbbf24');
const COLOR_ASSET_EFFECT = new THREE.Color('#34d399');
const COLOR_STEALTH_TINT = new THREE.Color('#14b8a6');
const SHARED_SHADOW_DISC_GEO = new THREE.CircleGeometry(0.58, 12);
const SHARED_STEALTH_RING_GEO = new THREE.RingGeometry(0.56, 0.72, 28);
const SHARED_SWIM_RIPPLE_GEO = new THREE.RingGeometry(0.42, 0.56, 24);
const SHARED_DOWNED_RING_GEO = new THREE.RingGeometry(0.84, 1.06, 24);
const SHARED_DOWNED_PULSE_GEO = new THREE.RingGeometry(0.88, 1.0, 24);
const SHARED_DOWNED_PILLAR_GEO = new THREE.CylinderGeometry(0.18, 0.42, 2.2, 10, 1, true);
const SHARED_EFFECT_GROUND_RING_GEO = new THREE.RingGeometry(0.62, 0.84, 24);
const SHARED_EFFECT_HALO_RING_GEO = new THREE.RingGeometry(0.56, 0.68, 24);
const SHARED_EFFECT_PILLAR_GEO = new THREE.CylinderGeometry(0.52, 0.66, 1.85, 12, 1, true);
const SHARED_EFFECT_ORB_GEO = new THREE.OctahedronGeometry(0.085, 0);
const SHARED_WEAPON_VFX_ORB_GEO = new THREE.OctahedronGeometry(0.048, 0);
const SHARED_WEAPON_VFX_RING_GEO = new THREE.RingGeometry(0.11, 0.165, 18);
const SHARED_NOCKED_ARROW_SHAFT_GEO = new THREE.CylinderGeometry(0.011, 0.011, 0.72, 6);
const SHARED_NOCKED_ARROW_TIP_GEO = new THREE.ConeGeometry(0.028, 0.12, 6);
const SHARED_NOCKED_ARROW_FLETCH_GEO = new THREE.BoxGeometry(0.055, 0.008, 0.11);
const PLAYER_EFFECT_ORB_SLOTS = [0, 1, 2, 3, 4, 5];
const WEAPON_VFX_ORB_COUNT = 6;

interface PooledWeaponVfxRig {
  group: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  orbs: THREE.Mesh[];
  orbMats: THREE.MeshBasicMaterial[];
  ownedMats: THREE.Material[];
}

function createPooledWeaponVfxRig(name: string): PooledWeaponVfxRig {
  const group = new THREE.Group();
  group.name = name;
  group.visible = false;

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#facc15',
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(SHARED_WEAPON_VFX_RING_GEO, ringMat);
  ring.rotation.set(-Math.PI / 2, 0, 0);
  ring.position.set(0, 0.45, 0);
  ring.renderOrder = 6;
  group.add(ring);

  const orbs: THREE.Mesh[] = [];
  const orbMats: THREE.MeshBasicMaterial[] = [];
  const ownedMats: THREE.Material[] = [ringMat];

  for (let i = 0; i < WEAPON_VFX_ORB_COUNT; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const orb = new THREE.Mesh(SHARED_WEAPON_VFX_ORB_GEO, mat);
    orb.renderOrder = 7;
    group.add(orb);
    orbs.push(orb);
    orbMats.push(mat);
    ownedMats.push(mat);
  }

  return { group, ring, ringMat, orbs, orbMats, ownedMats };
}

function animateHeldWeaponVfx(
  rig: PooledWeaponVfxRig,
  vfx: AssetAmbientVfxConfig | null | undefined,
  visible: boolean,
  elapsedTime: number,
  bladeSpanY: number
): void {
  const preset = vfx?.preset ?? 'NONE';
  if (!visible || preset === 'NONE') {
    rig.group.visible = false;
    return;
  }
  rig.group.visible = true;

  const intensity = Math.max(0.25, Math.min(2.5, Number(vfx?.intensity) || 1));
  const speed = Math.max(0.25, Math.min(3.0, Number(vfx?.speed) || 1));
  const baseRadius = Math.max(0.11, Math.min(0.32, (Number(vfx?.radius) || 0.9) * 0.19));
  const vt = elapsedTime * speed;
  const alpha = Math.min(1, 0.78 * intensity);
  const startY = 0.16;

  if (preset === 'FIRE_EMBERS') {
    rig.ring.visible = false;
    for (let i = 0; i < rig.orbs.length; i++) {
      const orb = rig.orbs[i];
      const oMat = rig.orbMats[i];
      const phase = (vt * 1.15 + i * 0.167) % 1;
      const ang = i * 1.18 + Math.sin(vt * 3.1 + i) * 0.65;
      const r = baseRadius * (0.45 + phase * 0.55);
      orb.position.set(Math.cos(ang) * r, startY + phase * bladeSpanY, Math.sin(ang) * r);
      const os = (1 - phase * 0.5) * 0.88 * Math.min(1.35, intensity);
      orb.scale.set(os, os * 1.45, os);
      orb.rotation.set(vt * 2.2, vt * 3.0, 0);
      oMat.opacity = (1 - phase) * alpha * 0.95;
    }
  } else if (preset === 'ARCANE_ORBS') {
    rig.ring.visible = true;
    rig.ring.position.set(0, startY + bladeSpanY * 0.45, 0);
    rig.ring.rotation.set(-Math.PI / 2 + 0.45, vt * 1.6, vt * 2.4);
    const rs = 0.85 + Math.sin(vt * 2.8) * 0.12;
    rig.ring.scale.set(rs, rs, 1);
    rig.ringMat.opacity = alpha * 0.52;
    for (let i = 0; i < rig.orbs.length; i++) {
      const orb = rig.orbs[i];
      const oMat = rig.orbMats[i];
      const ang = vt * 2.6 + i * ((Math.PI * 2) / WEAPON_VFX_ORB_COUNT);
      const yNorm = 0.12 + ((i + 0.5) / WEAPON_VFX_ORB_COUNT) * 0.85;
      const r = baseRadius * 0.95;
      orb.position.set(
        Math.cos(ang) * r,
        startY + yNorm * bladeSpanY + Math.sin(vt * 3.2 + i) * 0.06,
        Math.sin(ang) * r
      );
      const os = 0.86 * Math.min(1.35, intensity);
      orb.scale.set(os, os, os);
      orb.rotation.set(vt * 2.4, vt * 3.4, 0);
      oMat.opacity = alpha * 0.9;
    }
  } else if (preset === 'WIND_SWIRL') {
    rig.ring.visible = true;
    rig.ring.position.set(0, startY + bladeSpanY * (0.35 + 0.25 * Math.sin(vt * 3.5)), 0);
    rig.ring.rotation.set(-Math.PI / 2 + 0.3, 0.18, vt * 5.2);
    rig.ring.scale.set(0.95, 0.95, 1);
    rig.ringMat.opacity = alpha * 0.55;
    for (let i = 0; i < rig.orbs.length; i++) {
      const orb = rig.orbs[i];
      const oMat = rig.orbMats[i];
      const phase = (vt * 0.95 + i / WEAPON_VFX_ORB_COUNT) % 1;
      const ang = vt * 5.0 + i * ((Math.PI * 2) / WEAPON_VFX_ORB_COUNT);
      const r = baseRadius * (0.75 + Math.sin(vt * 2.4 + i) * 0.2);
      orb.position.set(Math.cos(ang) * r, startY + phase * bladeSpanY, Math.sin(ang) * r);
      const os = 0.78 * Math.min(1.3, intensity);
      orb.scale.set(os * 0.65, os * 0.65, os * 1.7);
      orb.rotation.set(0, -ang, 0);
      oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.88;
    }
  } else if (preset === 'HEAL_MOTES') {
    rig.ring.visible = true;
    const rise = (vt * 0.7) % 1;
    rig.ring.position.set(0, startY + rise * bladeSpanY, 0);
    rig.ring.rotation.set(-Math.PI / 2, 0, vt * 1.8);
    const rs = 0.9 - rise * 0.25;
    rig.ring.scale.set(rs, rs, 1);
    rig.ringMat.opacity = Math.sin(rise * Math.PI) * alpha * 0.58;
    for (let i = 0; i < rig.orbs.length; i++) {
      const orb = rig.orbs[i];
      const oMat = rig.orbMats[i];
      const phase = (vt * 0.62 + i / WEAPON_VFX_ORB_COUNT) % 1;
      const ang = vt * 1.5 + i * ((Math.PI * 2) / WEAPON_VFX_ORB_COUNT);
      const r = baseRadius * (0.8 - phase * 0.25);
      orb.position.set(Math.cos(ang) * r, startY + phase * bladeSpanY, Math.sin(ang) * r);
      const os = (0.7 + Math.sin(phase * Math.PI) * 0.45) * Math.min(1.3, intensity);
      orb.scale.set(os, os, os);
      orb.rotation.set(vt * 2, vt * 2.6, 0);
      oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.9;
    }
  } else if (preset === 'TOXIC_SPORES') {
    rig.ring.visible = false;
    for (let i = 0; i < rig.orbs.length; i++) {
      const orb = rig.orbs[i];
      const oMat = rig.orbMats[i];
      const phase = (vt * 0.68 + i / WEAPON_VFX_ORB_COUNT) % 1;
      const ang = vt * 0.85 + i * 1.1;
      const r = baseRadius * (0.55 + (i % 3) * 0.22);
      orb.position.set(Math.cos(ang) * r, startY + phase * bladeSpanY, Math.sin(ang) * r);
      const os = Math.sin(phase * Math.PI) * 0.9 * Math.min(1.3, intensity);
      orb.scale.set(os, os, os);
      oMat.opacity = Math.sin(phase * Math.PI) * alpha * 0.82;
    }
  } else {
    // GOLDEN_SPARKLE
    rig.ring.visible = true;
    rig.ring.position.set(0, startY + bladeSpanY * 0.3, 0);
    rig.ring.rotation.set(-Math.PI / 2, 0, vt * 1.5);
    const rs = 0.82 + Math.sin(vt * 3.5) * 0.1;
    rig.ring.scale.set(rs, rs, 1);
    rig.ringMat.opacity = alpha * 0.36;
    for (let i = 0; i < rig.orbs.length; i++) {
      const orb = rig.orbs[i];
      const oMat = rig.orbMats[i];
      const phase = (vt * 0.82 + i / WEAPON_VFX_ORB_COUNT) % 1;
      const ang = vt * 1.5 + i * ((Math.PI * 2) / WEAPON_VFX_ORB_COUNT);
      const r = baseRadius * (0.65 + Math.sin(i * 1.9) * 0.25);
      const twinkle = 0.5 + 0.5 * Math.sin(vt * 9.0 + i * 2.1);
      orb.position.set(Math.cos(ang) * r, startY + phase * bladeSpanY, Math.sin(ang) * r);
      const os = (0.58 + twinkle * 0.6) * Math.min(1.3, intensity);
      orb.scale.set(os, os, os);
      orb.rotation.set(vt * 3, vt * 4, 0);
      oMat.opacity = Math.sin(phase * Math.PI) * (0.55 + twinkle * 0.45) * alpha;
    }
  }
}

export type ProceduralAnimState = 'IDLE' | 'RUN' | 'ATTACK' | 'DODGE' | 'DEAD';

/**
 * Mutable per-frame animation input ref passed from Player / RemotePlayers
 * into WardenModel — zero React re-renders and zero heap allocations in useFrame.
 */
export interface WardenAnimInput {
  state: ProceduralAnimState;
  /** Movement speed normalized 0..1+ (scales Run cycle frequency proportionally) */
  speedRatio: number;
  /** 0..1 progress across active melee swing */
  attackProgress: number;
  comboStep: number;
  usingBow: boolean;
  /** True when actively firing/using the Secondary (RMB) weapon slot */
  usingSecondary?: boolean;
  /** 0..1 smooth bow-draw tension while aiming/holding bow */
  bowDrawProgress?: number;
  /** 0..1 post-release bow recoil progress */
  bowReleaseProgress?: number;
  /** 0..1 progress across active Dodge Roll (0 -> 2π) */
  dodgeProgress: number;
  hurtFlash: boolean;
  isStealthed: boolean;
  isSprinting?: boolean;
  isSwimming?: boolean;
  isDrowning?: boolean;
  isSpawnProtected?: boolean;
  isDowned?: boolean;
  torchActive?: boolean;
  /** 0..1 torch brightness/size (smoothly fades 1 -> 0 over final 2 seconds) */
  torchStrength?: number;
  /** Active dynamic map asset interaction effect on player */
  assetEffectPreset?: PlayerEffectPreset;
  assetEffectColor?: string;
  assetEffectProgress?: number;
  assetEffectIntensity?: number;
  assetEffectBodyAnim?: PlayerEffectBodyAnim;
}

export interface WardenModelProps {
  cloakColor: string;
  meleeColor: string;
  meleeType: WeaponType;
  meleeRarity: Rarity;
  meleeUnarmed?: boolean;
  meleeModelUrl?: string | null;
  meleeScale?: number;
  meleeAmbientVfx?: AssetAmbientVfxConfig | null;
  bowColor: string;
  bowType?: WeaponType;
  bowRarity?: Rarity;
  bowUnarmed?: boolean;
  bowModelUrl?: string | null;
  bowScale?: number;
  bowAmbientVfx?: AssetAmbientVfxConfig | null;
  castShadows?: boolean;
  animInputRef: React.MutableRefObject<WardenAnimInput>;
  /** Optional dynamic character skin .glb URL */
  characterSkinUrl?: string | null;
  /** Optional multi-layer Character Skin VFX config */
  skinVfx?: CharacterSkinVfxConfig | null;
  /** Optional active character skill clip to play via AnimationMixer */
  activeSkillClip?: { clip: string; startedAt: number; durationMs: number } | null;
}

function cloneSceneWithMaterials(
  source: THREE.Object3D,
  castShadows = true
): {
  clone: THREE.Object3D;
  materials: THREE.Material[];
} {
  const clone = source.clone(true);
  const materials: THREE.Material[] = [];
  clone.traverse((child) => {
    if (/^(dmg_zone|damage_zone|hitbox)/i.test(child.name)) {
      child.visible = false;
    }
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = castShadows;
      mesh.receiveShadow = castShadows;
      const cloneOne = (m: THREE.Material) => {
        const copy = m.clone();
        materials.push(copy);
        if (copy instanceof THREE.MeshStandardMaterial) {
          // Respect Blender's exported smooth & auto-smooth split normals!
          copy.flatShading = false;
          copy.needsUpdate = true;
        }
        return copy;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneOne);
      } else if (mesh.material) {
        mesh.material = cloneOne(mesh.material);
      }
    }
  });
  return { clone, materials };
}

export function WardenModel({
  cloakColor,
  meleeColor,
  meleeType,
  meleeRarity,
  meleeUnarmed = false,
  meleeModelUrl = null,
  meleeScale = 1.0,
  meleeAmbientVfx = null,
  bowColor,
  bowType = 'BOW',
  bowRarity = 'COMMON',
  bowUnarmed = false,
  bowModelUrl = null,
  bowScale = 1.0,
  bowAmbientVfx = null,
  castShadows = true,
  animInputRef,
  characterSkinUrl = null,
  skinVfx = null,
  activeSkillClip = null,
}: WardenModelProps) {
  const defaultPlayerScene = useResolvedAssetScene('player');
  const [skinEntry, setSkinEntry] = useState<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>(() =>
    characterSkinUrl ? CHAR_SKIN_CACHE.get(characterSkinUrl) ?? null : null
  );

  useEffect(() => {
    if (!characterSkinUrl) {
      setSkinEntry(null);
      return;
    }
    const cached = CHAR_SKIN_CACHE.get(characterSkinUrl);
    if (cached) {
      setSkinEntry(cached);
      return;
    }
    let cancelled = false;
    void loadCachedCharacterSkinGlb(characterSkinUrl).then((entry) => {
      if (!cancelled) setSkinEntry(entry);
    });
    return () => {
      cancelled = true;
    };
  }, [characterSkinUrl]);

  const playerScene = skinEntry?.scene ?? defaultPlayerScene;
  const skinClips = skinEntry?.animations ?? [];
  const bowScene = useResolvedAssetScene('weapon_bow');
  const torchScene = useResolvedAssetScene('torch');

  const skillMixerRef = useRef<THREE.AnimationMixer | null>(null);
  const lastPlayedSkillKeyRef = useRef<string>('');
  const skillFadeOutTriggeredRef = useRef<boolean>(false);

  const runPhaseRef = useRef(0);
  const swimPhaseRef = useRef(0);
  const stealthBlendRef = useRef(0);
  const stealthRingRef = useRef<THREE.Mesh>(null);
  const stealthRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wasDodgingRef = useRef(false);
  const shadowDiscRef = useRef<THREE.Mesh>(null);
  const swimRippleGroupRef = useRef<THREE.Group>(null);
  const swimRipple1Ref = useRef<THREE.Mesh>(null);
  const swimRipple1MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const swimRipple2Ref = useRef<THREE.Mesh>(null);
  const swimRipple2MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const downedBeaconRef = useRef<THREE.Group>(null);
  const downedRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const downedPulseRef = useRef<THREE.Mesh>(null);
  const downedPulseMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const downedPillarMatRef = useRef<THREE.MeshBasicMaterial>(null);

  // Pooled 3D Player Interaction VFX refs (zero per-frame allocations!)
  const effectGroupRef = useRef<THREE.Group>(null);
  const effectGroundRef = useRef<THREE.Mesh>(null);
  const effectGroundMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const effectHaloRef = useRef<THREE.Mesh>(null);
  const effectHaloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const effectPillarRef = useRef<THREE.Mesh>(null);
  const effectPillarMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const effectOrbRefs = useRef<(THREE.Mesh | null)[]>([]);
  const effectOrbMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const lastEffectColorHexRef = useRef('#34d399');

  // Dynamic custom held weapon state (refs so useFrame never allocates or triggers React re-renders)
  const hasCustomMeleeRef = useRef(false);
  const customMeleeStdMatsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const customMeleeMeshesRef = useRef<THREE.Mesh[]>([]);
  const hasCustomBowRef = useRef(false);
  const customBowStdMatsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const customBowMeshesRef = useRef<THREE.Mesh[]>([]);
  const meleeVfxRef = useRef<AssetAmbientVfxConfig | null>(meleeAmbientVfx ?? null);
  const bowVfxRef = useRef<AssetAmbientVfxConfig | null>(bowAmbientVfx ?? null);
  meleeVfxRef.current = meleeAmbientVfx ?? null;
  bowVfxRef.current = bowAmbientVfx ?? null;

  // Clone articulated player.glb + bow + torch, locate exact joint nodes:
  // PlayerRoot -> Body (Head, Arm_L -> Torch, Arm_R -> Weapon/Bow), Leg_L, Leg_R
  const rig = useMemo(() => {
    const p = cloneSceneWithMaterials(playerScene, castShadows);
    const b = cloneSceneWithMaterials(bowScene, castShadows);
    const tc = cloneSceneWithMaterials(torchScene, false);

    // Disable castShadow & receiveShadow on Torch Flame node for crisp glowing low-poly flame
    const torchFlame = tc.clone.getObjectByName('Flame') ?? null;
    if (torchFlame) {
      torchFlame.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          ch.castShadow = false;
          ch.receiveShadow = false;
        }
      });
    }

    const cloakMats: THREE.MeshStandardMaterial[] = [];
    const swordBladeMats: THREE.MeshStandardMaterial[] = [];
    const bowWoodMats: THREE.MeshStandardMaterial[] = [];
    const allStdMats: THREE.MeshStandardMaterial[] = [];

    for (const m of p.materials) {
      if (m instanceof THREE.MeshStandardMaterial) {
        m.transparent = true;
        m.opacity = 1.0;
        allStdMats.push(m);
        if (m.name.startsWith('Mat_Cloak_Crimson')) {
          cloakMats.push(m);
        } else if (m.name.startsWith('Mat_Sword_Silver')) {
          swordBladeMats.push(m);
        }
      }
    }

    for (const m of b.materials) {
      if (m instanceof THREE.MeshStandardMaterial) {
        m.transparent = true;
        m.opacity = 1.0;
        allStdMats.push(m);
        if (m.name.startsWith('Mat_Bow_Wood')) {
          bowWoodMats.push(m);
        }
      }
    }

    const body = p.clone.getObjectByName('Body') ?? null;
    const chest = p.clone.getObjectByName('Chest') ?? null;
    const head = p.clone.getObjectByName('Head') ?? null;
    const armL = p.clone.getObjectByName('Arm_L') ?? null;
    const forearmL = p.clone.getObjectByName('Forearm_L') ?? null;
    const armR = p.clone.getObjectByName('Arm_R') ?? null;
    const forearmR = p.clone.getObjectByName('Forearm_R') ?? null;
    const weapon = p.clone.getObjectByName('Weapon') ?? null;
    const legL = p.clone.getObjectByName('Leg_L') ?? null;
    const shinL = p.clone.getObjectByName('Shin_L') ?? null;
    const legR = p.clone.getObjectByName('Leg_R') ?? null;
    const shinR = p.clone.getObjectByName('Shin_R') ?? null;
    const cloak = p.clone.getObjectByName('Cloak') ?? null;

    // Ensure Leg_L & Leg_R follow Body (pelvis) even on legacy custom player .glb skins
    if (body) {
      p.clone.updateMatrixWorld(true);
      if (legL && legL.parent !== body) body.attach(legL);
      if (legR && legR.parent !== body) body.attach(legR);
    }

    // Attach custom melee weapon holder at Weapon's palm grip position (supports both 14-joint Forearm_R and legacy Arm_R)
    const customMeleeHolder = new THREE.Group();
    customMeleeHolder.name = 'CustomMeleeHolder';
    const weaponRestPos = weapon
      ? weapon.position.clone()
      : forearmR
        ? new THREE.Vector3(-0.02, -0.30, 0.04)
        : new THREE.Vector3(-0.04, -0.46, 0.02);
    const weaponRestRot = weapon ? weapon.rotation.clone() : new THREE.Euler(0, 0, 0);
    customMeleeHolder.position.copy(weaponRestPos);
    customMeleeHolder.rotation.set(0, 0, 0);
    customMeleeHolder.visible = false;

    const customMeleeGripOffset = new THREE.Group();
    customMeleeGripOffset.name = 'CustomMeleeGripOffset';
    customMeleeGripOffset.rotation.set(Math.PI / 2, 0, 0);
    customMeleeHolder.add(customMeleeGripOffset);

    const customMeleeModelRoot = new THREE.Group();
    customMeleeModelRoot.name = 'CustomMeleeModelRoot';
    customMeleeGripOffset.add(customMeleeModelRoot);

    // Secondary right-hand weapon holder (for 1-handed offhands like CROSSBOW when Primary is BOW!)
    const secondaryRightHolder = new THREE.Group();
    secondaryRightHolder.name = 'SecondaryRightHolder';
    secondaryRightHolder.position.copy(weaponRestPos);
    secondaryRightHolder.visible = false;
    const secondaryRightModelRoot = new THREE.Group();
    secondaryRightModelRoot.name = 'SecondaryRightModelRoot';
    secondaryRightHolder.add(secondaryRightModelRoot);

    const meleeVfxRig = createPooledWeaponVfxRig('MeleeAmbientVfxRig');
    customMeleeGripOffset.add(meleeVfxRig.group);

    const meleeParent = (weapon && weapon.parent) || forearmR || armR;
    if (meleeParent) {
      meleeParent.add(customMeleeHolder);
      meleeParent.add(secondaryRightHolder);
    }

    // Attach bow / offhand holder to left hand (prefers explicit 'Offhand' socket on 14-joint rig)
    const offhandSocket = p.clone.getObjectByName('Offhand') ?? null;
    const offhandRestPos = offhandSocket
      ? offhandSocket.position.clone()
      : forearmL
        ? new THREE.Vector3(0.02, -0.30, 0.05)
        : new THREE.Vector3(0.04, -0.46, 0.04);
    const bowHolder = new THREE.Group();
    bowHolder.name = 'BowHolder';
    bowHolder.position.copy(offhandRestPos);
    bowHolder.rotation.set(Math.PI / 2, 0, 0);
    bowHolder.visible = false;
    bowHolder.add(b.clone);

    const customBowModelRoot = new THREE.Group();
    customBowModelRoot.name = 'CustomBowModelRoot';
    customBowModelRoot.visible = false;
    bowHolder.add(customBowModelRoot);

    // Primary-slot Bow holder (when Ranger equips a BOW as primary weapon, mount it in Left Hand!)
    const primaryBowModelRoot = new THREE.Group();
    primaryBowModelRoot.name = 'PrimaryBowModelRoot';
    primaryBowModelRoot.visible = false;
    bowHolder.add(primaryBowModelRoot);

    // Pooled nocked arrow visible during bow draw (zero per-frame allocations!)
    const nockedArrowGroup = new THREE.Group();
    nockedArrowGroup.name = 'NockedArrowGroup';
    nockedArrowGroup.visible = false;
    const arrowShaftMat = new THREE.MeshStandardMaterial({ color: '#d6b48c', roughness: 0.7 });
    const arrowShaft = new THREE.Mesh(SHARED_NOCKED_ARROW_SHAFT_GEO, arrowShaftMat);
    arrowShaft.rotation.x = Math.PI / 2;
    arrowShaft.position.set(0, 0, 0.08);
    nockedArrowGroup.add(arrowShaft);
    const arrowTipMat = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#a855f7',
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.5,
    });
    const arrowTip = new THREE.Mesh(SHARED_NOCKED_ARROW_TIP_GEO, arrowTipMat);
    arrowTip.rotation.x = Math.PI / 2;
    arrowTip.position.set(0, 0, 0.48);
    nockedArrowGroup.add(arrowTip);
    const arrowFletchMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
    const arrowFletch = new THREE.Mesh(SHARED_NOCKED_ARROW_FLETCH_GEO, arrowFletchMat);
    arrowFletch.position.set(0, 0, -0.22);
    nockedArrowGroup.add(arrowFletch);
    bowHolder.add(nockedArrowGroup);

    const bowVfxRig = createPooledWeaponVfxRig('BowAmbientVfxRig');
    bowHolder.add(bowVfxRig.group);

    const bowParent = forearmL || armL || armR;
    if (bowParent) {
      bowParent.add(bowHolder);
    }

    // Attach Torch directly onto left hand (Forearm_L on 14-joint rig, Arm_L on legacy rig)
    const torchHolder = new THREE.Group();
    torchHolder.name = 'TorchHolder';
    if (forearmL) {
      torchHolder.position.set(0.02, -0.28, 0.09);
    } else {
      torchHolder.position.set(0.05, -0.44, 0.14);
    }
    torchHolder.rotation.set(0.45, 0, -0.1);
    torchHolder.visible = false;
    torchHolder.add(tc.clone);
    if (forearmL) {
      forearmL.add(torchHolder);
    } else if (armL) {
      armL.add(torchHolder);
    } else if (body) {
      torchHolder.position.set(0.46, 0.42, 0.25);
      body.add(torchHolder);
    }

    const bodyBaseY = body ? body.position.y : 0.56;
    const allMeshes: THREE.Mesh[] = [];
    p.clone.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) allMeshes.push(ch as THREE.Mesh);
    });
    b.clone.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) allMeshes.push(ch as THREE.Mesh);
    });

    return {
      scene: p.clone,
      body,
      chest,
      head,
      armL,
      forearmL,
      armR,
      forearmR,
      weapon,
      weaponRestPos,
      weaponRestRot,
      offhandRestPos,
      customMeleeHolder,
      customMeleeGripOffset,
      customMeleeModelRoot,
      secondaryRightHolder,
      secondaryRightModelRoot,
      primaryBowModelRoot,
      meleeVfxRig,
      legL,
      shinL,
      legR,
      shinR,
      cloak,
      bowHolder,
      defaultBowMesh: b.clone,
      customBowModelRoot,
      nockedArrowGroup,
      arrowTipMat,
      bowVfxRig,
      torchHolder,
      torchFlame,
      bodyBaseY,
      cloakMats,
      swordBladeMats,
      bowWoodMats,
      allStdMats,
      allMeshes,
      ownedMats: [
        ...p.materials,
        ...b.materials,
        ...tc.materials,
        arrowShaftMat,
        arrowTipMat,
        arrowFletchMat,
        ...meleeVfxRig.ownedMats,
        ...bowVfxRig.ownedMats,
      ],
    };
  }, [playerScene, bowScene, torchScene, castShadows]);

  // Apply chosen Co-op / Solo cloak color
  useEffect(() => {
    for (const m of rig.cloakMats) {
      m.color.set(cloakColor);
    }
  }, [cloakColor, rig.cloakMats]);

  // Apply equipped melee weapon color, glow & Greatsword size directly onto fallback GLB's "Weapon" node
  useEffect(() => {
    const isLegendary = meleeRarity === 'LEGENDARY';
    for (const m of rig.swordBladeMats) {
      m.color.set(meleeColor);
      m.emissive.set(isLegendary ? '#f59e0b' : meleeColor);
      m.emissiveIntensity = isLegendary ? 1.45 : 0.16;
    }
    if (rig.weapon) {
      if (meleeType === 'GREATSWORD') {
        rig.weapon.scale.set(1.38, 1.32, 1.45);
      } else {
        rig.weapon.scale.set(1.0, 1.0, 1.0);
      }
    }
  }, [meleeColor, meleeType, meleeRarity, rig.swordBladeMats, rig.weapon]);

  // Load & mount data-driven 3D primary weapon GLB
  // (When primary weapon is BOW, mounts into Left Hand's primaryBowModelRoot for authentic archer grip!)
  useEffect(() => {
    const isPrimaryBow = meleeType === 'BOW';
    const root = isPrimaryBow ? rig.primaryBowModelRoot : rig.customMeleeModelRoot;
    const otherRoot = isPrimaryBow ? rig.customMeleeModelRoot : rig.primaryBowModelRoot;
    let alive = true;
    let ownedMats: THREE.Material[] = [];

    const clearCurrent = () => {
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }
      while (otherRoot.children.length > 0) {
        otherRoot.remove(otherRoot.children[0]);
      }
      disposeClonedWeaponMaterials(ownedMats);
      ownedMats = [];
      hasCustomMeleeRef.current = false;
      customMeleeStdMatsRef.current = [];
      customMeleeMeshesRef.current = [];
    };

    clearCurrent();

    const trimmedUrl = meleeModelUrl?.trim() || '';
    if (!trimmedUrl) {
      return () => {
        alive = false;
        clearCurrent();
      };
    }

    const safeScale = Math.max(0.35, Math.min(2.5, Number(meleeScale) || 1.0));
    loadCachedWeaponGlb(trimmedUrl)
      .then((srcScene) => {
        if (!alive) return;
        const cloned = cloneWeaponSceneWithMaterials(srcScene, {
          castShadows,
          transparent: true,
        });
        cloned.clone.scale.setScalar(safeScale);
        // Normalize weapon_windrunner_bow.glb axis (limbs along Z_gltf -> upright Y_gltf matching weapon_bow.glb)
        if (isPrimaryBow && trimmedUrl.includes('windrunner_bow')) {
          cloned.clone.rotation.set(-Math.PI / 2, 0, 0);
        }
        ownedMats = cloned.materials;
        customMeleeStdMatsRef.current = cloned.stdMaterials;
        customMeleeMeshesRef.current = cloned.meshes;
        root.add(cloned.clone);
        hasCustomMeleeRef.current = true;
      })
      .catch(() => {
        if (!alive) return;
        hasCustomMeleeRef.current = false;
      });

    return () => {
      alive = false;
      clearCurrent();
    };
  }, [meleeModelUrl, meleeScale, meleeType, castShadows, rig.customMeleeModelRoot, rig.primaryBowModelRoot]);

  // Load & mount data-driven 3D secondary weapon GLB (Crossbow mounts in Right Hand; Bow/Shield/Orb/Grimoire/Dagger/Throwing in Left Hand)
  useEffect(() => {
    const mountSecondaryInRightHand = bowType === 'CROSSBOW' || (meleeType === 'BOW' && bowType === 'DAGGER');
    const root = mountSecondaryInRightHand ? rig.secondaryRightModelRoot : rig.customBowModelRoot;
    const otherRoot = mountSecondaryInRightHand ? rig.customBowModelRoot : rig.secondaryRightModelRoot;
    let alive = true;
    let ownedMats: THREE.Material[] = [];

    const clearCurrent = () => {
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }
      while (otherRoot.children.length > 0) {
        otherRoot.remove(otherRoot.children[0]);
      }
      disposeClonedWeaponMaterials(ownedMats);
      ownedMats = [];
      hasCustomBowRef.current = false;
      customBowStdMatsRef.current = [];
      customBowMeshesRef.current = [];
      root.visible = false;
      otherRoot.visible = false;
      rig.defaultBowMesh.visible = true;
    };

    clearCurrent();

    const trimmedUrl = bowModelUrl?.trim() || '';
    if (!trimmedUrl || trimmedUrl === BOW_GLB_PATH) {
      return () => {
        alive = false;
        clearCurrent();
      };
    }

    const safeScale = Math.max(0.35, Math.min(2.5, Number(bowScale) || 1.0));
    loadCachedWeaponGlb(trimmedUrl)
      .then((srcScene) => {
        if (!alive) return;
        const cloned = cloneWeaponSceneWithMaterials(srcScene, {
          castShadows,
          transparent: true,
        });
        cloned.clone.scale.setScalar(safeScale);
        if (bowType === 'BOW' && trimmedUrl.includes('windrunner_bow')) {
          cloned.clone.rotation.set(-Math.PI / 2, 0, 0);
        }
        ownedMats = cloned.materials;
        customBowStdMatsRef.current = cloned.stdMaterials;
        customBowMeshesRef.current = cloned.meshes;
        root.add(cloned.clone);
        root.visible = true;
        rig.defaultBowMesh.visible = false;
        hasCustomBowRef.current = true;
      })
      .catch(() => {
        if (!alive) return;
        hasCustomBowRef.current = false;
        root.visible = false;
        rig.defaultBowMesh.visible = true;
      });

    return () => {
      alive = false;
      clearCurrent();
    };
  }, [bowModelUrl, bowScale, bowType, meleeType, castShadows, rig.customBowModelRoot, rig.secondaryRightModelRoot, rig.defaultBowMesh]);

  // Sync innate weapon ambient VFX colors whenever equipped weapon VFX config changes
  useEffect(() => {
    const c = meleeAmbientVfx?.color || meleeColor || '#facc15';
    rig.meleeVfxRig.ringMat.color.set(c);
    for (let i = 0; i < rig.meleeVfxRig.orbMats.length; i++) {
      rig.meleeVfxRig.orbMats[i].color.set(c);
    }
  }, [meleeAmbientVfx?.color, meleeColor, rig.meleeVfxRig]);

  useEffect(() => {
    const c = bowAmbientVfx?.color || bowColor || '#a855f7';
    rig.bowVfxRig.ringMat.color.set(c);
    for (let i = 0; i < rig.bowVfxRig.orbMats.length; i++) {
      rig.bowVfxRig.orbMats[i].color.set(c);
    }
  }, [bowAmbientVfx?.color, bowColor, rig.bowVfxRig]);

  // Apply equipped bow tint & Epic glow
  useEffect(() => {
    const isEpic = bowRarity === 'EPIC';
    for (const m of rig.bowWoodMats) {
      m.color.set(bowColor);
      m.emissive.set(isEpic ? '#a855f7' : '#000000');
      m.emissiveIntensity = isEpic ? 0.85 : 0;
    }
    rig.arrowTipMat.emissive.set(isEpic ? '#c084fc' : bowColor || '#38bdf8');
  }, [bowColor, bowRarity, rig.bowWoodMats, rig.arrowTipMat]);

  // Cleanup owned materials on unmount
  useEffect(() => {
    return () => {
      for (const m of rig.ownedMats) m.dispose();
    };
  }, [rig.ownedMats]);

  // Mount AnimationMixer for embedded character skin skill clips
  useEffect(() => {
    if (!rig.scene || skinClips.length === 0) {
      skillMixerRef.current = null;
      return;
    }
    const mixer = new THREE.AnimationMixer(rig.scene);
    skillMixerRef.current = mixer;
    lastPlayedSkillKeyRef.current = '';
    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(rig.scene);
      skillMixerRef.current = null;
    };
  }, [rig.scene, skinClips]);

  // Procedural Articulated Joint Animation Loop (zero useState, zero new THREE.Vector3)
  useFrame((state, rawDelta) => {
    if (useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const input = animInputRef.current;

    const {
      body,
      chest,
      head,
      armL,
      forearmL,
      armR,
      forearmR,
      weapon,
      weaponRestPos,
      weaponRestRot,
      offhandRestPos,
      customMeleeHolder,
      customMeleeGripOffset,
      secondaryRightHolder,
      secondaryRightModelRoot,
      primaryBowModelRoot,
      legL,
      shinL,
      legR,
      shinR,
      cloak,
      bowHolder,
      bodyBaseY,
    } = rig;

    const isSwimming = Boolean(input.isSwimming) && input.state !== 'DEAD';
    const isDrowning = isSwimming && Boolean(input.isDrowning);
    const usingSecondary = Boolean(input.usingSecondary);
    const isSkillPlayingNow =
      Boolean(skillMixerRef.current) &&
      Boolean(activeSkillClip) &&
      Date.now() < (activeSkillClip?.startedAt ?? 0) + (activeSkillClip?.durationMs ?? 0);

    // Toggle primary weapon vs secondary/offhand visibility cleanly without hand overlap (hidden while swimming!)
    const primaryIsBow = !meleeUnarmed && meleeType === 'BOW';
    const secondaryInRightHand = !bowUnarmed && (bowType === 'CROSSBOW' || (primaryIsBow && bowType === 'DAGGER'));
    const showSecondaryRightHand =
      secondaryInRightHand &&
      !isSwimming &&
      !isSkillPlayingNow &&
      (usingSecondary || (!primaryIsBow && input.usingBow));

    const showPrimaryRightHand = !meleeUnarmed && !primaryIsBow && !showSecondaryRightHand && !isSwimming;
    const useCustomMelee = hasCustomMeleeRef.current;
    // Never show legacy embedded sword mesh when equipped primary weapon is not a sword/greatsword
    const allowFallbackEmbeddedWeapon = meleeType === 'SWORD' || meleeType === 'GREATSWORD';
    if (weapon) weapon.visible = showPrimaryRightHand && !useCustomMelee && allowFallbackEmbeddedWeapon;
    customMeleeHolder.visible = showPrimaryRightHand;
    rig.customMeleeModelRoot.visible = showPrimaryRightHand && useCustomMelee;

    secondaryRightHolder.visible = showSecondaryRightHand && hasCustomBowRef.current;
    secondaryRightModelRoot.visible = showSecondaryRightHand && hasCustomBowRef.current;

    // Offhand / Left-Hand holder displays Primary BOW (Ranger) OR Left-Hand Secondary (Shield/Orb/Grimoire/Dagger/Throwing/Bow)
    const showPrimaryBowInLeftHand = primaryIsBow && !showSecondaryRightHand && !isSwimming;
    const isPersistentLeftOffhand =
      !bowUnarmed &&
      !primaryIsBow &&
      !secondaryInRightHand &&
      (bowType === 'SHIELD' ||
        bowType === 'ORB' ||
        bowType === 'GRIMOIRE' ||
        bowType === 'DAGGER' ||
        bowType === 'THROWING');
    const showSecondaryInLeftHand =
      !bowUnarmed &&
      !secondaryInRightHand &&
      !showPrimaryBowInLeftHand &&
      !isSwimming &&
      (isPersistentLeftOffhand || usingSecondary || input.usingBow);

    bowHolder.visible = showPrimaryBowInLeftHand || showSecondaryInLeftHand;
    primaryBowModelRoot.visible = showPrimaryBowInLeftHand && useCustomMelee;
    rig.customBowModelRoot.visible = !showPrimaryBowInLeftHand && showSecondaryInLeftHand && hasCustomBowRef.current;
    rig.defaultBowMesh.visible =
      (showPrimaryBowInLeftHand && !useCustomMelee) ||
      (!showPrimaryBowInLeftHand && showSecondaryInLeftHand && !hasCustomBowRef.current && bowType === 'BOW');

    // Apply per-WeaponType ergonomic grip orientation in Right Hand (Zero allocations!)
    if (meleeType === 'STAFF') {
      // Wizard Staff held upright ~14 deg forward so crystal floats cleanly above shoulder
      customMeleeGripOffset.position.set(0.01, -0.05, 0.04);
      customMeleeGripOffset.rotation.set(0.24, 0, -0.06);
    } else if (meleeType === 'DAGGER') {
      customMeleeGripOffset.position.set(0, -0.01, 0.02);
      customMeleeGripOffset.rotation.set(Math.PI / 2 - 0.12, 0, 0.08);
    } else if (meleeType === 'GREATSWORD') {
      customMeleeGripOffset.position.set(0, 0.02, 0.02);
      customMeleeGripOffset.rotation.set(Math.PI / 2 - 0.14, 0, -0.06);
    } else if (meleeType === 'SPEAR') {
      customMeleeGripOffset.position.set(0, -0.04, 0.03);
      customMeleeGripOffset.rotation.set(Math.PI / 2 - 0.25, 0, 0);
    } else {
      customMeleeGripOffset.position.set(0, 0, 0.01);
      customMeleeGripOffset.rotation.set(Math.PI / 2 - 0.06, 0, 0);
    }

    // Apply Secondary Right-Hand ergonomic grip (Crossbow barrel aligned straight forward along -Y_arm when aiming!)
    if (showSecondaryRightHand) {
      if (bowType === 'CROSSBOW') {
        secondaryRightHolder.position.set(weaponRestPos.x, weaponRestPos.y + 0.02, weaponRestPos.z + 0.04);
        secondaryRightHolder.rotation.set(Math.PI - 0.08, 0, 0);
      } else {
        secondaryRightHolder.position.copy(weaponRestPos);
        secondaryRightHolder.rotation.set(Math.PI / 2 - 0.12, 0, 0.08);
      }
    }

    // Apply per-Offhand ergonomic mount in Left Hand
    const activeLeftType = showPrimaryBowInLeftHand ? 'BOW' : bowType;
    if (activeLeftType === 'SHIELD') {
      bowHolder.position.set(offhandRestPos.x + 0.1, offhandRestPos.y + 0.07, offhandRestPos.z + 0.04);
      bowHolder.rotation.set(0.26, Math.PI * 0.45, 0.12);
    } else if (activeLeftType === 'ORB') {
      bowHolder.position.set(
        offhandRestPos.x + 0.05,
        offhandRestPos.y + 0.08 + Math.sin(t * 2.8) * 0.04,
        offhandRestPos.z + 0.14
      );
      bowHolder.rotation.set(t * 0.7, t * 1.4, 0.25);
    } else if (activeLeftType === 'GRIMOIRE') {
      bowHolder.position.set(
        offhandRestPos.x + 0.07,
        offhandRestPos.y + 0.07 + Math.sin(t * 2.3) * 0.035,
        offhandRestPos.z + 0.15
      );
      bowHolder.rotation.set(0.68, -0.35 + Math.sin(t * 1.3) * 0.08, 0.12);
    } else if (activeLeftType === 'DAGGER') {
      // Sleek reverse-grip offhand assassin dagger
      bowHolder.position.set(offhandRestPos.x + 0.01, offhandRestPos.y - 0.02, offhandRestPos.z + 0.01);
      bowHolder.rotation.set(-Math.PI / 2 + 0.18, 0, -0.14);
    } else if (activeLeftType === 'THROWING') {
      bowHolder.position.set(offhandRestPos.x, offhandRestPos.y - 0.01, offhandRestPos.z + 0.03);
      bowHolder.rotation.set(Math.PI / 2 - 0.1, 0, 0);
    } else {
      // BOW upright in left palm
      bowHolder.position.copy(offhandRestPos);
      bowHolder.rotation.set(Math.PI / 2, 0, 0);
    }

    if (shadowDiscRef.current) {
      shadowDiscRef.current.visible = !isSwimming;
    }

    // Animate innate blade/bow ambient VFX (zero allocations; hidden while stealthed, swimming, or dead!)
    const canShowWeaponVfx = input.state !== 'DEAD' && !isSwimming && !Boolean(input.isStealthed);
    animateHeldWeaponVfx(
      rig.meleeVfxRig,
      meleeVfxRef.current,
      showPrimaryRightHand && canShowWeaponVfx,
      t,
      meleeType === 'GREATSWORD' ? 1.2 : meleeType === 'STAFF' ? 1.35 : 0.95
    );
    animateHeldWeaponVfx(
      rig.bowVfxRig,
      bowVfxRef.current,
      bowHolder.visible && canShowWeaponVfx,
      t,
      0.85
    );

    // If a dynamic character skill clip is actively playing and exists in the skin GLB, drive it smoothly via AnimationMixer
    const mixer = skillMixerRef.current;
    const nowWall = Date.now();
    if (mixer && activeSkillClip && nowWall < activeSkillClip.startedAt + activeSkillClip.durationMs) {
      const playKey = `${activeSkillClip.clip}_${activeSkillClip.startedAt}`;
      if (lastPlayedSkillKeyRef.current !== playKey) {
        const clipObj =
          skinClips.find((c) => c.name === activeSkillClip.clip) ||
          skinClips.find((c) => c.name.toLowerCase() === activeSkillClip.clip.toLowerCase());
        if (clipObj) {
          mixer.stopAllAction();
          const act = mixer.clipAction(clipObj);
          act.reset();
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
          const targetSec = Math.max(0.28, activeSkillClip.durationMs / 1000);
          act.timeScale = clipObj.duration > 0.05 ? Math.max(0.65, Math.min(2.2, clipObj.duration / targetSec)) : 1.0;
          act.fadeIn(0.06);
          act.play();
          lastPlayedSkillKeyRef.current = playKey;
          skillFadeOutTriggeredRef.current = false;
        }
      }
      if (lastPlayedSkillKeyRef.current === playKey) {
        const remainingMs = activeSkillClip.startedAt + activeSkillClip.durationMs - nowWall;
        if (remainingMs < 130 && !skillFadeOutTriggeredRef.current) {
          const clipObj =
            skinClips.find((c) => c.name === activeSkillClip.clip) ||
            skinClips.find((c) => c.name.toLowerCase() === activeSkillClip.clip.toLowerCase());
          if (clipObj) {
            mixer.clipAction(clipObj).fadeOut(0.12);
            skillFadeOutTriggeredRef.current = true;
          }
        }
        mixer.update(dt);
        // Sync custom equipped 3D weapon holder with Blender's live animated Weapon node during Skill_1..4!
        if (weapon) {
          customMeleeHolder.position.copy(weapon.position);
          customMeleeHolder.rotation.copy(weapon.rotation);
        }
        // Show nocked arrow pulling back during Ranger Bow skills
        const skillProg = Math.max(0, Math.min(1, (nowWall - activeSkillClip.startedAt) / Math.max(1, activeSkillClip.durationMs)));
        if (primaryIsBow && bowHolder.visible && skillProg < 0.65) {
          rig.nockedArrowGroup.visible = true;
          const drawE = Math.min(1, skillProg / 0.42);
          rig.nockedArrowGroup.position.set(0, 0.02, THREE.MathUtils.lerp(0.06, -0.28, drawE));
        } else {
          rig.nockedArrowGroup.visible = false;
        }
        return;
      }
    } else if (mixer && lastPlayedSkillKeyRef.current !== '') {
      mixer.stopAllAction();
      lastPlayedSkillKeyRef.current = '';
      skillFadeOutTriggeredRef.current = false;
    }

    // Smoothly reset customMeleeHolder back to neutral palm grip after skill clips finish
    customMeleeHolder.position.lerp(weaponRestPos, Math.min(1, dt * 16));
    customMeleeHolder.rotation.x = THREE.MathUtils.damp(customMeleeHolder.rotation.x, weaponRestRot.x, 16, dt);
    customMeleeHolder.rotation.y = THREE.MathUtils.damp(customMeleeHolder.rotation.y, weaponRestRot.y, 16, dt);
    customMeleeHolder.rotation.z = THREE.MathUtils.damp(customMeleeHolder.rotation.z, weaponRestRot.z, 16, dt);

    // Normalize Body.rotation.x right when exiting Dodge Roll so it settles cleanly back to 0 without unwinding
    if (wasDodgingRef.current && input.state !== 'DODGE' && body) {
      body.rotation.x = body.rotation.x % (Math.PI * 2);
      if (body.rotation.x > Math.PI) body.rotation.x -= Math.PI * 2;
    }
    wasDodgingRef.current = input.state === 'DODGE';

    // Smooth 0 -> 1 stealth crouch blend computed BEFORE animation branches (baked into damp targets, never += accumulated!)
    const wantStealth = Boolean(input.isStealthed) && input.state !== 'DEAD' && !isSwimming;
    stealthBlendRef.current = THREE.MathUtils.damp(stealthBlendRef.current, wantStealth ? 1 : 0, 10, dt);
    const sb = stealthBlendRef.current;

    // Non-accumulating procedural Player Body Reaction target offsets from dynamic map assets
    const effPreset = input.assetEffectPreset ?? 'NONE';
    const effActive = effPreset !== 'NONE' && input.state !== 'DEAD';
    const effProg = input.assetEffectProgress ?? 0;
    const effBodyAnim = effActive ? (input.assetEffectBodyAnim ?? 'NONE') : 'NONE';
    let effBodyY = 0;
    let effBodyRotX = 0;
    let effBodyRotY = 0;
    let effBodyRotZ = 0;
    let effArmLX = 0;
    let effArmLZ = 0;
    let effArmRX = 0;
    let effArmRZ = 0;
    let effLegLX = 0;
    let effLegRX = 0;
    if (effBodyAnim !== 'NONE' && !isSwimming && input.state !== 'DEAD' && input.state !== 'DODGE' && input.state !== 'ATTACK') {
      const env = Math.sin(Math.min(1, effProg) * Math.PI);
      if (effBodyAnim === 'LEAP') {
        effBodyY = env * 0.46;
        effBodyRotX = -env * 0.2;
        effArmLX = -env * 1.15;
        effArmRX = -env * 1.15;
        effLegLX = -env * 0.55;
        effLegRX = env * 0.35;
      } else if (effBodyAnim === 'HARVEST_SWING') {
        const swing = Math.sin(Math.min(1, effProg * 2.2) * Math.PI);
        effArmRX = -swing * 1.15;
        effArmRZ = -swing * 0.35;
        effBodyRotY = swing * 0.24;
        effLegLX = -swing * 0.2;
        effLegRX = swing * 0.2;
      } else if (effBodyAnim === 'FLINCH') {
        const flinch = Math.sin(Math.min(1, effProg * 2.5) * Math.PI);
        effBodyRotX = -flinch * 0.24;
        effBodyRotZ = flinch * 0.14;
        effLegLX = -flinch * 0.3;
        effLegRX = flinch * 0.18;
      } else if (effBodyAnim === 'CHEER_LIFT') {
        const lift = env * 0.55;
        effBodyY = lift * 0.16;
        effArmLZ = lift * 0.48;
        effArmRZ = -lift * 0.48;
        effLegLX = -lift * 0.2;
        effLegRX = lift * 0.16;
      }
    }

    if (input.state === 'DEAD') {
      if (body) {
        body.position.y = THREE.MathUtils.damp(body.position.y, 0.22, 8, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, Math.PI / 2, 8, dt);
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0, 8, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 8, dt);
      }
      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, 0.12, 10, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -0.18, 10, dt);
      if (armL) {
        armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, 0, 10, dt);
        armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, 0, 10, dt);
        armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.35, 10, dt);
      }
      if (armR) {
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, 0, 10, dt);
        armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, 0, 10, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.35, 10, dt);
      }
    } else if (isSwimming) {
      // Swimming & Drowning procedural animation
      const isMovingInWater = input.speedRatio > 0.12;
      if (isDrowning) {
        // Urgent drowning struggle: frantic arm flailing, head tilted upward gasping for air
        swimPhaseRef.current += dt * 13.5;
        const st = swimPhaseRef.current;
        if (body) {
          body.position.y = THREE.MathUtils.damp(body.position.y, bodyBaseY + Math.sin(st * 1.4) * 0.08, 14, dt);
          body.rotation.x = THREE.MathUtils.damp(body.rotation.x, -0.14 + Math.sin(st) * 0.1, 14, dt);
          body.rotation.y = THREE.MathUtils.damp(body.rotation.y, Math.sin(st * 0.9) * 0.18, 14, dt);
          body.rotation.z = THREE.MathUtils.damp(body.rotation.z, Math.cos(st) * 0.16, 14, dt);
        }
        if (head) {
          head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.45 + Math.sin(st * 1.2) * 0.12, 14, dt);
          head.rotation.y = THREE.MathUtils.damp(head.rotation.y, Math.sin(st * 0.8) * 0.18, 12, dt);
        }
        if (armL) {
          armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -1.9 + Math.sin(st) * 0.65, 18, dt);
          armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.72 + Math.cos(st) * 0.35, 18, dt);
        }
        if (armR) {
          armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -1.9 - Math.sin(st) * 0.65, 18, dt);
          armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.72 - Math.cos(st) * 0.35, 18, dt);
        }
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, Math.sin(st * 1.5) * 0.55, 16, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -Math.sin(st * 1.5) * 0.55, 16, dt);
      } else if (isMovingInWater) {
        swimPhaseRef.current += dt * (6.5 + Math.min(1.2, input.speedRatio) * 5.0);
        const st = swimPhaseRef.current;
        if (body) {
          body.position.y = THREE.MathUtils.damp(
            body.position.y,
            bodyBaseY + Math.sin(st * 2.0) * 0.045,
            12,
            dt
          );
          body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.46, 10, dt);
          body.rotation.y = THREE.MathUtils.damp(body.rotation.y, Math.sin(st) * 0.12, 10, dt);
          body.rotation.z = THREE.MathUtils.damp(body.rotation.z, Math.sin(st) * 0.14, 10, dt);
        }
        if (head) {
          head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.34, 10, dt);
          head.rotation.y = THREE.MathUtils.damp(head.rotation.y, 0, 10, dt);
        }
        if (armL) {
          armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -1.25 + Math.sin(st) * 0.85, 14, dt);
          armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, 0, 12, dt);
          armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.58 + Math.cos(st) * 0.34, 14, dt);
        }
        if (armR) {
          armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -1.25 - Math.sin(st) * 0.85, 14, dt);
          armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, 0, 12, dt);
          armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.58 + Math.cos(st) * 0.34, 14, dt);
        }
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, 0.35 + Math.sin(st * 1.8) * 0.42, 14, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, 0.35 - Math.sin(st * 1.8) * 0.42, 14, dt);
      } else {
        swimPhaseRef.current += dt * 3.4;
        const st = swimPhaseRef.current;
        if (body) {
          body.position.y = THREE.MathUtils.damp(
            body.position.y,
            bodyBaseY + Math.sin(st) * 0.055,
            10,
            dt
          );
          body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.08, 10, dt);
          body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 10, dt);
          body.rotation.z = THREE.MathUtils.damp(body.rotation.z, Math.sin(st * 0.7) * 0.04, 10, dt);
        }
        if (head) {
          head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.05, 10, dt);
          head.rotation.y = THREE.MathUtils.damp(head.rotation.y, 0, 10, dt);
        }
        if (armL) {
          armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -0.32 + Math.sin(st) * 0.25, 10, dt);
          armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, 0, 10, dt);
          armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.65 + Math.cos(st) * 0.22, 10, dt);
        }
        if (armR) {
          armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -0.32 - Math.sin(st) * 0.25, 10, dt);
          armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, 0, 10, dt);
          armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.65 - Math.cos(st) * 0.22, 10, dt);
        }
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, Math.sin(st) * 0.24, 10, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -Math.sin(st) * 0.24, 10, dt);
      }
    } else if (input.state === 'DODGE') {
      // 4. Dodge / Roll: rapid forward somersault 0 -> 2π around X on Body
      const p = Math.max(0, Math.min(1, input.dodgeProgress));
      if (body) {
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, p * Math.PI * 2, 34, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 16, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 16, dt);
        body.position.y = THREE.MathUtils.damp(
          body.position.y,
          bodyBaseY + Math.sin(p * Math.PI) * 0.28,
          24,
          dt
        );
      }
      if (armL) {
        armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -0.65, 20, dt);
        armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, 0, 18, dt);
        armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.2, 20, dt);
      }
      if (armR) {
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -0.65, 20, dt);
        armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, 0, 18, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.2, 20, dt);
      }
      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, -0.58, 22, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -0.42, 22, dt);
      if (head) {
        head.rotation.x = THREE.MathUtils.damp(head.rotation.x, 0.35, 20, dt);
        head.rotation.y = THREE.MathUtils.damp(head.rotation.y, 0, 18, dt);
      }
    } else if (input.state === 'ATTACK') {
      // 3. Attack: weapon-class-accurate secondary/bow pose OR 3-phase weighted melee combo choreography
      if (input.usingBow) {
        const draw = Math.max(0, Math.min(1, input.bowDrawProgress ?? 0));
        const rel = Math.max(0, Math.min(1, input.bowReleaseProgress ?? 0));
        const isReleasing = draw <= 0.001 && rel > 0.001;
        const drawEase = 1 - Math.pow(1 - draw, 2.2);
        const relEnv = isReleasing ? Math.sin(Math.min(1, rel * 1.4) * Math.PI) : 0;
        const tensionJitter = draw > 0.85 ? Math.sin(t * 28) * 0.012 : 0;
        const activeRangedType = usingSecondary ? bowType : primaryIsBow ? 'BOW' : bowType;

        if (activeRangedType === 'CROSSBOW') {
          // One-handed pistol crossbow aim in Right Hand + clean recoil kick
          if (body) {
            body.rotation.y = THREE.MathUtils.damp(body.rotation.y, -0.34 + relEnv * 0.12, 18, dt);
            body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.06 - relEnv * 0.05, 16, dt);
            body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 16, dt);
            body.position.y = THREE.MathUtils.damp(body.position.y, bodyBaseY - 0.02, 16, dt);
          }
          if (head) {
            head.rotation.y = THREE.MathUtils.damp(head.rotation.y, 0.30, 22, dt);
            head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.02, 16, dt);
          }
          if (armR) {
            armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -1.48 - relEnv * 0.24, 26, dt);
            armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, 0.28, 22, dt);
            armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.06, 20, dt);
          }
          if (armL) {
            armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -0.25, 18, dt);
            armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, 0.12, 18, dt);
            armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.26, 18, dt);
          }
        } else if (activeRangedType === 'SHIELD') {
          // Braced Shield Bash / Guard stance in Left Hand
          if (body) {
            body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0.42 - relEnv * 0.55, 22, dt);
            body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.14 + relEnv * 0.12, 18, dt);
            body.position.y = THREE.MathUtils.damp(body.position.y, bodyBaseY - 0.04, 16, dt);
          }
          if (armL) {
            armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -1.08 - relEnv * 0.35, 26, dt);
            armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, 0.62 - relEnv * 0.35, 22, dt);
            armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.18, 20, dt);
          }
          if (armR) {
            armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, 0.22, 18, dt);
            armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.32, 18, dt);
          }
        } else if (activeRangedType === 'ORB' || activeRangedType === 'GRIMOIRE') {
          // Arcane Offhand Channeling in Left Hand
          if (body) {
            body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0.28 - relEnv * 0.25, 18, dt);
            body.rotation.x = THREE.MathUtils.damp(body.rotation.x, -0.04 + relEnv * 0.14, 16, dt);
          }
          if (armL) {
            armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -1.35 - relEnv * 0.22, 24, dt);
            armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, -0.22, 20, dt);
            armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.24, 20, dt);
          }
          if (armR) {
            armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -0.45, 18, dt);
            armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.18, 18, dt);
          }
        } else if (activeRangedType === 'THROWING') {
          // Crisp Kunai/Shuriken flick throw with Left Hand
          if (body) {
            body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0.45 - relEnv * 0.85, 26, dt);
            body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.14, 18, dt);
          }
          if (armL) {
            armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, isReleasing ? -0.35 : -1.42, 28, dt);
            armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, isReleasing ? 0.55 : -0.45, 26, dt);
            armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, isReleasing ? -0.4 : 0.65, 24, dt);
          }
          if (armR) {
            armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, 0.25, 20, dt);
            armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.35, 20, dt);
          }
        } else {
          // Authentic 2-handed archer bow-draw & release (BOW)
          if (body) {
            body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0.62 - relEnv * 0.14, 18, dt);
            body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.05 - drawEase * 0.04, 16, dt);
            body.rotation.z = THREE.MathUtils.damp(body.rotation.z, -0.04 * drawEase, 16, dt);
            body.position.y = THREE.MathUtils.damp(body.position.y, bodyBaseY - 0.03 * drawEase, 16, dt);
          }
          if (head) {
            head.rotation.y = THREE.MathUtils.damp(head.rotation.y, -0.58 + relEnv * 0.1, 22, dt);
            head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.04, 16, dt);
          }
          if (armL) {
            armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -1.52 + tensionJitter - relEnv * 0.16, 24, dt);
            armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, -0.54, 22, dt);
            armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, -0.1 + relEnv * 0.08, 20, dt);
          }
          if (armR) {
            const targetRX = isReleasing
              ? -0.95 + relEnv * 0.42
              : THREE.MathUtils.lerp(-1.46, -1.16, drawEase) + tensionJitter;
            const targetRY = isReleasing
              ? -0.68 - relEnv * 0.28
              : THREE.MathUtils.lerp(0.32, -0.56, drawEase);
            const targetRZ = isReleasing
              ? -1.08 - relEnv * 0.25
              : THREE.MathUtils.lerp(-0.42, -1.12, drawEase);
            armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, targetRX, 24, dt);
            armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, targetRY, 22, dt);
            armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, targetRZ, 22, dt);
          }
        }
      } else {
        const p = Math.max(0, Math.min(1, input.attackProgress));
        const isHeavy = !meleeUnarmed && meleeType === 'GREATSWORD';
        const step = input.comboStep === 2 ? 2 : input.comboStep === 3 ? 3 : 1;

        // 3-phase easing: Wind-up (0..0.22) -> Explosive Strike (0.22..0.58) -> Cushioned Follow-through (0.58..1.0)
        const windUpT = p < 0.22 ? p / 0.22 : 1;
        const strikeRaw = p <= 0.22 ? 0 : p < 0.58 ? (p - 0.22) / 0.36 : 1;
        const strikeT = 1 - Math.pow(1 - strikeRaw, 3.0);
        const recoverT = p <= 0.58 ? 0 : (p - 0.58) / 0.42;
        const recoverEase = recoverT * recoverT * (3 - 2 * recoverT);

        let targetArmRX = -0.3;
        let targetArmRY = 0;
        let targetArmRZ = -0.15;
        let targetArmLX = 0.25;
        let targetArmLY = 0;
        let targetArmLZ = 0.18;
        let targetBodyY = 0;
        let targetBodyX = 0.12;
        let targetBodyZ = 0;
        let targetBodyPosY = bodyBaseY;

        if (meleeUnarmed) {
          // Crisp unarmed boxing combo (left jab / right cross / heavy uppercut)
          if (step === 1) {
            targetArmRX = THREE.MathUtils.lerp(0.35, -1.48, strikeT) + recoverEase * 0.55;
            targetArmRZ = THREE.MathUtils.lerp(-0.28, 0.12, strikeT);
            targetArmLX = -0.55;
            targetArmLZ = 0.32;
            targetBodyY = THREE.MathUtils.lerp(0.38, -0.44, strikeT) * (1 - recoverEase * 0.4);
            targetBodyX = 0.12 + strikeT * 0.1;
          } else if (step === 2) {
            targetArmLX = THREE.MathUtils.lerp(0.35, -1.52, strikeT) + recoverEase * 0.55;
            targetArmLZ = THREE.MathUtils.lerp(0.28, -0.12, strikeT);
            targetArmRX = -0.52;
            targetArmRZ = -0.3;
            targetBodyY = THREE.MathUtils.lerp(-0.4, 0.46, strikeT) * (1 - recoverEase * 0.4);
            targetBodyX = 0.14 + strikeT * 0.1;
          } else {
            targetArmRX = THREE.MathUtils.lerp(0.65, -2.1, strikeT) + recoverEase * 0.8;
            targetArmRZ = THREE.MathUtils.lerp(-0.35, 0.22, strikeT);
            targetArmLX = 0.45;
            targetBodyY = THREE.MathUtils.lerp(0.5, -0.52, strikeT);
            targetBodyX = THREE.MathUtils.lerp(0.22, -0.06, strikeT);
            targetBodyPosY = bodyBaseY + Math.sin(strikeT * Math.PI) * 0.08;
          }
        } else if (meleeType === 'STAFF') {
          // Mage Staff Cast: raise staff to channel -> decisive forward arcane thrust & offhand flare
          targetArmRX =
            p < 0.28
              ? THREE.MathUtils.lerp(-0.35, -1.72, Math.min(1, p / 0.28))
              : THREE.MathUtils.lerp(-1.72, -1.18, strikeT) + recoverEase * 0.45;
          targetArmRY = THREE.MathUtils.lerp(0.22, -0.18, strikeT);
          targetArmRZ = THREE.MathUtils.lerp(-0.22, 0.08, strikeT);
          targetArmLX = THREE.MathUtils.lerp(-0.48, -1.05, strikeT) + recoverEase * 0.35;
          targetArmLZ = THREE.MathUtils.lerp(0.18, 0.52, strikeT);
          targetBodyY = THREE.MathUtils.lerp(0.28, -0.26, strikeT) * (1 - recoverEase * 0.4);
          targetBodyX = THREE.MathUtils.lerp(-0.08, 0.16, strikeT);
        } else if (meleeType === 'DAGGER') {
          // Rogue Rapid Twin-Dagger Stabs & X-Slash Finisher
          if (step === 1) {
            targetArmRX = THREE.MathUtils.lerp(-0.2, -1.42, strikeT) + recoverEase * 0.42;
            targetArmRY = THREE.MathUtils.lerp(0.35, -0.62, strikeT);
            targetArmRZ = THREE.MathUtils.lerp(-0.45, 0.48, strikeT);
            targetArmLX = -0.35;
            targetArmLZ = 0.38;
            targetBodyY = THREE.MathUtils.lerp(0.45, -0.55, strikeT);
            targetBodyX = 0.22;
          } else if (step === 2) {
            targetArmLX = THREE.MathUtils.lerp(-0.2, -1.48, strikeT) + recoverEase * 0.42;
            targetArmLY = THREE.MathUtils.lerp(-0.35, 0.62, strikeT);
            targetArmLZ = THREE.MathUtils.lerp(0.45, -0.48, strikeT);
            targetArmRX = -0.35;
            targetArmRZ = -0.38;
            targetBodyY = THREE.MathUtils.lerp(-0.45, 0.55, strikeT);
            targetBodyX = 0.22;
          } else {
            targetArmRX = THREE.MathUtils.lerp(-1.25, -0.25, strikeT);
            targetArmRZ = THREE.MathUtils.lerp(-0.88, 0.65, strikeT);
            targetArmLX = THREE.MathUtils.lerp(-1.25, -0.25, strikeT);
            targetArmLZ = THREE.MathUtils.lerp(0.88, -0.65, strikeT);
            targetBodyX = THREE.MathUtils.lerp(0.08, 0.32, strikeT);
            targetBodyPosY = bodyBaseY - 0.05 * strikeT;
          }
        } else if (step === 1) {
          // Combo 1: Right-to-Left Diagonal Forehand Slash
          const w = isHeavy ? 1.18 : 1.0;
          const windRX = -1.32 * w;
          const windRY = 0.42;
          const windRZ = -0.96 * w;
          const endRX = -0.32;
          const endRY = -0.82;
          const endRZ = 0.72;
          targetArmRX =
            p < 0.22
              ? THREE.MathUtils.lerp(-0.35, windRX, windUpT)
              : THREE.MathUtils.lerp(windRX, endRX, strikeT) + recoverEase * 0.18;
          targetArmRY =
            p < 0.22
              ? THREE.MathUtils.lerp(0, windRY, windUpT)
              : THREE.MathUtils.lerp(windRY, endRY, strikeT) * (1 - recoverEase * 0.35);
          targetArmRZ =
            p < 0.22
              ? THREE.MathUtils.lerp(-0.18, windRZ, windUpT)
              : THREE.MathUtils.lerp(windRZ, endRZ, strikeT) * (1 - recoverEase * 0.25);

          targetBodyY =
            p < 0.22
              ? THREE.MathUtils.lerp(0, 0.52 * w, windUpT)
              : THREE.MathUtils.lerp(0.52 * w, -0.50 * w, strikeT) * (1 - recoverEase * 0.35);
          targetBodyX = THREE.MathUtils.lerp(0.06, 0.22, strikeT) * (1 - recoverEase * 0.4);
          targetBodyZ = THREE.MathUtils.lerp(-0.08, 0.09, strikeT);
          targetBodyPosY = bodyBaseY - 0.04 * strikeT;
          // Left arm counter-balance (or two-handed hilt support for Greatsword)
          targetArmLX = isHeavy ? THREE.MathUtils.lerp(-0.95, -0.55, strikeT) : THREE.MathUtils.lerp(-0.25, 0.58, strikeT);
          targetArmLY = isHeavy ? -0.45 : 0;
          targetArmLZ = isHeavy ? -0.48 : 0.34;
        } else if (step === 2) {
          // Combo 2: Left-to-Right Reverse Backhand Sweep (flows directly out of Combo 1!)
          const w = isHeavy ? 1.15 : 1.0;
          const windRX = -0.55;
          const windRY = -0.85;
          const windRZ = 0.82 * w;
          const endRX = -1.18;
          const endRY = 0.65;
          const endRZ = -0.94 * w;
          targetArmRX =
            p < 0.22
              ? THREE.MathUtils.lerp(-0.32, windRX, windUpT)
              : THREE.MathUtils.lerp(windRX, endRX, strikeT) + recoverEase * 0.32;
          targetArmRY =
            p < 0.22
              ? THREE.MathUtils.lerp(-0.65, windRY, windUpT)
              : THREE.MathUtils.lerp(windRY, endRY, strikeT) * (1 - recoverEase * 0.35);
          targetArmRZ =
            p < 0.22
              ? THREE.MathUtils.lerp(0.55, windRZ, windUpT)
              : THREE.MathUtils.lerp(windRZ, endRZ, strikeT) * (1 - recoverEase * 0.25);

          targetBodyY =
            p < 0.22
              ? THREE.MathUtils.lerp(-0.42, -0.54 * w, windUpT)
              : THREE.MathUtils.lerp(-0.54 * w, 0.54 * w, strikeT) * (1 - recoverEase * 0.35);
          targetBodyX = THREE.MathUtils.lerp(0.18, 0.10, strikeT);
          targetBodyZ = THREE.MathUtils.lerp(0.08, -0.09, strikeT);
          targetBodyPosY = bodyBaseY - 0.03 * Math.sin(strikeT * Math.PI);
          targetArmLX = isHeavy ? THREE.MathUtils.lerp(-0.6, -1.02, strikeT) : THREE.MathUtils.lerp(0.45, -0.35, strikeT);
          targetArmLY = isHeavy ? -0.35 : 0;
          targetArmLZ = isHeavy ? -0.38 : 0.42;
        } else {
          // Combo 3: Heavy Overhead Cleave Finisher with Full Torso Commitment
          const w = isHeavy ? 1.12 : 1.0;
          const windRX = -2.42;
          const endRX = 0.88;
          targetArmRX =
            p < 0.26
              ? THREE.MathUtils.lerp(-0.85, windRX, Math.min(1, p / 0.26))
              : THREE.MathUtils.lerp(windRX, endRX, strikeT) - recoverEase * 0.35;
          targetArmRY = THREE.MathUtils.lerp(0.22, -0.26, strikeT);
          targetArmRZ = THREE.MathUtils.lerp(-0.24, 0.16, strikeT);
          targetBodyY = THREE.MathUtils.lerp(0.28 * w, -0.34 * w, strikeT) * (1 - recoverEase * 0.45);
          targetBodyX =
            p < 0.26
              ? THREE.MathUtils.lerp(0.08, -0.16, Math.min(1, p / 0.26))
              : THREE.MathUtils.lerp(-0.16, 0.34 * w, strikeT) * (1 - recoverEase * 0.35);
          targetBodyPosY =
            p < 0.26
              ? bodyBaseY + 0.07 * Math.min(1, p / 0.26)
              : bodyBaseY + 0.07 * (1 - strikeT) - 0.07 * strikeT + recoverEase * 0.04;
          targetArmLX = isHeavy
            ? THREE.MathUtils.lerp(-2.2, 0.55, strikeT)
            : THREE.MathUtils.lerp(-1.15, 0.72, strikeT);
          targetArmLY = isHeavy ? -0.32 : 0;
          targetArmLZ = isHeavy ? -0.32 : 0.38;
        }

        if (armR) {
          armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, targetArmRX, 32, dt);
          armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, targetArmRY, 28, dt);
          armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, targetArmRZ, 28, dt);
        }
        if (armL) {
          armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, targetArmLX, 24, dt);
          armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, targetArmLY, 22, dt);
          armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, targetArmLZ, 22, dt);
        }
        if (body) {
          body.rotation.y = THREE.MathUtils.damp(body.rotation.y, targetBodyY, 26, dt);
          body.rotation.x = THREE.MathUtils.damp(body.rotation.x, targetBodyX, 24, dt);
          body.rotation.z = THREE.MathUtils.damp(body.rotation.z, targetBodyZ, 20, dt);
          body.position.y = THREE.MathUtils.damp(body.position.y, targetBodyPosY, 22, dt);
        }
        if (head) {
          head.rotation.y = THREE.MathUtils.damp(head.rotation.y, -targetBodyY * 0.72, 24, dt);
          head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -targetBodyX * 0.45, 20, dt);
        }
      }

      // Legs stride smoothly if player nudges/strafes during attack, otherwise planted combat stance
      if (input.speedRatio > 0.1) {
        runPhaseRef.current += dt * Math.max(6, input.speedRatio * 12);
        const rt = runPhaseRef.current;
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, Math.sin(rt) * 0.42, 14, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -Math.sin(rt) * 0.42, 14, dt);
      } else if (input.usingBow) {
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, -0.32, 14, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, 0.34, 14, dt);
      } else {
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, -0.28, 14, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, 0.3, 14, dt);
      }
    } else if (input.state === 'RUN') {
      // 2. Run / Sprint: weapon-aware carry posture (trailing blade / heavy greatsword / natural unarmed)
      const sprinting = Boolean(input.isSprinting);
      const speedMult = Math.max(0.55, Math.min(sprinting ? 1.85 : 1.4, input.speedRatio * (sprinting ? 1.25 : 1.0)));
      runPhaseRef.current += dt * (12 * speedMult);
      const rt = runPhaseRef.current;
      const strideAmp = (sprinting ? 0.94 : 0.72) * (1 - 0.16 * sb);
      const hasSword = !meleeUnarmed && !primaryIsBow;
      const isHeavy = hasSword && meleeType === 'GREATSWORD';
      const isStaff = hasSword && meleeType === 'STAFF';
      const isDagger = hasSword && meleeType === 'DAGGER';
      const hasShield = !bowUnarmed && bowType === 'SHIELD';
      const hasFloatingFocus = !bowUnarmed && (bowType === 'ORB' || bowType === 'GRIMOIRE');

      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, Math.sin(rt) * strideAmp + effLegLX, 18, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -Math.sin(rt) * strideAmp + effLegRX, 18, dt);
      if (armL) {
        const leftCarryBase = input.torchActive
          ? -0.58
          : primaryIsBow
            ? -0.45
            : hasShield
              ? -0.54
              : hasFloatingFocus
                ? -0.42
                : isDagger
                  ? 0.22
                  : -0.16 * sb;
        const leftSwing =
          input.torchActive || primaryIsBow || hasShield || hasFloatingFocus
            ? 0.18
            : (isHeavy ? 0.42 : 0.62) * (1 - 0.2 * sb);
        armL.rotation.x = THREE.MathUtils.damp(
          armL.rotation.x,
          leftCarryBase - Math.sin(rt) * leftSwing + effArmLX,
          18,
          dt
        );
        armL.rotation.y = THREE.MathUtils.damp(armL.rotation.y, hasShield ? 0.32 : primaryIsBow ? -0.18 : 0, 14, dt);
        armL.rotation.z = THREE.MathUtils.damp(
          armL.rotation.z,
          (hasShield ? 0.24 : isDagger ? 0.22 : 0.08) - 0.06 * sb + effArmLZ,
          14,
          dt
        );
      }
      if (armR) {
        // Weapon-aware natural run carry posture (upright staff, angled dagger, trailing blade, free archer draw hand)
        const carryBaseX = isStaff
          ? -0.32
          : isDagger
            ? 0.34
            : hasSword
              ? (isHeavy ? 0.46 : sprinting ? 0.44 : 0.26)
              : -0.16 * sb;
        const carrySwing = isStaff
          ? 0.14
          : hasSword
            ? (isHeavy ? 0.16 : 0.24) * (1 - 0.2 * sb)
            : 0.6 * (1 - 0.2 * sb);
        const carryZ = isStaff ? -0.12 : hasSword ? (isHeavy ? -0.34 : -0.24) : -0.04 + 0.06 * sb;
        const carryY = isStaff ? -0.08 : hasSword ? (isHeavy ? -0.22 : -0.16) : 0;
        armR.rotation.x = THREE.MathUtils.damp(
          armR.rotation.x,
          carryBaseX + Math.sin(rt) * carrySwing + effArmRX,
          18,
          dt
        );
        armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, carryY, 14, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, carryZ + effArmRZ, 14, dt);
      }
      if (body) {
        body.position.y = THREE.MathUtils.damp(
          body.position.y,
          bodyBaseY - 0.06 * sb + Math.abs(Math.sin(rt)) * 0.08 + effBodyY,
          18,
          dt
        );
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, (sprinting ? 0.18 : 0.12) + 0.08 * sb + effBodyRotX, 12, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, Math.sin(rt) * 0.07 + (hasSword ? 0.08 : 0) + effBodyRotY, 12, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, effBodyRotZ, 12, dt);
      }
      if (head) {
        head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.08 - 0.06 * sb, 12, dt);
        head.rotation.y = THREE.MathUtils.damp(head.rotation.y, hasSword ? -0.06 : 0, 12, dt);
      }
    } else {
      // 1. Idle: gentle breathing + weapon-class-specific combat-ready stance
      const hasSword = !meleeUnarmed && !primaryIsBow;
      const isHeavy = hasSword && meleeType === 'GREATSWORD';
      const isStaff = hasSword && meleeType === 'STAFF';
      const isDagger = hasSword && meleeType === 'DAGGER';
      const hasShield = !bowUnarmed && bowType === 'SHIELD';
      const hasFloatingFocus = !bowUnarmed && (bowType === 'ORB' || bowType === 'GRIMOIRE');

      if (body) {
        body.position.y = THREE.MathUtils.damp(
          body.position.y,
          bodyBaseY - (isDagger ? 0.05 : 0) - 0.08 * sb + Math.sin(t * 2.8) * 0.026 + effBodyY,
          10,
          dt
        );
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, (isDagger ? 0.1 : 0) + 0.16 * sb + effBodyRotX, 12, dt);
        body.rotation.y = THREE.MathUtils.damp(
          body.rotation.y,
          (primaryIsBow ? 0.24 : hasSword ? 0.14 : 0) + effBodyRotY,
          10,
          dt
        );
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, effBodyRotZ, 12, dt);
      }
      const idleSway = Math.sin(t * 2.4) * 0.04;
      if (armL) {
        const idleLeftX = input.torchActive
          ? -0.62
          : primaryIsBow
            ? -0.58
            : hasShield
              ? -0.52
              : hasFloatingFocus
                ? -0.44
                : isDagger
                  ? -0.32
                  : isHeavy
                    ? -0.28
                    : -0.18 * sb;
        armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, idleLeftX + effArmLX, 12, dt);
        armL.rotation.y = THREE.MathUtils.damp(
          armL.rotation.y,
          hasShield ? 0.36 : primaryIsBow ? -0.22 : isHeavy && !input.torchActive ? -0.18 : 0,
          10,
          dt
        );
        armL.rotation.z = THREE.MathUtils.damp(
          armL.rotation.z,
          (hasShield ? 0.22 : isDagger ? 0.26 : 0.08) - 0.06 * sb + idleSway + effArmLZ,
          10,
          dt
        );
      }
      if (armR) {
        const idleRightX = isStaff
          ? -0.34
          : primaryIsBow
            ? -0.28
            : isDagger
              ? -0.22
              : hasSword
                ? (isHeavy ? 0.14 : -0.24)
                : -0.18 * sb;
        const idleRightZ = isStaff
          ? -0.14
          : isDagger
            ? -0.26
            : hasSword
              ? (isHeavy ? -0.28 : -0.16)
              : -0.05 + 0.06 * sb;
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, idleRightX + Math.sin(t * 2.8) * 0.03 + effArmRX, 12, dt);
        armR.rotation.y = THREE.MathUtils.damp(armR.rotation.y, hasSword ? -0.12 : 0, 10, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, idleRightZ - idleSway + effArmRZ, 10, dt);
      }
      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, (hasSword || primaryIsBow ? -0.12 : 0) - 0.22 * sb + effLegLX, 12, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, (hasSword || primaryIsBow ? 0.1 : 0) + 0.16 * sb + effLegRX, 12, dt);
      if (head) {
        head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.1 * sb + Math.sin(t * 1.5) * 0.025, 10, dt);
        head.rotation.y = THREE.MathUtils.damp(head.rotation.y, primaryIsBow ? -0.22 : hasSword ? -0.1 : 0, 12, dt);
      }
    }

    // Smoothly damp 14-joint secondary anatomical articulation (Chest, Elbows, Knees, Cloak, Body XZ/Scale, Weapon)
    // Ensures fluid non-stiff locomotion and seamless recovery after Blender skill clips (zero allocations!)
    const isMovingNow = input.state === 'RUN' && !isSwimming;
    const isSprintingNow = isMovingNow && Boolean(input.isSprinting);
    const rtSec = runPhaseRef.current;
    if (body && input.state !== 'DEAD') {
      body.position.x = THREE.MathUtils.damp(body.position.x, 0, 14, dt);
      body.position.z = THREE.MathUtils.damp(body.position.z, 0, 14, dt);
      body.scale.x = THREE.MathUtils.damp(body.scale.x, 1, 14, dt);
      body.scale.y = THREE.MathUtils.damp(body.scale.y, 1, 14, dt);
      body.scale.z = THREE.MathUtils.damp(body.scale.z, 1, 14, dt);
    }
    if (weapon && input.state !== 'DEAD') {
      weapon.rotation.x = THREE.MathUtils.damp(weapon.rotation.x, -0.10, 14, dt);
      weapon.rotation.y = THREE.MathUtils.damp(weapon.rotation.y, 0, 14, dt);
      weapon.rotation.z = THREE.MathUtils.damp(weapon.rotation.z, 0, 14, dt);
    }
    if (chest) {
      const targetChestX = input.state === 'DEAD' ? 0 : isSprintingNow ? 0.10 : isMovingNow ? 0.05 : 0.03 + 0.06 * sb + Math.sin(t * 2.8) * 0.02;
      const targetChestY = input.state === 'DEAD' ? 0 : isMovingNow ? -Math.sin(rtSec) * (isSprintingNow ? 0.16 : 0.09) : 0;
      chest.rotation.x = THREE.MathUtils.damp(chest.rotation.x, targetChestX, 12, dt);
      chest.rotation.y = THREE.MathUtils.damp(chest.rotation.y, targetChestY, 12, dt);
      chest.rotation.z = THREE.MathUtils.damp(chest.rotation.z, 0, 12, dt);
    }
    if (forearmL) {
      const targetFL =
        input.state === 'DEAD'
          ? -0.25
          : input.state === 'ATTACK' && input.usingBow
            ? -0.14
            : isSprintingNow
              ? -0.95 - Math.max(0, -Math.sin(rtSec)) * 0.35
              : isMovingNow
                ? -0.48 - Math.max(0, -Math.sin(rtSec)) * 0.25
                : -0.44 - 0.18 * sb;
      forearmL.rotation.x = THREE.MathUtils.damp(forearmL.rotation.x, targetFL, 14, dt);
      forearmL.rotation.y = THREE.MathUtils.damp(forearmL.rotation.y, 0, 14, dt);
      forearmL.rotation.z = THREE.MathUtils.damp(forearmL.rotation.z, 0.06, 14, dt);
    }
    if (forearmR) {
      const activeRangedType = usingSecondary ? bowType : primaryIsBow ? 'BOW' : bowType;
      const targetFR =
        input.state === 'DEAD'
          ? -0.25
          : input.state === 'ATTACK'
            ? input.usingBow
              ? activeRangedType === 'CROSSBOW'
                ? -0.10
                : activeRangedType === 'BOW'
                  ? -1.25
                  : -0.35
              : -0.35
            : isSprintingNow
              ? -0.92 - Math.max(0, Math.sin(rtSec)) * 0.35
              : isMovingNow
                ? -0.52 - Math.max(0, Math.sin(rtSec)) * 0.22
                : -0.48 - 0.18 * sb;
      forearmR.rotation.x = THREE.MathUtils.damp(forearmR.rotation.x, targetFR, 14, dt);
      forearmR.rotation.y = THREE.MathUtils.damp(forearmR.rotation.y, 0, 14, dt);
      forearmR.rotation.z = THREE.MathUtils.damp(forearmR.rotation.z, -0.06, 14, dt);
    }
    if (shinL) {
      const liftL = Math.max(0, -Math.cos(rtSec));
      const targetSL =
        input.state === 'DEAD'
          ? 0.20
          : input.state === 'DODGE'
            ? 1.15
            : isSprintingNow
              ? 0.20 + liftL * 1.05
              : isMovingNow
                ? 0.12 + liftL * 0.62
                : 0.12 + 0.42 * sb;
      shinL.rotation.x = THREE.MathUtils.damp(shinL.rotation.x, targetSL, 15, dt);
      shinL.rotation.y = THREE.MathUtils.damp(shinL.rotation.y, 0, 14, dt);
      shinL.rotation.z = THREE.MathUtils.damp(shinL.rotation.z, 0, 14, dt);
    }
    if (shinR) {
      const liftR = Math.max(0, Math.cos(rtSec));
      const targetSR =
        input.state === 'DEAD'
          ? 0.18
          : input.state === 'DODGE'
            ? 0.95
            : isSprintingNow
              ? 0.20 + liftR * 1.05
              : isMovingNow
                ? 0.12 + liftR * 0.62
                : 0.10 + 0.38 * sb;
      shinR.rotation.x = THREE.MathUtils.damp(shinR.rotation.x, targetSR, 15, dt);
      shinR.rotation.y = THREE.MathUtils.damp(shinR.rotation.y, 0, 14, dt);
      shinR.rotation.z = THREE.MathUtils.damp(shinR.rotation.z, 0, 14, dt);
    }
    if (cloak) {
      const targetCloakX =
        input.state === 'DEAD'
          ? 0.05
          : input.state === 'DODGE'
            ? 0.88
            : isSprintingNow
              ? 0.56 + Math.sin(rtSec * 2) * 0.10
              : isMovingNow
                ? 0.24 + Math.sin(rtSec * 2) * 0.06
                : 0.09 + Math.sin(t * 2.1) * 0.04;
      const targetCloakZ = isMovingNow ? Math.sin(rtSec) * 0.08 : Math.sin(t * 1.4) * 0.025;
      cloak.rotation.x = THREE.MathUtils.damp(cloak.rotation.x, targetCloakX, 10, dt);
      cloak.rotation.y = THREE.MathUtils.damp(cloak.rotation.y, 0, 10, dt);
      cloak.rotation.z = THREE.MathUtils.damp(cloak.rotation.z, targetCloakZ, 10, dt);
    }

    // Nocked arrow pull-back & bow tension flex ONLY when drawing an actual BOW (zero allocations!)
    const drawProg = Math.max(0, Math.min(1, input.bowDrawProgress ?? 0));
    const isDrawingActualBow =
      bowHolder.visible &&
      drawProg > 0.01 &&
      (showPrimaryBowInLeftHand || (!usingSecondary && primaryIsBow) || (usingSecondary && bowType === 'BOW'));
    rig.nockedArrowGroup.visible = isDrawingActualBow;
    if (isDrawingActualBow) {
      const drawEase = 1 - Math.pow(1 - drawProg, 2.0);
      rig.nockedArrowGroup.position.set(0, 0.02, THREE.MathUtils.lerp(0.06, -0.28, drawEase));
      bowHolder.scale.set(1 + drawEase * 0.03, 1 - drawEase * 0.04, 1 + drawEase * 0.08);
    } else if (bowHolder.scale.x !== 1 || bowHolder.scale.y !== 1 || bowHolder.scale.z !== 1) {
      bowHolder.scale.set(1, 1, 1);
    }

    // Torch attachment visibility & Flame flicker animation (temporarily tucked while drawing bow!)
    const torchStrength = input.torchActive ? Math.max(0, Math.min(1, input.torchStrength ?? 1)) : 0;
    rig.torchHolder.visible = torchStrength > 0.01 && input.state !== 'DEAD' && !isSwimming && !input.usingBow;
    if (rig.torchHolder.visible && rig.torchFlame) {
      const flickY = 1 + Math.sin(t * 16.5) * 0.16 + Math.cos(t * 25.0) * 0.08;
      const flickXZ = 1 + Math.cos(t * 14.0) * 0.1;
      const fs = Math.max(0.05, torchStrength);
      rig.torchFlame.scale.set(flickXZ * fs, flickY * fs, flickXZ * fs);
      rig.torchFlame.rotation.y += dt * 2.4;
    }

    // Hurt white flash, Downed SOS blinking, Dodge blue glow, Bush Stealth translucency, & 5s Respawn Blinking
    const isDodging = input.state === 'DODGE';
    const isProtected = Boolean(input.isSpawnProtected);
    const isDowned = Boolean(input.isDowned);

    // Distinct high-contrast blinking wave (~3.4 Hz) while awaiting teammate revive
    const downedWave = isDowned ? 0.5 + 0.5 * Math.sin(t * 21.5) : 0;
    const downedAltColor = isDowned && Math.sin(t * 10.75) > 0;

    const stealthOpacity = THREE.MathUtils.lerp(1.0, 0.46 + Math.sin(t * 3.6) * 0.05, sb);
    const blinkOpacity = isDowned
      ? 0.42 + 0.58 * downedWave
      : isProtected
      ? 0.34 + 0.38 * (0.5 + 0.5 * Math.sin(t * 24))
      : sb > 0.01
      ? stealthOpacity
      : 1.0;

    for (let i = 0; i < rig.allStdMats.length; i++) {
      rig.allStdMats[i].opacity = blinkOpacity;
    }
    const customMeleeMats = customMeleeStdMatsRef.current;
    for (let i = 0; i < customMeleeMats.length; i++) {
      customMeleeMats[i].opacity = blinkOpacity;
    }
    const customBowMats = customBowStdMatsRef.current;
    for (let i = 0; i < customBowMats.length; i++) {
      customBowMats[i].opacity = blinkOpacity;
    }

    // Elevate renderOrder while stealthed so the translucent local character always renders cleanly over faded bushes
    const desiredRenderOrder = sb > 0.05 ? 12 : 0;
    for (let i = 0; i < rig.allMeshes.length; i++) {
      rig.allMeshes[i].renderOrder = desiredRenderOrder;
    }
    const customMeleeMeshes = customMeleeMeshesRef.current;
    for (let i = 0; i < customMeleeMeshes.length; i++) {
      customMeleeMeshes[i].renderOrder = desiredRenderOrder;
    }
    const customBowMeshes = customBowMeshesRef.current;
    for (let i = 0; i < customBowMeshes.length; i++) {
      customBowMeshes[i].renderOrder = desiredRenderOrder;
    }

    if (stealthRingRef.current && stealthRingMatRef.current) {
      const showStealthRing = sb > 0.05;
      stealthRingRef.current.visible = showStealthRing;
      if (showStealthRing) {
        const rs = 0.96 + Math.sin(t * 3.2) * 0.05;
        stealthRingRef.current.scale.set(rs, rs, 1);
        stealthRingRef.current.rotation.z = t * 0.6;
        stealthRingMatRef.current.opacity = (0.34 + Math.sin(t * 3.6) * 0.08) * sb;
      }
    }

    const effColorHex = input.assetEffectColor || '#34d399';
    if (effActive && lastEffectColorHexRef.current !== effColorHex) {
      lastEffectColorHexRef.current = effColorHex;
      COLOR_ASSET_EFFECT.set(effColorHex);
      effectGroundMatRef.current?.color.copy(COLOR_ASSET_EFFECT);
      effectHaloMatRef.current?.color.copy(COLOR_ASSET_EFFECT);
      effectPillarMatRef.current?.color.copy(COLOR_ASSET_EFFECT);
      for (let i = 0; i < PLAYER_EFFECT_ORB_SLOTS.length; i++) {
        effectOrbMatRefs.current[i]?.color.copy(COLOR_ASSET_EFFECT);
      }
    }
    const effFade = effActive ? Math.sin(Math.min(1, effProg) * Math.PI) : 0;
    const effInt = effActive ? Math.max(0.2, Math.min(2.5, input.assetEffectIntensity ?? 1.0)) : 0;

    const targetEmissive = input.hurtFlash
      ? COLOR_WHITE
      : isDowned
      ? downedAltColor
        ? COLOR_DOWNED_GOLD
        : COLOR_DOWNED_RED
      : isProtected
      ? COLOR_PROTECTED
      : isDodging
      ? COLOR_DODGE
      : effActive
      ? COLOR_ASSET_EFFECT
      : sb > 0.05
      ? COLOR_STEALTH_TINT
      : COLOR_BLACK;

    const targetEmissiveIntensity = input.hurtFlash
      ? 0.9
      : isDowned
      ? 0.35 + downedWave * 1.15
      : isProtected
      ? 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(t * 24))
      : isDodging
      ? 0.45
      : effActive
      ? Math.min(0.85, (0.28 + 0.25 * Math.sin(t * 9.0)) * effFade * effInt)
      : sb > 0.05
      ? (0.22 + 0.06 * Math.sin(t * 3.6)) * sb
      : 0;

    for (let i = 0; i < rig.cloakMats.length; i++) {
      const mat = rig.cloakMats[i];
      mat.emissive.copy(targetEmissive);
      mat.emissiveIntensity = targetEmissiveIntensity;
    }

    // Animate concentric water-surface ripple rings ONLY while swimming (urgent rapid red-cyan splash while drowning!)
    if (swimRippleGroupRef.current) {
      swimRippleGroupRef.current.visible = isSwimming;
      if (isSwimming) {
        const rate = isDrowning ? 2.2 : input.speedRatio > 0.12 ? 1.15 : 0.62;
        const p1 = (t * rate) % 1;
        const p2 = (t * rate + 0.5) % 1;
        if (swimRipple1Ref.current) {
          const s1 = 0.85 + p1 * (isDrowning ? 1.9 : 1.45);
          swimRipple1Ref.current.scale.set(s1, s1, 1);
        }
        if (swimRipple1MatRef.current) {
          swimRipple1MatRef.current.color.set(isDrowning ? '#fb7185' : '#e0f2fe');
          swimRipple1MatRef.current.opacity = (1 - p1) * (isDrowning ? 0.88 : 0.68);
        }
        if (swimRipple2Ref.current) {
          const s2 = 0.85 + p2 * (isDrowning ? 1.9 : 1.45);
          swimRipple2Ref.current.scale.set(s2, s2, 1);
        }
        if (swimRipple2MatRef.current) {
          swimRipple2MatRef.current.color.set(isDrowning ? '#fda4af' : '#bae6fd');
          swimRipple2MatRef.current.opacity = (1 - p2) * (isDrowning ? 0.85 : 0.68);
        }
      }
    }

    // Toggle & animate 3D Rescue Beacon Rings + Pillar ONLY when downed (zero cost otherwise)
    if (downedBeaconRef.current) {
      downedBeaconRef.current.visible = isDowned;
      if (isDowned) {
        if (downedRingMatRef.current) {
          downedRingMatRef.current.color.copy(downedAltColor ? COLOR_DOWNED_GOLD : COLOR_DOWNED_RED);
          downedRingMatRef.current.opacity = 0.42 + downedWave * 0.55;
        }
        const pulseCycle = (t * 1.25) % 1;
        if (downedPulseRef.current) {
          const s = 0.72 + pulseCycle * 1.55;
          downedPulseRef.current.scale.set(s, s, 1);
        }
        if (downedPulseMatRef.current) {
          downedPulseMatRef.current.opacity = (1 - pulseCycle) * 0.82;
        }
        if (downedPillarMatRef.current) {
          downedPillarMatRef.current.color.copy(downedAltColor ? COLOR_DOWNED_GOLD : COLOR_DOWNED_RED);
          downedPillarMatRef.current.opacity = 0.14 + downedWave * 0.28;
        }
      }
    }

    // Pooled 3D Player Interaction VFX animation (0 GPU cost when idle!)
    if (effectGroupRef.current) {
      effectGroupRef.current.visible = effActive;
      if (effActive) {
        const alphaBase = Math.min(1, effFade * effInt);
        const gMesh = effectGroundRef.current;
        const gMat = effectGroundMatRef.current;
        const hMesh = effectHaloRef.current;
        const hMat = effectHaloMatRef.current;
        const pMesh = effectPillarRef.current;
        const pMat = effectPillarMatRef.current;

        if (effPreset === 'HEAL_AURA') {
          if (gMesh && gMat) {
            const gs = 0.95 + Math.sin(t * 4.5) * 0.12;
            gMesh.scale.set(gs, gs, 1);
            gMesh.position.y = 0.08;
            gMat.opacity = alphaBase * 0.62;
          }
          if (hMesh && hMat) {
            const rise = (t * 1.15) % 1;
            hMesh.visible = true;
            hMesh.position.y = 0.15 + rise * 1.65;
            hMesh.rotation.set(-Math.PI / 2, 0, t * 2.2);
            const hs = 0.95 - rise * 0.25;
            hMesh.scale.set(hs, hs, 1);
            hMat.opacity = (1 - rise) * alphaBase * 0.82;
          }
          if (pMesh && pMat) {
            pMesh.visible = true;
            pMesh.position.y = 0.95;
            pMesh.scale.set(0.9, 1, 0.9);
            pMat.opacity = alphaBase * 0.16;
          }
          for (let i = 0; i < PLAYER_EFFECT_ORB_SLOTS.length; i++) {
            const orb = effectOrbRefs.current[i];
            const oMat = effectOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const phase = (t * 0.95 + i / 6) % 1;
            const ang = t * 2.6 + i * ((Math.PI * 2) / 6);
            const r = 0.62 - phase * 0.18;
            orb.position.set(Math.cos(ang) * r, 0.2 + phase * 1.75, Math.sin(ang) * r);
            const os = (0.7 + Math.sin(phase * Math.PI) * 0.65) * Math.min(1.4, effInt);
            orb.scale.set(os, os, os);
            orb.rotation.set(t * 2, t * 3, 0);
            oMat.opacity = Math.sin(phase * Math.PI) * alphaBase * 0.92;
          }
        } else if (effPreset === 'SPEED_SURGE') {
          if (gMesh && gMat) {
            const gs = 1.05 + ((t * 2.4) % 1) * 0.45;
            gMesh.scale.set(gs, gs, 1);
            gMesh.position.y = 0.12;
            gMat.opacity = (1 - ((t * 2.4) % 1)) * alphaBase * 0.68;
          }
          if (hMesh && hMat) {
            hMesh.visible = true;
            hMesh.position.y = 0.85 + Math.sin(t * 8) * 0.18;
            hMesh.rotation.set(-Math.PI / 2 + 0.32, 0.18, t * 7.5);
            hMesh.scale.set(1.1, 1.1, 1);
            hMat.opacity = alphaBase * 0.72;
          }
          if (pMesh) pMesh.visible = false;
          for (let i = 0; i < PLAYER_EFFECT_ORB_SLOTS.length; i++) {
            const orb = effectOrbRefs.current[i];
            const oMat = effectOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const ang = t * 6.5 + i * ((Math.PI * 2) / 6);
            const r = 0.72 + Math.sin(t * 4 + i) * 0.12;
            orb.position.set(Math.cos(ang) * r, 0.45 + ((i % 3) * 0.42), Math.sin(ang) * r);
            const os = 0.85 * Math.min(1.4, effInt);
            orb.scale.set(os * 0.7, os * 0.7, os * 1.6);
            orb.rotation.set(0, -ang, 0);
            oMat.opacity = alphaBase * 0.86;
          }
        } else if (effPreset === 'DAMAGE_BURN') {
          if (gMesh && gMat) {
            const gs = 0.9 + Math.sin(t * 14) * 0.15;
            gMesh.scale.set(gs, gs, 1);
            gMesh.position.y = 0.08;
            gMat.opacity = alphaBase * 0.75;
          }
          if (hMesh) hMesh.visible = false;
          if (pMesh && pMat) {
            pMesh.visible = true;
            pMesh.position.y = 0.9;
            const ps = 0.82 + Math.sin(t * 18) * 0.12;
            pMesh.scale.set(ps, 1.05, ps);
            pMat.opacity = alphaBase * 0.28;
          }
          for (let i = 0; i < PLAYER_EFFECT_ORB_SLOTS.length; i++) {
            const orb = effectOrbRefs.current[i];
            const oMat = effectOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const phase = (t * 2.1 + i * 0.17) % 1;
            const ang = i * 1.05 + Math.sin(t * 6 + i) * 0.4;
            const r = 0.42 + phase * 0.25;
            orb.position.set(Math.cos(ang) * r, 0.2 + phase * 1.7, Math.sin(ang) * r);
            const os = (1 - phase * 0.5) * Math.min(1.4, effInt);
            orb.scale.set(os, os * 1.35, os);
            oMat.opacity = (1 - phase) * alphaBase * 0.95;
          }
        } else if (effPreset === 'SLOW_MIRE' || effPreset === 'STEALTH_VEIL') {
          const isStealth = effPreset === 'STEALTH_VEIL';
          if (gMesh && gMat) {
            const gs = (isStealth ? 1.05 : 0.92) + Math.sin(t * 3.2) * 0.08;
            gMesh.scale.set(gs, gs, 1);
            gMesh.position.y = 0.06;
            gMat.opacity = alphaBase * (isStealth ? 0.42 : 0.65);
          }
          if (hMesh) hMesh.visible = false;
          if (pMesh) pMesh.visible = false;
          for (let i = 0; i < PLAYER_EFFECT_ORB_SLOTS.length; i++) {
            const orb = effectOrbRefs.current[i];
            const oMat = effectOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const phase = (t * (isStealth ? 0.55 : 0.75) + i / 6) % 1;
            const ang = t * (isStealth ? 0.9 : 0.4) + i * ((Math.PI * 2) / 6);
            const r = 0.58 + Math.sin(i * 2.1) * 0.14;
            orb.position.set(Math.cos(ang) * r, 0.08 + phase * (isStealth ? 0.85 : 0.38), Math.sin(ang) * r);
            const os = Math.sin(phase * Math.PI) * 0.95;
            orb.scale.set(os, os, os);
            oMat.opacity = Math.sin(phase * Math.PI) * alphaBase * (isStealth ? 0.52 : 0.75);
          }
        } else if (effPreset === 'BOUNCE_LAUNCH') {
          const burst = Math.min(1, effProg * 1.6);
          if (gMesh && gMat) {
            const gs = 0.75 + burst * 1.65;
            gMesh.scale.set(gs, gs, 1);
            gMesh.position.y = 0.1;
            gMat.opacity = (1 - burst) * alphaBase * 0.9;
          }
          if (hMesh && hMat) {
            hMesh.visible = true;
            hMesh.position.y = 0.25 + burst * 1.3;
            hMesh.rotation.set(-Math.PI / 2, 0, t * 5);
            const hs = 0.85 + burst * 0.9;
            hMesh.scale.set(hs, hs, 1);
            hMat.opacity = (1 - burst) * alphaBase * 0.85;
          }
          if (pMesh) pMesh.visible = false;
          for (let i = 0; i < PLAYER_EFFECT_ORB_SLOTS.length; i++) {
            const orb = effectOrbRefs.current[i];
            const oMat = effectOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const ang = i * ((Math.PI * 2) / 6) + burst * 1.2;
            const r = 0.45 + burst * 0.75;
            orb.position.set(Math.cos(ang) * r, 0.15 + burst * 1.9, Math.sin(ang) * r);
            const os = (1 - burst * 0.6) * 1.1;
            orb.scale.set(os * 0.7, os * 1.6, os * 0.7);
            oMat.opacity = (1 - burst) * alphaBase * 0.95;
          }
        } else {
          // HARVEST_SPARKLE & SHIELD_BLESS
          const isBless = effPreset === 'SHIELD_BLESS';
          if (gMesh && gMat) {
            const gs = 0.95 + Math.sin(t * 5) * 0.12;
            gMesh.scale.set(gs, gs, 1);
            gMesh.position.y = 0.08;
            gMat.opacity = alphaBase * 0.62;
          }
          if (hMesh && hMat) {
            hMesh.visible = true;
            hMesh.position.y = isBless ? 1.05 + Math.sin(t * 4) * 0.12 : 0.35 + effProg * 1.5;
            hMesh.rotation.set(-Math.PI / 2, 0, t * 3.2);
            const hs = isBless ? 1.05 : 0.85 + effProg * 0.55;
            hMesh.scale.set(hs, hs, 1);
            hMat.opacity = alphaBase * 0.78;
          }
          if (pMesh && pMat) {
            pMesh.visible = isBless;
            if (isBless) {
              pMesh.position.y = 1.0;
              pMesh.scale.set(0.95, 1.05, 0.95);
              pMat.opacity = alphaBase * 0.2;
            }
          }
          for (let i = 0; i < PLAYER_EFFECT_ORB_SLOTS.length; i++) {
            const orb = effectOrbRefs.current[i];
            const oMat = effectOrbMatRefs.current[i];
            if (!orb || !oMat) continue;
            const ang = t * 3.4 + i * ((Math.PI * 2) / 6);
            const r = isBless ? 0.76 : 0.35 + effProg * 0.85;
            const yPos = isBless ? 0.8 + Math.sin(t * 4 + i) * 0.45 : 0.5 + effProg * 1.6 + (i % 2) * 0.22;
            orb.position.set(Math.cos(ang) * r, yPos, Math.sin(ang) * r);
            const os = (0.85 + Math.sin(t * 10 + i) * 0.25) * Math.min(1.4, effInt);
            orb.scale.set(os, os, os);
            orb.rotation.set(t * 3, t * 4, 0);
            oMat.opacity = alphaBase * 0.92;
          }
        }
      }
    }
  });

  return (
    <group>
      {/* Ground contact shadow disc (hidden while swimming in water) */}
      <mesh
        ref={shadowDiscRef}
        position={[0, 0.04, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={SHARED_SHADOW_DISC_GEO}
      >
        <meshBasicMaterial color="#1a2e12" transparent opacity={0.35} />
      </mesh>

      {/* Concentric water-surface ripple rings (visible only while swimming) */}
      <group ref={swimRippleGroupRef} visible={false} position={[0, 0.64, 0]}>
        <mesh
          ref={swimRipple1Ref}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_SWIM_RIPPLE_GEO}
          renderOrder={3}
        >
          <meshBasicMaterial
            ref={swimRipple1MatRef}
            color="#e0f2fe"
            transparent
            opacity={0.62}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh
          ref={swimRipple2Ref}
          position={[0, 0.005, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_SWIM_RIPPLE_GEO}
          renderOrder={3}
        >
          <meshBasicMaterial
            ref={swimRipple2MatRef}
            color="#bae6fd"
            transparent
            opacity={0.62}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Blinking 3D SOS Rescue Beacon (visible only while DOWNED awaiting teammate revive) */}
      <group ref={downedBeaconRef} visible={false} position={[0, 0.36, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} geometry={SHARED_DOWNED_RING_GEO}>
          <meshBasicMaterial
            ref={downedRingMatRef}
            color="#ff2d55"
            transparent
            opacity={0.85}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh
          ref={downedPulseRef}
          position={[0, 0.02, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_DOWNED_PULSE_GEO}
        >
          <meshBasicMaterial
            ref={downedPulseMatRef}
            color="#fbbf24"
            transparent
            opacity={0.75}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 1.1, 0]} geometry={SHARED_DOWNED_PILLAR_GEO}>
          <meshBasicMaterial
            ref={downedPillarMatRef}
            color="#ff2d55"
            transparent
            opacity={0.28}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Pooled 3D Player Interaction VFX (visible only when triggered by a Map Asset) */}
      <group ref={effectGroupRef} visible={false}>
        <mesh
          ref={effectGroundRef}
          position={[0, 0.08, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_EFFECT_GROUND_RING_GEO}
          renderOrder={4}
        >
          <meshBasicMaterial
            ref={effectGroundMatRef}
            color="#34d399"
            transparent
            opacity={0.6}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh
          ref={effectHaloRef}
          position={[0, 0.9, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_EFFECT_HALO_RING_GEO}
          renderOrder={4}
        >
          <meshBasicMaterial
            ref={effectHaloMatRef}
            color="#34d399"
            transparent
            opacity={0.75}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh
          ref={effectPillarRef}
          position={[0, 0.95, 0]}
          geometry={SHARED_EFFECT_PILLAR_GEO}
          renderOrder={3}
        >
          <meshBasicMaterial
            ref={effectPillarMatRef}
            color="#34d399"
            transparent
            opacity={0.18}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        {PLAYER_EFFECT_ORB_SLOTS.map((idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              effectOrbRefs.current[idx] = el;
            }}
            geometry={SHARED_EFFECT_ORB_GEO}
            renderOrder={5}
          >
            <meshBasicMaterial
              ref={(el) => {
                effectOrbMatRefs.current[idx] = el;
              }}
              color="#34d399"
              transparent
              opacity={0.85}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>

      {/* Subtle Stealth Foot Ring (always visible through bush foliage for local/spectated stealthed player) */}
      <mesh
        ref={stealthRingRef}
        visible={false}
        position={[0, 0.06, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={SHARED_STEALTH_RING_GEO}
        renderOrder={11}
      >
        <meshBasicMaterial
          ref={stealthRingMatRef}
          color="#2dd4bf"
          transparent
          opacity={0.38}
          side={THREE.DoubleSide}
          depthTest={false}
          depthWrite={false}
        />
      </mesh>

      {/* Multi-Layer Data-Driven Character Skin VFX Aura + Movement Trail */}
      {skinVfx && skinVfx.auraPreset !== 'NONE' && (
        <CharacterSkinVfxRig
          skinVfx={skinVfx}
          getMotionState={() => ({
            isMoving: animInputRef.current.speedRatio > 0.2,
            isDodging: animInputRef.current.state === 'DODGE',
          })}
        />
      )}

      {/* Articulated Joint-Separated player.glb (PlayerRoot -> Body, Head, Arm_L, Arm_R -> Weapon, Leg_L, Leg_R) */}
      <primitive object={rig.scene} />
    </group>
  );
}

useGLTF.preload(PLAYER_GLB_PATH);
useGLTF.preload(BOW_GLB_PATH);
useGLTF.preload(TORCH_GLB_PATH);
