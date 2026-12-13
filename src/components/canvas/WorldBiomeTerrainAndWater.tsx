import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeObbCollider, type Collider2D } from '../../../shared/collision2d.mjs';
import { clientCollisionWorld } from '../../utils/clientCollisionWorld';
import {
  BRIDGE_DECK_TOP_Y,
  BRIDGE_RAMP_LENGTH,
  sampleRiverPolyline,
  WaterAnimationConfig,
  WorldBridgeConfig,
  WorldLakeConfig,
} from '../../../shared/worldRegions.mjs';
import {
  getCachedWorldBridges,
  getLiveWorldRegions,
  getLiveWorldRegionsVersion,
  subscribeWorldRegions,
} from '../../data/worldRegionsStore';
import { gameRefs } from '../../store/gameRefs';
import { FALLBACK_BANK_ID, findTerrainMaterial, resolveTerrainMaterial, TerrainMaterial } from '../../../shared/terrainMaterials.mjs';
import { useGameStore } from '../../store/useGameStore';
import { getOrBakeWorldBiomeAssets } from '../../utils/biomeTextureBaker';
import {
  getBankSurfaceTexture,
  getBridgeSurfaceTexture,
  getCachedTerrainGlb,
  getTerrainRuntimeVersion,
  requestTerrainGlb,
  resolveWaterOverride,
  subscribeTerrainRuntime,
} from '../../utils/terrainMaterialRuntime';

