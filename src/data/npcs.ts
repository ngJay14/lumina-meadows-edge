import {
  mulberry32,
  signedDistanceToRegion,
  WorldRegionConfig,
  WorldRegionsConfig,
} from '../../shared/worldRegions.mjs';
import type {
  NpcActiveTime,
  NpcDefinition,
  NpcMovementMode,
  RegionNpcSpawnRule,
} from '../../shared/npcTypes.mjs';
import {
  getActiveBossArenas,
  isInWorldWater,
  isPointBlockedBySolidObstacle,
  PLAYER_SPAWN,
} from './worldLayout';

export interface NpcWorldInstance {
  instanceId: string;
  npcId: string;
  regionId: string;
  ruleId: string;
  spawnX: number;
  spawnZ: number;
  rotationY: number;
  scale: number;
  movementMode: NpcMovementMode;
  roamRadius: number;
  moveSpeed: number;
  pauseMinSec: number;
  pauseMaxSec: number;
  activeTime: NpcActiveTime;
  avoidWater: boolean;
}

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function getRegionBbox(region: WorldRegionConfig) {
  if (region.shape === 'POLYGON' && region.polygonPoints.length >= 3) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [px, pz] of region.polygonPoints) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    return { minX, maxX, minZ, maxZ };
  }
  const halfDiag = Math.hypot(region.width * 0.5, region.height * 0.5);
  return {
    minX: region.centerX - halfDiag,
    maxX: region.centerX + halfDiag,
    minZ: region.centerZ - halfDiag,
    maxZ: region.centerZ + halfDiag,
  };
}

function isInvalidNpcSpot(x: number, z: number, avoidWater: boolean): boolean {
  if (avoidWater && isInWorldWater(x, z)) return true;
  if (isPointBlockedBySolidObstacle(x, z, 0.9)) return true;
  const arenas = getActiveBossArenas();
  for (let i = 0; i < arenas.length; i++) {
    const a = arenas[i];
    if (Math.hypot(x - a.center[0], z - a.center[1]) < a.radius + 4.5) return true;
  }
  return false;
}

export function generateWorldNpcInstances(
  worldConfig: WorldRegionsConfig,
  npcsById: Record<string, NpcDefinition>,
  worldSeed: number,
  halfSize: number
): NpcWorldInstance[] {
  const out: NpcWorldInstance[] = [];
  const placed: { x: number; z: number }[] = [];
  const maxBound = Math.max(24, halfSize - 10);

  for (let rIdx = 0; rIdx < worldConfig.regions.length; rIdx++) {
    const region = worldConfig.regions[rIdx];
    if (!region.enabled || !Array.isArray(region.npcSpawns) || region.npcSpawns.length === 0) {
      continue;
    }
    const bbox = getRegionBbox(region);
    const minX = Math.max(-maxBound, bbox.minX);
    const maxX = Math.min(maxBound, bbox.maxX);
    const minZ = Math.max(-maxBound, bbox.minZ);
    const maxZ = Math.min(maxBound, bbox.maxZ);

    for (let sIdx = 0; sIdx < region.npcSpawns.length; sIdx++) {
      const rule: RegionNpcSpawnRule = region.npcSpawns[sIdx];
      if (!rule.enabled) continue;
      const npc = npcsById[rule.npcId];
      if (!npc || !npc.isEnabled) continue;

      const baseScale = npc.transform.scale || 1.0;
      const baseRotRad = ((npc.transform.rotationYDeg || 0) * Math.PI) / 180;

      if (rule.placementMode === 'FIXED_PLACEMENTS') {
        const pts = Array.isArray(rule.fixedPoints) ? rule.fixedPoints : [];
        for (let pIdx = 0; pIdx < pts.length; pIdx++) {
          const pt = pts[pIdx];
          if (Math.abs(pt.x) > maxBound || Math.abs(pt.z) > maxBound) continue;
          const sx = Number(pt.x.toFixed(2));
          const sz = Number(pt.z.toFixed(2));
          out.push({
            instanceId: `npc_${region.id}_${rule.id}_f${pIdx}`,
            npcId: npc.id,
            regionId: region.id,
            ruleId: rule.id,
            spawnX: sx,
            spawnZ: sz,
            rotationY: baseRotRad + ((pt.rotationYDeg || 0) * Math.PI) / 180,
            scale: Number((baseScale * (pt.scale || 1.0)).toFixed(3)),
            movementMode: rule.movementMode || npc.interaction.defaultMovementMode || 'STATIONARY',
            roamRadius: rule.roamRadius ?? npc.interaction.defaultRoamRadius ?? 8,
            moveSpeed: rule.moveSpeed ?? npc.interaction.defaultMoveSpeed ?? 2.0,
            pauseMinSec: rule.pauseMinSec ?? 2.5,
            pauseMaxSec: rule.pauseMaxSec ?? 6.5,
            activeTime: rule.activeTime || 'ALWAYS',
            avoidWater: rule.avoidWater !== false,
          });
          placed.push({ x: sx, z: sz });
        }
        continue;
      }

      // Deterministic PROCEDURAL placement inside region
      const rng = mulberry32((worldSeed ^ hashStr(`${region.id}:${rule.id}`)) >>> 0);
      const targetCount = Math.max(1, Math.min(12, rule.count || 1));
      const minSp = Math.max(4, rule.minSpacing || 16);
      let spawned = 0;
      const maxAttempts = targetCount * 36;

      for (let attempt = 0; attempt < maxAttempts && spawned < targetCount; attempt++) {
        let cx: number;
        let cz: number;
        if (rule.preferNearWaypoint && attempt < maxAttempts * 0.5) {
          const ang = rng() * Math.PI * 2;
          const rad = 6 + rng() * 26;
          cx = region.waypoint.x + Math.cos(ang) * rad;
          cz = region.waypoint.z + Math.sin(ang) * rad;
        } else {
          cx = minX + rng() * Math.max(1, maxX - minX);
          cz = minZ + rng() * Math.max(1, maxZ - minZ);
        }

        if (Math.abs(cx) > maxBound || Math.abs(cz) > maxBound) continue;
        if (signedDistanceToRegion(cx, cz, region) > -2) continue;
        if (Math.hypot(cx - PLAYER_SPAWN[0], cz - PLAYER_SPAWN[2]) < 5.0) continue;
        if (isInvalidNpcSpot(cx, cz, rule.avoidWater !== false)) continue;

        let tooClose = false;
        for (let k = 0; k < placed.length; k++) {
          if (Math.hypot(cx - placed[k].x, cz - placed[k].z) < minSp) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        out.push({
          instanceId: `npc_${region.id}_${rule.id}_p${spawned}`,
          npcId: npc.id,
          regionId: region.id,
          ruleId: rule.id,
          spawnX: Number(cx.toFixed(2)),
          spawnZ: Number(cz.toFixed(2)),
          rotationY: baseRotRad + rng() * Math.PI * 2,
          scale: Number(baseScale.toFixed(3)),
          movementMode: rule.movementMode || npc.interaction.defaultMovementMode || 'ROAM_RADIUS',
          roamRadius: rule.roamRadius ?? npc.interaction.defaultRoamRadius ?? 10,
          moveSpeed: rule.moveSpeed ?? npc.interaction.defaultMoveSpeed ?? 2.1,
          pauseMinSec: rule.pauseMinSec ?? 2.5,
          pauseMaxSec: rule.pauseMaxSec ?? 6.5,
          activeTime: rule.activeTime || 'ALWAYS',
          avoidWater: rule.avoidWater !== false,
        });
        placed.push({ x: cx, z: cz });
        spawned += 1;
      }
    }
  }

  return out;
}
