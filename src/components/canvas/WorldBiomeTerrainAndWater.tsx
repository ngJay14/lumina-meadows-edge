import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  sampleRiverPolyline,
  WaterAnimationConfig,
} from '../../../shared/worldRegions.mjs';
import {
  getCachedWorldBridges,
  getLiveWorldRegions,
  getLiveWorldRegionsVersion,
  subscribeWorldRegions,
} from '../../data/worldRegionsStore';
import { gameRefs } from '../../store/gameRefs';
import { getOrBakeWorldBiomeAssets } from '../../utils/biomeTextureBaker';

function buildRiverRibbonGeometry(
  points: [number, number][],
  width: number,
  y = 0.055
): THREE.BufferGeometry {
  const poly = sampleRiverPolyline(points, 14);
  const n = poly.length;
  if (n < 2) return new THREE.BufferGeometry();

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = width * 0.5;
  let accumLen = 0;

  for (let i = 0; i < n; i++) {
    const curr = poly[i];
    const prev = poly[Math.max(0, i - 1)];
    const next = poly[Math.min(n - 1, i + 1)];
    if (i > 0) {
      accumLen += Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    }
    let tx = next[0] - prev[0];
    let tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Perpendicular normal in XZ
    const nx = -tz;
    const nz = tx;

    positions.push(curr[0] - nx * halfW, y, curr[1] - nz * halfW);
    positions.push(curr[0] + nx * halfW, y, curr[1] + nz * halfW);
    uvs.push(0, accumLen * 0.075);
    uvs.push(1, accumLen * 0.075);

    if (i < n - 1) {
      const b = i * 2;
      // Counter-clockwise winding when viewed from +Y so face normals point UP (+Y)
      indices.push(b, b + 1, b + 2);
      indices.push(b + 1, b + 3, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RIVER_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform float uTime;
  uniform float uFlowSpeed;
  uniform float uWaveScale;
  uniform float uShimmerStrength;
  uniform float uFoamWidth;
  uniform float uOpacity;
  uniform float uNightFactor;
  uniform float uIsDeep;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    float flow = uTime * uFlowSpeed;
    // Two-layer flowing ripples along river length (vUv.y)
    float w1 = sin((vUv.y * 6.5 * uWaveScale) - flow * 2.8 + sin(vUv.x * 9.0) * 0.65);
    float w2 = cos((vUv.y * 11.0 * uWaveScale) - flow * 4.1 - vUv.x * 13.0 * uWaveScale);
    float ripple = (w1 * 0.55 + w2 * 0.45) * 0.5 + 0.5;

    // Cross-river depth gradient (deeper & richer in center, lighter near banks)
    float edgeDist = abs(vUv.x - 0.5) * 2.0; // 0 at center, 1 at bank
    vec3 deepCol = uBaseColor * (uIsDeep > 0.5 ? 0.72 : 0.88);
    vec3 shallowCol = mix(uBaseColor, vec3(0.55, 0.85, 0.94), 0.35);
    vec3 col = mix(deepCol, shallowCol, smoothstep(0.35, 1.0, edgeDist));

    // Animated specular shimmer bands
    float shimmer = smoothstep(0.68, 0.98, ripple) * uShimmerStrength;
    col += vec3(0.75, 0.92, 1.0) * shimmer * 0.45;

    // Animated shoreline foam along both banks
    float foamJitter = sin(vUv.y * 14.0 - flow * 3.2) * 0.035 + cos(vUv.y * 23.0 + flow * 1.9) * 0.02;
    float foamStart = max(0.05, 1.0 - uFoamWidth * 2.2 + foamJitter);
    float foam = smoothstep(foamStart, 1.0, edgeDist) * step(0.005, uFoamWidth);
    col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.78);

    // Night dimming
    vec3 nightCol = col * vec3(0.22, 0.30, 0.48);
    col = mix(col, nightCol, uNightFactor * 0.82);

    // Soft feather right at extreme bank edge
    float edgeAlpha = 1.0 - smoothstep(0.92, 1.0, edgeDist);
    gl_FragColor = vec4(col, uOpacity * mix(0.65, 1.0, edgeAlpha));
  }
`;

const LAKE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform float uTime;
  uniform float uFlowSpeed;
  uniform float uWaveScale;
  uniform float uShimmerStrength;
  uniform float uFoamWidth;
  uniform float uOpacity;
  uniform float uNightFactor;
  uniform float uIsDeep;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    float t = uTime * max(0.15, uFlowSpeed) * 0.75;
    float r = length(vUv - vec2(0.5)) * 2.0; // 0 center, 1 shore

    // Gentle lapping concentric & world-space ripples
    float w1 = sin(r * 16.0 * uWaveScale - t * 2.4 + sin(vWorldPos.x * 0.35) * 0.8);
    float w2 = cos((vWorldPos.x * 0.42 + vWorldPos.z * 0.38) * uWaveScale + t * 1.8);
    float ripple = (w1 * 0.5 + w2 * 0.5) * 0.5 + 0.5;

    vec3 deepCol = uBaseColor * (uIsDeep > 0.5 ? 0.68 : 0.86);
    vec3 shallowCol = mix(uBaseColor, vec3(0.55, 0.86, 0.95), 0.36);
    vec3 col = mix(deepCol, shallowCol, smoothstep(0.38, 1.0, r));

    float shimmer = smoothstep(0.70, 0.98, ripple) * uShimmerStrength;
    col += vec3(0.78, 0.93, 1.0) * shimmer * 0.42;

    float foamWave = sin(r * 24.0 - t * 3.0 + vWorldPos.x * 0.25) * 0.03;
    float foamStart = max(0.08, 1.0 - uFoamWidth * 1.9 + foamWave);
    float foam = smoothstep(foamStart, 0.99, r) * step(0.005, uFoamWidth);
    col = mix(col, vec3(0.93, 0.98, 1.0), foam * 0.75);

    vec3 nightCol = col * vec3(0.22, 0.30, 0.48);
    col = mix(col, nightCol, uNightFactor * 0.82);

    float edgeAlpha = 1.0 - smoothstep(0.93, 1.0, r);
    gl_FragColor = vec4(col, uOpacity * mix(0.6, 1.0, edgeAlpha));
  }
`;

function createWaterShaderMaterial(
  kind: 'RIVER' | 'LAKE',
  colorHex: string,
  isDeep: boolean,
  anim: WaterAnimationConfig
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: kind === 'RIVER' ? RIVER_FRAGMENT_SHADER : LAKE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uBaseColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uFlowSpeed: { value: anim.enabled ? anim.flowSpeed : 0 },
      uWaveScale: { value: anim.waveScale },
      uShimmerStrength: { value: anim.enabled ? anim.shimmerStrength : 0 },
      uFoamWidth: { value: anim.foamWidth },
      uOpacity: { value: isDeep ? anim.deepOpacity : anim.shallowOpacity },
      uNightFactor: { value: 0 },
      uIsDeep: { value: isDeep ? 1.0 : 0.0 },
    },
  });
}

