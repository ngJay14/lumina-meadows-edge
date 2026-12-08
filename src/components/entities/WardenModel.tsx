import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { Rarity, WeaponType } from '../../types/game';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import { useGameStore } from '../../store/useGameStore';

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
const SHARED_SHADOW_DISC_GEO = new THREE.CircleGeometry(0.58, 12);
const SHARED_SWIM_RIPPLE_GEO = new THREE.RingGeometry(0.42, 0.56, 24);
const SHARED_DOWNED_RING_GEO = new THREE.RingGeometry(0.84, 1.06, 24);
const SHARED_DOWNED_PULSE_GEO = new THREE.RingGeometry(0.88, 1.0, 24);
const SHARED_DOWNED_PILLAR_GEO = new THREE.CylinderGeometry(0.18, 0.42, 2.2, 10, 1, true);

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

    if (input.state === 'DEAD') {
      if (body) {
        body.position.y = THREE.MathUtils.damp(body.position.y, 0.22, 8, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, Math.PI / 2, 8, dt);
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0, 8, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 8, dt);
      }
      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, 0, 10, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, 0, 10, dt);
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
      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, 0.65, 20, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -0.55, 20, dt);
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

      // Legs still stride softly if player nudges during attack, otherwise plant firmly
      if (input.speedRatio > 0.1) {
        runPhaseRef.current += dt * Math.max(6, input.speedRatio * 12);
        const rt = runPhaseRef.current;
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, Math.sin(rt) * 0.4, 14, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -Math.sin(rt) * 0.4, 14, dt);
      } else {
        if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, -0.18, 14, dt);
        if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, 0.22, 14, dt);
      }
    } else if (input.state === 'RUN') {
      // 2. Run: frequency proportional to movement speed (t = elapsedTime * 12 at full run)
      const speedMult = Math.max(0.55, Math.min(1.4, input.speedRatio));
      runPhaseRef.current += dt * (12 * speedMult);
      const rt = runPhaseRef.current;

      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, Math.sin(rt) * 0.7, 18, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, -Math.sin(rt) * 0.7, 18, dt);
      if (armL) {
        const torchLift = input.torchActive ? -0.58 : 0;
        armL.rotation.x = THREE.MathUtils.damp(
          armL.rotation.x,
          torchLift - Math.sin(rt) * (input.torchActive ? 0.22 : 0.6),
          18,
          dt
        );
        armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.04, 12, dt);
      }
      if (armR) {
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, Math.sin(rt) * 0.6, 18, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.04, 12, dt);
      }
      if (body) {
        body.position.y = THREE.MathUtils.damp(
          body.position.y,
          bodyBaseY + Math.abs(Math.sin(rt)) * 0.08,
          18,
          dt
        );
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.12, 12, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, Math.sin(rt) * 0.06, 12, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 12, dt);
      }
      if (head) {
        head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.08, 12, dt);
        head.rotation.y = THREE.MathUtils.damp(head.rotation.y, 0, 12, dt);
      }
    } else {
      // 1. Idle: gentle breathing on Body.position.y + subtle Arm Z sway (±0.05 rad) + smooth damp to 0
      if (body) {
        body.position.y = THREE.MathUtils.damp(
          body.position.y,
          bodyBaseY + Math.sin(t * 3) * 0.03,
          10,
          dt
        );
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0, 12, dt);
        body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 12, dt);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 12, dt);
      }
      const idleSway = Math.sin(t * 2.4) * 0.05;
      if (armL) {
        armL.rotation.x = THREE.MathUtils.damp(armL.rotation.x, input.torchActive ? -0.62 : 0, 12, dt);
        armL.rotation.z = THREE.MathUtils.damp(armL.rotation.z, 0.05 + idleSway, 10, dt);
      }
      if (armR) {
        armR.rotation.x = THREE.MathUtils.damp(armR.rotation.x, 0, 12, dt);
        armR.rotation.z = THREE.MathUtils.damp(armR.rotation.z, -0.05 - idleSway, 10, dt);
      }
      if (legL) legL.rotation.x = THREE.MathUtils.damp(legL.rotation.x, 0, 12, dt);
      if (legR) legR.rotation.x = THREE.MathUtils.damp(legR.rotation.x, 0, 12, dt);
      if (head) {
        head.rotation.x = THREE.MathUtils.damp(head.rotation.x, Math.sin(t * 1.5) * 0.025, 10, dt);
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

    const blinkOpacity = isDowned
      ? 0.42 + 0.58 * downedWave
      : isProtected
      ? 0.34 + 0.38 * (0.5 + 0.5 * Math.sin(t * 24))
      : input.isStealthed
      ? 0.56
      : 1.0;

    for (let i = 0; i < rig.allStdMats.length; i++) {
      rig.allStdMats[i].opacity = blinkOpacity;
    }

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
      : COLOR_BLACK;

    const targetEmissiveIntensity = input.hurtFlash
      ? 0.9
      : isDowned
      ? 0.35 + downedWave * 1.15
      : isProtected
      ? 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(t * 24))
      : isDodging
      ? 0.45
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

      {/* Articulated Joint-Separated player.glb (PlayerRoot -> Body, Head, Arm_L, Arm_R -> Weapon, Leg_L, Leg_R) */}
      <primitive object={rig.scene} />
    </group>
  );
}

useGLTF.preload(PLAYER_GLB_PATH);
useGLTF.preload(BOW_GLB_PATH);
useGLTF.preload(TORCH_GLB_PATH);
