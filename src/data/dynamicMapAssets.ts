import {
  AssetBehaviorType,
  MapAssetDefinition,
  RegionAssetSpawnRule,
} from '../../shared/mapAssetTypes.mjs';
import {
  mulberry32,
  signedDistanceToRegion,
  WorldRegionConfig,
  WorldRegionsConfig,
} from '../../shared/worldRegions.mjs';
import { getLiveMapAssetById } from '../store/useMapAssetStore';
import { getLiveWorldRegions } from './worldRegionsStore';
import {
  getActiveBossArenas,
  isInWorldWater,
  isOnRoad,
  PLAYER_SPAWN,
  registerDynamicStealthCoverProvider,
} from './worldLayout';

export interface DynamicMapAssetInstance {
  instanceId: string;
  assetId: string;
  regionId: string;
  ruleId: string;
  behaviorType: AssetBehaviorType;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  footprintRadius: number;
  colliderRadius: number;
  isSolid: boolean;
}

let activeDynamicMapAssets: DynamicMapAssetInstance[] = [];
let activeDynamicAssetsCacheKey = '';

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function getRegionBoundingBox(region: WorldRegionConfig): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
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

function isNearBossOrStart(x: number, z: number, footprint: number): boolean {
  // Keep player spawn clearing open
  if (Math.hypot(x - PLAYER_SPAWN[0], z - PLAYER_SPAWN[2]) < 7.5 + footprint) {
    return true;
  }
  const arenas = getActiveBossArenas();
  for (let i = 0; i < arenas.length; i++) {
    const a = arenas[i];
    if (Math.hypot(x - a.center[0], z - a.center[1]) < a.radius + 3.2 + footprint) {
      return true;
    }
  }
  return false;
}

