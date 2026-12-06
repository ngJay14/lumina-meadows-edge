/**
 * Deterministic World Asset Spawner shared between Client (Solo/Rendering) and Server (Co-op/PvP).
 * Uses mulberry32(hashSeed(worldSeed, zoneId, spawnId)) so Client and Server produce identical
 * (x, z), rotationY, and scale_distribution rolls matching to <= 1e-4 (exact IEEE-754 parity).
 */

import { createSeededRng, seededPickWeighted } from './prng.mjs';
import { CHUNK_SIZE, worldToChunkKey } from './spatialGrid.mjs';
import { prepareBiomeMaps, sampleBiomeAt } from './biomeSampler.mjs';

const TWO_PI = Math.PI * 2;

export const DEFAULT_SCALE_DISTRIBUTION = Object.freeze([
  { label: 'small', scale: 0.8, minScale: 0.7, maxScale: 0.9, probability: 0.25 },
  { label: 'medium', scale: 1.0, minScale: 0.9, maxScale: 1.15, probability: 0.5 },
  { label: 'large', scale: 1.25, minScale: 1.15, maxScale: 1.4, probability: 0.2 },
  { label: 'giant', scale: 1.6, minScale: 1.45, maxScale: 1.8, probability: 0.05 },
]);

/**
 * Normalizes a polygon vertex from `{ x, z }`, `{ x, y }`, or `[x, z]` into `[x, z]`.
 */
export function normalizePolygon2D(rawPoly) {
  if (!Array.isArray(rawPoly)) return [];
  const pts = [];
  for (let i = 0; i < rawPoly.length; i++) {
    const pt = rawPoly[i];
    if (Array.isArray(pt) && pt.length >= 2) {
      const x = Number(pt[0]);
      const z = Number(pt[1]);
      if (Number.isFinite(x) && Number.isFinite(z)) pts.push([x, z]);
    } else if (pt && typeof pt === 'object') {
      const x = Number(pt.x);
      const z = Number(pt.z ?? pt.y);
      if (Number.isFinite(x) && Number.isFinite(z)) pts.push([x, z]);
    }
  }
  if (
    pts.length >= 2 &&
    pts[0][0] === pts[pts.length - 1][0] &&
    pts[0][1] === pts[pts.length - 1][1]
  ) {
    pts.pop();
  }
  return pts;
}

/**
 * Ray-casting 2D point-in-polygon test.
 */
export function isPointInPolygon2D(x, z, pts) {
  if (!Array.isArray(pts) || pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    const intersect =
      zi > z !== zj > z &&
      x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Computes axis-aligned bounding box of a 2D polygon `[[x, z], ...]`.
 */
export function computePolygonBounds2D(pts) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0];
    const z = pts[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * Checks whether (x, z) lies inside a Zone's geometry (CIRCLE, RECT, or POLYGON).
 */
export function isPointInZone(x, z, zone) {
  if (!zone) return true;
  const shape = String(zone.shape || 'CIRCLE').toUpperCase();
  const poly = normalizePolygon2D(zone.polygon ?? zone.polygonPoints ?? zone.polygon_points);

  if (shape === 'POLYGON' && poly.length >= 3) {
    return isPointInPolygon2D(x, z, poly);
  }
  if (shape === 'RECT') {
    if (poly.length >= 3) {
      return isPointInPolygon2D(x, z, poly);
    }
    const cx = Number(zone.centerX ?? zone.center_x ?? 0);
    const cz = Number(zone.centerZ ?? zone.center_z ?? 0);
    const half = Math.max(1, Number(zone.radius ?? 32));
    return x >= cx - half && x <= cx + half && z >= cz - half && z <= cz + half;
  }
  // Default CIRCLE
  const cx = Number(zone.centerX ?? zone.center_x ?? 0);
  const cz = Number(zone.centerZ ?? zone.center_z ?? 0);
  const r = Math.max(1, Number(zone.radius ?? 32));
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz <= r * r;
}

/**
 * Normalizes scale_distribution into a canonical array of `{ label, scale, probability }`.
 */
export function normalizeScaleDistributionEntries(raw) {
  const buildEntry = (label, e) => {
    const rawMin = e.minScale !== undefined && e.minScale !== null ? Number(e.minScale) : NaN;
    const rawMax = e.maxScale !== undefined && e.maxScale !== null ? Number(e.maxScale) : NaN;
    const rawScale = e.scale !== undefined && e.scale !== null ? Number(e.scale) : NaN;
    const hasRange = Number.isFinite(rawMin) && Number.isFinite(rawMax) && rawMin > 0 && rawMax > 0;
    const minScale = hasRange ? Math.min(rawMin, rawMax) : (Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1);
    const maxScale = hasRange ? Math.max(rawMin, rawMax) : minScale;
    const scale = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : Number(((minScale + maxScale) / 2).toFixed(4));
    const probability = Number(e.probability ?? e.weight ?? 0);
    if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(probability) || probability < 0) return null;
    return {
      label: String(label),
      scale,
      minScale,
      maxScale,
      probability,
    };
  };

  if (Array.isArray(raw) && raw.length > 0) {
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const e = raw[i];
      if (!e || typeof e !== 'object') continue;
      const entry = buildEntry(e.label ?? e.bucket ?? `tier_${i}`, e);
      if (entry) out.push(entry);
    }
    if (out.length > 0) return out;
  } else if (raw && typeof raw === 'object') {
    const out = [];
    const keys = Object.keys(raw).sort();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = raw[k];
      if (!v || typeof v !== 'object') continue;
      const entry = buildEntry(k, v);
      if (entry) out.push(entry);
    }
    if (out.length > 0) return out;
  }
  return DEFAULT_SCALE_DISTRIBUTION;
}

