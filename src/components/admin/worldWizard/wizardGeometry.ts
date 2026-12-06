import type {
  PolygonPoint2D,
  PortalDefinition,
  StoreDefinition,
  WorldMapDefinition,
  WorldZoneDefinition,
  ZoneAssetSpawnDefinition,
  ZoneBossPlacementDefinition,
  ZoneMobSpawnDefinition,
  ZoneNpcPlacementDefinition,
} from '../../../data/worldManifest';

export const CHUNK_SIZE_M = 64;

export interface Bounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
  width: number;
  height: number;
}

export function snapCoord(value: number, step: number): number {
  if (!step || step <= 0) return Math.round(value * 10) / 10;
  return Math.round(value / step) * step;
}

export function createRegularPolygon(
  cx: number,
  cz: number,
  radius: number,
  sides = 6
): PolygonPoint2D[] {
  const pts: PolygonPoint2D[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2 - Math.PI / 2;
    pts.push({
      x: Math.round((cx + Math.cos(angle) * radius) * 10) / 10,
      z: Math.round((cz + Math.sin(angle) * radius) * 10) / 10,
    });
  }
  return pts;
}

export function polygonCentroid(poly: PolygonPoint2D[]): PolygonPoint2D {
  if (!poly.length) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  for (const p of poly) {
    sx += p.x;
    sz += p.z;
  }
  return { x: sx / poly.length, z: sz / poly.length };
}

export function translatePolygon(
  poly: PolygonPoint2D[],
  dx: number,
  dz: number
): PolygonPoint2D[] {
  return poly.map((p) => ({
    x: Math.round((p.x + dx) * 10) / 10,
    z: Math.round((p.z + dz) * 10) / 10,
  }));
}

function orient2d(a: PolygonPoint2D, b: PolygonPoint2D, c: PolygonPoint2D): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function onSegment(a: PolygonPoint2D, b: PolygonPoint2D, p: PolygonPoint2D): boolean {
  return (
    Math.min(a.x, b.x) - 1e-9 <= p.x &&
    p.x <= Math.max(a.x, b.x) + 1e-9 &&
    Math.min(a.z, b.z) - 1e-9 <= p.z &&
    p.z <= Math.max(a.z, b.z) + 1e-9
  );
}

function segmentsIntersect(
  a1: PolygonPoint2D,
  a2: PolygonPoint2D,
  b1: PolygonPoint2D,
  b2: PolygonPoint2D
): boolean {
  const o1 = orient2d(a1, a2, b1);
  const o2 = orient2d(a1, a2, b2);
  const o3 = orient2d(b1, b2, a1);
  const o4 = orient2d(b1, b2, a2);
  if (
    ((o1 > 1e-9 && o2 < -1e-9) || (o1 < -1e-9 && o2 > 1e-9)) &&
    ((o3 > 1e-9 && o4 < -1e-9) || (o3 < -1e-9 && o4 > 1e-9))
  ) {
    return true;
  }
  if (Math.abs(o1) <= 1e-9 && onSegment(a1, a2, b1)) return true;
  if (Math.abs(o2) <= 1e-9 && onSegment(a1, a2, b2)) return true;
  if (Math.abs(o3) <= 1e-9 && onSegment(b1, b2, a1)) return true;
  if (Math.abs(o4) <= 1e-9 && onSegment(b1, b2, a2)) return true;
  return false;
}