export function BiomeGroundMesh({
  halfSize,
  shadows,
  isPvp,
}: {
  halfSize: number;
  shadows: boolean;
  isPvp: boolean;
}) {
  const [regionsVer, setRegionsVer] = useState(getLiveWorldRegionsVersion);

  useEffect(() => {
    return subscribeWorldRegions((_cfg, ver) => setRegionsVer(ver));
  }, []);

  const baked = useMemo(() => {
    if (isPvp) return null;
    return getOrBakeWorldBiomeAssets(halfSize);
  }, [halfSize, isPvp, regionsVer]);

  const material = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      color: isPvp ? '#6ab04c' : '#ffffff',
      roughness: 0.95,
      metalness: 0.02,
    });

    if (!isPvp && baked) {
      const uniforms = {
        uBiomeIndexTex: { value: baked.indexWeightTexture },
        uBiomePaletteTex: { value: baked.paletteTexture },
        uWorldSpanHalf: { value: baked.worldSpanHalf },
      };

      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uBiomeIndexTex = uniforms.uBiomeIndexTex;
        shader.uniforms.uBiomePaletteTex = uniforms.uBiomePaletteTex;
        shader.uniforms.uWorldSpanHalf = uniforms.uWorldSpanHalf;

        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vBiomeWorldPos;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vBiomeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform sampler2D uBiomeIndexTex;
            uniform sampler2D uBiomePaletteTex;
            uniform float uWorldSpanHalf;
            varying vec3 vBiomeWorldPos;`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec2 bUv = clamp((vBiomeWorldPos.xz + vec2(uWorldSpanHalf)) / (uWorldSpanHalf * 2.0), 0.001, 0.999);
            vec4 bInfo = texture2D(uBiomeIndexTex, bUv);
            float idxA = (bInfo.r * 255.0 + 0.5) / 64.0;
            float idxB = (bInfo.g * 255.0 + 0.5) / 64.0;
            float bWeight = bInfo.b;
            vec3 colA = texture2D(uBiomePaletteTex, vec2(idxA, 0.25)).rgb;
            vec3 colB = texture2D(uBiomePaletteTex, vec2(idxB, 0.25)).rgb;
            vec3 accA = texture2D(uBiomePaletteTex, vec2(idxA, 0.75)).rgb;
            vec3 baseCol = mix(colA, colB, bWeight);

            float rawA = bInfo.a * 255.0;
            if (rawA >= 200.0) {
              float roadAmt = clamp((rawA - 200.0) / 55.0, 0.0, 1.0);
              vec3 roadCol = vec3(0.76, 0.62, 0.43);
              baseCol = mix(baseCol, roadCol, roadAmt * 0.85);
            } else {
              float accAmt = clamp((rawA / 199.0 - 0.42) * 0.65, 0.0, 0.42);
              baseCol = mix(baseCol, accA, accAmt);
            }

            // Fine procedural world-space micro-grain for crisp close-up texture
            float micro = sin(vBiomeWorldPos.x * 0.9) * cos(vBiomeWorldPos.z * 0.9) * 0.025;
            diffuseColor.rgb = clamp(baseCol + vec3(micro), 0.04, 0.98);`
          );
      };
      mat.customProgramCacheKey = () => `lumina_biome_ground_v1_${regionsVer}`;
    }

    return mat;
  }, [baked, isPvp, regionsVer]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  const planeSpan = (halfSize + 150) * 2;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow={shadows} material={material}>
      <planeGeometry args={[planeSpan, planeSpan]} />
    </mesh>
  );
}

