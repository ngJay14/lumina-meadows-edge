import * as THREE from 'three';
import {
  bakeBiomeLookupTexture,
  computeBiomeWorldBounds,
  interpolateBiomeAtmosphere,
  prepareBiomeMaps,
  sampleBiomeAt,
  type BiomeWorldBounds,
  type PreparedBiomeMap,
} from '../../shared/index.mjs';
import type { WorldMapDefinition } from '../data/worldManifest';

export const MAX_SHADER_BIOME_MAPS = 16;
export const BIOME_LOOKUP_SIZE = 512;

export interface BiomeRuntimeBundle {
  preparedMaps: PreparedBiomeMap[];
  bounds: BiomeWorldBounds;
  lookupTexture: THREE.DataTexture;
  groundPalette: THREE.Vector3[];
  accentPalette: THREE.Vector3[];
  lastBakeMs: number;
  mapCount: number;
  signature: string;
}

const DEFAULT_FALLBACK_MAP: Record<string, unknown> = {
  id: 'map_meadows_edge',
  slug: 'meadows-edge',
  mapType: 'open_world',
  shape: 'ROUNDED_RECT',
  originX: 0,
  originZ: 0,
  width: 384,
  height: 384,
  blendWidth: 32,
  blendNoiseScale: 0.035,
  sortOrder: 1,
  themeConfig: {
    groundColor: '#6ab04c',
    accentColor: '#8ec466',
    fogColor: '#cce8d4',
    skyTop: '#5fa8d3',
    skyHorizon: '#eaf4f4',
    ambientIntensity: 0.75,
    bgmMood: 'MEADOW',
  },
};

function computeMapsSignature(maps: Array<Record<string, unknown>>, worldHalfSize: number): string {
  const parts: string[] = [String(worldHalfSize)];
  for (let i = 0; i < maps.length; i++) {
    const m = maps[i];
    parts.push(
      `${String(m.id ?? i)}:${String(m.updatedAt ?? m.updated_at ?? '')}:${String(m.sortOrder ?? m.sort_order ?? i)}:${String(m.shape ?? '')}`
    );
  }
  return parts.join('|');
}

function buildPaletteArrays(preparedMaps: PreparedBiomeMap[]): {
  groundPalette: THREE.Vector3[];
  accentPalette: THREE.Vector3[];
} {
  const groundPalette: THREE.Vector3[] = [];
  const accentPalette: THREE.Vector3[] = [];
  const tmpColor = new THREE.Color();

  for (let i = 0; i < MAX_SHADER_BIOME_MAPS; i++) {
    const map = preparedMaps[i] ?? preparedMaps[0];
    if (map) {
      tmpColor.setRGB(map.theme.groundRgb[0], map.theme.groundRgb[1], map.theme.groundRgb[2]);
      tmpColor.convertSRGBToLinear();
      groundPalette.push(new THREE.Vector3(tmpColor.r, tmpColor.g, tmpColor.b));

      tmpColor.setRGB(map.theme.accentRgb[0], map.theme.accentRgb[1], map.theme.accentRgb[2]);
      tmpColor.convertSRGBToLinear();
      accentPalette.push(new THREE.Vector3(tmpColor.r, tmpColor.g, tmpColor.b));
    } else {
      tmpColor.set('#6ab04c').convertSRGBToLinear();
      groundPalette.push(new THREE.Vector3(tmpColor.r, tmpColor.g, tmpColor.b));
      tmpColor.set('#8ec466').convertSRGBToLinear();
      accentPalette.push(new THREE.Vector3(tmpColor.r, tmpColor.g, tmpColor.b));
    }
  }
  return { groundPalette, accentPalette };
}

let cachedBundle: BiomeRuntimeBundle | null = null;

/**
 * Pre-bakes (or returns cached) 512x512 RGBA `Index + Weight` Biome Lookup DataTexture
 * (`R=mapA_idx, G=mapB_idx, B=blendWeight, A=accent`).
 * Automatically disposes the previous GPU texture whenever maps change.
 */
