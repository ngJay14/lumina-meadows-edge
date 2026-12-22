import {
  RoadSegment,
  WorldBridgeConfig,
  WorldRegionsConfig,
} from './worldRegions.mjs';

export type WorldSurfaceKind =
  | 'LAND'
  | 'ROAD'
  | 'BRIDGE'
  | 'SHALLOW_WATER'
  | 'DEEP_WATER'
  | 'SHORELINE';

export interface WorldSurfaceEvaluation {
  surface: WorldSurfaceKind;
  walkable: boolean;
  moveSpeedMult: number;
  elevationY: number;
  isSwimming: boolean;
  waterDepth?: 'NONE' | 'SHALLOW' | 'DEEP';
  pushOutX: number;
  pushOutZ: number;
  canGrowGrass: boolean;
  canGrowFlowers: boolean;
  canPlaceSolidProp: boolean;
  canPlaceMudPuddle: boolean;
}

export const PHYSICAL_RULE_MARGINS: {
  grassWaterClearanceM: number;
  flowerWaterClearanceM: number;
  grassBridgeClearanceM: number;
  propBridgeClearanceM: number;
  propWaterClearanceM: number;
  grassRoadHalfWidthM: number;
  flowerRoadHalfWidthM: number;
};

export function isNearWater(
  x: number,
  z: number,
  config: WorldRegionsConfig,
  cachedPolylines?: [number, number][][],
  margin?: number
): boolean;

export function evaluateWorldSurface(
  x: number,
  z: number,
  config: WorldRegionsConfig,
  cachedPolylines?: [number, number][][],
  cachedBridges?: WorldBridgeConfig[],
  cachedRoadSegments?: RoadSegment[]
): WorldSurfaceEvaluation;

export function canPlaceSolidPropAt(
  x: number,
  z: number,
  footprintRadius: number,
  config: WorldRegionsConfig,
  cachedPolylines?: [number, number][][],
  cachedBridges?: WorldBridgeConfig[]
): boolean;

export interface CreatureHabitatConstraintResult {
  x: number;
  z: number;
  isSwimming: boolean;
  onBridge: boolean;
  underBridge: boolean;
  elevationY: number;
  clamped?: boolean;
  normalX?: number;
  normalZ?: number;
}

export function constrainCreatureToHabitat(
  x: number,
  z: number,
  prevX: number,
  prevZ: number,
  habitat: 'LAND' | 'WATER' | 'AMPHIBIOUS' | undefined,
  config: WorldRegionsConfig,
  cachedPolylines?: [number, number][][],
  cachedBridges?: WorldBridgeConfig[]
): CreatureHabitatConstraintResult;

export function resolveDryShoreLootPosition(
  x: number,
  z: number,
  config: WorldRegionsConfig,
  cachedPolylines?: [number, number][][],
  cachedBridges?: WorldBridgeConfig[],
  preferredX?: number | null,
  preferredZ?: number | null
): [number, number, number];
