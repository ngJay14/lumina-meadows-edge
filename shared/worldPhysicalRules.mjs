/**
 * Centralized World Physical & Ecological Rules Engine (Single Source of Truth).
 * Shared identically by Client (3D terrain/grass/props/player) and Server (AI/spawning).
 *
 * Enforces real-world physical & natural constraints:
 *  - Grass & wildflowers NEVER grow on rivers, lakes, shorelines, bridges, or roads.
 *  - Solid props (trees, rocks, bushes, arches) NEVER spawn on water, bridges, or bridge approaches.
 *  - Shallow water slows movement; deep water blocks walking unless on a bridge.
 */

import {
  distanceToRoadNetwork,
  isPointOnBridge,
  sampleWaterAt,
} from './worldRegions.mjs';

export const PHYSICAL_RULE_MARGINS = {
  /** Sandy shoreline clearance where grass should not grow right at the water edge */
  grassWaterClearanceM: 2.0,
  /** Wildflower shoreline clearance */
  flowerWaterClearanceM: 2.4,
  /** Bridge deck + railing clearance for grass & wildflowers */
  grassBridgeClearanceM: 1.4,
  /** Generous bridge + approach clearance so trees/rocks never clip or block bridge entrances */
  propBridgeClearanceM: 3.0,
  /** Extra shoreline clearance for trees/rocks/bushes (outside sandy banks) */
  propWaterClearanceM: 2.2,
  /** Road half-width clearance for grass */
  grassRoadHalfWidthM: 3.3,
  /** Road half-width clearance for wildflowers */
  flowerRoadHalfWidthM: 3.8,
};

/**
 * Checks if a point (x, z) is within `margin` meters of any river or lake surface.
 */
export function isNearWater(x, z, config, cachedPolylines, margin = 0) {
  const rivers = config?.waterways?.rivers || [];
  for (let rIdx = 0; rIdx < rivers.length; rIdx++) {
    const rv = rivers[rIdx];
    const poly = cachedPolylines?.[rIdx];
    if (!poly || poly.length < 2) continue;
    const limit = (rv.width || 12) * 0.5 + margin;
    const limitSq = limit * limit;
    for (let i = 0; i < poly.length - 1; i++) {
      const ax = poly[i][0];
      const az = poly[i][1];
      const bx = poly[i + 1][0];
      const bz = poly[i + 1][1];
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq)) : 0;
      const dx = x - (ax + vx * t);
      const dz = z - (az + vz * t);
      if (dx * dx + dz * dz <= limitSq) return true;
    }
  }

  const lakes = config?.waterways?.lakes || [];
  for (let i = 0; i < lakes.length; i++) {
    const lk = lakes[i];
    const dx = x - lk.x;
    const dz = z - lk.z;
    const rad = -(lk.rotationDeg || 0) * (Math.PI / 180);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const rx = Math.max(4, (lk.radiusX || 15) + margin);
    const rz = Math.max(4, (lk.radiusZ || 15) + margin);
    if ((lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1.0) {
      return true;
    }
  }

  return false;
}

/**
 * Evaluates the physical surface and ecological permissions at world (x, z).
 */
