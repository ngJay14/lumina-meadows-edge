export interface BiomeThemeParsed {
  groundColor: string;
  accentColor: string;
  fogColor: string;
  skyTop: string;
  skyHorizon: string;
  sunColor: string;
  ambientIntensity: number;
  bgmMood: string;
  bgmGain: number;
  groundRgb: [number, number, number];
  accentRgb: [number, number, number];
  fogRgb: [number, number, number];
  skyTopRgb: [number, number, number];
  skyHorizonRgb: [number, number, number];
  sunRgb: [number, number, number];
}

export interface PreparedBiomeMap {
  index: number;
  id: string;
  slug: string;
  mapType: string;
  shape: string;
  originX: number;
  originZ: number;
  width: number;
  height: number;
  halfW: number;
  halfH: number;
  radius: number;
  blendWidth: number;
  halfBlend: number;
  blendNoiseScale: number;
  sortOrder: number;
  noiseOffsetX: number;
  noiseOffsetZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  expMinX: number;
  expMaxX: number;
  expMinZ: number;
  expMaxZ: number;
  polyCount: number;
  polyX: Float64Array | null;
  polyZ: Float64Array | null;
  edgeEx: Float64Array | null;
  edgeEz: Float64Array | null;
  edgeInvLenSq: Float64Array | null;
  theme: BiomeThemeParsed;
}

export interface BiomeWorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  spanX: number;
  spanZ: number;
}

export interface BiomeSampleResult {
  primaryIndex: number;
  secondaryIndex: number;
  blendWeight: number;
  accent: number;
  primaryMapId: string;
  secondaryMapId: string;
  primaryWeight: number;
  secondaryWeight: number;
}

export interface BakedBiomeLookupTexture {
  data: Uint8Array;
  width: number;
  height: number;
  bounds: BiomeWorldBounds;
  mapCount: number;
  elapsedMs: number;
}

export interface BiomeAtmosphereResult {
  fogRgb: [number, number, number];
  skyTopRgb: [number, number, number];
  skyHorizonRgb: [number, number, number];
  groundRgb: [number, number, number];
  accentRgb: [number, number, number];
  sunRgb: [number, number, number];
  ambientIntensity: number;
  bgmMoodA: string;
  bgmMoodB: string;
  bgmWeightB: number;
  bgmGain: number;
}

export function simplex2D(xin: number, yin: number): number;
export function hexToRgbNorm(hex: unknown, fallback?: [number, number, number]): [number, number, number];
export function prepareBiomeMaps(rawMaps?: Array<Record<string, unknown>>): PreparedBiomeMap[];
export function evaluateMapSdf(x: number, z: number, map: PreparedBiomeMap): number;
export function computeBiomeWorldBounds(
  preparedMaps: PreparedBiomeMap[],
  padding?: number
): BiomeWorldBounds;
export function sampleBiomeAt(
  x: number,
  z: number,
  preparedMaps: PreparedBiomeMap[],
  out?: BiomeSampleResult | null
): BiomeSampleResult;
export function bakeBiomeLookupTexture(
  rawOrPreparedMaps: PreparedBiomeMap[] | Array<Record<string, unknown>>,
  bounds?: BiomeWorldBounds | null,
  size?: number
): BakedBiomeLookupTexture;
export function interpolateBiomeAtmosphere(
  sample: BiomeSampleResult,
  preparedMaps: PreparedBiomeMap[],
  out?: BiomeAtmosphereResult | null
): BiomeAtmosphereResult;