/** Smooth 0..1 mask indicating how deep world point (wx, wz) sits inside any lake ellipse. */
function sampleLakeOverlapAt(wx: number, wz: number, lakes: WorldLakeConfig[], padMeters = 2.0): number {
  let maxMask = 0;
  for (let i = 0; i < lakes.length; i++) {
    const lk = lakes[i];
    const dx = wx - lk.x;
    const dz = wz - lk.z;
    const rad = ((lk.rotationDeg || 0) * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const rx = Math.max(1, lk.radiusX + padMeters);
    const rz = Math.max(1, lk.radiusZ + padMeters);
    const normR = Math.hypot(lx / rx, lz / rz);
    if (normR < 1.0) {
      // 0 at outer rim (normR = 1.0), ramps smoothly to 1 well inside the lake (normR <= 0.65)
      const t = Math.max(0, Math.min(1, (1.0 - normR) / 0.35));
      const smooth = t * t * (3 - 2 * t);
      if (smooth > maxMask) maxMask = smooth;
    }
  }
  return maxMask;
}

function buildRiverRibbonGeometry(
  points: [number, number][],
  width: number,
  y = 0.055,
  lakes: WorldLakeConfig[] = [],
  bankPadMeters = 2.0
): THREE.BufferGeometry {
  const poly = sampleRiverPolyline(points, 14);
  const n = poly.length;
  if (n < 2) return new THREE.BufferGeometry();

  // Pre-compute cumulative lengths so we can feather both river endpoints smoothly
  const cumLen: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    cumLen[i] = cumLen[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
  }
  const totalLen = Math.max(0.01, cumLen[n - 1]);
  const endFeatherLen = Math.min(5.5, totalLen * 0.16);

  const positions: number[] = [];
  const uvs: number[] = [];
  const lakeMasks: number[] = [];
  const endFades: number[] = [];
  const indices: number[] = [];
  const halfW = width * 0.5;

  for (let i = 0; i < n; i++) {
    const curr = poly[i];
    const prev = poly[Math.max(0, i - 1)];
    const next = poly[Math.min(n - 1, i + 1)];
    let tx = next[0] - prev[0];
    let tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Perpendicular normal in XZ
    const nx = -tz;
    const nz = tx;

    const lx = curr[0] - nx * halfW;
    const lz = curr[1] - nz * halfW;
    const rx = curr[0] + nx * halfW;
    const rz = curr[1] + nz * halfW;

    const dFromStart = cumLen[i];
    const dFromEnd = totalLen - cumLen[i];
    const rawEnd = Math.min(dFromStart, dFromEnd) / Math.max(0.1, endFeatherLen);
    const clampedEnd = Math.max(0, Math.min(1, rawEnd));
    const endFade = clampedEnd * clampedEnd * (3 - 2 * clampedEnd);

    positions.push(lx, y, lz);
    positions.push(rx, y, rz);
    uvs.push(0, cumLen[i] * 0.075);
    uvs.push(1, cumLen[i] * 0.075);
    lakeMasks.push(sampleLakeOverlapAt(lx, lz, lakes, bankPadMeters));
    lakeMasks.push(sampleLakeOverlapAt(rx, rz, lakes, bankPadMeters));
    endFades.push(endFade, endFade);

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
  geo.setAttribute('aLakeMask', new THREE.Float32BufferAttribute(lakeMasks, 1));
  geo.setAttribute('aEndFade', new THREE.Float32BufferAttribute(endFades, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const RIVER_VERTEX_SHADER = /* glsl */ `
  attribute float aLakeMask;
  attribute float aEndFade;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vLakeMask;
  varying float vEndFade;
  void main() {
    vUv = uv;
    vLakeMask = aLakeMask;
    vEndFade = aEndFade;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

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
  varying float vLakeMask;
  varying float vEndFade;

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

    // Animated shoreline foam along both banks (suppressed smoothly where river meets a lake!)
    float foamJitter = sin(vUv.y * 14.0 - flow * 3.2) * 0.035 + cos(vUv.y * 23.0 + flow * 1.9) * 0.02;
    float foamStart = max(0.05, 1.0 - uFoamWidth * 2.2 + foamJitter);
    float lakeQuiet = 1.0 - smoothstep(0.0, 0.65, vLakeMask);
    float foam = smoothstep(foamStart, 1.0, edgeDist) * step(0.005, uFoamWidth) * lakeQuiet * vEndFade;
    col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.78);

    // Night dimming
    vec3 nightCol = col * vec3(0.22, 0.30, 0.48);
    col = mix(col, nightCol, uNightFactor * 0.82);

    // Soft feather at bank edges, endpoints, and smoothly dissolve into lakes (zero hard cut!)
    float edgeAlpha = 1.0 - smoothstep(0.92, 1.0, edgeDist);
    float lakeFade = 1.0 - smoothstep(0.05, 0.88, vLakeMask);
    float finalAlpha = uOpacity * mix(0.65, 1.0, edgeAlpha) * lakeFade * vEndFade;
    if (finalAlpha < 0.004) discard;
    gl_FragColor = vec4(col, finalAlpha);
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

function mergeWaterAnim(
  base: WaterAnimationConfig,
  wo: ReturnType<typeof resolveWaterOverride>
): WaterAnimationConfig {
  if (!wo) return base;
  return {
    ...base,
    flowSpeed: wo.flowSpeed ?? base.flowSpeed,
    waveScale: wo.waveScale ?? base.waveScale,
    shimmerStrength: wo.shimmerStrength ?? base.shimmerStrength,
    foamWidth: wo.foamWidth ?? base.foamWidth,
    deepOpacity: wo.opacity ?? base.deepOpacity,
    shallowOpacity: wo.opacity !== undefined ? Math.min(wo.opacity, base.shallowOpacity) : base.shallowOpacity,
  };
}

function createWaterShaderMaterial(
  kind: 'RIVER' | 'LAKE',
  colorHex: string,
  isDeep: boolean,
  anim: WaterAnimationConfig
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: kind === 'RIVER' ? RIVER_VERTEX_SHADER : WATER_VERTEX_SHADER,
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


// Feathered alpha maps so river banks / lake rims dissolve into the ground instead of a hard edge.
let bankAlphaMapRiver: THREE.CanvasTexture | null = null;
let bankAlphaMapLake: THREE.CanvasTexture | null = null;

function getBankAlphaMap(kind: 'river' | 'lake'): THREE.CanvasTexture {
  const existing = kind === 'river' ? bankAlphaMapRiver : bankAlphaMapLake;
  if (existing) return existing;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  if (kind === 'river') {
    const g = ctx.createLinearGradient(0, 0, size, 0);
    g.addColorStop(0, '#000000');
    g.addColorStop(0.18, '#9a9a9a');
    g.addColorStop(0.4, '#ffffff');
    g.addColorStop(0.6, '#ffffff');
    g.addColorStop(0.82, '#9a9a9a');
    g.addColorStop(1, '#000000');
    ctx.fillStyle = g;
  } else {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.72, '#ffffff');
    g.addColorStop(0.88, '#8a8a8a');
    g.addColorStop(1, '#000000');
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (kind === 'river') bankAlphaMapRiver = tex;
  else bankAlphaMapLake = tex;
  return tex;
}

interface BridgeModelFit {
  scene: THREE.Object3D;
  sizeX: number;
  sizeZ: number;
  deckTopY: number;
}

/** Loads a Blender bridge `.glb` (Deck/Rail/Post/Ramp) and measures it. Falls back to null (procedural bridge). */
function useBridgeModel(material: TerrainMaterial | null): BridgeModelFit | null {
  const sha = material?.blobSha256 || null;
  const [fit, setFit] = useState<BridgeModelFit | null>(null);

  useEffect(() => {
    if (!sha) {
      setFit(null);
      return;
    }
    let cancelled = false;
    const apply = (gltf: { scene: THREE.Object3D } | null) => {
      if (cancelled || !gltf) return;
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = box.getSize(new THREE.Vector3());
      let deckTop = box.max.y;
      gltf.scene.traverse((o) => {
        if (/^deck/i.test(o.name)) {
          deckTop = new THREE.Box3().setFromObject(o).max.y;
        }
      });
      if (size.x < 0.5 || size.z < 0.2) return;
      setFit({ scene: gltf.scene, sizeX: size.x, sizeZ: size.z, deckTopY: deckTop });
    };
    const cached = getCachedTerrainGlb(sha);
    if (cached) apply(cached);
    else void requestTerrainGlb(sha).then(apply);
    return () => {
      cancelled = true;
    };
  }, [sha]);

  return fit;
}

function BridgeGlbModel({
  fit,
  length,
  width,
}: {
  fit: BridgeModelFit;
  length: number;
  width: number;
}) {
  const instance = useMemo(() => {
    const clone = fit.scene.clone(true);
    clone.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    return clone;
  }, [fit]);
  // Parent RigidBody sits at y = 0; deck top must land on BRIDGE_DECK_TOP_Y (0.34).
  const y = BRIDGE_DECK_TOP_Y - fit.deckTopY;
  return (
    <primitive
      object={instance}
      position={[0, y, 0]}
      scale={[length / fit.sizeX, 1, width / fit.sizeZ]}
    />
  );
}

/** Exact linear wedge ramp matching getBridgeSurfaceAt() to the millimeter (0.34m at deck edge -> 0.0m at outer end). */
function buildBridgeRampWedgeGeometry(dir: 1 | -1, rampLength: number, width: number, topY: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const x0 = 0;
  const x1 = dir * rampLength;
  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(...a, ...b, ...c);
    uvs.push(a[0] * 0.25, (a[2] + hw) / Math.max(0.1, width));
    uvs.push(b[0] * 0.25, (b[2] + hw) / Math.max(0.1, width));
    uvs.push(c[0] * 0.25, (c[2] + hw) / Math.max(0.1, width));
  };
  if (dir > 0) {
    // Top sloped face (+Y normal)
    pushTri([x0, topY, -hw], [x0, topY, hw], [x1, 0, hw]);
    pushTri([x0, topY, -hw], [x1, 0, hw], [x1, 0, -hw]);
    // Side walls
    pushTri([x0, 0, hw], [x1, 0, hw], [x0, topY, hw]);
    pushTri([x0, 0, -hw], [x0, topY, -hw], [x1, 0, -hw]);
  } else {
    pushTri([x1, 0, -hw], [x1, 0, hw], [x0, topY, hw]);
    pushTri([x1, 0, -hw], [x0, topY, hw], [x0, topY, -hw]);
    pushTri([x0, 0, hw], [x0, topY, hw], [x1, 0, hw]);
    pushTri([x0, 0, -hw], [x1, 0, -hw], [x0, topY, -hw]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Realistic procedural bridge supporting TIMBER (wood planks), STONE (masonry blocks), and ROPE (bamboo & rope cables). */
function ProceduralBridgeVisual({
  bridge,
  material,
}: {
  bridge: WorldBridgeConfig;
  material: TerrainMaterial | null;
}) {
  const style = material?.style || 'TIMBER';
  const mainColor = material?.color || (style === 'STONE' ? '#8f969e' : style === 'ROPE' ? '#b38b4d' : '#8c5a32');
  const accentColor = material?.accentColor || (style === 'STONE' ? '#626970' : style === 'ROPE' ? '#75532a' : '#5c381c');
  const halfL = bridge.length * 0.5;
  const halfW = bridge.width * 0.5;
  const deckTex = useMemo(
    () => getBridgeSurfaceTexture(material, Math.max(2, bridge.length / 4), Math.max(1, bridge.width / 3.2)),
    [material, bridge.length, bridge.width]
  );
  const rampGeoPos = useMemo(
    () => buildBridgeRampWedgeGeometry(1, BRIDGE_RAMP_LENGTH, bridge.width - 0.06, BRIDGE_DECK_TOP_Y),
    [bridge.width]
  );
  const rampGeoNeg = useMemo(
    () => buildBridgeRampWedgeGeometry(-1, BRIDGE_RAMP_LENGTH, bridge.width - 0.06, BRIDGE_DECK_TOP_Y),
    [bridge.width]
  );
  useEffect(() => {
    return () => {
      rampGeoPos.dispose();
      rampGeoNeg.dispose();
    };
  }, [rampGeoPos, rampGeoNeg]);

  // Spaced intermediate railing posts along bridge length
  const postXs = useMemo(() => {
    const spacing = style === 'STONE' ? 3.2 : 2.4;
    const count = Math.max(2, Math.round(bridge.length / spacing));
    const xs: number[] = [];
    for (let i = 1; i < count; i++) {
      xs.push(-halfL + (bridge.length * i) / count);
    }
    return xs;
  }, [bridge.length, halfL, style]);

  const deckThick = 0.26;
  const deckCenterY = BRIDGE_DECK_TOP_Y - deckThick * 0.5; // top face sits at exact BRIDGE_DECK_TOP_Y (0.34)
  const railZ = halfW - 0.16;

  return (
    <group>
      {/* Main textured deck (top surface = exact BRIDGE_DECK_TOP_Y = 0.34m) */}
      <mesh position={[0, deckCenterY, 0]} receiveShadow castShadow>
        <boxGeometry args={[bridge.length, deckThick, bridge.width]} />
        <meshStandardMaterial color="#ffffff" map={deckTex} roughness={style === 'STONE' ? 0.92 : 0.86} />
      </mesh>

      {/* Exact wedge approach ramps at both ends (0.34m -> 0.0m over BRIDGE_RAMP_LENGTH = 1.8m) */}
      <mesh position={[halfL, 0, 0]} geometry={rampGeoPos} receiveShadow>
        <meshStandardMaterial color="#ffffff" map={deckTex} roughness={style === 'STONE' ? 0.92 : 0.88} />
      </mesh>
      <mesh position={[-halfL, 0, 0]} geometry={rampGeoNeg} receiveShadow>
        <meshStandardMaterial color="#ffffff" map={deckTex} roughness={style === 'STONE' ? 0.92 : 0.88} />
      </mesh>

      {/* Raised side curb beams framing the deck edges */}
      {[-1, 1].map((sz) => (
        <mesh key={`curb-${sz}`} position={[0, BRIDGE_DECK_TOP_Y + 0.05, sz * (halfW - 0.14)]} castShadow receiveShadow>
          <boxGeometry args={[bridge.length + 0.1, 0.1, 0.24]} />
          <meshStandardMaterial color={accentColor} roughness={0.9} />
        </mesh>
      ))}

      {style === 'STONE' ? (
        <>
          {/* Stone low parapet walls + coping stones */}
          {[-1, 1].map((sz) => (
            <group key={`stone-wall-${sz}`}>
              <mesh position={[0, BRIDGE_DECK_TOP_Y + 0.32, sz * railZ]} castShadow receiveShadow>
                <boxGeometry args={[bridge.length, 0.56, 0.28]} />
                <meshStandardMaterial color="#ffffff" map={deckTex} roughness={0.93} />
              </mesh>
              <mesh position={[0, BRIDGE_DECK_TOP_Y + 0.63, sz * railZ]} castShadow>
                <boxGeometry args={[bridge.length + 0.12, 0.09, 0.36]} />
                <meshStandardMaterial color={accentColor} roughness={0.9} />
              </mesh>
            </group>
          ))}
          {/* Stone buttress posts */}
          {postXs.map((px, i) =>
            [-1, 1].map((sz) => (
              <mesh key={`sp-${i}-${sz}`} position={[px, BRIDGE_DECK_TOP_Y + 0.36, sz * railZ]} castShadow>
                <boxGeometry args={[0.38, 0.72, 0.42]} />
                <meshStandardMaterial color={accentColor} roughness={0.92} />
              </mesh>
            ))
          )}
        </>
      ) : style === 'ROPE' ? (
        <>
          {/* Bamboo/Rope twin suspension cables + slender vertical posts */}
          {[-1, 1].map((sz) => (
            <group key={`rope-rail-${sz}`}>
              <mesh position={[0, BRIDGE_DECK_TOP_Y + 0.68, sz * railZ]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.045, 0.045, bridge.length, 6]} />
                <meshStandardMaterial color="#c8a870" roughness={0.94} />
              </mesh>
              <mesh position={[0, BRIDGE_DECK_TOP_Y + 0.36, sz * railZ]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.032, 0.032, bridge.length, 6]} />
                <meshStandardMaterial color="#b08e58" roughness={0.94} />
              </mesh>
            </group>
          ))}
          {postXs.map((px, i) =>
            [-1, 1].map((sz) => (
              <mesh key={`rp-${i}-${sz}`} position={[px, BRIDGE_DECK_TOP_Y + 0.38, sz * railZ]} castShadow>
                <cylinderGeometry args={[0.075, 0.09, 0.88, 6]} />
                <meshStandardMaterial color={accentColor} roughness={0.9} />
              </mesh>
            ))
          )}
        </>
      ) : (
        <>
          {/* Timber top handrail + mid rail + vertical balusters */}
          {[-1, 1].map((sz) => (
            <group key={`wood-rail-${sz}`}>
              <mesh position={[0, BRIDGE_DECK_TOP_Y + 0.66, sz * railZ]} castShadow>
                <boxGeometry args={[bridge.length, 0.12, 0.2]} />
                <meshStandardMaterial color={accentColor} roughness={0.86} />
              </mesh>
              <mesh position={[0, BRIDGE_DECK_TOP_Y + 0.34, sz * railZ]} castShadow>
                <boxGeometry args={[bridge.length, 0.08, 0.14]} />
                <meshStandardMaterial color={mainColor} roughness={0.88} />
              </mesh>
            </group>
          ))}
          {postXs.map((px, i) =>
            [-1, 1].map((sz) => (
              <mesh key={`wp-${i}-${sz}`} position={[px, BRIDGE_DECK_TOP_Y + 0.36, sz * railZ]} castShadow>
                <boxGeometry args={[0.16, 0.72, 0.16]} />
                <meshStandardMaterial color={accentColor} roughness={0.88} />
              </mesh>
            ))
          )}
        </>
      )}

      {/* 4 Capped Anchor Pillars at the 4 corners */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <group key={`anchor-${sx}-${sz}`} position={[sx * (halfL - 0.28), 0, sz * (halfW - 0.18)]}>
            <mesh position={[0, BRIDGE_DECK_TOP_Y + 0.42, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.52, 1.05, 0.52]} />
              <meshStandardMaterial color={style === 'ROPE' ? accentColor : '#858e96'} roughness={0.9} />
            </mesh>
            <mesh position={[0, BRIDGE_DECK_TOP_Y + 0.99, 0]} castShadow>
              <boxGeometry args={[0.62, 0.12, 0.62]} />
              <meshStandardMaterial color={style === 'STONE' ? mainColor : accentColor} roughness={0.86} />
            </mesh>
          </group>
        ))
      )}
    </group>
  );
}

/** Creates a riverbank MeshStandardMaterial whose alpha fades cleanly to 0 inside lakes & at endpoints. */
function createRiverBankMaterial(bankTex: THREE.DataTexture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: bankTex,
    roughness: 0.96,
    side: THREE.DoubleSide,
    transparent: true,
    alphaMap: getBankAlphaMap('river'),
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aLakeMask;
        attribute float aEndFade;
        varying float vBankLakeMask;
        varying float vBankEndFade;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBankLakeMask = aLakeMask;
        vBankEndFade = aEndFade;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vBankLakeMask;
        varying float vBankEndFade;`
      )
      .replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
        diffuseColor.a *= (1.0 - smoothstep(0.0, 0.52, vBankLakeMask)) * vBankEndFade;`
      );
  };
  mat.customProgramCacheKey = () => 'lumina_river_bank_v1';
  return mat;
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
  const [runtimeVer, setRuntimeVer] = useState(getTerrainRuntimeVersion);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);

  useEffect(() => {
    return subscribeWorldRegions((_cfg, ver) => setRegionsVer(ver));
  }, []);
  useEffect(() => subscribeTerrainRuntime(() => setRuntimeVer(getTerrainRuntimeVersion())), []);

  const baked = useMemo(() => {
    if (isPvp) return null;
    return getOrBakeWorldBiomeAssets(halfSize);
  }, [halfSize, isPvp, regionsVer, runtimeVer]);

  // ECO keeps the flat smooth colour only (1 texture fetch); BALANCED/HIGH add the detail layer array.
  const detailStrength = graphicsQuality === 'ECO' ? 0 : graphicsQuality === 'BALANCED' ? 0.85 : 1;

  const material = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      color: isPvp ? '#6ab04c' : '#ffffff',
      roughness: 0.95,
      metalness: 0.02,
    });

    if (!isPvp && baked) {
      const layers = baked.layerSet;
      const tiles = new Array<number>(16).fill(4);
      if (layers) layers.tileSizes.forEach((t, i) => (tiles[i] = t));
      const uniforms = {
        uBiomeColorTex: { value: baked.colorTexture },
        uBiomeIndexTex: { value: baked.indexWeightTexture },
        uGroundLayers: { value: layers ? layers.texture : null },
        uLayerTile: { value: tiles },
        uTrailLayer: { value: baked.trailLayer },
        uDetailStrength: { value: layers ? detailStrength : 0 },
        uWorldSpanHalf: { value: baked.worldSpanHalf },
      };

      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);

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
            uniform sampler2D uBiomeColorTex;
            uniform sampler2D uBiomeIndexTex;
            uniform highp sampler2DArray uGroundLayers;
            uniform float uLayerTile[16];
            uniform float uTrailLayer;
            uniform float uDetailStrength;
            uniform float uWorldSpanHalf;
            varying vec3 vBiomeWorldPos;`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            vec2 bUv = clamp((vBiomeWorldPos.xz + vec2(uWorldSpanHalf)) / (uWorldSpanHalf * 2.0), 0.001, 0.999);
            // Colour texture is LINEAR filtered: biome borders, accents and trail edges interpolate smoothly.
            vec4 cInfo = texture2D(uBiomeColorTex, bUv);
            vec3 baseCol = cInfo.rgb;

            if (uDetailStrength > 0.001) {
              float roadAmt = smoothstep(0.06, 0.92, cInfo.a);
              vec4 bInfo = texture2D(uBiomeIndexTex, bUv);
              float lA = floor(bInfo.r * 255.0 + 0.5);
              float lB = floor(bInfo.g * 255.0 + 0.5);
              float bw = bInfo.b;
              vec2 wUv = vBiomeWorldPos.xz;
              vec3 dA = texture(uGroundLayers, vec3(wUv / uLayerTile[int(lA)], lA)).rgb;
              vec3 dB = texture(uGroundLayers, vec3(wUv / uLayerTile[int(lB)], lB)).rgb;
              vec3 detail = mix(dA, dB, bw);
              vec3 dT = texture(uGroundLayers, vec3(wUv / uLayerTile[int(uTrailLayer)], uTrailLayer)).rgb;
              detail = mix(detail, dT, roadAmt);
              baseCol *= mix(vec3(1.0), detail * 2.0, uDetailStrength);
            } else {
              // Fine procedural world-space micro-grain for ECO
              baseCol += vec3(sin(vBiomeWorldPos.x * 0.9) * cos(vBiomeWorldPos.z * 0.9) * 0.025);
            }
            diffuseColor.rgb = clamp(baseCol, 0.03, 0.98);`
          );
      };
      mat.customProgramCacheKey = () => 'lumina_biome_ground_v2';
    }

    return mat;
  }, [baked, isPvp, detailStrength]);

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
  const [runtimeVer, setRuntimeVer] = useState(getTerrainRuntimeVersion);
  useEffect(() => subscribeTerrainRuntime(() => setRuntimeVer(getTerrainRuntimeVersion())), []);
  const bridgeMaterial = useMemo(
    () =>
      findTerrainMaterial(
        config.terrainMaterials,
        config.terrainSurfaces?.bridgeMaterialId,
        'BRIDGE'
      ) as TerrainMaterial | null,
    [config]
  );
  const bridgeFit = useBridgeModel(bridgeMaterial);

  const riverItems = useMemo(() => {
    if (isPvp) return [];
    const defaultBankId = config.terrainSurfaces?.bankMaterialId || FALLBACK_BANK_ID;
    return config.waterways.rivers.map((rv) => {
      const isDeep = rv.depth === 'DEEP';
      const wo = resolveWaterOverride(
        findTerrainMaterial(config.terrainMaterials, rv.waterMaterialId, 'WATER') as TerrainMaterial | null
      );
      const bankMat = resolveTerrainMaterial(
        config.terrainMaterials,
        rv.bankMaterialId || defaultBankId,
        'BANK',
        FALLBACK_BANK_ID
      );
      const bankExtra = bankMat.params?.bankWidthExtra ?? 3.6;
      const bankTex = getBankSurfaceTexture(bankMat);
      return {
        river: rv,
        geo: buildRiverRibbonGeometry(rv.points, rv.width, isDeep ? 0.056 : 0.048, config.waterways.lakes, 2.5),
        bankGeo: buildRiverRibbonGeometry(rv.points, rv.width + bankExtra, 0.028, config.waterways.lakes, 4.5),
        bankMat: createRiverBankMaterial(bankTex),
        waterMat: createWaterShaderMaterial(
          'RIVER',
          wo?.color || rv.color || (isDeep ? '#2b6cb0' : '#3b8299'),
          isDeep,
          mergeWaterAnim(waterAnim, wo)
        ),
      };
    });
  }, [config, isPvp, waterAnim, runtimeVer]);

  const lakeItems = useMemo(() => {
    if (isPvp) return [];
    const defaultBankId = config.terrainSurfaces?.bankMaterialId || FALLBACK_BANK_ID;
    return config.waterways.lakes.map((lk) => {
      const isDeep = lk.depth === 'DEEP';
      const wo = resolveWaterOverride(
        findTerrainMaterial(config.terrainMaterials, lk.waterMaterialId, 'WATER') as TerrainMaterial | null
      );
      const bankMat = resolveTerrainMaterial(
        config.terrainMaterials,
        lk.bankMaterialId || defaultBankId,
        'BANK',
        FALLBACK_BANK_ID
      );
      const bankExtra = bankMat.params?.bankWidthExtra ?? 3.2;
      const bankTex = getBankSurfaceTexture(bankMat);
      return {
        lake: lk,
        bankExtra,
        bankTex,
        waterMat: createWaterShaderMaterial(
          'LAKE',
          wo?.color || lk.color || (isDeep ? '#1e4e79' : '#2f7a96'),
          isDeep,
          mergeWaterAnim(waterAnim, wo)
        ),
      };
    });
  }, [config, isPvp, waterAnim, runtimeVer]);

  useEffect(() => {
    waterMaterialsRef.current = [
      ...riverItems.map((r) => r.waterMat),
      ...lakeItems.map((l) => l.waterMat),
    ];
    return () => {
      riverItems.forEach((item) => {
        item.geo.dispose();
        item.bankGeo.dispose();
        item.bankMat.dispose();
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
      {/* Animated Rivers + Data-Driven Feathered Banks (smoothly dissolved into lakes) */}
      {riverItems.map(({ river, geo, bankGeo, bankMat, waterMat }) => (
        <group key={`river-${river.id}`}>
          <mesh geometry={bankGeo} material={bankMat} receiveShadow />
          <mesh geometry={geo} material={waterMat} renderOrder={2} />
        </group>
      ))}

      {/* Animated Lakes & Coastal Sea Bay */}
      {lakeItems.map(({ lake: lk, bankExtra, bankTex, waterMat }) => (
        <group
          key={`lake-${lk.id}`}
          position={[lk.x, lk.depth === 'DEEP' ? 0.052 : 0.045, lk.z]}
          rotation={[0, -((lk.rotationDeg || 0) * Math.PI) / 180, 0]}
        >
          {/* Shore rim (data-driven bank material) */}
          <mesh
            position={[0, -0.024, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[lk.radiusX + bankExtra, lk.radiusZ + bankExtra, 1]}
          >
            <circleGeometry args={[1, 32]} />
            <meshStandardMaterial
              color="#ffffff"
              map={bankTex}
              roughness={0.95}
              transparent
              alphaMap={getBankAlphaMap('lake')}
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={-1}
            />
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

      {/* Bridges over Deep Rivers (pure-JS 2D guardrail colliders + exact wedge ramps matching getBridgeSurfaceAt) */}
      <BridgeGuardrailColliders bridges={bridges} />
      {bridges.map((br) => (
        <group
          key={`bridge-${br.id}`}
          position={[br.x, 0, br.z]}
          rotation={[0, -br.angle, 0]}
        >
          {bridgeFit ? (
            <BridgeGlbModel fit={bridgeFit} length={br.length + BRIDGE_RAMP_LENGTH * 2} width={br.width} />
          ) : (
            <ProceduralBridgeVisual bridge={br} material={bridgeMaterial} />
          )}
        </group>
      ))}
    </group>
  );
}

function BridgeGuardrailColliders({
  bridges,
}: {
  bridges: Array<{ id: string; x: number; z: number; angle: number; length: number; width: number }>;
}) {
  useEffect(() => {
    const shapes: Collider2D[] = [];
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      const rotY = -br.angle;
      const sinR = Math.sin(rotY);
      const cosR = Math.cos(rotY);
      const hw = br.length * 0.5 + 0.15;
      const hd = 0.22;
      const zOff = br.width * 0.5 - 0.16;
      shapes.push(
        makeObbCollider(br.x + zOff * sinR, br.z + zOff * cosR, hw, hd, rotY),
        makeObbCollider(br.x - zOff * sinR, br.z - zOff * cosR, hw, hd, rotY)
      );
    }
    clientCollisionWorld.setGroup('bridges', shapes);
    return () => {
      clientCollisionWorld.clearGroup('bridges');
    };
  }, [bridges]);

  return null;
}
