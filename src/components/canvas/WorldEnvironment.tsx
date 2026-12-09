import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { BallCollider, CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  createRng,
  getActiveBossArenas,
  getActiveBushes,
  getActiveForgeAltars,
  getActiveMudPuddles,
  getActiveWindShrines,
  getActiveWorldHalfSize,
  getActiveWorldProps,
  getRoadCenterX,
  getRoadHalfWidth,
  PLAYER_BODY_RADIUS,
  SHRINE_RADIUS,
  SHRINE_WALL_RADIUS,
  SIGNPOST_POS,
  START_CHEST_POS,
  StealthBush,
} from '../../data/worldLayout';
import { BossArena, MudPuddle } from '../../types/game';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { useResolvedAssetScene } from '../../store/useAssetStore';
import { getGraphicsConfig } from '../../utils/graphicsQuality';
import { useMobileEnv } from '../../utils/mobile';
import { InteractiveGrass } from './InteractiveGrass';
import { BiomeGroundMesh, WorldWaterwaysAndBridges } from './WorldBiomeTerrainAndWater';
import { DynamicMapAssetsRenderer } from './DynamicMapAssetsRenderer';
import { useMapAssetStore } from '../../store/useMapAssetStore';
import { sampleLiveBiomeAt } from '../../data/worldRegionsStore';
import { tr } from '../../i18n/translations';
import {
  getOrBuildLazyFlowerChunk,
  getStreamConfig,
  getStreamFocusXZ,
  MAP_CHUNK_SIZE,
  partitionWorldIntoChunks,
  useStreamedChunkKeys,
  WorldChunkData,
} from '../../utils/mapStreamer';

const PINE_TREE_GLB = '/models/prop_pine_tree.glb';
const OAK_TREE_GLB = '/models/prop_oak_tree.glb';
const ROCK_GLB = '/models/prop_rock.glb';
const RUIN_ARCH_GLB = '/models/prop_ruin_arch.glb';
const MUSHROOM_GLB = '/models/prop_mushroom_cluster.glb';
const FLOWER_BUSH_GLB = '/models/prop_flower_bush.glb';
const MOUNTAIN_RIDGE_GLB = '/models/prop_mountain_ridge.glb';
const FENCE_GLB = '/models/prop_fence.glb';
const CHEST_GLB = '/models/prop_chest.glb';
const SHRINE_GLB = '/models/prop_shrine.glb';
const PILLAR_GLB = '/models/prop_pillar.glb';
const STEALTH_BUSH_GLB = '/models/stealth_bush.glb';
const MUD_PUDDLE_GLB = '/models/mud_puddle.glb';

function enableShadowsFlat(root: THREE.Object3D): void {
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      const setupMat = (mat: THREE.Material) => {
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.flatShading = false;
        }
      };
      if (Array.isArray(m.material)) m.material.forEach(setupMat);
      else if (m.material) setupMat(m.material);
    }
  });
}

function buildDirtRoadGeometry(): THREE.BufferGeometry {
  const segments = 64;
  const zStart = 32.5;
  const zEnd = -15.5;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = THREE.MathUtils.lerp(zStart, zEnd, t);
    const cx = getRoadCenterX(z);
    const hw = getRoadHalfWidth(z);
    positions.push(cx - hw, 0.03, z);
    positions.push(cx + hw, 0.03, z);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface InstancedTransform {
  position: [number, number, number];
  rotationY: number;
  scale: [number, number, number];
}

interface ExtractedMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
  ownedMats: THREE.Material[];
}

function extractGltfMeshParts(
  sourceScene: THREE.Object3D,
  useLightMaterials = false
): ExtractedMeshPart[] {
  sourceScene.updateWorldMatrix(true, true);
  const rootInv = sourceScene.matrixWorld.clone().invert();
  const parts: ExtractedMeshPart[] = [];

  sourceScene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const ownedMats: THREE.Material[] = [];
      const cloneMat = (m: THREE.Material) => {
        if (useLightMaterials && m instanceof THREE.MeshStandardMaterial) {
          // Lightweight Lambert shader on ECO / Mobile (Spec B.5: ~65% cheaper fragment shading!)
          const lambert = new THREE.MeshLambertMaterial({
            color: m.color.clone(),
            map: m.map,
            emissive: m.emissive.clone(),
            emissiveIntensity: m.emissiveIntensity,
            transparent: m.transparent,
            opacity: m.opacity,
            side: m.side,
            flatShading: false,
          });
          ownedMats.push(lambert);
          return lambert;
        }
        const copy = m.clone();
        if (copy instanceof THREE.MeshStandardMaterial) {
          copy.flatShading = false;
          copy.needsUpdate = true;
        }
        ownedMats.push(copy);
        return copy;
      };
      const material = Array.isArray(mesh.material)
        ? mesh.material.map(cloneMat)
        : cloneMat(mesh.material);
      const localMatrix = rootInv.clone().multiply(mesh.matrixWorld);
      parts.push({
        geometry: mesh.geometry,
        material,
        localMatrix,
        ownedMats,
      });
    }
  });

  return parts;
}

/**
 * Renders N instances of pre-extracted GLB mesh parts inside a single spatial chunk
 * with tight boundingSphere + frustumCulled={true} so offscreen chunks cost zero draw calls.
 */
function InstancedChunkParts({
  parts,
  transforms,
  centerX,
  centerZ,
  castShadow,
  receiveShadow,
  boundingRadius = MAP_CHUNK_SIZE * 0.92,
  frustumCulled = true,
  biomeTint = false,
}: {
  parts: ExtractedMeshPart[];
  transforms: InstancedTransform[];
  centerX: number;
  centerZ: number;
  castShadow: boolean;
  receiveShadow: boolean;
  boundingRadius?: number;
  frustumCulled?: boolean;
  biomeTint?: boolean;
}) {
  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  useEffect(() => {
    if (transforms.length === 0) return;
    const dummy = new THREE.Object3D();
    const composed = new THREE.Matrix4();
    const white = new THREE.Color('#ffffff');
    const tmpColor = new THREE.Color();
    const sphere = new THREE.Sphere(
      new THREE.Vector3(centerX, 3.0, centerZ),
      boundingRadius
    );

    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const imesh = meshRefs.current[pIdx];
      if (!imesh) continue;
      const localMat = parts[pIdx].localMatrix;

      for (let i = 0; i < transforms.length; i++) {
        const trItem = transforms[i];
        dummy.position.set(trItem.position[0], trItem.position[1], trItem.position[2]);
        dummy.rotation.set(0, trItem.rotationY, 0);
        dummy.scale.set(trItem.scale[0], trItem.scale[1], trItem.scale[2]);
        dummy.updateMatrix();
        composed.multiplyMatrices(dummy.matrix, localMat);
        imesh.setMatrixAt(i, composed);

        if (biomeTint) {
          const b = sampleLiveBiomeAt(trItem.position[0], trItem.position[2]);
          tmpColor.set(b.primaryRegion.theme.foliageTint || '#ffffff');
          tmpColor.lerp(white, 0.42);
          imesh.setColorAt(i, tmpColor);
        }
      }
      imesh.count = transforms.length;
      imesh.instanceMatrix.needsUpdate = true;
      if (biomeTint && imesh.instanceColor) {
        imesh.instanceColor.needsUpdate = true;
      }
      imesh.boundingSphere = sphere;
    }
  }, [parts, transforms, centerX, centerZ, boundingRadius, biomeTint]);

  if (transforms.length === 0) return null;

  return (
    <group>
      {parts.map((part, idx) => (
        <instancedMesh
          key={`${idx}-${transforms.length}`}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[part.geometry, part.material, transforms.length]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
          frustumCulled={frustumCulled}
        />
      ))}
    </group>
  );
}

