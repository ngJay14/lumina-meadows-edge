import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getActiveForgeAltars, getActiveWorldHalfSize } from '../../data/worldLayout';
import {
  getLiveWorldRegions,
  getLiveWorldRegionsVersion,
  subscribeWorldRegions,
} from '../../data/worldRegionsStore';
import { TORCH_FADE_MS } from '../../data/perks';
import { gameRefs } from '../../store/gameRefs';
import { useGameStore } from '../../store/useGameStore';
import { getGraphicsConfig } from '../../utils/graphicsQuality';
import { useMobileEnv } from '../../utils/mobile';
import {
  CoverInstanceSet,
  getOrBuildLazyGrassChunk,
  GroundCoverGroupBuffer,
  LazyGrassChunkBuffer,
  PEBBLE_VARIANTS,
} from '../../utils/mapStreamer';
import { requestTerrainGlb } from '../../utils/terrainMaterialRuntime';
import { findTerrainMaterial, TerrainMaterial } from '../../../shared/terrainMaterials.mjs';

const MAX_FORGE_LIGHTS = 4;

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPlayerPos;
  uniform float uSwayMode;
  uniform float uWindSpeed;
  uniform float uWindStrength;
  uniform float uGustStrength;
  uniform vec2 uWindDir;
  uniform float uBendRadius;
  uniform float uBendStrength;
  varying float vHeight;
  varying float vColorMix;
  varying vec3 vWorldPos;
  varying vec3 vTint;

  void main() {
    vHeight = uv.y;
    vTint = vec3(1.0);
#ifdef USE_INSTANCING_COLOR
    vTint = instanceColor;
#endif

    // Extract instance world origin
    vec4 instanceOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 worldOrigin = (modelMatrix * instanceOrigin).xyz;
    vColorMix = fract(sin(dot(worldOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);

    vec3 localPos = position;
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(localPos, 1.0);

    // Flexibility increases quadratically toward the tip of the blade
    float tipFactor = vHeight * vHeight;
    float t = uTime * uWindSpeed;

    if (uSwayMode > 0.5) {
      float proj = dot(worldOrigin.xz, uWindDir);
      vec2 perp = vec2(-uWindDir.y, uWindDir.x);

      if (uSwayMode < 1.5) {
        // BREEZE / WINDY: organic two-layer wind sway + cross-gust
        float wind = sin(t + proj * 0.52 + worldOrigin.z * 0.22) * uWindStrength;
        float gust = cos(t * 0.58 + worldOrigin.z * 0.45 - proj * 0.25) * uGustStrength;
        worldPos.xz += (uWindDir * (wind + gust) + perp * (gust * 0.75)) * tipFactor;
      } else if (uSwayMode < 2.5) {
        // WAVE_FIELD: sweeping rolling waves across the meadow
        float wave = sin(t * 1.15 - proj * 0.38);
        float ripple = sin(t * 0.65 - proj * 0.18 + worldOrigin.x * 0.15) * 0.5 + 0.5;
        float disp = (wave * uWindStrength * 1.25 + ripple * uGustStrength * 1.6);
        worldPos.xz += uWindDir * disp * tipFactor;
        worldPos.y -= abs(disp) * 0.18 * tipFactor;
      } else {
        // PULSE: gentle mystical breathing + subtle swirl (e.g. Mushroom Hollow)
        float breath = sin(t * 0.85 + vColorMix * 6.2831);
        float swirlX = cos(t * 0.7 + worldOrigin.x * 0.4) * uWindStrength * 0.65;
        float swirlZ = sin(t * 0.7 + worldOrigin.z * 0.4) * uWindStrength * 0.65;
        worldPos.x += swirlX * tipFactor;
        worldPos.z += swirlZ * tipFactor;
        worldPos.y += breath * uWindStrength * 0.45 * vHeight;
      }
    }

    // Interactive bend away from player when distance < uBendRadius
    if (uBendRadius > 0.05 && uBendStrength > 0.001) {
      vec2 toBlade = worldOrigin.xz - uPlayerPos.xz;
      float dist = length(toBlade);
      if (dist < uBendRadius && dist > 0.001) {
        float push = (1.0 - dist / uBendRadius);
        push = push * push * uBendStrength * tipFactor;
        vec2 pushDir = normalize(toBlade);
        worldPos.x += pushDir.x * push;
        worldPos.z += pushDir.y * push;
        worldPos.y -= push * 0.32;
      }
    }

    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uWarmth;
  uniform float uNightFactor;
  uniform float uTorchStrength;
  uniform vec3 uVisionPos;
  uniform vec3 uForgePos[4];
  uniform int uForgeCount;
  uniform vec3 uBaseColor;
  uniform vec3 uTipColor;
  varying float vHeight;
  varying float vColorMix;
  varying vec3 vWorldPos;
  varying vec3 vTint;

  void main() {
    vec3 baseColor = uBaseColor * 0.62;
    vec3 midColor = mix(uBaseColor, mix(uBaseColor, uTipColor, 0.35), vColorMix);
    vec3 tipColor = mix(uTipColor * 0.92, uTipColor * 1.12, uWarmth * 0.5 + vColorMix * 0.5);

    vec3 dayCol = mix(baseColor, midColor, smoothstep(0.0, 0.55, vHeight));
    dayCol = mix(dayCol, tipColor, smoothstep(0.45, 1.0, vHeight));
    // Per-instance luminance jitter
    dayCol *= vTint;

    // Subtle sunlit warm highlight after Spirit Lantern is lit
    dayCol += vec3(0.08, 0.06, 0.01) * uWarmth * vHeight;

    // Night lighting: dark midnight blue outside vision, illuminated within personal aura / torch / Forge firelight!
    if (uNightFactor > 0.005) {
      float distP = length(vWorldPos.xz - uVisionPos.xz);
      float outerR = mix(10.5, 22.0, uTorchStrength);
      float innerR = mix(3.2, 7.5, uTorchStrength);
      float playerVis = 1.0 - smoothstep(innerR, outerR, distP);

      // Warm firelight around Forge Altars
      float forgeGlow = 0.0;
      for (int i = 0; i < 4; i++) {
        if (i < uForgeCount) {
          float df = length(vWorldPos.xz - uForgePos[i].xz);
          forgeGlow = max(forgeGlow, 1.0 - smoothstep(2.0, 12.0, df));
        }
      }

      vec3 nightDark = dayCol * vec3(0.08, 0.12, 0.22) + vec3(0.02, 0.03, 0.07);
      vec3 personalLit = dayCol * mix(vec3(0.78, 0.86, 1.0), vec3(1.18, 0.88, 0.56), uTorchStrength);
      vec3 nightCol = mix(nightDark, personalLit, clamp(playerVis * mix(0.75, 1.0, uTorchStrength), 0.0, 1.0));
      // Add warm orange glow near lit Forge Altars
      nightCol = mix(nightCol, dayCol * vec3(1.22, 0.82, 0.46) + vec3(0.14, 0.06, 0.01), forgeGlow * 0.88);

      dayCol = mix(dayCol, nightCol, uNightFactor);
    }

    gl_FragColor = vec4(dayCol, 1.0);
  }
`;

export function swayPresetToMode(preset?: string): number {
  if (preset === 'NONE') return 0;
  if (preset === 'WAVE_FIELD') return 2;
  if (preset === 'PULSE') return 3;
  return 1; // BREEZE / WINDY
}

export function applyGrassCoverUniforms(
  mat: THREE.ShaderMaterial,
  coverMat: TerrainMaterial | null
): void {
  const p = coverMat?.params || {};
  const deg = ((p.windDirectionDeg ?? 35) * Math.PI) / 180;
  mat.uniforms.uSwayMode.value = swayPresetToMode(p.swayPreset);
  mat.uniforms.uWindSpeed.value = p.windSpeed ?? 2.0;
  mat.uniforms.uWindStrength.value = p.windStrength ?? 0.18;
  mat.uniforms.uGustStrength.value = p.gustStrength ?? 0.06;
  (mat.uniforms.uWindDir.value as THREE.Vector2).set(Math.cos(deg), Math.sin(deg));
  mat.uniforms.uBendRadius.value = p.playerBendRadius ?? 1.5;
  mat.uniforms.uBendStrength.value = p.playerBendStrength ?? 0.72;
  (mat.uniforms.uBaseColor.value as THREE.Color).set(coverMat?.color || '#5e964d');
  (mat.uniforms.uTipColor.value as THREE.Color).set(p.grassTipColor || '#98db5c');
}

export function createGrassShaderMaterial(coverMat: TerrainMaterial | null = null): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uPlayerPos: { value: new THREE.Vector3(9999, 0, 9999) },
      uVisionPos: { value: new THREE.Vector3() },
      uWarmth: { value: 0 },
      uNightFactor: { value: 0 },
      uTorchStrength: { value: 0 },
      uForgePos: {
        value: Array.from({ length: MAX_FORGE_LIGHTS }, () => new THREE.Vector3(9999, 0, 9999)),
      },
      uForgeCount: { value: 0 },
      uSwayMode: { value: 1 },
      uWindSpeed: { value: 2.0 },
      uWindStrength: { value: 0.18 },
      uGustStrength: { value: 0.06 },
      uWindDir: { value: new THREE.Vector2(Math.cos((35 * Math.PI) / 180), Math.sin((35 * Math.PI) / 180)) },
      uBendRadius: { value: 1.5 },
      uBendStrength: { value: 0.72 },
      uBaseColor: { value: new THREE.Color('#5e964d') },
      uTipColor: { value: new THREE.Color('#98db5c') },
    },
    side: THREE.DoubleSide,
  });
  applyGrassCoverUniforms(mat, coverMat);
  return mat;
}

export function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addBlade = (
    angle: number,
    offsetX: number,
    offsetZ: number,
    width: number,
    height: number
  ) => {
    const baseIndex = positions.length / 3;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const hw = width * 0.5;

    const pts: [number, number, number, number][] = [
      [-hw, 0, 0, 0],
      [hw, 0, 0, 0],
      [-hw * 0.65, height * 0.52, 0.02, 0.52],
      [hw * 0.65, height * 0.52, 0.02, 0.52],
      [0, height, 0.06, 1.0],
    ];

    for (const [lx, ly, lz, v] of pts) {
      const rx = lx * c - lz * s + offsetX;
      const rz = lx * s + lz * c + offsetZ;
      positions.push(rx, ly, rz);
      uvs.push(0.5, v);
    }

    indices.push(
      baseIndex + 0,
      baseIndex + 1,
      baseIndex + 2,
      baseIndex + 1,
      baseIndex + 3,
      baseIndex + 2,
      baseIndex + 2,
      baseIndex + 3,
      baseIndex + 4
    );
  };

  addBlade(0.0, 0, 0, 0.14, 0.68);
  addBlade(1.08, 0.04, -0.02, 0.13, 0.56);
  addBlade(2.15, -0.04, 0.03, 0.12, 0.62);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface CoverGeometries {
  grass: THREE.BufferGeometry;
  pebbles: THREE.BufferGeometry[];
  /** true when geometries belong to the shared default set (never disposed per group) */
  isDefault: boolean;
}

let defaultPebbleGeos: THREE.BufferGeometry[] | null = null;
function getDefaultPebbleGeometries(): THREE.BufferGeometry[] {
  if (defaultPebbleGeos) return defaultPebbleGeos;
  defaultPebbleGeos = [0, 1, 2].map((v) => {
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    const pos = geo.attributes.position;
    // Deterministic vertex jitter so each variant is a distinct low-poly stone sitting on Y>=0
    for (let i = 0; i < pos.count; i++) {
      const k = Math.sin((i + 1) * 12.9898 + v * 78.233) * 43758.5453;
      const j = 0.85 + (k - Math.floor(k)) * 0.3;
      pos.setXYZ(i, pos.getX(i) * j, pos.getY(i) * j * (0.55 + v * 0.1), pos.getZ(i) * j);
    }
    geo.translate(0, 0.28, 0);
    geo.computeVertexNormals();
    return geo;
  });
  return defaultPebbleGeos;
}

function bakeMeshGeometry(root: THREE.Object3D, mesh: THREE.Mesh, normalizeGrassUv: boolean): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  // Re-centre on the XZ origin and sit on Y = 0
  geo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);
  geo.computeBoundingBox();
  if (normalizeGrassUv) {
    const h = Math.max(0.01, geo.boundingBox!.max.y);
    const p = geo.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = 0.5;
      uv[i * 2 + 1] = Math.max(0, Math.min(1, p.getY(i) / h));
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  geo.computeBoundingSphere();
  return geo;
}

function useCoverGeometries(
  coverId: string,
  defaults: { grass: THREE.BufferGeometry }
): CoverGeometries {
  const regionsVer = useMemo(() => getLiveWorldRegionsVersion(), [coverId]);
  const sha = useMemo(() => {
    const mat = findTerrainMaterial(
      getLiveWorldRegions().terrainMaterials as TerrainMaterial[],
      coverId,
      'GROUND_COVER'
    );
    return mat?.blobSha256 || null;
  }, [coverId, regionsVer]);
  const [custom, setCustom] = useState<CoverGeometries | null>(null);

  useEffect(() => {
    if (!sha) {
      setCustom(null);
      return;
    }
    let cancelled = false;
    let built: THREE.BufferGeometry[] = [];
    void requestTerrainGlb(sha).then((gltf) => {
      if (cancelled || !gltf) return;
      let grassMesh: THREE.Mesh | null = null;
      const pebbleMeshes: THREE.Mesh[] = [];
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (/^grass_/i.test(o.name) && !grassMesh) grassMesh = m;
        else if (/^pebble_/i.test(o.name) && pebbleMeshes.length < PEBBLE_VARIANTS) pebbleMeshes.push(m);
      });
      const grass = grassMesh ? bakeMeshGeometry(gltf.scene, grassMesh, true) : null;
      const pebbles = pebbleMeshes.map((m) => bakeMeshGeometry(gltf.scene, m, false));
      built = [...(grass ? [grass] : []), ...pebbles];
      const defPeb = getDefaultPebbleGeometries();
      setCustom({
        grass: grass || defaults.grass,
        pebbles: pebbles.length > 0 ? pebbles : defPeb,
        isDefault: false,
      });
    });
    return () => {
      cancelled = true;
      built.forEach((g) => g.dispose());
    };
  }, [sha, defaults.grass]);

  return (
    custom || {
      grass: defaults.grass,
      pebbles: getDefaultPebbleGeometries(),
      isDefault: true,
    }
  );
}

function InstancedSet({
  set,
  geometry,
  material,
  center,
  radius,
}: {
  set: CoverInstanceSet;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  center: [number, number, number];
  radius: number;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || set.count === 0) return;
    mesh.instanceMatrix.array.set(set.matrices);
    mesh.count = set.count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(set.colors.slice(), 3);
    mesh.instanceColor.needsUpdate = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(center[0], center[1], center[2]), radius);
  }, [set, center, radius]);

  if (set.count === 0) return null;
  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, set.count]}
      frustumCulled={true}
      castShadow={false}
      receiveShadow={false}
    />
  );
}

function CoverGroupMesh({
  group,
  grassGeometry,
  grassMaterial,
  pebbleMaterial,
  center,
  radius,
  pebblesEnabled,
}: {
  group: GroundCoverGroupBuffer;
  grassGeometry: THREE.BufferGeometry;
  grassMaterial: THREE.ShaderMaterial;
  pebbleMaterial: THREE.Material;
  center: [number, number, number];
  radius: number;
  pebblesEnabled: boolean;
}) {
  const geos = useCoverGeometries(group.coverId, { grass: grassGeometry });
  return (
    <group>
      <InstancedSet
        set={group.grass}
        geometry={geos.grass}
        material={grassMaterial}
        center={center}
        radius={radius}
      />
      {pebblesEnabled &&
        group.pebbles.map((set, i) => (
          <InstancedSet
            key={i}
            set={set}
            geometry={geos.pebbles[i % geos.pebbles.length]}
            material={pebbleMaterial}
            center={center}
            radius={radius}
          />
        ))}
    </group>
  );
}

function StreamedGrassChunkMesh({
  chunk,
  geometry,
  getGrassMaterial,
  pebbleMaterial,
  pebblesEnabled,
}: {
  chunk: LazyGrassChunkBuffer;
  geometry: THREE.BufferGeometry;
  getGrassMaterial: (coverId: string) => THREE.ShaderMaterial;
  pebbleMaterial: THREE.Material;
  pebblesEnabled: boolean;
}) {
  if (chunk.count === 0) return null;
  return (
    <group>
      {chunk.groups.map((g) => (
        <CoverGroupMesh
          key={g.coverId}
          group={g}
          grassGeometry={geometry}
          grassMaterial={getGrassMaterial(g.coverId)}
          pebbleMaterial={pebbleMaterial}
          center={chunk.center}
          radius={chunk.radius}
          pebblesEnabled={pebblesEnabled}
        />
      ))}
    </group>
  );
}

export function InteractiveGrass({
  activeChunks,
}: {
  activeChunks: { key: string; cx: number; cz: number }[];
}) {
  const worldVersion = useGameStore((s) => s.worldVersion);
  const mapSeed = useGameStore((s) => s.mapSeed);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const { isTouchDevice } = useMobileEnv();
  const qualityConfig = getGraphicsConfig(graphicsQuality, isTouchDevice);
  const halfSize = useMemo(() => getActiveWorldHalfSize(), [worldVersion, mapSeed]);
  const forgeAltars = useMemo(() => getActiveForgeAltars(), [worldVersion, mapSeed]);

  const [regionsVer, setRegionsVer] = useState(getLiveWorldRegionsVersion);
  useEffect(() => subscribeWorldRegions((_cfg, ver) => setRegionsVer(ver)), []);

  const geometry = useMemo(() => createGrassTuftGeometry(), []);
  const pebbleMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0, flatShading: true }),
    []
  );
  const pebblesEnabled = graphicsQuality !== 'ECO';

  // One lightweight ShaderMaterial per GROUND_COVER asset (all share the same compiled WebGL program!)
  const materialRegistry = useMemo(() => {
    const covers = (getLiveWorldRegions().terrainMaterials as TerrainMaterial[]).filter(
      (m) => m.kind === 'GROUND_COVER'
    );
    const byId = new Map<string, THREE.ShaderMaterial>();
    const list: THREE.ShaderMaterial[] = [];
    for (const c of covers) {
      const m = createGrassShaderMaterial(c);
      byId.set(c.id, m);
      list.push(m);
    }
    const fallback = list[0] || createGrassShaderMaterial(null);
    if (list.length === 0) list.push(fallback);
    return { byId, list, fallback };
  }, [regionsVer]);

  // Sync Forge Altar positions into every grass shader material whenever map or regions regenerate
  useEffect(() => {
    const count = Math.min(MAX_FORGE_LIGHTS, forgeAltars.length);
    for (let mIdx = 0; mIdx < materialRegistry.list.length; mIdx++) {
      const mat = materialRegistry.list[mIdx];
      const arr = mat.uniforms.uForgePos.value as THREE.Vector3[];
      for (let i = 0; i < count; i++) {
        arr[i].set(forgeAltars[i].x, 0, forgeAltars[i].z);
      }
      mat.uniforms.uForgeCount.value = count;
    }
  }, [forgeAltars, materialRegistry]);

  useEffect(() => {
    return () => {
      materialRegistry.list.forEach((m) => m.dispose());
    };
  }, [materialRegistry]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      pebbleMaterial.dispose();
    };
  }, [geometry, pebbleMaterial]);

  const worldKey = `${worldVersion}-${mapSeed}-${qualityConfig.grassDensityMult}-r${regionsVer}`;

  // Lazily build/fetch ONLY the grass chunks currently near the player!
  const streamedBuffers = useMemo(
    () =>
      activeChunks.map((ch) =>
        getOrBuildLazyGrassChunk(
          worldKey,
          mapSeed,
          halfSize,
          ch.cx,
          ch.cz,
          qualityConfig.grassDensityMult
        )
      ),
    [activeChunks, worldKey, mapSeed, halfSize, qualityConfig.grassDensityMult]
  );

  const smoothTorchRef = useRef(0);
  const smoothWarmthRef = useRef(0);

  useFrame((state, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.05);
    const now = performance.now();

    const specTarget =
      gameRefs.isSpectating && gameRefs.spectatingPlayerId
        ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
        : undefined;
    const visPos = specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerVisualPosition;

    let torchStrength = 0;
    if (specTarget && specTarget.alive) {
      torchStrength = specTarget.torchActive ? 1 : 0;
    } else if (gameRefs.torchUntil > now) {
      const remMs = gameRefs.torchUntil - now;
      torchStrength = remMs < TORCH_FADE_MS ? Math.max(0, remMs / TORCH_FADE_MS) : 1;
    }

    smoothTorchRef.current = THREE.MathUtils.damp(smoothTorchRef.current, torchStrength, 8.0, dt);
    smoothWarmthRef.current = THREE.MathUtils.damp(
      smoothWarmthRef.current,
      store.shrineLit ? 1.0 : 0.0,
      2.0,
      dt
    );

    const t = state.clock.elapsedTime;
    const nf = gameRefs.nightFactor;
    const list = materialRegistry.list;
    for (let i = 0; i < list.length; i++) {
      const u = list[i].uniforms;
      u.uTime.value = t;
      u.uPlayerPos.value.copy(gameRefs.playerVisualPosition);
      u.uVisionPos.value.copy(visPos);
      u.uNightFactor.value = nf;
      u.uTorchStrength.value = smoothTorchRef.current;
      u.uWarmth.value = smoothWarmthRef.current;
    }
  });

  const getGrassMaterial = (coverId: string) =>
    materialRegistry.byId.get(coverId) || materialRegistry.fallback;

  return (
    <group>
      {streamedBuffers.map((chunk) => (
        <StreamedGrassChunkMesh
          key={`${worldKey}-${chunk.key}`}
          chunk={chunk}
          geometry={geometry}
          getGrassMaterial={getGrassMaterial}
          pebbleMaterial={pebbleMaterial}
          pebblesEnabled={pebblesEnabled}
        />
      ))}
    </group>
  );
}
