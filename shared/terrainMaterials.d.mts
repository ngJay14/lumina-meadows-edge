export type TerrainMaterialKind = 'GROUND' | 'TRAIL' | 'WATER' | 'BANK' | 'BRIDGE' | 'GROUND_COVER';
export type GrassSwayPreset = 'BREEZE' | 'WINDY' | 'WAVE_FIELD' | 'PULSE' | 'NONE';
export type TerrainStyle =
  | 'GRASS'
  | 'SNOW'
  | 'SAND'
  | 'MUD'
  | 'LEAF'
  | 'MOSS'
  | 'DIRT'
  | 'COBBLE'
  | 'TIMBER'
  | 'STONE'
  | 'ROPE'
  | 'WATER';

export interface TerrainMaterialParams {
  grassDensity?: number;
  grassScaleMin?: number;
  grassScaleMax?: number;
  grassHeightMult?: number;
  grassTipColor?: string;
  swayPreset?: GrassSwayPreset;
  windSpeed?: number;
  windStrength?: number;
  gustStrength?: number;
  windDirectionDeg?: number;
  playerBendRadius?: number;
  playerBendStrength?: number;
  pebbleDensity?: number;
  pebbleScaleMin?: number;
  pebbleScaleMax?: number;
  flowSpeed?: number;
  foamWidth?: number;
  opacity?: number;
  waveScale?: number;
  shimmerStrength?: number;
  bankWidthExtra?: number;
}

export interface TerrainMaterial {
  id: string;
  kind: TerrainMaterialKind;
  name: { vi: string; en: string };
  style: TerrainStyle;
  color: string;
  accentColor: string;
  tileSizeM: number;
  blobSha256: string | null;
  params: TerrainMaterialParams;
  isBuiltin: boolean;
  modelMeta?: {
    filename: string;
    sizeBytes: number;
    materialNames: string[];
    nodeNames: string[];
  };
}

export interface TerrainSurfaces {
  trailMaterialId: string;
  bridgeMaterialId: string;
  bankMaterialId: string;
}

export const TERRAIN_MATERIAL_KINDS: TerrainMaterialKind[];
export const GRASS_SWAY_PRESETS: GrassSwayPreset[];
export const TERRAIN_STYLES: TerrainStyle[];
export const TERRAIN_GLB_MAX_BYTES: number;
export const DEFAULT_TERRAIN_MATERIALS: TerrainMaterial[];
export const DEFAULT_REGION_TERRAIN: Record<string, { ground: string; cover: string }>;
export const DEFAULT_TERRAIN_SURFACES: TerrainSurfaces;
export const FALLBACK_GROUND_ID: string;
export const FALLBACK_COVER_ID: string;
export const FALLBACK_TRAIL_ID: string;
export const FALLBACK_BRIDGE_ID: string;
export const FALLBACK_WATER_ID: string;
export const FALLBACK_BANK_ID: string;

export function sanitizeTerrainMaterial(raw: unknown, builtin?: TerrainMaterial | null): TerrainMaterial | null;
export function sanitizeTerrainMaterials(raw: unknown): TerrainMaterial[];
export function findTerrainMaterial(
  materials: TerrainMaterial[],
  id: string,
  kind?: TerrainMaterialKind
): TerrainMaterial | null;
export function resolveTerrainMaterial(
  materials: TerrainMaterial[],
  id: string,
  kind: TerrainMaterialKind,
  fallbackId: string
): TerrainMaterial;
export function sanitizeRegionTerrainRefs(
  rawRegion: unknown,
  regionId: string,
  materials: TerrainMaterial[]
): { groundMaterialId: string; groundCoverId: string | null };
export function sanitizeTerrainSurfaces(raw: unknown, materials: TerrainMaterial[]): TerrainSurfaces;
export function sanitizeWaterMaterialRef(raw: unknown, materials: TerrainMaterial[]): string;
export function sanitizeBankMaterialRef(
  raw: unknown,
  materials: TerrainMaterial[],
  fallbackId?: string
): string;
