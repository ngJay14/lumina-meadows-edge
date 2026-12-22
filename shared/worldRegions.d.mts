import { RegionAssetSpawnRule } from './mapAssetTypes.mjs';
import { RegionWeatherConfig } from './weatherTypes.mjs';
import { RegionBossSpawnRule, RegionMobSpawnRule } from './creatureAssetTypes.mjs';
import { RegionNpcSpawnRule } from './npcTypes.mjs';
import { TerrainMaterial, TerrainSurfaces } from './terrainMaterials.mjs';

export interface LocalizedText {
  vi: string;
  en: string;
}

export type RegionShape = 'CIRCLE' | 'ELLIPSE' | 'ROUNDED_RECT' | 'POLYGON';
export type WaterDepth = 'SHALLOW' | 'DEEP';

export interface RegionPropWeights {
  pineTree: number;
  oakTree: number;
  rock: number;
  mushroom: number;
  flowerBush: number;
  ruinArch: number;
  stealthBush: number;
  mudPuddle: number;
}

export interface RegionThemeConfig {
  groundColor: string;
  groundAccentColor: string;
  mapColor: string;
  foliageTint: string;
  grassTint: string;
  fogColor: string;
  skyColor: string;
  sunColor: string;
  ambientTint: string;
  fogDensityMult: number;
}

export interface RegionWaypointConfig {
  x: number;
  z: number;
  color: string;
  unlockedByDefault: boolean;
}

export interface WorldRegionConfig {
  id: string;
  name: LocalizedText;
  subtitle: LocalizedText;
  enabled: boolean;
  sortOrder: number;
  isSafeZone: boolean;
  shape: RegionShape;
  centerX: number;
  centerZ: number;
  width: number;
  height: number;
  rotationDeg: number;
  polygonPoints: [number, number][];
  blendWidth: number;
  blendNoiseScale: number;
  levelMin: number;
  levelMax: number;
  mobDensityMult: number;
  maxActiveMobs?: number;
  mobRespawnMult?: number;
  mobExpMult?: number;
  nightDensityMult?: number;
  mobHpMult: number;
  mobAtkMult: number;
  hasBossArena: boolean;
  bossName: string;
  waypoint: RegionWaypointConfig;
  connectedRegionIds: string[];
  groundMaterialId: string;
  groundCoverId: string | null;
  theme: RegionThemeConfig;
  propWeights: RegionPropWeights;
  assetSpawns: RegionAssetSpawnRule[];
  weather: RegionWeatherConfig;
  mobSpawns?: RegionMobSpawnRule[];
  bossSpawns?: RegionBossSpawnRule[];
  npcSpawns?: RegionNpcSpawnRule[];
}

export interface WorldRiverConfig {
  id: string;
  name: LocalizedText;
  depth: WaterDepth;
  width: number;
  slowFactor: number;
  color: string;
  waterMaterialId: string;
  bankMaterialId: string;
  points: [number, number][];
}

export interface WorldLakeConfig {
  id: string;
  name: LocalizedText;
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
  rotationDeg: number;
  depth: WaterDepth;
  slowFactor: number;
  color: string;
  waterMaterialId: string;
  bankMaterialId: string;
}

export interface WorldBridgeConfig {
  id: string;
  x: number;
  z: number;
  angle: number;
  length: number;
  width: number;
  auto: boolean;
}

export interface WorldBoundsConfig {
  soloHalfSize: number;
  coopBaseHalfSize: number;
  coopHalfSizePerPlayer: number;
  pvpBaseHalfSize: number;
  defaultBlendWidth: number;
  defaultBlendNoiseScale: number;
}

export interface WaterAnimationConfig {
  enabled: boolean;
  flowSpeed: number;
  waveScale: number;
  shimmerStrength: number;
  foamWidth: number;
  deepOpacity: number;
  shallowOpacity: number;
}

export interface WorldRegionsConfig {
  worldBounds: WorldBoundsConfig;
  regions: WorldRegionConfig[];
  terrainMaterials: TerrainMaterial[];
  terrainSurfaces: TerrainSurfaces;
  waterways: {
    rivers: WorldRiverConfig[];
    lakes: WorldLakeConfig[];
    bridges: WorldBridgeConfig[];
    waterAnimation: WaterAnimationConfig;
  };
}