function RoadLanternVisual({
  position,
  rotationY,
  castShadow,
}: {
  position: [number, number, number];
  rotationY: number;
  castShadow: boolean;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 1.25, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.09, 0.13, 2.5, 6]} />
        <meshStandardMaterial color="#5c3d24" flatShading roughness={0.9} />
      </mesh>
      <mesh position={[0.32, 2.38, 0]} castShadow={castShadow}>
        <boxGeometry args={[0.72, 0.1, 0.1]} />
        <meshStandardMaterial color="#5c3d24" flatShading roughness={0.9} />
      </mesh>
      <mesh position={[0.58, 2.08, 0]}>
        <octahedronGeometry args={[0.24, 0]} />
        <meshStandardMaterial
          color="#ffd166"
          emissive="#ff9f1c"
          emissiveIntensity={2.2}
          flatShading
        />
      </mesh>
    </group>
  );
}

function StarterChest() {
  const scene = useResolvedAssetScene('prop_chest');
  const chestOpened = useGameStore((s) => s.chestOpened);
  const nearbyChest = useGameStore((s) => s.nearbyChest);
  const language = useGameStore((s) => s.language);

  const { clonedChest, lidObj } = useMemo(() => {
    const c = scene.clone(true);
    enableShadowsFlat(c);
    const lid = c.getObjectByName('Chest_Lid') ?? null;
    return { clonedChest: c, lidObj: lid };
  }, [scene]);

  useFrame((_, rawDelta) => {
    if (!lidObj || useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    // Chest_Lid origin is positioned right at the rear hinge edge (-Z in glTF), so -X rotates lid open upward!
    const targetRot = chestOpened ? -Math.PI * 0.56 : 0;
    lidObj.rotation.x = THREE.MathUtils.damp(lidObj.rotation.x, targetRot, 7.5, dt);
  });

  return (
    <RigidBody type="fixed" position={START_CHEST_POS} colliders={false}>
      <CuboidCollider args={[0.65, 0.5, 0.5]} position={[0, 0.5, 0]} />
      <group rotation={[0, -0.55, 0]} scale={1.18}>
        <primitive object={clonedChest} />

        {/* Subtle golden beacon floating above chest while unopened */}
        {!chestOpened && (
          <mesh position={[0, 1.25, 0]}>
            <octahedronGeometry args={[0.14, 0]} />
            <meshStandardMaterial
              color="#fde047"
              emissive="#f59e0b"
              emissiveIntensity={2.0}
              flatShading
            />
          </mesh>
        )}

        {!chestOpened && nearbyChest && (
          <Html position={[0, 1.75, 0]} center distanceFactor={14} zIndexRange={[10, 0]}>
            <div className="px-2.5 py-1 rounded-md bg-stone-950/90 border border-amber-400/70 text-amber-200 text-xs font-semibold whitespace-nowrap shadow-lg">
              <span className="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-amber-500/30 border border-amber-400 text-amber-100 font-bold">
                F
              </span>
              {tr(language, 'Mở Rương Tiếp Tế', 'Open Supply Chest')}
            </div>
          </Html>
        )}
      </group>
    </RigidBody>
  );
}

function GuideSignpost() {
  const language = useGameStore((s) => s.language);
  const { isTouchDevice, isCompactLandscape } = useMobileEnv();
  const compact = isTouchDevice || isCompactLandscape;

  return (
    <RigidBody type="fixed" position={SIGNPOST_POS} colliders={false}>
      <CylinderCollider args={[1.0, 0.2]} position={[0, 1.0, 0]} />
      <group rotation={[0, 0.45, 0]}>
        <mesh position={[0, 0.95, 0]} castShadow>
          <cylinderGeometry args={[0.11, 0.14, 1.9, 6]} />
          <meshStandardMaterial color="#6e472b" flatShading />
        </mesh>
        <mesh position={[0, 1.6, 0.06]} castShadow>
          <boxGeometry args={[1.5, 0.85, 0.12]} />
          <meshStandardMaterial color="#9e6d43" flatShading />
        </mesh>
        <Html
          position={[0, compact ? 2.25 : 2.5, 0]}
          center
          distanceFactor={compact ? 8.2 : 12.5}
          zIndexRange={[10, 0]}
        >
          <div
            className={`rounded-lg bg-stone-950/82 border border-amber-500/45 text-stone-100 leading-tight shadow-md text-center pointer-events-none select-none ${
              compact
                ? 'px-1.5 py-0.5 text-[8px] max-w-[140px]'
                : 'px-2.5 py-1 text-[10px] whitespace-nowrap'
            }`}
          >
            <div
              className={`font-display text-amber-300 font-bold tracking-wide ${
                compact ? 'text-[9px]' : 'text-[11px]'
              }`}
            >
              {tr(language, 'ĐƯỜNG ĐỒNG CỎ ↑', 'MEADOW ROAD ↑')}
            </div>
            <div className="text-stone-300">
              {compact
                ? tr(language, 'Joystick • Giữ nút để ngắm', 'Joystick • Hold to Aim')
                : tr(
                    language,
                    'WASD Di chuyển • Giữ Chuột ngắm đánh • Space Né',
                    'WASD Move • Hold Mouse Aim • Space Dodge'
                  )}
            </div>
          </div>
        </Html>
      </group>
    </RigidBody>
  );
}

function SpiritShrineArena({ arena }: { arena: BossArena }) {
  const shrineScene = useResolvedAssetScene('prop_shrine');
  const bossEntry = useGameStore((s) =>
    s.bosses.find((b) => b.id === arena.arenaId)
  );
  const globalShrineLit = useGameStore((s) => s.shrineLit);
  const bossActive = Boolean(bossEntry?.active && !bossEntry?.defeated);
  const shrineLit = Boolean(bossEntry?.defeated) || globalShrineLit;
  const ringRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  const { clonedShrine, crystalObj, crystalBaseY, crystalMats, ownedMats } = useMemo(() => {
    const c = shrineScene.clone(true);
    const allMats: THREE.Material[] = [];
    const cMats: THREE.MeshStandardMaterial[] = [];

    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const cloneOne = (m: THREE.Material) => {
          const copy = m.clone();
          allMats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            if (copy.name.includes('Shrine_Crystal')) {
              cMats.push(copy);
            }
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneOne)
          : cloneOne(mesh.material);
      }
    });

    const crystal = c.getObjectByName('Shrine_Crystal') ?? null;
    const baseY = crystal ? crystal.position.y : 1.9;
    return {
      clonedShrine: c,
      crystalObj: crystal,
      crystalBaseY: baseY,
      crystalMats: cMats,
      ownedMats: allMats,
    };
  }, [shrineScene]);

  useEffect(() => {
    return () => {
      for (const m of ownedMats) m.dispose();
    };
  }, [ownedMats]);

  useFrame((state, rawDelta) => {
    if (useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;
    if (crystalObj) {
      crystalObj.position.y = crystalBaseY + Math.sin(t * (shrineLit ? 2.6 : 1.5)) * 0.16;
      crystalObj.rotation.y += dt * (shrineLit ? 1.8 : 0.55);
    }
    for (const cm of crystalMats) {
      cm.color.set(shrineLit ? '#fef08a' : bossActive ? '#ff6b6b' : '#cbd5e1');
      cm.emissive.set(shrineLit ? '#f59e0b' : bossActive ? '#ef4444' : '#64748b');
      cm.emissiveIntensity = shrineLit ? 4.5 : bossActive ? 2.2 : 0.75;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = t * (shrineLit ? 0.6 : 0.15);
    }
    if (lightRef.current) {
      const obs = gameRefs.playerVisualPosition;
      const dx = arena.center[0] - obs.x;
      const dz = arena.center[1] - 9.8 - obs.z;
      const lightNear = dx * dx + dz * dz <= 36 * 36;
      lightRef.current.visible = lightNear;
      if (lightNear) {
        const targetIntensity = shrineLit ? 48 : bossActive ? 24 : 10;
        lightRef.current.intensity = THREE.MathUtils.damp(
          lightRef.current.intensity,
          targetIntensity,
          2.8,
          dt
        );
      }
    }
  });

  const runeColor = shrineLit ? '#facc15' : bossActive ? '#ff595e' : '#64748b';

  return (
    <group position={[arena.center[0], 0, arena.center[1]]}>
      {/* Ancient circular stone floor */}
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <cylinderGeometry args={[SHRINE_RADIUS, SHRINE_RADIUS + 0.55, 0.12, 20]} />
        <meshStandardMaterial color="#7d8487" flatShading roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[SHRINE_RADIUS - 2.6, SHRINE_RADIUS - 2.4, 0.08, 16]} />
        <meshStandardMaterial color="#8f979a" flatShading roughness={0.92} />
      </mesh>

      {/* Center glowing rune circle */}
      <mesh ref={ringRef} position={[0, 0.13, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.7, 3.25, 24]} />
        <meshStandardMaterial
          color={runeColor}
          emissive={runeColor}
          emissiveIntensity={shrineLit ? 2.4 : bossActive ? 1.8 : 0.45}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.125, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[9.5, 9.85, 32]} />
        <meshStandardMaterial
          color={runeColor}
          emissive={runeColor}
          emissiveIntensity={shrineLit ? 1.6 : bossActive ? 1.3 : 0.25}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Blender Spirit Shrine GLB Altar at north focal point of the circular arena */}
      <RigidBody type="fixed" position={[0, 0.1, -9.8]} colliders={false}>
        <CylinderCollider args={[1.2, 1.55]} position={[0, 1.2, 0]} />
        <group scale={1.1}>
          <primitive object={clonedShrine} />
          {shrineLit && (
            <mesh position={[0, 5.8, 0]}>
              <cylinderGeometry args={[0.35, 0.95, 11, 10, 1, true]} />
              <meshBasicMaterial
                color="#fde047"
                transparent
                opacity={0.24}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          )}
          <pointLight
            ref={lightRef}
            position={[0, 2.5, 0]}
            color={shrineLit ? '#ffcf56' : bossActive ? '#ff6b6b' : '#a5b4fc'}
            intensity={10}
            distance={28}
          />
        </group>
      </RigidBody>

      {/* Boss Arena One-Way Light Barrier Visual */}
      {bossActive && (
        <group>
          <mesh position={[0, 2.2, 0]}>
            <cylinderGeometry args={[SHRINE_WALL_RADIUS, SHRINE_WALL_RADIUS, 4.4, 32, 1, true]} />
            <meshBasicMaterial
              color="#ff6b6b"
              transparent
              opacity={0.18}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[SHRINE_WALL_RADIUS - 0.3, SHRINE_WALL_RADIUS + 0.15, 40]} />
            <meshBasicMaterial color="#ff6b6b" transparent opacity={0.75} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
    </group>
  );
}

