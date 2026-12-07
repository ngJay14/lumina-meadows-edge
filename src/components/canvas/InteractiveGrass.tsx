import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getActiveForgeAltars, getActiveWorldHalfSize } from '../../data/worldLayout';
import { getLiveWorldRegionsVersion, subscribeWorldRegions } from '../../data/worldRegionsStore';
import { TORCH_FADE_MS } from '../../data/perks';
import { gameRefs } from '../../store/gameRefs';
import { useGameStore } from '../../store/useGameStore';
import { getGraphicsConfig } from '../../utils/graphicsQuality';
import { useMobileEnv } from '../../utils/mobile';
import {
  getOrBuildLazyGrassChunk,
  LazyGrassChunkBuffer,
} from '../../utils/mapStreamer';

const MAX_FORGE_LIGHTS = 4;

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPlayerPos;
  varying float vHeight;
  varying float vColorMix;
  varying vec3 vWorldPos;

  void main() {
    vHeight = uv.y;

    // Extract instance world origin
    vec4 instanceOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 worldOrigin = (modelMatrix * instanceOrigin).xyz;
    vColorMix = fract(sin(dot(worldOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);

    vec3 localPos = position;
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(localPos, 1.0);

    // Flexibility increases quadratically toward the tip of the blade
    float tipFactor = vHeight * vHeight;

    // Wind sway
    float wind = sin(uTime * 2.0 + worldOrigin.x * 0.5 + worldOrigin.z * 0.35) * 0.18;
    float gust = cos(uTime * 1.15 + worldOrigin.z * 0.45) * 0.06;
    worldPos.x += (wind + gust) * tipFactor;
    worldPos.z += gust * 0.8 * tipFactor;

    // Interactive bend away from player when distance < 1.5m
    vec2 toBlade = worldOrigin.xz - uPlayerPos.xz;
    float dist = length(toBlade);
    if (dist < 1.5 && dist > 0.001) {
      float push = (1.0 - dist / 1.5);
      push = push * push * 0.72 * tipFactor;
      vec2 pushDir = normalize(toBlade);
      worldPos.x += pushDir.x * push;
      worldPos.z += pushDir.y * push;
      worldPos.y -= push * 0.32;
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
  varying float vHeight;
  varying float vColorMix;
  varying vec3 vWorldPos;

  void main() {
    vec3 baseColor = vec3(0.24, 0.49, 0.19);
    vec3 midColor = mix(vec3(0.39, 0.69, 0.28), vec3(0.46, 0.74, 0.31), vColorMix);
    vec3 tipColor = mix(vec3(0.58, 0.85, 0.34), vec3(0.76, 0.90, 0.42), uWarmth * 0.6 + vColorMix * 0.4);

    vec3 dayCol = mix(baseColor, midColor, smoothstep(0.0, 0.55, vHeight));
    dayCol = mix(dayCol, tipColor, smoothstep(0.45, 1.0, vHeight));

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

function createGrassTuftGeometry(): THREE.BufferGeometry {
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

function StreamedGrassChunkMesh({
  chunk,
  geometry,
  material,
}: {
  chunk: LazyGrassChunkBuffer;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || chunk.count === 0) return;
    mesh.instanceMatrix.array.set(chunk.matrices);
    mesh.count = chunk.count;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(chunk.center[0], chunk.center[1], chunk.center[2]),
      chunk.radius
    );
  }, [chunk]);

  if (chunk.count === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, chunk.count]}
      frustumCulled={true}
    />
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

  const geometry = useMemo(() => createGrassTuftGeometry(), []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uPlayerPos: { value: new THREE.Vector3() },
          uVisionPos: { value: new THREE.Vector3() },
          uWarmth: { value: 0 },
          uNightFactor: { value: 0 },
          uTorchStrength: { value: 0 },
          uForgePos: {
            value: Array.from({ length: MAX_FORGE_LIGHTS }, () => new THREE.Vector3(9999, 0, 9999)),
          },
          uForgeCount: { value: 0 },
        },
        side: THREE.DoubleSide,
      }),
    []
  );

  // Sync Forge Altar positions into grass shader uniform whenever map regenerates
  useEffect(() => {
    const arr = material.uniforms.uForgePos.value as THREE.Vector3[];
    const count = Math.min(MAX_FORGE_LIGHTS, forgeAltars.length);
    for (let i = 0; i < count; i++) {
      arr[i].set(forgeAltars[i].x, 0, forgeAltars[i].z);
    }
    material.uniforms.uForgeCount.value = count;
  }, [forgeAltars, material]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  const [regionsVer, setRegionsVer] = useState(getLiveWorldRegionsVersion);
  useEffect(() => subscribeWorldRegions((_cfg, ver) => setRegionsVer(ver)), []);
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

  useFrame((state, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) return;
    const dt = Math.min(rawDelta, 0.1);
    const now = performance.now();

    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uPlayerPos.value.copy(gameRefs.playerVisualPosition);

    const specTarget =
      gameRefs.isSpectating && gameRefs.spectatingPlayerId
        ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
        : undefined;
    const visPos = specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerVisualPosition;
    material.uniforms.uVisionPos.value.copy(visPos);

    let torchStrength = 0;
    if (specTarget && specTarget.alive) {
      torchStrength = specTarget.torchActive ? 1 : 0;
    } else if (gameRefs.torchUntil > now) {
      const remMs = gameRefs.torchUntil - now;
      torchStrength = remMs < TORCH_FADE_MS ? Math.max(0, remMs / TORCH_FADE_MS) : 1;
    }

    material.uniforms.uNightFactor.value = gameRefs.nightFactor;
    material.uniforms.uTorchStrength.value = THREE.MathUtils.damp(
      material.uniforms.uTorchStrength.value,
      torchStrength,
      8.0,
      dt
    );

    const shrineLit = store.shrineLit;
    const targetWarmth = shrineLit ? 1.0 : 0.0;
    material.uniforms.uWarmth.value = THREE.MathUtils.damp(
      material.uniforms.uWarmth.value,
      targetWarmth,
      2.0,
      dt
    );
  });

  return (
    <group>
      {streamedBuffers.map((chunk) => (
        <StreamedGrassChunkMesh
          key={`${worldKey}-${chunk.key}`}
          chunk={chunk}
          geometry={geometry}
          material={material}
        />
      ))}
    </group>
  );
}