/**
 * Computes scaled Rapier collider dimensions from a base collider_config and rolled instance scale.
 */
export function computeScaledColliderDimensions(colliderConfig, scale = 1) {
  const cfg = colliderConfig && typeof colliderConfig === 'object' ? colliderConfig : {};
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const primitive = String(cfg.primitive || 'cylinder').toLowerCase();

  if (primitive === 'ball' || primitive === 'sphere') {
    const baseRadius = Math.max(0.1, Number(cfg.radius ?? 0.65));
    const offsetY = Number(cfg.offsetY ?? baseRadius) * s;
    return {
      primitive: 'ball',
      radius: Number((baseRadius * s).toFixed(5)),
      offsetY: Number(offsetY.toFixed(5)),
    };
  }

  if (primitive === 'cuboid' || primitive === 'box') {
    const rawHalf = Array.isArray(cfg.halfExtents) && cfg.halfExtents.length >= 3
      ? cfg.halfExtents
      : [Number(cfg.halfWidth ?? 0.5), Number(cfg.halfHeight ?? 0.75), Number(cfg.halfDepth ?? 0.5)];
    const hx = Math.max(0.1, Number(rawHalf[0] ?? 0.5)) * s;
    const hy = Math.max(0.1, Number(rawHalf[1] ?? 0.75)) * s;
    const hz = Math.max(0.1, Number(rawHalf[2] ?? 0.5)) * s;
    const offsetY = Number(cfg.offsetY ?? rawHalf[1] ?? 0.75) * s;
    return {
      primitive: 'cuboid',
      halfExtents: [Number(hx.toFixed(5)), Number(hy.toFixed(5)), Number(hz.toFixed(5))],
      offsetY: Number(offsetY.toFixed(5)),
    };
  }

  // Default: cylinder
  const baseRadius = Math.max(0.1, Number(cfg.radius ?? 0.5));
  const baseHalfHeight = Math.max(0.1, Number(cfg.halfHeight ?? 1.2));
  const offsetY = Number(cfg.offsetY ?? baseHalfHeight) * s;
  return {
    primitive: 'cylinder',
    radius: Number((baseRadius * s).toFixed(5)),
    halfHeight: Number((baseHalfHeight * s).toFixed(5)),
    offsetY: Number(offsetY.toFixed(5)),
  };
}

/**
 * Deterministically spawns instances for a single `zone_asset_spawns` rule.
 * Uses `mulberry32(hashSeed(worldSeed, zoneId, spawnId))`.
 *
 * @param {object} params
 * @param {string|number} params.worldSeed
 * @param {object} params.zone
 * @param {object} params.spawnRule
 * @param {object|null} [params.assetDef]
 * @param {number} [params.chunkSize=64]
 */