export function generateDynamicMapAssetsForWorld(
  worldConfig: WorldRegionsConfig,
  assetsById: Record<string, MapAssetDefinition>,
  mapSeed: number,
  halfSize: number
): DynamicMapAssetInstance[] {
  const result: DynamicMapAssetInstance[] = [];
  const placedAll: { x: number; z: number; r: number }[] = [];
  const maxBound = Math.max(20, halfSize - 4.0);

  for (let rIdx = 0; rIdx < worldConfig.regions.length; rIdx++) {
    const region = worldConfig.regions[rIdx];
    if (!region.enabled || !Array.isArray(region.assetSpawns) || region.assetSpawns.length === 0) {
      continue;
    }
    const bbox = getRegionBoundingBox(region);
    const minX = Math.max(-maxBound, bbox.minX);
    const maxX = Math.min(maxBound, bbox.maxX);
    const minZ = Math.max(-maxBound, bbox.minZ);
    const maxZ = Math.min(maxBound, bbox.maxZ);
    if (maxX <= minX || maxZ <= minZ) continue;

    for (let sIdx = 0; sIdx < region.assetSpawns.length; sIdx++) {
      const rule: RegionAssetSpawnRule = region.assetSpawns[sIdx];
      if (!rule.enabled) continue;
      const asset = assetsById[rule.assetId];
      if (!asset) continue;

      const baseScale = asset.transform.defaultScale || 1.0;
      const baseRotRad = ((asset.transform.rotationYDeg || 0) * Math.PI) / 180;
      const offsetY = asset.transform.offsetY || 0;
      const isSolid =
        asset.collider.type === 'SOLID_CYLINDER' ||
        asset.collider.type === 'SOLID_BOX' ||
        asset.collider.type === 'SOLID_SPHERE';

      // Mode 1: Fixed Placements chosen directly on 2D map
      if (rule.placementMode === 'FIXED_PLACEMENTS') {
        const pts = Array.isArray(rule.fixedPoints) ? rule.fixedPoints : [];
        for (let pIdx = 0; pIdx < pts.length; pIdx++) {
          const pt = pts[pIdx];
          if (Math.abs(pt.x) > maxBound || Math.abs(pt.z) > maxBound) continue;
          const finalScale = Number((baseScale * (pt.scale || 1.0)).toFixed(3));
          const footprint = Number((asset.placement.footprintRadius * finalScale).toFixed(2));
          const colRadius = Number((asset.collider.radius * finalScale).toFixed(2));
          const rotRad = baseRotRad + ((pt.rotationYDeg || 0) * Math.PI) / 180;

          result.push({
            instanceId: `dyn_${region.id}_${rule.id}_f${pIdx}`,
            assetId: asset.id,
            regionId: region.id,
            ruleId: rule.id,
            behaviorType: asset.behaviorType,
            x: Number(pt.x.toFixed(2)),
            y: offsetY,
            z: Number(pt.z.toFixed(2)),
            rotationY: rotRad,
            scale: finalScale,
            footprintRadius: footprint,
            colliderRadius: colRadius,
            isSolid,
          });
          placedAll.push({ x: pt.x, z: pt.z, r: footprint });
        }
        continue;
      }

      // Mode 2: Deterministic Procedural Spawning inside region polygon/shape
      const targetCount = Math.max(0, Math.min(400, Math.round(rule.targetCount || 0)));
      if (targetCount <= 0) continue;

      const seedNum = (mapSeed ^ hashString(region.id) ^ hashString(rule.id)) >>> 0;
      const rng = mulberry32(seedNum);
      const rulePlaced: { x: number; z: number }[] = [];
      const minSpacingSq = rule.minSpacing * rule.minSpacing;
      const maxAttempts = Math.min(targetCount * 22, 3200);

      let spawned = 0;
      for (let attempt = 0; attempt < maxAttempts && spawned < targetCount; attempt++) {
        const x = minX + rng() * (maxX - minX);
        const z = minZ + rng() * (maxZ - minZ);

        // Must lie inside this region's shape
        if (signedDistanceToRegion(x, z, region) > -1.5) continue;

        const scaleRoll = rule.scaleMin + rng() * Math.max(0, rule.scaleMax - rule.scaleMin);
        const finalScale = Number((baseScale * scaleRoll).toFixed(3));
        const footprint = Number((asset.placement.footprintRadius * finalScale).toFixed(2));

        // Respect centralized ecological & physical rules
        if (!asset.placement.allowNearWater && isInWorldWater(x, z, footprint)) continue;
        if (!asset.placement.allowOnRoad && isOnRoad(x, z, footprint + 1.2)) continue;
        if (isNearBossOrStart(x, z, footprint)) continue;

        // Check same-rule minSpacing
        let tooCloseSame = false;
        for (let k = 0; k < rulePlaced.length; k++) {
          const dx = x - rulePlaced[k].x;
          const dz = z - rulePlaced[k].z;
          if (dx * dx + dz * dz < minSpacingSq) {
            tooCloseSame = true;
            break;
          }
        }
        if (tooCloseSame) continue;

        // Check non-overlap with other already placed solid/footprint props
        let overlapsOther = false;
        for (let k = 0; k < placedAll.length; k++) {
          const minDist = footprint + placedAll[k].r + 0.8;
          const dx = x - placedAll[k].x;
          const dz = z - placedAll[k].z;
          if (dx * dx + dz * dz < minDist * minDist) {
            overlapsOther = true;
            break;
          }
        }
        if (overlapsOther) continue;

        const rotRad =
          baseRotRad +
          (rule.randomRotationY && asset.transform.randomRotationY ? rng() * Math.PI * 2 : 0);
        const colRadius = Number((asset.collider.radius * finalScale).toFixed(2));

        result.push({
          instanceId: `dyn_${region.id}_${rule.id}_${spawned}`,
          assetId: asset.id,
          regionId: region.id,
          ruleId: rule.id,
          behaviorType: asset.behaviorType,
          x: Number(x.toFixed(2)),
          y: offsetY,
          z: Number(z.toFixed(2)),
          rotationY: rotRad,
          scale: finalScale,
          footprintRadius: footprint,
          colliderRadius: colRadius,
          isSolid,
        });
        rulePlaced.push({ x, z });
        placedAll.push({ x, z, r: footprint });
        spawned++;
      }
    }
  }

  return result;
}

export function setActiveDynamicMapAssets(list: DynamicMapAssetInstance[], cacheKey: string): void {
  activeDynamicMapAssets = list;
  activeDynamicAssetsCacheKey = cacheKey;
}

export function getActiveDynamicMapAssets(): DynamicMapAssetInstance[] {
  return activeDynamicMapAssets;
}

export function getActiveDynamicAssetsCacheKey(): string {
  return activeDynamicAssetsCacheKey;
}

export function hasConfiguredRegionAssetSpawns(): boolean {
  const cfg = getLiveWorldRegions();
  return cfg.regions.some((r) => r.enabled && Array.isArray(r.assetSpawns) && r.assetSpawns.length > 0);
}

/**
 * Runtime query helpers (zero allocations) used by Player.tsx & worldLayout.ts
 */