export function getOrBakeBiomeRuntime(
  manifestMaps: WorldMapDefinition[] | Array<Record<string, unknown>>,
  worldHalfSize = 192,
  filterMapType?: 'open_world' | 'pvp_arena'
): BiomeRuntimeBundle {
  const rawList =
    Array.isArray(manifestMaps) && manifestMaps.length > 0
      ? (manifestMaps as Array<Record<string, unknown>>).filter((m) =>
          filterMapType ? String(m.mapType ?? m.map_type ?? 'open_world') === filterMapType : true
        )
      : [];
  const effectiveMaps = rawList.length > 0 ? rawList : [DEFAULT_FALLBACK_MAP];
  const sig = computeMapsSignature(effectiveMaps, worldHalfSize);

  if (cachedBundle && cachedBundle.signature === sig) {
    return cachedBundle;
  }

  const preparedMaps = prepareBiomeMaps(effectiveMaps);
  const mapBounds = computeBiomeWorldBounds(preparedMaps, 32);
  // Ensure lookup bounds always cover the active playable ground plane
  const minX = Math.min(mapBounds.minX, -worldHalfSize - 32);
  const maxX = Math.max(mapBounds.maxX, worldHalfSize + 32);
  const minZ = Math.min(mapBounds.minZ, -worldHalfSize - 32);
  const maxZ = Math.max(mapBounds.maxZ, worldHalfSize + 32);
  const bounds: BiomeWorldBounds = {
    minX,
    maxX,
    minZ,
    maxZ,
    spanX: Math.max(1, maxX - minX),
    spanZ: Math.max(1, maxZ - minZ),
  };

  const baked = bakeBiomeLookupTexture(preparedMaps, bounds, BIOME_LOOKUP_SIZE);

  // Dispose old GPU DataTexture cleanly before replacing
  if (cachedBundle?.lookupTexture) {
    cachedBundle.lookupTexture.dispose();
  }

  const lookupTexture = new THREE.DataTexture(
    baked.data as unknown as BufferSource,
    baked.width,
    baked.height,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  // NearestFilter preserves discrete integer map indices in R & G without interpolation bleed,
  // while B & A hold smooth pre-baked SDF+Simplex blend weights.
  lookupTexture.minFilter = THREE.NearestFilter;
  lookupTexture.magFilter = THREE.NearestFilter;
  lookupTexture.wrapS = THREE.ClampToEdgeWrapping;
  lookupTexture.wrapT = THREE.ClampToEdgeWrapping;
  lookupTexture.generateMipmaps = false;
  lookupTexture.flipY = false;
  lookupTexture.needsUpdate = true;

  const { groundPalette, accentPalette } = buildPaletteArrays(preparedMaps);

  cachedBundle = {
    preparedMaps,
    bounds,
    lookupTexture,
    groundPalette,
    accentPalette,
    lastBakeMs: baked.elapsedMs,
    mapCount: preparedMaps.length,
    signature: sig,
  };

  // Expose live diagnostics on window for automated QA & runtime inspection
  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).__LUMINA_BIOME_RUNTIME__ = {
      lastBakeMs: baked.elapsedMs,
      mapCount: preparedMaps.length,
      textureWidth: baked.width,
      textureHeight: baked.height,
      bounds,
      sampleAt: (x: number, z: number) => {
        const s = sampleBiomeAt(x, z, preparedMaps);
        const atm = interpolateBiomeAtmosphere(s, preparedMaps);
        return { sample: s, atmosphere: atm };
      },
      benchmarkBake: (testMaps: Array<Record<string, unknown>>) => {
        const res = bakeBiomeLookupTexture(testMaps, null, BIOME_LOOKUP_SIZE);
        return {
          elapsedMs: res.elapsedMs,
          mapCount: res.mapCount,
          width: res.width,
          height: res.height,
        };
      },
    };
  }

  return cachedBundle;
}

export function getCachedBiomeRuntime(): BiomeRuntimeBundle | null {
  return cachedBundle;
}