export function spawnZoneAssetsDeterministic({
  worldSeed,
  zone,
  spawnRule,
  assetDef = null,
  chunkSize = CHUNK_SIZE,
  biomeMaps = null,
}) {
  if (!zone || !spawnRule) return [];
  const targetCount = Math.max(0, Math.floor(Number(spawnRule.targetCount ?? spawnRule.target_count ?? 0)));
  if (targetCount === 0) return [];

  const zoneId = String(zone.id);
  const zoneMapId = String(zone.mapId ?? zone.map_id ?? '');
  const spawnId = String(spawnRule.id);
  const preparedBiomes =
    Array.isArray(biomeMaps) && biomeMaps.length >= 2
      ? typeof biomeMaps[0]?.halfBlend === 'number'
        ? biomeMaps
        : prepareBiomeMaps(biomeMaps)
      : null;
  const biomeSampleScratch = preparedBiomes
    ? {
        primaryIndex: 0,
        secondaryIndex: 0,
        blendWeight: 0,
        accent: 0.5,
        primaryMapId: '',
        secondaryMapId: '',
        primaryWeight: 1,
        secondaryWeight: 0,
      }
    : null;
  const assetId = String(spawnRule.assetId ?? spawnRule.asset_id ?? assetDef?.id ?? '');
  const skinId = spawnRule.skinId ?? spawnRule.skin_id ?? assetDef?.defaultSkinId ?? assetDef?.default_skin_id ?? null;
  const placementMode = String(spawnRule.placementMode ?? spawnRule.placement_mode ?? 'WHOLE_ZONE').toUpperCase();
  const minSpacing = Math.max(0, Number(spawnRule.minSpacingM ?? spawnRule.min_spacing_m ?? 0));
  const minSpacingSq = minSpacing * minSpacing;
  const randomRotationY = (spawnRule.randomRotationY ?? spawnRule.random_rotation_y) !== false;
  const scaleDist = normalizeScaleDistributionEntries(
    spawnRule.scaleDistribution ?? spawnRule.scale_distribution
  );
  const animationMode = String(assetDef?.animationMode ?? assetDef?.animation_mode ?? 'NONE').toUpperCase();
  const colliderType = String(assetDef?.colliderType ?? assetDef?.collider_type ?? 'NONE').toUpperCase();
  const colliderConfig = assetDef?.colliderConfig ?? assetDef?.collider_config ?? {};

  const rng = createSeededRng(worldSeed, zoneId, spawnId);

  // Determine sampling region
  const regionPoly =
    placementMode === 'POLYGON_REGION'
      ? normalizePolygon2D(spawnRule.regionPolygon ?? spawnRule.region_polygon)
      : [];
  const zonePoly = normalizePolygon2D(zone.polygon ?? zone.polygonPoints ?? zone.polygon_points);
  const zoneShape = String(zone.shape || 'CIRCLE').toUpperCase();
  const zoneCenterX = Number(zone.centerX ?? zone.center_x ?? 0);
  const zoneCenterZ = Number(zone.centerZ ?? zone.center_z ?? 0);
  const zoneRadius = Math.max(1, Number(zone.radius ?? 32));

  let samplingMode = 'CIRCLE';
  let bounds = null;
  if (placementMode === 'POLYGON_REGION' && regionPoly.length >= 3) {
    samplingMode = 'REGION_POLY';
    bounds = computePolygonBounds2D(regionPoly);
  } else if (zoneShape === 'POLYGON' && zonePoly.length >= 3) {
    samplingMode = 'ZONE_POLY';
    bounds = computePolygonBounds2D(zonePoly);
  } else if (zoneShape === 'RECT') {
    samplingMode = zonePoly.length >= 3 ? 'ZONE_POLY' : 'ZONE_RECT';
    bounds =
      zonePoly.length >= 3
        ? computePolygonBounds2D(zonePoly)
        : {
            minX: zoneCenterX - zoneRadius,
            maxX: zoneCenterX + zoneRadius,
            minZ: zoneCenterZ - zoneRadius,
            maxZ: zoneCenterZ + zoneRadius,
          };
  }

  const placed = [];
  const maxAttempts = Math.max(targetCount * 24, 64);

  for (let attempt = 0; attempt < maxAttempts && placed.length < targetCount; attempt++) {
    let x = 0;
    let z = 0;

    if (samplingMode === 'CIRCLE') {
      const angle = rng() * TWO_PI;
      const dist = Math.sqrt(rng()) * zoneRadius;
      x = zoneCenterX + Math.cos(angle) * dist;
      z = zoneCenterZ + Math.sin(angle) * dist;
    } else {
      x = bounds.minX + rng() * (bounds.maxX - bounds.minX);
      z = bounds.minZ + rng() * (bounds.maxZ - bounds.minZ);
      if (samplingMode === 'REGION_POLY') {
        if (!isPointInPolygon2D(x, z, regionPoly)) continue;
        if (!isPointInZone(x, z, zone)) continue;
      } else if (samplingMode === 'ZONE_POLY') {
        if (!isPointInPolygon2D(x, z, zonePoly)) continue;
      }
    }

    // Deterministic border prop falloff / mixing when spanning multi-map blend bands
    if (preparedBiomes && zoneMapId) {
      sampleBiomeAt(x, z, preparedBiomes, biomeSampleScratch);
      let mapWeight = 0;
      if (biomeSampleScratch.primaryMapId === zoneMapId) {
        mapWeight = biomeSampleScratch.primaryWeight;
      } else if (biomeSampleScratch.secondaryMapId === zoneMapId) {
        mapWeight = biomeSampleScratch.secondaryWeight;
      }
      if (mapWeight < 0.999) {
        if (mapWeight <= 0.001 || rng() > mapWeight) continue;
      }
    }

    // Check minimum spacing against already placed instances of this spawn rule
    if (minSpacingSq > 0) {
      let tooClose = false;
      for (let i = 0; i < placed.length; i++) {
        const dx = placed[i].x - x;
        const dz = placed[i].z - z;
        if (dx * dx + dz * dz < minSpacingSq) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
    }

    const picked = seededPickWeighted(rng, scaleDist) || DEFAULT_SCALE_DISTRIBUTION[1];
    const pMin = Number(picked.minScale ?? picked.scale ?? 1);
    const pMax = Number(picked.maxScale ?? picked.scale ?? 1);
    const scale =
      Number.isFinite(pMin) && Number.isFinite(pMax) && pMax > pMin + 1e-6
        ? pMin + rng() * (pMax - pMin)
        : Number(picked.scale ?? pMin ?? 1);
    const scaleLabel = String(picked.label ?? 'medium');
    const rotationY = randomRotationY ? rng() * TWO_PI : 0;

    const rx = Number(x.toFixed(5));
    const rz = Number(z.toFixed(5));
    const rRotY = Number(rotationY.toFixed(5));
    const rScale = Number(scale.toFixed(5));

    placed.push({
      instanceId: `${spawnId}_${placed.length}`,
      spawnId,
      zoneId,
      mapId: String(zone.mapId ?? zone.map_id ?? ''),
      assetId,
      skinId: skinId ? String(skinId) : `procedural:${assetId}`,
      x: rx,
      y: 0,
      z: rz,
      rotationY: rRotY,
      scale: rScale,
      scaleLabel,
      chunkKey: worldToChunkKey(rx, rz, chunkSize),
      animationMode,
      colliderType,
      collider: colliderType === 'NONE' ? null : computeScaledColliderDimensions(colliderConfig, rScale),
    });
  }

  return placed;
}

/**
 * Deterministically spawns all assets for a map (or entire manifest) and partitions them by `64x64m` chunkKey.
 */
export function spawnWorldAssetsDeterministic({
  worldSeed = 'lumina-meadows-edge-v1',
  mapId = null,
  zones = [],
  assetDefinitions = [],
  zoneAssetSpawns = [],
  chunkSize = CHUNK_SIZE,
  biomeMaps = null,
}) {
  const preparedBiomes =
    Array.isArray(biomeMaps) && biomeMaps.length >= 2
      ? typeof biomeMaps[0]?.halfBlend === 'number'
        ? biomeMaps
        : prepareBiomeMaps(biomeMaps)
      : null;
  const zoneById = new Map();
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (!z || !z.id) continue;
    if (mapId && String(z.mapId ?? z.map_id) !== String(mapId)) continue;
    zoneById.set(String(z.id), z);
  }

  const assetById = new Map();
  for (let i = 0; i < assetDefinitions.length; i++) {
    const a = assetDefinitions[i];
    if (a && a.id) assetById.set(String(a.id), a);
  }

  const allInstances = [];
  const byChunk = new Map();

  for (let i = 0; i < zoneAssetSpawns.length; i++) {
    const rule = zoneAssetSpawns[i];
    if (!rule) continue;
    const zone = zoneById.get(String(rule.zoneId ?? rule.zone_id));
    if (!zone) continue;
    const assetDef = assetById.get(String(rule.assetId ?? rule.asset_id)) || null;
    const instances = spawnZoneAssetsDeterministic({
      worldSeed,
      zone,
      spawnRule: rule,
      assetDef,
      chunkSize,
      biomeMaps: preparedBiomes,
    });
    for (let j = 0; j < instances.length; j++) {
      const inst = instances[j];
      allInstances.push(inst);
      let bucket = byChunk.get(inst.chunkKey);
      if (!bucket) {
        bucket = [];
        byChunk.set(inst.chunkKey, bucket);
      }
      bucket.push(inst);
    }
  }

  return { allInstances, byChunk };
}
