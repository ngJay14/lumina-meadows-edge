import { LocalizedText, RegionPropWeights } from './worldRegions.mjs';

export const MAX_MAP_ASSET_GLB_BYTES: number;

export type AssetBehaviorType =
  | 'DECORATIVE_SOLID'
  | 'STEALTH_HIDE'
  | 'SLOW_ZONE'
  | 'SHOP_FORGE'
  | 'SPEED_BOOST'
  | 'HEAL_REST'
  | 'DAMAGE_HAZARD'
  | 'BOUNCE_PAD'
  | 'RESOURCE_NODE'
  | 'PORTAL_WAYPOINT'
  | 'EXPLOSIVE_BARREL'
  | 'LIGHT_BEACON';

export type AssetAnimationMode = 'NONE' | 'SHADER_SWAY' | 'GLB_CLIP_LOOP' | 'POOLED_TRIGGER';

export type AssetColliderType =
  | 'NONE'
  | 'SOLID_CYLINDER'
  | 'SOLID_BOX'
  | 'SOLID_SPHERE'
  | 'SENSOR_TRIGGER';

export interface AssetBehaviorMetaInfo {
  type: AssetBehaviorType;
  name: LocalizedText;
  shortDesc: LocalizedText;
  triggerMechanism: LocalizedText;
  gameplayImpact: LocalizedText;
  examples: LocalizedText;
  recommendedCollider: AssetColliderType;
  recommendedAnimationMode: AssetAnimationMode;
  badgeColor: string;
  defaultBehaviorConfig: Record<string, unknown>;
}

export interface AssetFieldHelpEntry {
  shortHint: string;
  usage: string;
  logicDetail: string;
  example: string;
}

export interface MapAssetAnimationTrackMeta {
  name: string;
  durationSec: number;
  channelCount?: number;
}

export interface MapAssetModelMeta {
  meshCount: number;
  triangleCount: number;
  nodeNames: string[];
  animations: MapAssetAnimationTrackMeta[];
  sizeBytes?: number;
  filename?: string;
}

export interface MapAssetTransformConfig {
  defaultScale: number;
  scaleMin: number;
  scaleMax: number;
  offsetY: number;
  rotationYDeg: number;
  randomRotationY: boolean;
  foliageTintable: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
}

export interface MapAssetAnimationConfig {
  mode: AssetAnimationMode;
  idleClip: string;
  triggerClip: string;
  interactClip: string;
  animSpeed: number;
  loopIdle: boolean;
}

export interface MapAssetColliderConfig {
  type: AssetColliderType;
  radius: number;
  height: number;
  halfWidth: number;
  halfDepth: number;
}

export interface MapAssetPlacementConfig {
  footprintRadius: number;
  defaultMinSpacing: number;
  allowOnRoad: boolean;
  allowNearWater: boolean;
  showOnMinimap: boolean;
  minimapColor: string;
}

export interface MapAssetDefinition {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  behaviorType: AssetBehaviorType;
  tags: string[];
  defaultModelPath: string;
  blobSha256: string | null;
  modelUrl: string;
  modelMeta: MapAssetModelMeta;
  transform: MapAssetTransformConfig;
  animation: MapAssetAnimationConfig;
  collider: MapAssetColliderConfig;
  placement: MapAssetPlacementConfig;
  behaviorConfig: Record<string, unknown>;
  isBuiltin: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface FixedAssetPlacementPoint {
  x: number;
  z: number;
  rotationYDeg: number;
  scale: number;
}

export interface RegionAssetSpawnRule {
  id: string;
  assetId: string;
  enabled: boolean;
  placementMode: 'PROCEDURAL_REGION' | 'FIXED_PLACEMENTS';
  targetCount: number;
  minSpacing: number;
  scaleMin: number;
  scaleMax: number;
  randomRotationY: boolean;
  fixedPoints: FixedAssetPlacementPoint[];
}

export const ASSET_BEHAVIOR_LIST: AssetBehaviorType[];
export const ANIMATION_MODES: AssetAnimationMode[];
export const COLLIDER_TYPES: AssetColliderType[];
export const ASSET_BEHAVIOR_META: Record<AssetBehaviorType, AssetBehaviorMetaInfo>;
export const ASSET_FIELD_HELP: Record<string, AssetFieldHelpEntry>;

export function sanitizeLocalizedText(raw: unknown, fallbackVi: string, fallbackEn: string): LocalizedText;
export function buildDefaultAssetSpawnsFromWeights(
  propWeights: Partial<RegionPropWeights> | null | undefined,
  region?: { width?: number; height?: number } | null
): RegionAssetSpawnRule[];
export function sanitizeRegionAssetSpawns(
  rawSpawns: unknown,
  fallbackPropWeights?: Partial<RegionPropWeights> | null,
  region?: { width?: number; height?: number } | null
): RegionAssetSpawnRule[];