export interface BiomeSampleResult {
  primaryIndex: number;
  secondaryIndex: number;
  primaryRegion: WorldRegionConfig;
  secondaryRegion: WorldRegionConfig;
  blendWeight: number;
  accentNoise: number;
}

export interface RoadSegment {
  fromId: string;
  toId: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

export interface BridgeSurfaceResult {
  onBridge: boolean;
  elevationY: number;
  bridge: WorldBridgeConfig | null;
  localX: number;
  localZ: number;
}

export interface WaterSampleResult {
  inWater: boolean;
  onBridge: boolean;
  depth: 'NONE' | WaterDepth;
  slowFactor: number;
  pushOutX: number;
  pushOutZ: number;
  bridgeElevationY?: number;
}

export const BRIDGE_DECK_TOP_Y: number;
export const BRIDGE_RAMP_LENGTH: number;
export const DEFAULT_PROP_WEIGHTS: RegionPropWeights;
export const DEFAULT_WORLD_REGIONS_CONFIG: WorldRegionsConfig;

export function mulberry32(seed: number): () => number;
export function valueNoise2D(x: number, z: number): number;
export function fbm2D(x: number, z: number, octaves?: number): number;
export function cloneDefaultWorldRegionsConfig(): WorldRegionsConfig;
export function applyBiomeThemePresetsToWorld(config: WorldRegionsConfig): WorldRegionsConfig;
export function buildThemedAssetSpawnsForRegion(region: Pick<WorldRegionConfig, 'id' | 'propWeights' | 'width' | 'height'>): RegionAssetSpawnRule[];
export function sanitizeWorldRegionsConfig(raw: unknown): WorldRegionsConfig;
export function signedDistanceToRegion(x: number, z: number, region: WorldRegionConfig): number;
export function sampleBiomeAt(x: number, z: number, config?: WorldRegionsConfig): BiomeSampleResult;
export function sampleRiverPolyline(points: [number, number][], subdivisionsPerSeg?: number): [number, number][];
export function getWorldRoadSegments(config?: WorldRegionsConfig): RoadSegment[];
export function computeWorldBridges(config?: WorldRegionsConfig): WorldBridgeConfig[];
export function distanceToRoadNetwork(x: number, z: number, roadSegments: RoadSegment[]): number;
export function getBridgeSurfaceAt(x: number, z: number, bridges: WorldBridgeConfig[]): BridgeSurfaceResult;
export function isPointOnBridge(x: number, z: number, bridges: WorldBridgeConfig[], extraMargin?: number): boolean;
export function sampleWaterAt(
  x: number,
  z: number,
  config: WorldRegionsConfig,
  cachedPolylines?: [number, number][][],
  cachedBridges?: WorldBridgeConfig[]
): WaterSampleResult;

export interface WaterBodySampleResult {
  inWater: boolean;
  depth: 'NONE' | 'SHALLOW' | 'DEEP';
  slowFactor: number;
  pushOutX: number;
  pushOutZ: number;
  pushInX: number;
  pushInZ: number;
  nearestWaterDist: number;
}

export function sampleWaterBodyAt(
  x: number,
  z: number,
  config: WorldRegionsConfig,
  cachedPolylines?: [number, number][][]
): WaterBodySampleResult;
export function validateWorldRegionsConfig(config: unknown): { valid: boolean; errors: string[] };

export interface ComputedBossArenaSpec {
  arenaId: string;
  index: number;
  romanNumeral: string;
  center: [number, number];
  radius: number;
  wallRadius: number;
  regionId?: string;
  creatureId?: string;
  customName?: string;
  hpMult?: number;
  atkMult?: number;
  respawnSec?: number;
}

export function computeBossArenaSpecs(
  worldRegions: WorldRegionsConfig | null | undefined,
  options?: {
    mode?: string;
    playerCount?: number;
    halfSize?: number;
    tutorialMode?: boolean;
    coopBossCount?: number;
    bossCountOverride?: number | null;
  }
): ComputedBossArenaSpec[];
