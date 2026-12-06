export interface ScaleDistributionEntry {
  label: string;
  scale: number;
  minScale?: number;
  maxScale?: number;
  probability: number;
}

export interface ScaledColliderDimensions {
  primitive: 'cylinder' | 'ball' | 'cuboid';
  radius?: number;
  halfHeight?: number;
  halfExtents?: [number, number, number];
  offsetY: number;
}

export interface SpawnedAssetInstance {
  instanceId: string;
  spawnId: string;
  zoneId: string;
  mapId: string;
  assetId: string;
  skinId: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  scaleLabel: string;
  chunkKey: string;
  animationMode: 'NONE' | 'SHADER_SWAY' | 'POOLED_TRIGGER' | string;
  colliderType: 'NONE' | 'SOLID_PRIMITIVE' | 'SENSOR_TRIGGER' | string;
  collider: ScaledColliderDimensions | null;
}

export const DEFAULT_SCALE_DISTRIBUTION: ReadonlyArray<ScaleDistributionEntry>;

export function normalizePolygon2D(rawPoly: unknown): Array<[number, number]>;
export function isPointInPolygon2D(x: number, z: number, pts: Array<[number, number]>): boolean;
export function computePolygonBounds2D(pts: Array<[number, number]>): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};
export function isPointInZone(x: number, z: number, zone: Record<string, unknown>): boolean;
export function normalizeScaleDistributionEntries(raw: unknown): ReadonlyArray<ScaleDistributionEntry>;
export function computeScaledColliderDimensions(
  colliderConfig: Record<string, unknown> | null | undefined,
  scale?: number
): ScaledColliderDimensions;

export function spawnZoneAssetsDeterministic(params: {
  worldSeed: string | number;
  zone: Record<string, unknown>;
  spawnRule: Record<string, unknown>;
  assetDef?: Record<string, unknown> | null;
  chunkSize?: number;
  biomeMaps?: Array<Record<string, unknown>> | null;
}): SpawnedAssetInstance[];

export function spawnWorldAssetsDeterministic(params: {
  worldSeed?: string | number;
  mapId?: string | null;
  zones?: Array<Record<string, unknown>>;
  assetDefinitions?: Array<Record<string, unknown>>;
  zoneAssetSpawns?: Array<Record<string, unknown>>;
  chunkSize?: number;
  biomeMaps?: Array<Record<string, unknown>> | null;
}): {
  allInstances: SpawnedAssetInstance[];
  byChunk: Map<string, SpawnedAssetInstance[]>;
};
