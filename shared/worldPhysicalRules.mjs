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
  BRIDGE_RAMP_LENGTH,
  distanceToRoadNetwork,
  getBridgeSurfaceAt,
  isPointOnBridge,
  sampleWaterAt,
  sampleWaterBodyAt,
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
      waterDepth: 'NONE',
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
      walkable: true,
      moveSpeedMult: 0.56,
      elevationY: 0,
      isSwimming: true,
      waterDepth: 'DEEP',
      pushOutX: 0,
      pushOutZ: 0,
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
      waterDepth: 'SHALLOW',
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
      waterDepth: 'NONE',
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
      waterDepth: 'NONE',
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
      waterDepth: 'NONE',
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
    waterDepth: 'NONE',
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

/**
 * Enforces creature habitat movement rules (Shared Core — Client & Server 20Hz):
 * - LAND: Cannot walk on water (SHALLOW or DEEP), slides cleanly along banks; CAN walk over bridges.
 * - WATER: Locked inside rivers/lakes (with smooth shoreline slide normal to prevent jitter) and
 *          STRICTLY blocked from entering/climbing onto bridges!
 * - AMPHIBIOUS: Freely traverses land, bridges, and water; reports `isSwimming = true` whenever in water and not on a bridge deck.
 */
export function constrainCreatureToHabitat(
  x,
  z,
  prevX,
  prevZ,
  habitat,
  config,
  cachedPolylines,
  cachedBridges
) {
  const mode = habitat === 'WATER' || habitat === 'AMPHIBIOUS' ? habitat : 'LAND';
  const bridges = cachedBridges || [];
  const bridgeHit = getBridgeSurfaceAt(x, z, bridges);

  if (mode === 'WATER') {
    let cx = x;
    let cz = z;
    let clamped = false;
    let normalX = 0;
    let normalZ = 0;

    // 1) Block WATER-only creatures from entering or climbing onto bridges (push smoothly sideways into river)
    const bridgeMarginL = 0.55;
    const bridgeMarginW = 0.72;
    for (let i = 0; i < bridges.length; i++) {
      const b = bridges[i];
      const dx = cx - b.x;
      const dz = cz - b.z;
      const cos = Math.cos(-b.angle);
      const sin = Math.sin(-b.angle);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const halfL = b.length * 0.5 + BRIDGE_RAMP_LENGTH + bridgeMarginL;
      const halfW = Math.max(1.2, b.width * 0.5) + bridgeMarginW;
      if (Math.abs(lx) <= halfL && Math.abs(lz) <= halfW) {
        // Choose side based on previous position so mob never teleports across bridge
        const pdx = prevX - b.x;
        const pdz = prevZ - b.z;
        const prevLz = pdx * sin + pdz * cos;
        const sideSign = prevLz !== 0 ? (prevLz >= 0 ? 1 : -1) : lz >= 0 ? 1 : -1;
        const targetLz = sideSign * (halfW + 0.02);
        const cosBack = Math.cos(b.angle);
        const sinBack = Math.sin(b.angle);
        cx = b.x + lx * cosBack - targetLz * sinBack;
        cz = b.z + lx * sinBack + targetLz * cosBack;
        // Outward normal in world space along bridge local ±Z
        normalX = -sideSign * sinBack;
        normalZ = sideSign * cosBack;
        clamped = true;
      }
    }

    // 2) Smoothly clamp inside water body with 0.55m inner shoreline buffer (zero bank ping-pong jitter!)
    const waterBody = sampleWaterBodyAt(cx, cz, config, cachedPolylines, 0.55);
    if (!waterBody.inWater) {
      if (waterBody.nearestWaterDist < 14 && (waterBody.pushInX !== 0 || waterBody.pushInZ !== 0)) {
        cx += waterBody.pushInX;
        cz += waterBody.pushInZ;
        normalX = waterBody.inwardNx || 0;
        normalZ = waterBody.inwardNz || 0;
        clamped = true;
      } else {
        cx = prevX;
        cz = prevZ;
        clamped = true;
      }
    }

    return {
      x: cx,
      z: cz,
      isSwimming: true,
      onBridge: false,
      underBridge: false,
      elevationY: 0,
      clamped,
      normalX,
      normalZ,
    };
  }

  const waterBody = sampleWaterBodyAt(x, z, config, cachedPolylines, 0);

  if (mode === 'AMPHIBIOUS') {
    if (bridgeHit.onBridge) {
      const prevBridge = getBridgeSurfaceAt(prevX, prevZ, bridges);
      const prevWater = sampleWaterBodyAt(prevX, prevZ, config, cachedPolylines, 0);
      const cameFromWater = prevWater.inWater && !prevBridge.onBridge;
      if (cameFromWater && waterBody.inWater) {
        return {
          x,
          z,
          isSwimming: true,
          onBridge: false,
          underBridge: true,
          elevationY: 0,
          clamped: false,
          normalX: 0,
          normalZ: 0,
        };
      }
      return {
        x,
        z,
        isSwimming: false,
        onBridge: true,
        underBridge: false,
        elevationY: bridgeHit.elevationY || 0,
        clamped: false,
        normalX: 0,
        normalZ: 0,
      };
    }
    return {
      x,
      z,
      isSwimming: waterBody.inWater,
      onBridge: false,
      underBridge: false,
      elevationY: 0,
      clamped: false,
      normalX: 0,
      normalZ: 0,
    };
  }

  // Default: LAND
  if (bridgeHit.onBridge) {
    return {
      x,
      z,
      isSwimming: false,
      onBridge: true,
      underBridge: false,
      elevationY: bridgeHit.elevationY || 0,
      clamped: false,
      normalX: 0,
      normalZ: 0,
    };
  }
  if (waterBody.inWater) {
    if (waterBody.pushOutX !== 0 || waterBody.pushOutZ !== 0) {
      const pLen = Math.hypot(waterBody.pushOutX, waterBody.pushOutZ) || 1;
      return {
        x: x + waterBody.pushOutX,
        z: z + waterBody.pushOutZ,
        isSwimming: false,
        onBridge: false,
        underBridge: false,
        elevationY: 0,
        clamped: true,
        normalX: waterBody.pushOutX / pLen,
        normalZ: waterBody.pushOutZ / pLen,
      };
    }
    return {
      x: prevX,
      z: prevZ,
      isSwimming: false,
      onBridge: false,
      underBridge: false,
      elevationY: 0,
      clamped: true,
      normalX: 0,
      normalZ: 0,
    };
  }
  return {
    x,
    z,
    isSwimming: false,
    onBridge: false,
    underBridge: false,
    elevationY: 0,
    clamped: false,
    normalX: 0,
    normalZ: 0,
  };
}