export function evaluateWorldSurface(
  x,
  z,
  config,
  cachedPolylines,
  cachedBridges,
  cachedRoadSegments
) {
  const water = sampleWaterAt(x, z, config, cachedPolylines, cachedBridges);

  if (water.onBridge) {
    return {
      surface: 'BRIDGE',
      walkable: true,
      moveSpeedMult: 1.0,
      elevationY: water.bridgeElevationY || 0,
      isSwimming: false,
      pushOutX: 0,
      pushOutZ: 0,
      canGrowGrass: false,
      canGrowFlowers: false,
      canPlaceSolidProp: false,
      canPlaceMudPuddle: false,
    };
  }

  if (water.depth === 'DEEP') {
    return {
      surface: 'DEEP_WATER',
      walkable: false,
      moveSpeedMult: 1.0,
      elevationY: 0,
      isSwimming: false,
      pushOutX: water.pushOutX,
      pushOutZ: water.pushOutZ,
      canGrowGrass: false,
      canGrowFlowers: false,
      canPlaceSolidProp: false,
      canPlaceMudPuddle: false,
    };
  }

  if (water.depth === 'SHALLOW') {
    return {
      surface: 'SHALLOW_WATER',
      walkable: true,
      moveSpeedMult: water.slowFactor,
      elevationY: 0,
      isSwimming: true,
      pushOutX: 0,
      pushOutZ: 0,
      canGrowGrass: false,
      canGrowFlowers: false,
      canPlaceSolidProp: false,
      canPlaceMudPuddle: false,
    };
  }

  const nearBridgeForGrass = isPointOnBridge(
    x,
    z,
    cachedBridges || [],
    PHYSICAL_RULE_MARGINS.grassBridgeClearanceM
  );
  if (nearBridgeForGrass) {
    return {
      surface: 'BRIDGE',
      walkable: true,
      moveSpeedMult: 1.0,
      elevationY: 0,
      isSwimming: false,
      pushOutX: 0,
      pushOutZ: 0,
      canGrowGrass: false,
      canGrowFlowers: false,
      canPlaceSolidProp: false,
      canPlaceMudPuddle: false,
    };
  }

  const nearShoreGrass = isNearWater(
    x,
    z,
    config,
    cachedPolylines,
    PHYSICAL_RULE_MARGINS.grassWaterClearanceM
  );
  if (nearShoreGrass) {
    return {
      surface: 'SHORELINE',
      walkable: true,
      moveSpeedMult: 1.0,
      elevationY: 0,
      isSwimming: false,
      pushOutX: 0,
      pushOutZ: 0,
      canGrowGrass: false,
      canGrowFlowers: false,
      canPlaceSolidProp: false,
      canPlaceMudPuddle: false,
    };
  }

  const roadDist =
    cachedRoadSegments && cachedRoadSegments.length > 0
      ? distanceToRoadNetwork(x, z, cachedRoadSegments)
      : Infinity;
  if (roadDist <= PHYSICAL_RULE_MARGINS.grassRoadHalfWidthM) {
    return {
      surface: 'ROAD',
      walkable: true,
      moveSpeedMult: 1.0,
      elevationY: 0,
      isSwimming: false,
      pushOutX: 0,
      pushOutZ: 0,
      canGrowGrass: false,
      canGrowFlowers: false,
      canPlaceSolidProp: false,
      canPlaceMudPuddle: false,
    };
  }

  const nearBridgeForProp = isPointOnBridge(
    x,
    z,
    cachedBridges || [],
    PHYSICAL_RULE_MARGINS.propBridgeClearanceM
  );

  return {
    surface: 'LAND',
    walkable: true,
    moveSpeedMult: 1.0,
    elevationY: 0,
    isSwimming: false,
    pushOutX: 0,
    pushOutZ: 0,
    canGrowGrass: true,
    canGrowFlowers: roadDist > PHYSICAL_RULE_MARGINS.flowerRoadHalfWidthM,
    canPlaceSolidProp: !nearBridgeForProp,
    canPlaceMudPuddle: !nearBridgeForProp,
  };
}

/**
 * Convenience rule for placing a solid prop (tree, oak, rock, bush, arch) with a given footprint radius.
 */
export function canPlaceSolidPropAt(
  x,
  z,
  footprintRadius,
  config,
  cachedPolylines,
  cachedBridges
) {
  if (
    isPointOnBridge(
      x,
      z,
      cachedBridges || [],
      PHYSICAL_RULE_MARGINS.propBridgeClearanceM + footprintRadius
    )
  ) {
    return false;
  }
  if (
    isNearWater(
      x,
      z,
      config,
      cachedPolylines,
      PHYSICAL_RULE_MARGINS.propWaterClearanceM + footprintRadius
    )
  ) {
    return false;
  }
  return true;
}