const FLOWER_PALETTE = ['#fef08a', '#f9a8d4', '#93c5fd', '#ffffff', '#fdba74'];

function WildflowerChunk({
  worldKey,
  seed,
  halfSize,
  cx,
  cz,
  centerX,
  centerZ,
}: {
  worldKey: string;
  seed: number;
  halfSize: number;
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const flowers = useMemo(
    () => getOrBuildLazyFlowerChunk(worldKey, seed, halfSize, cx, cz),
    [worldKey, seed, halfSize, cx, cz]
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || flowers.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < flowers.length; i++) {
      const f = flowers[i];
      dummy.position.set(f.x, 0.16, f.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(f.scale, f.scale, f.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(FLOWER_PALETTE[f.colorIndex % FLOWER_PALETTE.length]);
      mesh.setColorAt(i, color);
    }
    mesh.count = flowers.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(centerX, 0.3, centerZ),
      MAP_CHUNK_SIZE * 0.82
    );
  }, [flowers, centerX, centerZ]);

  if (flowers.length === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, flowers.length]} frustumCulled={true}>
      <dodecahedronGeometry args={[0.13, 0]} />
      <meshStandardMaterial flatShading />
    </instancedMesh>
  );
}

function SingleStealthBush({
  bush,
  sourceScene,
}: {
  bush: StealthBush;
  sourceScene: THREE.Object3D;
}) {
  const groupRef = useRef<THREE.Group>(null);

  const { clonedBush, fadeMats } = useMemo(() => {
    const c = sourceScene.clone(true);
    const mats: THREE.MeshStandardMaterial[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const cloneMat = (m: THREE.Material) => {
          const copy = m.clone();
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            copy.transparent = true;
            copy.opacity = 0.96;
            mats.push(copy);
          }
          return copy;
        };
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(cloneMat);
        } else if (mesh.material) {
          mesh.material = cloneMat(mesh.material);
        }
      }
    });
    return { clonedBush: c, fadeMats: mats };
  }, [sourceScene]);

  useEffect(() => {
    return () => {
      for (const m of fadeMats) m.dispose();
    };
  }, [fadeMats]);

  const innerCoverRadius = Math.max(0.3, bush.radius - PLAYER_BODY_RADIUS);

  useFrame((state, rawDelta) => {
    if (useGameStore.getState().pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const specTarget =
      gameRefs.isSpectating && gameRefs.spectatingPlayerId
        ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
        : undefined;
    const p = specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerVisualPosition;
    const distSq = (p.x - bush.x) * (p.x - bush.x) + (p.z - bush.z) * (p.z - bush.z);
    const isNearOrInside = distSq <= bush.radius * bush.radius;
    const targetOpacity = isNearOrInside ? 0.26 : 0.96;
    for (let i = 0; i < fadeMats.length; i++) {
      fadeMats[i].opacity = THREE.MathUtils.damp(fadeMats[i].opacity, targetOpacity, 10, dt);
      fadeMats[i].depthWrite = fadeMats[i].opacity >= 0.85;
    }
    if (groupRef.current) {
      groupRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 1.8 + bush.x) * 0.022;
    }
  });

  return (
    <group position={[bush.x, 0, bush.z]}>
      <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[bush.radius, 20]} />
        <meshBasicMaterial color="#143d22" transparent opacity={0.38} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.052, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[innerCoverRadius - 0.1, innerCoverRadius, 24]} />
        <meshBasicMaterial
          color="#34d399"
          transparent
          opacity={0.45}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Blender Stylized Low-Poly Stealth Bush GLB with randomized min-max scale */}
      <group ref={groupRef} rotation={[0, bush.rotationY, 0]} scale={[bush.scale, Math.max(1.0, bush.scale * 0.96), bush.scale]}>
        <primitive object={clonedBush} />
      </group>
    </group>
  );
}

