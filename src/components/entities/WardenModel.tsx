import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { Rarity, WeaponType } from '../../types/game';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import { useGameStore } from '../../store/useGameStore';
import type { PlayerEffectBodyAnim, PlayerEffectPreset } from '../../../shared/mapAssetTypes.mjs';

const PLAYER_GLB_PATH = '/models/player.glb';
const BOW_GLB_PATH = '/models/weapon_bow.glb';
const TORCH_GLB_PATH = '/models/torch.glb';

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
const PLAYER_EFFECT_ORB_SLOTS = [0, 1, 2, 3, 4, 5];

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
  /** 0..1 progress across active Dodge Roll (0 -> 2π) */
  dodgeProgress: number;
  hurtFlash: boolean;
  isStealthed: boolean;
  isSwimming?: boolean;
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
  bowColor: string;
  bowRarity?: Rarity;
  castShadows?: boolean;
  animInputRef: React.MutableRefObject<WardenAnimInput>;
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
  bowColor,
  bowRarity = 'COMMON',
  castShadows = true,
  animInputRef,
}: WardenModelProps) {
  const playerScene = useResolvedAssetScene('player');
  const bowScene = useResolvedAssetScene('weapon_bow');
  const torchScene = useResolvedAssetScene('torch');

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
    const head = p.clone.getObjectByName('Head') ?? null;
    const armL = p.clone.getObjectByName('Arm_L') ?? null;
    const armR = p.clone.getObjectByName('Arm_R') ?? null;
    const weapon = p.clone.getObjectByName('Weapon') ?? null;
    const legL = p.clone.getObjectByName('Leg_L') ?? null;
    const legR = p.clone.getObjectByName('Leg_R') ?? null;

    // Ensure Leg_L & Leg_R follow Body (pelvis) even on legacy custom player .glb skins
    if (body) {
      p.clone.updateMatrixWorld(true);
      if (legL && legL.parent !== body) body.attach(legL);
      if (legR && legR.parent !== body) body.attach(legR);
    }

    // Attach optional bow mesh directly to Arm_R at Weapon's palm grip position so it follows arm aim
    const bowHolder = new THREE.Group();
    bowHolder.name = 'BowHolder';
    if (weapon) {
      bowHolder.position.copy(weapon.position);
    } else {
      bowHolder.position.set(-0.04, -0.46, 0.02);
    }
    bowHolder.rotation.set(Math.PI / 2, 0, 0);
    bowHolder.visible = false;
    bowHolder.add(b.clone);
    if (armR) {
      armR.add(bowHolder);
    }

    // Attach Torch directly onto left arm (Arm_L) at left palm grip
    const torchHolder = new THREE.Group();
    torchHolder.name = 'TorchHolder';
    torchHolder.position.set(0.05, -0.44, 0.14);
    torchHolder.rotation.set(0.45, 0, -0.1);
    torchHolder.visible = false;
    torchHolder.add(tc.clone);
    if (armL) {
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
      head,
      armL,
      armR,
      weapon,
      legL,
      legR,
      bowHolder,
      torchHolder,
      torchFlame,
      bodyBaseY,
      cloakMats,
      swordBladeMats,
      bowWoodMats,
      allStdMats,
      allMeshes,
      ownedMats: [...p.materials, ...b.materials, ...tc.materials],
    };
  }, [playerScene, bowScene, torchScene, castShadows]);

  // Apply chosen Co-op / Solo cloak color
  useEffect(() => {
    for (const m of rig.cloakMats) {
      m.color.set(cloakColor);
    }
  }, [cloakColor, rig.cloakMats]);

  // Apply equipped melee weapon color, glow & Greatsword size directly onto GLB's "Weapon" node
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

  // Apply equipped bow tint & Epic glow
  useEffect(() => {
    const isEpic = bowRarity === 'EPIC';
    for (const m of rig.bowWoodMats) {
      m.color.set(bowColor);
      m.emissive.set(isEpic ? '#a855f7' : '#000000');
      m.emissiveIntensity = isEpic ? 0.85 : 0;
    }
  }, [bowColor, bowRarity, rig.bowWoodMats]);

  // Cleanup owned materials on unmount
  useEffect(() => {
    return () => {
      for (const m of rig.ownedMats) m.dispose();
    };
  }, [rig.ownedMats]);

  // Procedural Articulated Joint Animation Loop (zero useState, zero new THREE.Vector3)
  useFrame((state, rawDelta) => {
    if (useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;
    const input = animInputRef.current;

    const { body, head, armL, armR, weapon, legL, legR, bowHolder, bodyBaseY } = rig;

    const isSwimming = Boolean(input.isSwimming) && input.state !== 'DEAD';

    // Toggle sword vs bow visibility on Arm_R (completely hidden while swimming!)
    if (weapon) weapon.visible = !input.usingBow && !isSwimming;
    bowHolder.visible = input.usingBow && !isSwimming;
    if (shadowDiscRef.current) {
      shadowDiscRef.current.visible = !isSwimming;
    }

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
        armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.35, 10, dt);
      }
      if (armR) {
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, 0, 10, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.35, 10, dt);
      }
    } else if (isSwimming) {
      // Swimming procedural animation: forward strokes when moving, gentle water-treading when idle
      const isMovingInWater = input.speedRatio > 0.12;
      if (isMovingInWater) {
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
          armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.58 + Math.cos(st) * 0.34, 14, dt);
        }
        if (armR) {
          armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -1.25 - Math.sin(st) * 0.85, 14, dt);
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
          armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.65 + Math.cos(st) * 0.22, 10, dt);
        }
        if (armR) {
          armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -0.32 - Math.sin(st) * 0.25, 10, dt);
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
        armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.2, 20, dt);
      }
      if (armR) {
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -0.65, 20, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.2, 20, dt);
      }
      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, -0.58, 22, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -0.42, 22, dt);
      if (head) head.rotation.x = THREE.MathUtils.damp(head.rotation.x, 0.35, 20, dt);
    } else if (input.state === 'ATTACK') {
      // 3. Attack: fast smooth Arm_R swing (-1.5 -> +1.2 rad) + Body.rotation.y slash twist
      if (input.usingBow) {
        if (armR) {
          armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -1.48, 22, dt);
          armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, 0.08, 18, dt);
        }
        if (armL) {
          armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, -1.25, 20, dt);
          armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, -0.18, 18, dt);
        }
        if (body) {
          body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0.25, 16, dt);
          body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.06, 14, dt);
          body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 14, dt);
          body.position.y = THREE.MathUtils.damp(body.position.y, bodyBaseY, 14, dt);
        }
      } else {
        const p = Math.max(0, Math.min(1, input.attackProgress));
        // Smooth ease-out curve for crisp sword arc (-1.5 rad -> +1.2 rad)
        const eased = 1 - Math.pow(1 - p, 2.2);
        const dir = input.comboStep % 2 === 0 ? -1 : 1;
        const targetArmRX = THREE.MathUtils.lerp(-1.5, 1.2, eased);
        const targetArmRZ = dir > 0 ? THREE.MathUtils.lerp(-0.45, 0.35, eased) : THREE.MathUtils.lerp(0.45, -0.35, eased);
        const targetBodyY = THREE.MathUtils.lerp(0.42 * dir, -0.38 * dir, eased);

        if (armR) {
          armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, targetArmRX, 28, dt);
          armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, targetArmRZ, 24, dt);
        }
        if (armL) {
          armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, 0.45, 18, dt);
          armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.22, 18, dt);
        }
        if (body) {
          body.rotation.y = THREE.MathUtils.damp(body.rotation.y, targetBodyY, 22, dt);
          body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.16, 18, dt);
          body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 14, dt);
          body.position.y = THREE.MathUtils.damp(body.position.y, bodyBaseY - 0.02, 16, dt);
        }
        if (head) {
          head.rotation.y = THREE.MathUtils.damp(head.rotation.y, -targetBodyY * 0.65, 20, dt);
          head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.06, 16, dt);
        }
      }

      // Legs still stride softly if player nudges during attack, otherwise athletic combat stance
      if (input.speedRatio > 0.1) {
        runPhaseRef.current += dt * Math.max(6, input.speedRatio * 12);
        const rt = runPhaseRef.current;
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, Math.sin(rt) * 0.45, 14, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -Math.sin(rt) * 0.45, 14, dt);
      } else {
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, -0.24, 14, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, 0.26, 14, dt);
      }
    } else if (input.state === 'RUN') {
      // 2. Run: frequency proportional to movement speed (t = elapsedTime * 12 at full run) + smooth stealth crouch
      const speedMult = Math.max(0.55, Math.min(1.4, input.speedRatio));
      runPhaseRef.current += dt * (12 * speedMult);
      const rt = runPhaseRef.current;
      const strideAmp = 0.72 * (1 - 0.16 * sb);

      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, Math.sin(rt) * strideAmp + effLegLX, 18, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -Math.sin(rt) * strideAmp + effLegRX, 18, dt);
      if (armL) {
        const torchLift = input.torchActive ? -0.58 : -0.16 * sb;
        armL.rotation.x = THREE.MathUtils.damp(
          armL.rotation.x,
          torchLift - Math.sin(rt) * (input.torchActive ? 0.22 : 0.6 * (1 - 0.2 * sb)) + effArmLX,
          18,
          dt
        );
        armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.04 - 0.06 * sb + effArmLZ, 12, dt);
      }
      if (armR) {
        armR.rotation.x = THREE.MathUtils.damp(
          armR.rotation.x,
          -0.16 * sb + Math.sin(rt) * 0.6 * (1 - 0.2 * sb) + effArmRX,
          18,
          dt
        );
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.04 + 0.06 * sb + effArmRZ, 12, dt);
      }
      if (body) {
        body.position.y = THREE.MathUtils.damp(
          body.position.y,
          bodyBaseY - 0.06 * sb + Math.abs(Math.sin(rt)) * 0.08 + effBodyY,
          18,
          dt
        );
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.12 + 0.08 * sb + effBodyRotX, 12, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, Math.sin(rt) * 0.06 + effBodyRotY, 12, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, effBodyRotZ, 12, dt);
      }
      if (head) {
        head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.08 - 0.06 * sb, 12, dt);
        head.rotation.y = THREE.MathUtils.damp(head.rotation.y, 0, 12, dt);
      }
    } else {
      // 1. Idle: gentle breathing + stable non-accumulating stealth crouch stance
      if (body) {
        body.position.y = THREE.MathUtils.damp(
          body.position.y,
          bodyBaseY - 0.08 * sb + Math.sin(t * 3) * 0.028 + effBodyY,
          10,
          dt
        );
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.16 * sb + effBodyRotX, 12, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, effBodyRotY, 12, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, effBodyRotZ, 12, dt);
      }
      const idleSway = Math.sin(t * 2.4) * 0.05;
      if (armL) {
        armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, (input.torchActive ? -0.62 : -0.18 * sb) + effArmLX, 12, dt);
        armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.05 - 0.06 * sb + idleSway + effArmLZ, 10, dt);
      }
      if (armR) {
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, -0.18 * sb + effArmRX, 12, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.05 + 0.06 * sb - idleSway + effArmRZ, 10, dt);
      }
      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, -0.22 * sb + effLegLX, 12, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, 0.16 * sb + effLegRX, 12, dt);
      if (head) {
        head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.1 * sb + Math.sin(t * 1.5) * 0.025, 10, dt);
        head.rotation.y = THREE.MathUtils.damp(head.rotation.y, 0, 12, dt);
      }
    }

    // Torch attachment visibility & Flame flicker animation (zero allocations!)
    const torchStrength = input.torchActive ? Math.max(0, Math.min(1, input.torchStrength ?? 1)) : 0;
    rig.torchHolder.visible = torchStrength > 0.01 && input.state !== 'DEAD' && !isSwimming;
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

    // Elevate renderOrder while stealthed so the translucent local character always renders cleanly over faded bushes
    const desiredRenderOrder = sb > 0.05 ? 12 : 0;
    for (let i = 0; i < rig.allMeshes.length; i++) {
      rig.allMeshes[i].renderOrder = desiredRenderOrder;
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

    // Animate concentric water-surface ripple rings ONLY while swimming (zero cost otherwise)
    if (swimRippleGroupRef.current) {
      swimRippleGroupRef.current.visible = isSwimming;
      if (isSwimming) {
        const rate = input.speedRatio > 0.12 ? 1.15 : 0.62;
        const p1 = (t * rate) % 1;
        const p2 = (t * rate + 0.5) % 1;
        if (swimRipple1Ref.current) {
          const s1 = 0.85 + p1 * 1.45;
          swimRipple1Ref.current.scale.set(s1, s1, 1);
        }
        if (swimRipple1MatRef.current) {
          swimRipple1MatRef.current.opacity = (1 - p1) * 0.68;
        }
        if (swimRipple2Ref.current) {
          const s2 = 0.85 + p2 * 1.45;
          swimRipple2Ref.current.scale.set(s2, s2, 1);
        }
        if (swimRipple2MatRef.current) {
          swimRipple2MatRef.current.opacity = (1 - p2) * 0.68;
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

      {/* Articulated Joint-Separated player.glb (PlayerRoot -> Body, Head, Arm_L, Arm_R -> Weapon, Leg_L, Leg_R) */}
      <primitive object={rig.scene} />
    </group>
  );
}

useGLTF.preload(PLAYER_GLB_PATH);
useGLTF.preload(BOW_GLB_PATH);
useGLTF.preload(TORCH_GLB_PATH);
