import type { LocalizedText, ModelMeta } from './mapAssetTypes.mjs';

export type WeatherCategory = 'CLEAR' | 'PRECIPITATION' | 'WIND_STORM' | 'AMBIENT_PARTICLE';
export type WeatherIconKey =
  | 'clear'
  | 'snow'
  | 'blizzard'
  | 'rain'
  | 'storm'
  | 'sand'
  | 'heat'
  | 'sakura'
  | 'leaf'
  | 'spore';

export type RegionWeatherMode = 'SCHEDULED_EVENTS' | 'FIXED' | 'DYNAMIC_CYCLE';
export type WeatherPhase = 'CALM' | 'ACTIVE' | 'FIXED';

export interface RegionWeatherConfig {
  mode: RegionWeatherMode;
  baseWeatherId: string;
  defaultWeatherId: string;
  allowedWeatherIds: string[];
  intervalMinSec: number;
  intervalMaxSec: number;
  durationMinSec: number;
  durationMaxSec: number;
  transitionFadeSec: number;
  cycleMinSec: number;
  cycleMaxSec: number;
  intensityMult: number;
}

export interface ResolvedRegionWeatherState {
  weatherId: string;
  phase: WeatherPhase;
  transitionFactor: number;
  phaseRemainingSec: number;
  nextWeatherId: string;
  activeEventWeatherId: string;
}

export interface WeatherTimelineSegment {
  phase: WeatherPhase;
  weatherId: string;
  startSec: number;
  endSec: number;
}

export interface WeatherParticlesConfig {
  enabled: boolean;
  countHigh: number;
  countBalanced: number;
  countEco: number;
  color: string;
  emissiveColor: string;
  scaleMin: number;
  scaleMax: number;
  fallSpeed: number;
  windX: number;
  windZ: number;
  turbulence: number;
  spinSpeed: number;
  areaRadius: number;
  spawnHeight: number;
}

export interface WeatherFootprintsConfig {
  enabled: boolean;
  defaultModelPath: string | null;
  blobSha256: string | null;
  modelUrl?: string | null;
  modelMeta: ModelMeta;
  fadeDurationSec: number;
  strideDistanceM: number;
  scale: number;
  color: string;
  opacity: number;
}

export interface WeatherAtmosphereConfig {
  fogDensityMult: number;
  fogTint: string;
  fogTintStrength: number;
  sunIntensityMult: number;
  lightningEnabled: boolean;
  lightningIntervalSec: number;
}

export interface WeatherPlayerEffectsConfig {
  moveSpeedMult: number;
  staminaDrainMult: number;
  staminaRegenMult: number;
  windPushForce: number;
  dotDamagePerSec: number;
  lightningHazardEnabled: boolean;
  lightningHazardDamage: number;
  statusLabel: LocalizedText;
}

export interface WeatherPresetDefinition {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  category: WeatherCategory;
  iconKey: WeatherIconKey;
  defaultParticleModelPath: string | null;
  particleBlobSha256: string | null;
  particleModelUrl?: string | null;
  particleModelMeta: ModelMeta;
  particles: WeatherParticlesConfig;
  footprints: WeatherFootprintsConfig;
  atmosphere: WeatherAtmosphereConfig;
  playerEffects: WeatherPlayerEffectsConfig;
  isBuiltin: boolean;
  updatedAt?: string;
}

export const MAX_WEATHER_GLB_BYTES: number;
export const WEATHER_CATEGORIES: WeatherCategory[];
export const WEATHER_ICON_KEYS: WeatherIconKey[];
export const WEATHER_CATEGORY_META: Record<
  WeatherCategory,
  { id: WeatherCategory; name: LocalizedText; badgeColor: string }
>;

export function buildDefaultRegionWeatherConfig(
  overrides?: Partial<RegionWeatherConfig>
): RegionWeatherConfig;
export function sanitizeRegionWeatherConfig(
  raw: unknown,
  fallback?: Partial<RegionWeatherConfig> | null
): RegionWeatherConfig;
export function sanitizeWeatherPreset(
  raw: unknown,
  existing?: Partial<WeatherPresetDefinition> | null
): WeatherPresetDefinition;
export function resolveRegionWeatherState(
  region: { id: string; weather?: RegionWeatherConfig } | null | undefined,
  worldSeed: number,
  elapsedSec: number
): ResolvedRegionWeatherState;
export function simulateRegionWeatherTimeline(
  region: { id: string; weather?: RegionWeatherConfig } | null | undefined,
  worldSeed?: number,
  horizonSec?: number
): WeatherTimelineSegment[];
export function resolveRegionWeatherId(
  region: { id: string; weather?: RegionWeatherConfig } | null | undefined,
  worldSeed: number,
  elapsedSec: number
): string;