function StealthBushes({
  bushes,
  sourceScene,
}: {
  bushes: StealthBush[];
  sourceScene: THREE.Object3D;
}) {
  return (
    <group>
      {bushes.map((bush) => (
        <SingleStealthBush key={bush.id} bush={bush} sourceScene={sourceScene} />
      ))}
    </group>
  );
}

function SingleMudPuddle({
  puddle,
  sourceScene,
}: {
  puddle: MudPuddle;
  sourceScene: THREE.Object3D;
}) {
  const { clonedMud, bubblesObj, ownedMats } = useMemo(() => {
    const c = sourceScene.clone(true);
    const mats: THREE.Material[] = [];
    c.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        const cloneMat = (m: THREE.Material) => {
          const copy = m.clone();
          mats.push(copy);
          if (copy instanceof THREE.MeshStandardMaterial) {
            copy.flatShading = false;
            copy.polygonOffset = true;
            copy.polygonOffsetFactor = -1;
            copy.polygonOffsetUnits = -1;
            copy.needsUpdate = true;
          }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneMat)
          : cloneMat(mesh.material);
      }
    });
    const bubbles = c.getObjectByName('Bubbles') ?? null;
    return { clonedMud: c, bubblesObj: bubbles, ownedMats: mats };
  }, [sourceScene]);

  useEffect(() => {
    return () => {
      for (let i = 0; i < ownedMats.length; i++) {
        ownedMats[i].dispose();
      }
    };
  }, [ownedMats]);

  useFrame((state) => {
    if (!bubblesObj || useGameStore.getState().pvpMatchEnded) return;
    const t = state.clock.elapsedTime;
    const pulse = 1 + Math.sin(t * 2.4 + puddle.x * 0.9 + puddle.z * 0.7) * 0.16;
    bubblesObj.scale.set(1 + (pulse - 1) * 0.3, pulse, 1 + (pulse - 1) * 0.3);
    bubblesObj.position.y = Math.sin(t * 1.9 + puddle.x) * 0.006;
  });

  return (
    <group
      position={[puddle.x, 0.015, puddle.z]}
      rotation={[0, puddle.rotationY, 0]}
      scale={[puddle.scale, 1, puddle.scale]}
    >
      <primitive object={clonedMud} />
    </group>
  );
}

function NaturalMudPuddles({
  puddles,
  sourceScene,
}: {
  puddles: MudPuddle[];
  sourceScene: THREE.Object3D;
}) {
  return (
    <group>
      {puddles.map((puddle) => (
        <SingleMudPuddle key={puddle.id} puddle={puddle} sourceScene={sourceScene} />
      ))}
    </group>
  );
}