/**
 * Ensures dropped loot from aquatic/underwater kills always lands on reachable dry land
 * (never stranded in deep water!). Prefers the bank closest to `preferredX, preferredZ` if given.
 */
export function resolveDryShoreLootPosition(
  x,
  z,
  config,
  cachedPolylines,
  cachedBridges,
  preferredX = null,
  preferredZ = null
) {
  const bridges = cachedBridges || [];
  if (!config) return [x, 0, z];
  const initialWater = sampleWaterAt(x, z, config, cachedPolylines, bridges);
  if (!initialWater.inWater) {
    return [x, 0, z];
  }

  const isDryLand = (tx, tz) => {
    const wb = sampleWaterBodyAt(tx, tz, config, cachedPolylines, 0);
    return !wb.inWater && !isPointOnBridge(tx, tz, bridges, 0.4);
  };

  // 1) Direct outward push from sampleWaterBodyAt + 1.5m dry bank margin
  const wb = sampleWaterBodyAt(x, z, config, cachedPolylines, 0);
  const pLen = Math.hypot(wb.pushOutX, wb.pushOutZ);
  if (pLen > 1e-4) {
    const nx = wb.pushOutX / pLen;
    const nz = wb.pushOutZ / pLen;
    for (const extra of [1.5, 2.8, 4.5]) {
      const cx = x + wb.pushOutX + nx * extra;
      const cz = z + wb.pushOutZ + nz * extra;
      if (isDryLand(cx, cz)) {
        return [Number(cx.toFixed(2)), 0, Number(cz.toFixed(2))];
      }
    }
  }

  // 2) Radial scan (16 directions, 2..24m) preferring shore toward killer player if provided
  const baseAngle =
    typeof preferredX === 'number' && typeof preferredZ === 'number'
      ? Math.atan2(preferredZ - z, preferredX - x)
      : 0;
  for (let dist = 2.0; dist <= 24.0; dist += 2.0) {
    for (let step = 0; step < 16; step++) {
      const offset = step % 2 === 0 ? (step / 2) * (Math.PI / 8) : -Math.ceil(step / 2) * (Math.PI / 8);
      const ang = baseAngle + offset;
      const cx = x + Math.cos(ang) * dist;
      const cz = z + Math.sin(ang) * dist;
      if (isDryLand(cx, cz)) {
        return [Number(cx.toFixed(2)), 0, Number(cz.toFixed(2))];
      }
    }
  }

  return [x, 0, z];
}