export function findDynamicStealthCoverAt(x: number, z: number): string | null {
  for (let i = 0; i < activeDynamicMapAssets.length; i++) {
    const inst = activeDynamicMapAssets[i];
    if (inst.behaviorType !== 'STEALTH_HIDE') continue;
    const def = getLiveMapAssetById(inst.assetId);
    const baseR = Number(def?.behaviorConfig?.triggerRadius ?? 1.85);
    const effR = baseR * inst.scale;
    const dx = x - inst.x;
    const dz = z - inst.z;
    if (dx * dx + dz * dz <= effR * effR) {
      return inst.instanceId;
    }
  }
  return null;
}

registerDynamicStealthCoverProvider(findDynamicStealthCoverAt);

export function sampleDynamicSlowZoneAt(
  x: number,
  z: number
): { inSlow: boolean; slowMultiplier: number; dotDamagePerSec: number } {
  let inSlow = false;
  let slowest = 1.0;
  let maxDot = 0;
  for (let i = 0; i < activeDynamicMapAssets.length; i++) {
    const inst = activeDynamicMapAssets[i];
    if (inst.behaviorType !== 'SLOW_ZONE') continue;
    const def = getLiveMapAssetById(inst.assetId);
    const baseR = Number(def?.behaviorConfig?.triggerRadius ?? 1.35);
    const effR = baseR * inst.scale;
    const dx = x - inst.x;
    const dz = z - inst.z;
    if (dx * dx + dz * dz <= effR * effR) {
      inSlow = true;
      const mult = Number(def?.behaviorConfig?.slowMultiplier ?? 0.55);
      if (mult < slowest) slowest = mult;
      const dot = Number(def?.behaviorConfig?.dotDamagePerSec ?? 0);
      if (dot > maxDot) maxDot = dot;
    }
  }
  return { inSlow, slowMultiplier: slowest, dotDamagePerSec: maxDot };
}

export type StationServiceKind = 'SHOP' | 'EXCHANGE' | 'FORGE' | 'REPAIR';

export interface NearbyShopStationInfo {
  instanceId: string;
  nameVi: string;
  nameEn: string;
  services: StationServiceKind[];
}

export function findNearbyDynamicShopForge(x: number, z: number, extraMargin = 0): NearbyShopStationInfo | null {
  for (let i = 0; i < activeDynamicMapAssets.length; i++) {
    const inst = activeDynamicMapAssets[i];
    if (inst.behaviorType !== 'SHOP_FORGE') continue;
    const def = getLiveMapAssetById(inst.assetId);
    const r = Number(def?.behaviorConfig?.interactRadius ?? 3.2) + extraMargin;
    const dx = x - inst.x;
    const dz = z - inst.z;
    if (dx * dx + dz * dz <= r * r) {
      const rawServices = Array.isArray(def?.behaviorConfig?.stationServices)
        ? (def.behaviorConfig.stationServices as unknown[]).filter(
            (s): s is StationServiceKind =>
              s === 'SHOP' || s === 'EXCHANGE' || s === 'FORGE' || s === 'REPAIR'
          )
        : [];
      return {
        instanceId: inst.instanceId,
        nameVi: def?.name?.vi || 'Cửa Hàng & Bàn Rèn',
        nameEn: def?.name?.en || 'Store & Forge',
        services: rawServices.length > 0 ? rawServices : ['SHOP', 'EXCHANGE', 'FORGE'],
      };
    }
  }
  return null;
}

export function isNearDynamicShopForge(x: number, z: number, extraMargin = 0): boolean {
  return findNearbyDynamicShopForge(x, z, extraMargin) !== null;
}

export function isNearDynamicPortal(x: number, z: number): string | null {
  for (let i = 0; i < activeDynamicMapAssets.length; i++) {
    const inst = activeDynamicMapAssets[i];
    if (inst.behaviorType !== 'PORTAL_WAYPOINT') continue;
    const def = getLiveMapAssetById(inst.assetId);
    const r = Number(def?.behaviorConfig?.interactRadius ?? 3.4);
    const dx = x - inst.x;
    const dz = z - inst.z;
    if (dx * dx + dz * dz <= r * r) return inst.instanceId;
  }
  return null;
}

export function isBlockedByDynamicSolidAsset(x: number, z: number, padding = 0): boolean {
  for (let i = 0; i < activeDynamicMapAssets.length; i++) {
    const inst = activeDynamicMapAssets[i];
    if (!inst.isSolid) continue;
    const r = inst.colliderRadius + padding;
    const dx = x - inst.x;
    const dz = z - inst.z;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}