function WorldChunkRenderer({
  chunk,
  worldKey,
  mapSeed,
  halfSize,
  pineParts,
  oakParts,
  rockParts,
  ruinArchParts,
  mushroomParts,
  flowerBushParts,
  fenceParts,
  pillarParts,
  bushScene,
  mudScene,
  propCastShadow,
  shadowsEnabled,
  mountPhysics,
}: {
  chunk: WorldChunkData;
  worldKey: string;
  mapSeed: number;
  halfSize: number;
  pineParts: ExtractedMeshPart[];
  oakParts: ExtractedMeshPart[];
  rockParts: ExtractedMeshPart[];
  ruinArchParts: ExtractedMeshPart[];
  mushroomParts: ExtractedMeshPart[];
  flowerBushParts: ExtractedMeshPart[];
  fenceParts: ExtractedMeshPart[];
  pillarParts: ExtractedMeshPart[];
  bushScene: THREE.Object3D;
  mudScene: THREE.Object3D;
  propCastShadow: boolean;
  shadowsEnabled: boolean;
  mountPhysics: boolean;
}) {
  const treeTransforms = useMemo<InstancedTransform[]>(
    () =>
      chunk.trees.map((t) => ({
        position: t.position,
        rotationY: t.rotationY,
        scale: [t.scale, t.scale, t.scale],
      })),
    [chunk.trees]
  );

  const oakTransforms = useMemo<InstancedTransform[]>(
    () =>
      chunk.oakTrees.map((t) => ({
        position: t.position,
        rotationY: t.rotationY,
        scale: [t.scale, t.scale, t.scale],
      })),
    [chunk.oakTrees]
  );

  const rockTransforms = useMemo<InstancedTransform[]>(
    () =>
      chunk.rocks.map((r) => ({
        position: r.position,
        rotationY: r.rotationY,
        scale: [r.scale, r.scale, r.scale],
      })),
    [chunk.rocks]
  );

  const ruinArchTransforms = useMemo<InstancedTransform[]>(
    () =>
      chunk.ruinArches.map((a) => ({
        position: a.position,
        rotationY: a.rotationY,
        scale: [a.scale, a.scale, a.scale],
      })),
    [chunk.ruinArches]
  );

  const mushroomTransforms = useMemo<InstancedTransform[]>(
    () =>
      chunk.mushrooms.map((m) => ({
        position: m.position,
        rotationY: m.rotationY,
        scale: [m.scale, m.scale, m.scale],
      })),
    [chunk.mushrooms]
  );

  const flowerBushTransforms = useMemo<InstancedTransform[]>(
    () =>
      chunk.flowerBushes.map((fb) => ({
        position: fb.position,
        rotationY: fb.rotationY,
        scale: [fb.scale, fb.scale, fb.scale],
      })),
    [chunk.flowerBushes]
  );

  const fenceTransforms = useMemo<InstancedTransform[]>(
    () =>
      chunk.fences.map((f) => ({
        position: f.position,
        rotationY: f.rotationY + Math.PI / 2,
        scale: [1, 1, 1],
      })),
    [chunk.fences]
  );

  const pillarTransforms = useMemo<InstancedTransform[]>(
    () =>
      chunk.shrinePillars.map((p) => {
        const yScale = p.variant === 0 ? 1.18 : p.variant === 1 ? 0.92 : 0.72;
        return {
          position: p.position,
          rotationY: p.rotationY,
          scale: [1.05, yScale, 1.05],
        };
      }),
    [chunk.shrinePillars]
  );

  const hasStaticColliders =
    mountPhysics &&
    (chunk.trees.length > 0 ||
      chunk.oakTrees.length > 0 ||
      chunk.rocks.length > 0 ||
      chunk.ruinArches.length > 0 ||
      chunk.lanterns.length > 0 ||
      chunk.shrinePillars.length > 0);

  return (
    <group>
      {/* Lazy-mounted Rapier static colliders ONLY inside tighter physicsRadius (saves ~65% WASM RAM on mobile!) */}
      {hasStaticColliders && (
        <RigidBody type="fixed" colliders={false}>
          {chunk.trees.map((t) => (
            <CylinderCollider
              key={`col-${t.id}`}
              args={[1.6 * t.scale, 0.42 * t.scale]}
              position={[t.position[0], 1.6 * t.scale, t.position[2]]}
            />
          ))}
          {chunk.oakTrees.map((oak) => (
            <CylinderCollider
              key={`col-${oak.id}`}
              args={[1.5 * oak.scale, 0.52 * oak.scale]}
              position={[oak.position[0], 1.5 * oak.scale, oak.position[2]]}
            />
          ))}
          {chunk.rocks.map((r) => (
            <BallCollider
              key={`col-${r.id}`}
              args={[0.85 * r.scale]}
              position={[r.position[0], 0.55 * r.scale, r.position[2]]}
            />
          ))}
          {chunk.ruinArches.map((a) => {
            const cos = Math.cos(a.rotationY);
            const sin = Math.sin(a.rotationY);
            const span = 1.65 * a.scale;
            return (
              <group key={`col-${a.id}`}>
                <CylinderCollider
                  args={[1.6 * a.scale, 0.48 * a.scale]}
                  position={[a.position[0] - cos * span, 1.6 * a.scale, a.position[2] + sin * span]}
                />
                <CylinderCollider
                  args={[1.6 * a.scale, 0.48 * a.scale]}
                  position={[a.position[0] + cos * span, 1.6 * a.scale, a.position[2] - sin * span]}
                />
              </group>
            );
          })}
          {chunk.lanterns.map((l) => (
            <CylinderCollider
              key={`col-${l.id}`}
              args={[1.2, 0.2]}
              position={[l.position[0], 1.2, l.position[2]]}
            />
          ))}
          {chunk.shrinePillars.map((p) => {
            const yScale = p.variant === 0 ? 1.18 : p.variant === 1 ? 0.92 : 0.72;
            const height = 3.5 * yScale;
            return (
              <CylinderCollider
                key={`col-${p.id}`}
                args={[height * 0.5, 0.58]}
                position={[p.position[0], height * 0.5, p.position[2]]}
              />
            );
          })}
        </RigidBody>
      )}

      {mountPhysics &&
        chunk.fences.map((f) => (
          <RigidBody
            key={`col-${f.id}`}
            type="fixed"
            position={f.position}
            rotation={[0, f.rotationY, 0]}
            colliders={false}
          >
            <CuboidCollider args={[0.2, 0.55, 1.1]} position={[0, 0.55, 0]} />
          </RigidBody>
        ))}

      {/* Instanced trees, oak trees, rocks, ruin arches, mushrooms, flower shrubs, fences & shrine pillars */}
      <InstancedChunkParts
        parts={pineParts}
        transforms={treeTransforms}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
        castShadow={propCastShadow}
        receiveShadow={shadowsEnabled}
        biomeTint
      />
      <InstancedChunkParts
        parts={oakParts}
        transforms={oakTransforms}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
        castShadow={propCastShadow}
        receiveShadow={shadowsEnabled}
        biomeTint
      />
      <InstancedChunkParts
        parts={rockParts}
        transforms={rockTransforms}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
        castShadow={propCastShadow}
        receiveShadow={shadowsEnabled}
      />
      <InstancedChunkParts
        parts={ruinArchParts}
        transforms={ruinArchTransforms}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
        castShadow={propCastShadow}
        receiveShadow={shadowsEnabled}
      />
      <InstancedChunkParts
        parts={mushroomParts}
        transforms={mushroomTransforms}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
        castShadow={false}
        receiveShadow={false}
        biomeTint
      />
      <InstancedChunkParts
        parts={flowerBushParts}
        transforms={flowerBushTransforms}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
        castShadow={false}
        receiveShadow={shadowsEnabled}
        biomeTint
      />
      <InstancedChunkParts
        parts={fenceParts}
        transforms={fenceTransforms}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
        castShadow={propCastShadow}
        receiveShadow={shadowsEnabled}
      />
      <InstancedChunkParts
        parts={pillarParts}
        transforms={pillarTransforms}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
        castShadow={propCastShadow}
        receiveShadow={shadowsEnabled}
      />

      {chunk.lanterns.map((l) => (
        <RoadLanternVisual
          key={l.id}
          position={l.position}
          rotationY={l.rotationY}
          castShadow={propCastShadow}
        />
      ))}

      {chunk.bushes.length > 0 && (
        <StealthBushes bushes={chunk.bushes} sourceScene={bushScene} />
      )}

      {chunk.mudPuddles.length > 0 && (
        <NaturalMudPuddles puddles={chunk.mudPuddles} sourceScene={mudScene} />
      )}

      <WildflowerChunk
        worldKey={worldKey}
        seed={mapSeed}
        halfSize={halfSize}
        cx={chunk.cx}
        cz={chunk.cz}
        centerX={chunk.centerX}
        centerZ={chunk.centerZ}
      />
    </group>
  );
}