export function WorldWaterwaysAndBridges({ isPvp }: { isPvp: boolean }) {
  const [regionsVer, setRegionsVer] = useState(getLiveWorldRegionsVersion);
  const waterMaterialsRef = useRef<THREE.ShaderMaterial[]>([]);

  useEffect(() => {
    return subscribeWorldRegions((_cfg, ver) => setRegionsVer(ver));
  }, []);

  const config = useMemo(() => getLiveWorldRegions(), [regionsVer]);
  const bridges = useMemo(() => getCachedWorldBridges(), [regionsVer]);
  const waterAnim = config.waterways.waterAnimation;

  const riverItems = useMemo(() => {
    if (isPvp) return [];
    return config.waterways.rivers.map((rv) => {
      const isDeep = rv.depth === 'DEEP';
      return {
        river: rv,
        geo: buildRiverRibbonGeometry(rv.points, rv.width, isDeep ? 0.056 : 0.048),
        bankGeo: buildRiverRibbonGeometry(rv.points, rv.width + 3.6, 0.028),
        waterMat: createWaterShaderMaterial(
          'RIVER',
          rv.color || (isDeep ? '#2b6cb0' : '#3b8299'),
          isDeep,
          waterAnim
        ),
      };
    });
  }, [config, isPvp, waterAnim]);

  const lakeItems = useMemo(() => {
    if (isPvp) return [];
    return config.waterways.lakes.map((lk) => {
      const isDeep = lk.depth === 'DEEP';
      return {
        lake: lk,
        waterMat: createWaterShaderMaterial(
          'LAKE',
          lk.color || (isDeep ? '#1e4e79' : '#2f7a96'),
          isDeep,
          waterAnim
        ),
      };
    });
  }, [config, isPvp, waterAnim]);

  useEffect(() => {
    waterMaterialsRef.current = [
      ...riverItems.map((r) => r.waterMat),
      ...lakeItems.map((l) => l.waterMat),
    ];
    return () => {
      riverItems.forEach((item) => {
        item.geo.dispose();
        item.bankGeo.dispose();
        item.waterMat.dispose();
      });
      lakeItems.forEach((item) => {
        item.waterMat.dispose();
      });
    };
  }, [riverItems, lakeItems]);

  // Zero-allocation uniform animation tick (60 FPS Desktop & Mobile)
  useFrame((state) => {
    const mats = waterMaterialsRef.current;
    if (mats.length === 0) return;
    const t = state.clock.elapsedTime;
    const nf = gameRefs.nightFactor;
    for (let i = 0; i < mats.length; i++) {
      mats[i].uniforms.uTime.value = t;
      mats[i].uniforms.uNightFactor.value = nf;
    }
  });

  if (isPvp) return null;

  return (
    <group>
      {/* Animated Rivers + Soft Sandy Banks */}
      {riverItems.map(({ river, geo, bankGeo, waterMat }) => (
        <group key={`river-${river.id}`}>
          <mesh geometry={bankGeo} receiveShadow>
            <meshStandardMaterial color="#bfa982" roughness={0.96} side={THREE.DoubleSide} />
          </mesh>
          <mesh geometry={geo} material={waterMat} renderOrder={2} />
        </group>
      ))}

      {/* Animated Lakes & Coastal Sea Bay */}
      {lakeItems.map(({ lake: lk, waterMat }) => (
        <group
          key={`lake-${lk.id}`}
          position={[lk.x, lk.depth === 'DEEP' ? 0.052 : 0.045, lk.z]}
          rotation={[0, -((lk.rotationDeg || 0) * Math.PI) / 180, 0]}
        >
          {/* Shore sand rim */}
          <mesh
            position={[0, -0.024, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[lk.radiusX + 3.2, lk.radiusZ + 3.2, 1]}
          >
            <circleGeometry args={[1, 32]} />
            <meshStandardMaterial color="#c8b489" roughness={0.95} />
          </mesh>
          {/* Animated water surface */}
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[lk.radiusX, lk.radiusZ, 1]}
            material={waterMat}
            renderOrder={2}
          >
            <circleGeometry args={[1, 36]} />
          </mesh>
        </group>
      ))}

      {/* Bridges over Deep Rivers (with solid Rapier side guardrail colliders + gentle approach ramps) */}
      {bridges.map((br) => (
        <RigidBody
          key={`bridge-${br.id}`}
          type="fixed"
          position={[br.x, 0.2, br.z]}
          rotation={[0, -br.angle, 0]}
          colliders={false}
        >
          {/* Solid side guardrail colliders prevent walking/dodging off bridge sides into deep river */}
          <CuboidCollider
            args={[br.length * 0.5 + 0.15, 0.95, 0.22]}
            position={[0, 0.75, br.width * 0.5 - 0.16]}
          />
          <CuboidCollider
            args={[br.length * 0.5 + 0.15, 0.95, 0.22]}
            position={[0, 0.75, -br.width * 0.5 + 0.16]}
          />

          {/* Main timber deck */}
          <mesh receiveShadow castShadow>
            <boxGeometry args={[br.length, 0.26, br.width]} />
            <meshStandardMaterial color="#8c5a32" roughness={0.86} />
          </mesh>
          {/* Gentle timber approach ramps at both ends */}
          <mesh
            position={[br.length * 0.5 + 0.55, -0.075, 0]}
            rotation={[0, 0, -0.17]}
            receiveShadow
          >
            <boxGeometry args={[1.3, 0.14, br.width - 0.1]} />
            <meshStandardMaterial color="#7d4f2b" roughness={0.88} />
          </mesh>
          <mesh
            position={[-(br.length * 0.5 + 0.55), -0.075, 0]}
            rotation={[0, 0, 0.17]}
            receiveShadow
          >
            <boxGeometry args={[1.3, 0.14, br.width - 0.1]} />
            <meshStandardMaterial color="#7d4f2b" roughness={0.88} />
          </mesh>
          {/* Side wooden railings */}
          <mesh position={[0, 0.55, br.width * 0.5 - 0.16]} castShadow>
            <boxGeometry args={[br.length, 0.18, 0.22]} />
            <meshStandardMaterial color="#6b4222" roughness={0.88} />
          </mesh>
          <mesh position={[0, 0.55, -br.width * 0.5 + 0.16]} castShadow>
            <boxGeometry args={[br.length, 0.18, 0.22]} />
            <meshStandardMaterial color="#6b4222" roughness={0.88} />
          </mesh>
          {/* 4 Stone Anchor Pillars */}
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <mesh
                key={`${sx}_${sz}`}
                position={[
                  sx * (br.length * 0.5 - 0.35),
                  0.45,
                  sz * (br.width * 0.5 - 0.18),
                ]}
                castShadow
              >
                <boxGeometry args={[0.55, 1.05, 0.55]} />
                <meshStandardMaterial color="#8b949e" roughness={0.9} />
              </mesh>
            ))
          )}
        </RigidBody>
      ))}
    </group>
  );
}