export function hasPolygonSelfIntersection2D(poly: PolygonPoint2D[]): boolean {
  const n = poly.length;
  if (n < 3) return true;
  for (let i = 0; i < n; i++) {
    const a1 = poly[i];
    const a2 = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = poly[j];
      const b2 = poly[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

export function isPointInPolygon2D(pt: PolygonPoint2D, poly: PolygonPoint2D[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    if (Math.abs(orient2d(poly[i], poly[j], pt)) <= 1e-6 && onSegment(poly[i], poly[j], pt)) {
      return true;
    }
    const intersect =
      zi > pt.z !== zj > pt.z && pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInZone2D(pt: PolygonPoint2D, zone: WorldZoneDefinition): boolean {
  if (zone.shape === 'POLYGON' && Array.isArray(zone.polygon) && zone.polygon.length >= 3) {
    return isPointInPolygon2D(pt, zone.polygon);
  }
  const r = Number(zone.radius ?? 0);
  if (r <= 0) return false;
  if (zone.shape === 'RECT') {
    return Math.abs(pt.x - zone.centerX) <= r && Math.abs(pt.z - zone.centerZ) <= r;
  }
  const dx = pt.x - zone.centerX;
  const dz = pt.z - zone.centerZ;
  return dx * dx + dz * dz <= r * r;
}

export function isPointInMap2D(pt: PolygonPoint2D, map: WorldMapDefinition): boolean {
  if (map.shape === 'POLYGON' && Array.isArray(map.polygon) && map.polygon.length >= 3) {
    return isPointInPolygon2D(pt, map.polygon);
  }
  const hw = map.width / 2;
  const hh = map.height / 2;
  if (map.shape === 'CIRCLE') {
    const r = Math.max(hw, hh);
    const dx = pt.x - map.originX;
    const dz = pt.z - map.originZ;
    return dx * dx + dz * dz <= r * r;
  }
  return Math.abs(pt.x - map.originX) <= hw && Math.abs(pt.z - map.originZ) <= hh;
}

export function getMapBounds(map: WorldMapDefinition): Bounds2D {
  if (map.shape === 'POLYGON' && map.polygon.length >= 3) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of map.polygon) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return {
      minX,
      maxX,
      minZ,
      maxZ,
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      width: Math.max(16, maxX - minX),
      height: Math.max(16, maxZ - minZ),
    };
  }
  const hw = Math.max(16, map.width) / 2;
  const hh = Math.max(16, map.height) / 2;
  return {
    minX: map.originX - hw,
    maxX: map.originX + hw,
    minZ: map.originZ - hh,
    maxZ: map.originZ + hh,
    cx: map.originX,
    cz: map.originZ,
    width: hw * 2,
    height: hh * 2,
  };
}

export function getZoneBounds(zone: WorldZoneDefinition): Bounds2D {
  if (zone.shape === 'POLYGON' && zone.polygon.length >= 3) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of zone.polygon) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return {
      minX,
      maxX,
      minZ,
      maxZ,
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      width: Math.max(8, maxX - minX),
      height: Math.max(8, maxZ - minZ),
    };
  }
  const r = Math.max(8, zone.radius);
  return {
    minX: zone.centerX - r,
    maxX: zone.centerX + r,
    minZ: zone.centerZ - r,
    maxZ: zone.centerZ + r,
    cx: zone.centerX,
    cz: zone.centerZ,
    width: r * 2,
    height: r * 2,
  };
}

export function getMapThemeColors(map: WorldMapDefinition): {
  fill: string;
  stroke: string;
  fog: string;
  bgm: string;
} {
  const tc = (map.themeConfig || {}) as Record<string, unknown>;
  const ground =
    (typeof tc.groundColor === 'string' && tc.groundColor) ||
    (typeof tc.primaryColor === 'string' && tc.primaryColor) ||
    (typeof tc.grassColor === 'string' && tc.grassColor) ||
    (map.mapType === 'pvp_arena' ? '#7c2d12' : '#1e4d36');
  const accent =
    (typeof tc.accentColor === 'string' && tc.accentColor) ||
    (typeof tc.borderColor === 'string' && tc.borderColor) ||
    (map.mapType === 'pvp_arena' ? '#f97316' : '#34d399');
  const fog = (typeof tc.fogColor === 'string' && tc.fogColor) || '#1c1917';
  const bgm = (typeof tc.bgmTrack === 'string' && tc.bgmTrack) || (typeof tc.bgm === 'string' && tc.bgm) || '';
  return { fill: ground, stroke: accent, fog, bgm };
}

export function isPolygonInsideZone2D(poly: PolygonPoint2D[], zone: WorldZoneDefinition | null | undefined): boolean {
  if (!zone || !Array.isArray(poly) || poly.length < 3) return false;
  for (const pt of poly) {
    if (!isPointInZone2D(pt, zone)) return false;
  }
  return true;
}

export interface WorldWizardSnapshot {
  maps: WorldMapDefinition[];
  zones: WorldZoneDefinition[];
  zoneMobSpawns: ZoneMobSpawnDefinition[];
  zoneBossPlacements: ZoneBossPlacementDefinition[];
  portals: PortalDefinition[];
  zoneAssetSpawns: ZoneAssetSpawnDefinition[];
  zoneNpcPlacements: ZoneNpcPlacementDefinition[];
  stores: StoreDefinition[];
}

export function cloneWizardSnapshot(snap: WorldWizardSnapshot): WorldWizardSnapshot {
  return structuredClone(snap);
}