/**
 * Seamless Perimeter Mountain & Forest Border Ring (Visual-Only InstancedMesh, 0 Rapier Colliders!).
 * Wraps all 4 map edges with natural faceted mountain ridges & dense outer forest so the world
 * melts smoothly into atmospheric distance fog with ZERO empty square void cutoff.
 */
function PerimeterBorderRing({
  halfSize,
  seed,
  mountainParts,
  pineParts,
  oakParts,
  rockParts,
  flowerBushParts,
}: {
  halfSize: number;
  seed: number;
  mountainParts: ExtractedMeshPart[];
  pineParts: ExtractedMeshPart[];
  oakParts: ExtractedMeshPart[];
  rockParts: ExtractedMeshPart[];
  flowerBushParts: ExtractedMeshPart[];
}) {
  const {
    mountainTransforms,
    borderPineTransforms,
    borderOakTransforms,
    borderRockTransforms,
    borderBushTransforms,
  } = useMemo(() => {
    const rng = createRng((seed ^ 0x7a2b5c3d) >>> 0);
    const mountains: InstancedTransform[] = [];
    const pines: InstancedTransform[] = [];
    const oaks: InstancedTransform[] = [];
    const rocks: InstancedTransform[] = [];
    const bushes: InstancedTransform[] = [];

    const mStep = 13.5;
    const tStep = 5.4;
    const mEdge = halfSize + 13.0;
    const tEdgeNear = halfSize + 1.8;
    const tEdgeFar = halfSize + 7.2;

    // 1. Towering alpine mountain ridge wrapping all 4 edges + reinforced diagonal corners
    for (let d = -mEdge; d <= mEdge; d += mStep) {
      const jitter = (rng() - 0.5) * 3.2;
      const s = 1.08 + rng() * 0.52;
      const sy = s * (0.92 + rng() * 0.42);
      mountains.push({
        position: [d + jitter, -0.35, -mEdge - rng() * 5.5],
        rotationY: rng() * Math.PI * 2,
        scale: [s, sy, s],
      });
      mountains.push({
        position: [d - jitter, -0.35, mEdge + rng() * 5.5],
        rotationY: rng() * Math.PI * 2,
        scale: [s, sy, s],
      });
      mountains.push({
        position: [-mEdge - rng() * 5.5, -0.35, d + jitter],
        rotationY: rng() * Math.PI * 2,
        scale: [s, sy, s],
      });
      mountains.push({
        position: [mEdge + rng() * 5.5, -0.35, d - jitter],
        rotationY: rng() * Math.PI * 2,
        scale: [s, sy, s],
      });
    }
    // 4 massive corner mountain anchors so corners never look open
    for (const [cx, cz] of [
      [-mEdge - 2, -mEdge - 2],
      [mEdge + 2, -mEdge - 2],
      [-mEdge - 2, mEdge + 2],
      [mEdge + 2, mEdge + 2],
    ]) {
      mountains.push({
        position: [cx, -0.4, cz],
        rotationY: rng() * Math.PI * 2,
        scale: [1.55, 1.65, 1.55],
      });
    }

    // 2. Two staggered lush outer forest rows + mossy edge rocks & wildflower bushes
    const addTree = (x: number, z: number, scaleBoost = 1.0) => {
      const s = (1.02 + rng() * 0.58) * scaleBoost;
      const entry: InstancedTransform = {
        position: [x, 0, z],
        rotationY: rng() * Math.PI * 2,
        scale: [s, s * (0.92 + rng() * 0.26), s],
      };
      if (rng() < 0.66) pines.push(entry);
      else oaks.push(entry);
    };

    const addEdgeDecor = (x: number, z: number) => {
      const roll = rng();
      if (roll < 0.42) {
        const s = 0.85 + rng() * 0.85;
        rocks.push({
          position: [x, -0.04, z],
          rotationY: rng() * Math.PI * 2,
          scale: [s * 1.15, s * 0.9, s],
        });
      } else if (roll < 0.78) {
        const s = 0.95 + rng() * 0.55;
        bushes.push({
          position: [x, 0, z],
          rotationY: rng() * Math.PI * 2,
          scale: [s, s, s],
        });
      }
    };

    for (let d = -halfSize - 8; d <= halfSize + 8; d += tStep) {
      // Near treeline right behind the invisible wall
      addTree(d + (rng() - 0.5) * 1.9, -tEdgeNear - rng() * 3.4, 1.0);
      addTree(d + (rng() - 0.5) * 1.9, tEdgeNear + rng() * 3.4, 1.0);
      addTree(-tEdgeNear - rng() * 3.4, d + (rng() - 0.5) * 1.9, 1.0);
      addTree(tEdgeNear + rng() * 3.4, d + (rng() - 0.5) * 1.9, 1.0);

      // Deeper taller forest treeline bridging to the mountain foothills
      addTree(d + tStep * 0.5 + (rng() - 0.5) * 2.2, -tEdgeFar - rng() * 4.2, 1.24);
      addTree(d + tStep * 0.5 + (rng() - 0.5) * 2.2, tEdgeFar + rng() * 4.2, 1.24);
      addTree(-tEdgeFar - rng() * 4.2, d + tStep * 0.5 + (rng() - 0.5) * 2.2, 1.24);
      addTree(tEdgeFar + rng() * 4.2, d + tStep * 0.5 + (rng() - 0.5) * 2.2, 1.24);

      // Mossy rocks & flower shrubs right along the playable edge
      addEdgeDecor(d + (rng() - 0.5) * 2.4, -halfSize - 0.6 - rng() * 2.6);
      addEdgeDecor(d + (rng() - 0.5) * 2.4, halfSize + 0.6 + rng() * 2.6);
      addEdgeDecor(-halfSize - 0.6 - rng() * 2.6, d + (rng() - 0.5) * 2.4);
      addEdgeDecor(halfSize + 0.6 + rng() * 2.6, d + (rng() - 0.5) * 2.4);
    }

    return {
      mountainTransforms: mountains,
      borderPineTransforms: pines,
      borderOakTransforms: oaks,
      borderRockTransforms: rocks,
      borderBushTransforms: bushes,
    };
  }, [halfSize, seed]);

  const borderRadius = halfSize + 52;

  return (
    <group>
      <InstancedChunkParts
        parts={mountainParts}
        transforms={mountainTransforms}
        centerX={0}
        centerZ={0}
        boundingRadius={borderRadius}
        frustumCulled={false}
        castShadow={false}
        receiveShadow={false}
      />
      <InstancedChunkParts
        parts={pineParts}
        transforms={borderPineTransforms}
        centerX={0}
        centerZ={0}
        boundingRadius={borderRadius}
        frustumCulled={false}
        castShadow={false}
        receiveShadow={false}
      />
      <InstancedChunkParts
        parts={oakParts}
        transforms={borderOakTransforms}
        centerX={0}
        centerZ={0}
        boundingRadius={borderRadius}
        frustumCulled={false}
        castShadow={false}
        receiveShadow={false}
      />
      <InstancedChunkParts
        parts={rockParts}
        transforms={borderRockTransforms}
        centerX={0}
        centerZ={0}
        boundingRadius={borderRadius}
        frustumCulled={false}
        castShadow={false}
        receiveShadow={false}
      />
      <InstancedChunkParts
        parts={flowerBushParts}
        transforms={borderBushTransforms}
        centerX={0}
        centerZ={0}
        boundingRadius={borderRadius}
        frustumCulled={false}
        castShadow={false}
        receiveShadow={false}
      />
    </group>
  );
}