const PALETTE_LOOKUP_GLSL = `
vec3 luminaPickPalette(vec3 palette[${MAX_SHADER_BIOME_MAPS}], int idx) {
  if (idx == 0) return palette[0];
  if (idx == 1) return palette[1];
  if (idx == 2) return palette[2];
  if (idx == 3) return palette[3];
  if (idx == 4) return palette[4];
  if (idx == 5) return palette[5];
  if (idx == 6) return palette[6];
  if (idx == 7) return palette[7];
  if (idx == 8) return palette[8];
  if (idx == 9) return palette[9];
  if (idx == 10) return palette[10];
  if (idx == 11) return palette[11];
  if (idx == 12) return palette[12];
  if (idx == 13) return palette[13];
  if (idx == 14) return palette[14];
  return palette[15];
}
`;

/**
 * Creates a Three.js terrain material (Standard or Lambert on ECO) with a single-sample
 * (`1 texture2D` per pixel, zero polygon loops) Biome Lookup fragment shader.
 */
export function createBiomeTerrainMaterial(
  runtime: BiomeRuntimeBundle,
  useLightMaterial = false
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  const mat = useLightMaterial
    ? new THREE.MeshLambertMaterial({ color: '#ffffff' })
    : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0.0 });

  const boundsVec = new THREE.Vector4(
    runtime.bounds.minX,
    runtime.bounds.minZ,
    1.0 / runtime.bounds.spanX,
    1.0 / runtime.bounds.spanZ
  );

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBiomeLookup = { value: runtime.lookupTexture };
    shader.uniforms.uBiomeBounds = { value: boundsVec };
    shader.uniforms.uBiomeGroundColors = { value: runtime.groundPalette };
    shader.uniforms.uBiomeAccentColors = { value: runtime.accentPalette };

    shader.vertexShader =
      `varying vec2 vBiomeWorldXZ;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 biomeWorldPos = modelMatrix * vec4(transformed, 1.0);
        vBiomeWorldXZ = biomeWorldPos.xz;
        `
      );

    shader.fragmentShader =
      `
      uniform sampler2D uBiomeLookup;
      uniform vec4 uBiomeBounds;
      uniform vec3 uBiomeGroundColors[${MAX_SHADER_BIOME_MAPS}];
      uniform vec3 uBiomeAccentColors[${MAX_SHADER_BIOME_MAPS}];
      varying vec2 vBiomeWorldXZ;
      ${PALETTE_LOOKUP_GLSL}
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec2 biomeUv = clamp((vBiomeWorldXZ - uBiomeBounds.xy) * uBiomeBounds.zw, 0.0, 1.0);
        // Single texture2D lookup per pixel (R=mapA_idx, G=mapB_idx, B=blendWeight, A=accent)
        vec4 biomeTex = texture2D(uBiomeLookup, biomeUv);
        int idxA = int(clamp(floor(biomeTex.r * 255.0 + 0.5), 0.0, 15.0));
        int idxB = int(clamp(floor(biomeTex.g * 255.0 + 0.5), 0.0, 15.0));
        float blendW = biomeTex.b;
        float accentW = biomeTex.a;
        vec3 baseA = mix(luminaPickPalette(uBiomeGroundColors, idxA), luminaPickPalette(uBiomeAccentColors, idxA), accentW * 0.36);
        vec3 baseB = mix(luminaPickPalette(uBiomeGroundColors, idxB), luminaPickPalette(uBiomeAccentColors, idxB), accentW * 0.36);
        float microGrain = fract(sin(dot(floor(vBiomeWorldXZ * 2.2), vec2(12.9898, 78.233))) * 43758.5453);
        vec3 biomeRgb = mix(baseA, baseB, blendW) * (0.955 + microGrain * 0.09);
        diffuseColor.rgb *= biomeRgb;
        `
      );
  };

  mat.customProgramCacheKey = () =>
    `lumina_biome_terrain_v1_${useLightMaterial ? 'lambert' : 'std'}`;

  return mat;
}
