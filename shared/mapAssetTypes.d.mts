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

export type PlayerEffectPreset =
  | 'NONE'
  | 'HEAL_AURA'
  | 'SPEED_SURGE'
  | 'DAMAGE_BURN'
  | 'SLOW_MIRE'
  | 'BOUNCE_LAUNCH'
  | 'HARVEST_SPARKLE'
  | 'SHIELD_BLESS'
  | 'STEALTH_VEIL';

export type PlayerEffectBodyAnim =
  | 'NONE'
  | 'CHEER_LIFT'
  | 'LEAP'
  | 'HARVEST_SWING'
  | 'FLINCH';

export type AssetAmbientVfxPreset =
  | 'NONE'
  | 'HEAL_MOTES'
  | 'WIND_SWIRL'
  | 'FIRE_EMBERS'
  | 'ARCANE_ORBS'
  | 'TOXIC_SPORES'
  | 'GOLDEN_SPARKLE';

export interface PlayerInteractionEffectConfig {
  preset: PlayerEffectPreset;
  color: string;
  durationSec: number;
  intensity: number;
  bodyAnim: PlayerEffectBodyAnim;
}

export interface AssetAmbientVfxConfig {
  preset: AssetAmbientVfxPreset;
  color: string;
  intensity: number;
  speed: number;
  radius: number;
}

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
  detectedPlayerEffect?: PlayerInteractionEffectConfig | null;
  detectedAssetVfx?: AssetAmbientVfxConfig | null;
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
export const PLAYER_EFFECT_PRESETS: PlayerEffectPreset[];
export const PLAYER_EFFECT_BODY_ANIMS: PlayerEffectBodyAnim[];
export const ASSET_AMBIENT_VFX_PRESETS: AssetAmbientVfxPreset[];
export const PLAYER_EFFECT_PRESET_META: Record<
  PlayerEffectPreset,
  { preset: PlayerEffectPreset; name: LocalizedText; desc: LocalizedText; defaultColor: string }
>;
export const PLAYER_EFFECT_BODY_ANIM_META: Record<
  PlayerEffectBodyAnim,
  { id: PlayerEffectBodyAnim; name: LocalizedText }
>;
export const ASSET_AMBIENT_VFX_META: Record<
  AssetAmbientVfxPreset,
  { preset: AssetAmbientVfxPreset; name: LocalizedText; desc: LocalizedText; defaultColor: string }
>;
export const ASSET_BEHAVIOR_META: Record<AssetBehaviorType, AssetBehaviorMetaInfo>;
export const ASSET_FIELD_HELP: Record<string, AssetFieldHelpEntry>;

export function buildDefaultPlayerEffect(
  preset?: PlayerEffectPreset,
  overrides?: Partial<PlayerInteractionEffectConfig>
): PlayerInteractionEffectConfig;
export function buildDefaultAssetVfx(
  preset?: AssetAmbientVfxPreset,
  overrides?: Partial<AssetAmbientVfxConfig>
): AssetAmbientVfxConfig;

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