export function WorldEnvironment() {
  const worldVersion = useGameStore((s) => s.worldVersion);
  const mapSeed = useGameStore((s) => s.mapSeed);
  const mode = useGameStore((s) => s.mode);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const { isTouchDevice } = useMobileEnv();
  const qualityConfig = getGraphicsConfig(graphicsQuality, isTouchDevice);
  const streamCfg = getStreamConfig(graphicsQuality, isTouchDevice);
  const propCastShadow = qualityConfig.propCastShadow;

  const roadGeometry = useMemo(() => buildDirtRoadGeometry(), []);
  const pineScene = useResolvedAssetScene('prop_pine_tree');
  const oakScene = useResolvedAssetScene('prop_oak_tree');
  const rockScene = useResolvedAssetScene('prop_rock');
  const ruinArchScene = useResolvedAssetScene('prop_ruin_arch');
  const mushroomScene = useResolvedAssetScene('prop_mushroom_cluster');
  const flowerBushScene = useResolvedAssetScene('prop_flower_bush');
  const mountainScene = useResolvedAssetScene('prop_mountain_ridge');
  const fenceScene = useResolvedAssetScene('prop_fence');
  const pillarScene = useResolvedAssetScene('prop_pillar');
  const bushScene = useResolvedAssetScene('stealth_bush');
  const mudScene = useResolvedAssetScene('mud_puddle');

  // Extract shared instanced parts once so streamed chunks never re-clone materials
  const useLightMats = qualityConfig.useLightMaterials;
  const pineParts = useMemo(
    () => extractGltfMeshParts(pineScene, useLightMats),
    [pineScene, useLightMats]
  );
  const oakParts = useMemo(
    () => extractGltfMeshParts(oakScene, useLightMats),
    [oakScene, useLightMats]
  );
  const rockParts = useMemo(
    () => extractGltfMeshParts(rockScene, useLightMats),
    [rockScene, useLightMats]
  );
  const ruinArchParts = useMemo(
    () => extractGltfMeshParts(ruinArchScene, useLightMats),
    [ruinArchScene, useLightMats]
  );
  const mushroomParts = useMemo(
    () => extractGltfMeshParts(mushroomScene, false),
    [mushroomScene]
  );
  const flowerBushParts = useMemo(
    () => extractGltfMeshParts(flowerBushScene, useLightMats),
    [flowerBushScene, useLightMats]
  );
  const mountainParts = useMemo(
    () => extractGltfMeshParts(mountainScene, true),
    [mountainScene]
  );
  const fenceParts = useMemo(
    () => extractGltfMeshParts(fenceScene, useLightMats),
    [fenceScene, useLightMats]
  );
  const pillarParts = useMemo(
    () => extractGltfMeshParts(pillarScene, useLightMats),
    [pillarScene, useLightMats]
  );

  useEffect(() => {
    return () => {
      for (const list of [
        pineParts,
        oakParts,
        rockParts,
        ruinArchParts,
        mushroomParts,
        flowerBushParts,
        mountainParts,
        fenceParts,
        pillarParts,
      ]) {
        for (const p of list) {
          for (const m of p.ownedMats) m.dispose();
        }
      }
    };
  }, [
    pineParts,
    oakParts,
    rockParts,
    ruinArchParts,
    mushroomParts,
    flowerBushParts,
    mountainParts,
    fenceParts,
    pillarParts,
  ]);

  const worldProps = useMemo(() => getActiveWorldProps(), [worldVersion, mapSeed]);
  const bushes = useMemo(() => getActiveBushes(), [worldVersion, mapSeed]);
  const mudPuddles = useMemo(() => getActiveMudPuddles(), [worldVersion, mapSeed]);
  const forgeAltars = useMemo(() => getActiveForgeAltars(), [worldVersion, mapSeed]);
  const windShrines = useMemo(() => getActiveWindShrines(), [worldVersion, mapSeed]);
  const bossArenas = useMemo(() => getActiveBossArenas(), [worldVersion, mapSeed]);
  const halfSize = useMemo(() => getActiveWorldHalfSize(), [worldVersion, mapSeed]);
  const isPvp = mode === 'PVP';
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const dynamicAssetsLoaded = useMapAssetStore((s) => s.loaded && s.assets.length > 0);
  const useDynamicRegionAssets = !isPvp && !tutorialMode && dynamicAssetsLoaded;

  const worldKey = `${worldVersion}-${mapSeed}`;

  // Partition entire world into 24m x 24m spatial chunks for on-demand lazy streaming
  const partitioned = useMemo(
    () => partitionWorldIntoChunks(halfSize, worldProps, bushes, mudPuddles),
    [halfSize, worldProps, bushes, mudPuddles]
  );

  // Dynamically stream ONLY the chunks surrounding the player/spectator/tutorial camera!
  const activeChunkKeys = useStreamedChunkKeys(
    partitioned.allChunks,
    graphicsQuality,
    isTouchDevice,
    worldKey
  );

  const activeChunks = useMemo(() => {
    const out: WorldChunkData[] = [];
    for (let i = 0; i < activeChunkKeys.length; i++) {
      const ch = partitioned.chunkMap.get(activeChunkKeys[i]);
      if (ch) out.push(ch);
    }
    return out;
  }, [activeChunkKeys, partitioned.chunkMap]);

  return (
    <group key={`world-${worldVersion}-${mapSeed}`}>
      {/* Lightweight Always-Mounted Base RigidBody: Ground Plane, Perimeter Walls & Landmark Altars */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[halfSize + 2, 0.5, halfSize + 2]} position={[0, -0.5, 0]} />
        <CuboidCollider args={[halfSize, 5, 1]} position={[0, 4, -halfSize + 1]} />
        <CuboidCollider args={[halfSize, 5, 1]} position={[0, 4, halfSize - 1]} />
        <CuboidCollider args={[1, 5, halfSize]} position={[-halfSize + 1, 4, 0]} />
        <CuboidCollider args={[1, 5, halfSize]} position={[halfSize - 1, 4, 0]} />

        {forgeAltars.map((fa) => (
          <CylinderCollider
            key={`col-${fa.id}`}
            args={[0.9, 1.42]}
            position={[fa.x, 0.9, fa.z]}
          />
        ))}

        {windShrines.map((ws) => (
          <CylinderCollider
            key={`col-${ws.id}`}
            args={[1.4, 0.62]}
            position={[ws.x, 1.4, ws.z]}
          />
        ))}

        {/* Pre-Baked Multi-Biome Seamless Terrain Ground Plane (Single Texture Lookup, 60 FPS) */}
        <BiomeGroundMesh
          halfSize={halfSize}
          shadows={qualityConfig.shadows}
          isPvp={isPvp}
        />
      </RigidBody>

      {/* Dynamic Rivers, Lakes, Coastal Sea Bay, Bridges & Region Waypoint Pads */}
      <WorldWaterwaysAndBridges isPvp={isPvp} />

      {/* Seamless Natural Mountain, Forest & Boulder Perimeter Border (0 physics cost, 5 instanced batches) */}
      <PerimeterBorderRing
        halfSize={halfSize}
        seed={mapSeed}
        mountainParts={mountainParts}
        pineParts={pineParts}
        oakParts={oakParts}
        rockParts={rockParts}
        flowerBushParts={flowerBushParts}
      />

      {/* Start Clearing Dirt Pad & Meadow Road */}
      <mesh position={[0, 0.025, 28]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow={qualityConfig.shadows}>
        <circleGeometry args={[7.2, 16]} />
        <meshStandardMaterial color="#c89d66" roughness={0.96} />
      </mesh>
      <mesh geometry={roadGeometry} receiveShadow={qualityConfig.shadows}>
        <meshStandardMaterial color="#c89d66" roughness={0.96} />
      </mesh>

      {/* Lazily Streamed Interactive Grass (ONLY builds & renders chunks near the player!) */}
      <InteractiveGrass activeChunks={activeChunks} />

      {/* Data-Driven Dynamic Map Asset Library Renderer (Open World) */}
      {useDynamicRegionAssets && <DynamicMapAssetsRenderer />}

      {/* Lazily Streamed Spatial Map Chunks (Legacy props used in PvP / Tutorial / pre-load fallback) */}
      {!useDynamicRegionAssets && (() => {
        const [fx, fz] = getStreamFocusXZ();
        const physSq = (streamCfg.physicsRadius + MAP_CHUNK_SIZE * 0.65) ** 2;
        return activeChunks.map((chunk) => {
          const dSq = (chunk.centerX - fx) ** 2 + (chunk.centerZ - fz) ** 2;
          return (
            <WorldChunkRenderer
              key={`${worldKey}-${chunk.key}`}
              chunk={chunk}
              worldKey={worldKey}
              mapSeed={mapSeed}
              halfSize={halfSize}
              pineParts={pineParts}
              oakParts={oakParts}
              rockParts={rockParts}
              ruinArchParts={ruinArchParts}
              mushroomParts={mushroomParts}
              flowerBushParts={flowerBushParts}
              fenceParts={fenceParts}
              pillarParts={pillarParts}
              bushScene={bushScene}
              mudScene={mudScene}
              propCastShadow={propCastShadow}
              shadowsEnabled={qualityConfig.shadows}
              mountPhysics={dSq <= physSq}
            />
          );
        });
      })()}

      {/* Start Clearing Interactive Props (PvE modes) */}
      {!isPvp && <StarterChest />}
      {!isPvp && <GuideSignpost />}

      {/* Boss Spirit Shrine Arenas (1 for Solo/1-2p, 2 for 3-4p, 3 for 5p Co-op/PvP!) */}
      {bossArenas.map((arena) => (
        <SpiritShrineArena key={`${worldKey}-${arena.arenaId}`} arena={arena} />
      ))}
    </group>
  );
}

useGLTF.preload(PINE_TREE_GLB);
useGLTF.preload(OAK_TREE_GLB);
useGLTF.preload(ROCK_GLB);
useGLTF.preload(RUIN_ARCH_GLB);
useGLTF.preload(MUSHROOM_GLB);
useGLTF.preload(FLOWER_BUSH_GLB);
useGLTF.preload(MOUNTAIN_RIDGE_GLB);
useGLTF.preload(FENCE_GLB);
useGLTF.preload(CHEST_GLB);
useGLTF.preload(SHRINE_GLB);
useGLTF.preload(PILLAR_GLB);
useGLTF.preload(STEALTH_BUSH_GLB);
useGLTF.preload(MUD_PUDDLE_GLB);
