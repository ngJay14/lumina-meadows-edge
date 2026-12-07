import {
  cloneDefaultWorldRegionsConfig,
  computeWorldBridges,
  getWorldRoadSegments,
  RoadSegment,
  sampleBiomeAt,
  sampleRiverPolyline,
  sampleWaterAt,
  sanitizeWorldRegionsConfig,
  WaterSampleResult,
  WorldBridgeConfig,
  WorldRegionsConfig,
} from '../../shared/worldRegions.mjs';
import {
  canPlaceSolidPropAt,
  evaluateWorldSurface,
  WorldSurfaceEvaluation,
} from '../../shared/worldPhysicalRules.mjs';

type RegionsListener = (cfg: WorldRegionsConfig, version: number) => void;

let liveWorldRegions: WorldRegionsConfig = cloneDefaultWorldRegionsConfig();
let liveWorldRegionsVersion = 1;
let cachedRiverPolylines: [number, number][][] = [];
let cachedBridges: WorldBridgeConfig[] = [];
let cachedRoadSegments: RoadSegment[] = [];

const listeners = new Set<RegionsListener>();

function rebuildDerivedCaches() {
  cachedRiverPolylines = liveWorldRegions.waterways.rivers.map((r) =>
    sampleRiverPolyline(r.points, 10)
  );
  cachedRoadSegments = getWorldRoadSegments(liveWorldRegions);
  cachedBridges = computeWorldBridges(liveWorldRegions);
}

rebuildDerivedCaches();

export function getLiveWorldRegions(): WorldRegionsConfig {
  return liveWorldRegions;
}

export function getLiveWorldRegionsVersion(): number {
  return liveWorldRegionsVersion;
}

export function getCachedRiverPolylines(): [number, number][][] {
  return cachedRiverPolylines;
}

export function getCachedWorldBridges(): WorldBridgeConfig[] {
  return cachedBridges;
}

export function getCachedRoadSegments(): RoadSegment[] {
  return cachedRoadSegments;
}

export function applyLiveWorldRegions(raw: unknown, version?: number): WorldRegionsConfig {
  liveWorldRegions = sanitizeWorldRegionsConfig(raw);
  if (typeof version === 'number' && Number.isFinite(version)) {
    liveWorldRegionsVersion = Math.max(1, Math.round(version));
  } else {
    liveWorldRegionsVersion += 1;
  }
  rebuildDerivedCaches();
  listeners.forEach((fn) => {
    try {
      fn(liveWorldRegions, liveWorldRegionsVersion);
    } catch {
      // keep other subscribers safe
    }
  });
  return liveWorldRegions;
}

export function subscribeWorldRegions(fn: RegionsListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function sampleLiveBiomeAt(x: number, z: number) {
  return sampleBiomeAt(x, z, liveWorldRegions);
}

export function sampleLiveWaterAt(x: number, z: number): WaterSampleResult {
  return sampleWaterAt(x, z, liveWorldRegions, cachedRiverPolylines, cachedBridges);
}

export function evaluateLiveWorldSurface(x: number, z: number): WorldSurfaceEvaluation {
  return evaluateWorldSurface(
    x,
    z,
    liveWorldRegions,
    cachedRiverPolylines,
    cachedBridges,
    cachedRoadSegments
  );
}

export function canGrowLiveGrassAt(x: number, z: number): boolean {
  return evaluateLiveWorldSurface(x, z).canGrowGrass;
}

export function canGrowLiveFlowersAt(x: number, z: number): boolean {
  return evaluateLiveWorldSurface(x, z).canGrowFlowers;
}

export function canPlaceLiveSolidPropAt(x: number, z: number, footprintRadius = 1.2): boolean {
  return canPlaceSolidPropAt(
    x,
    z,
    footprintRadius,
    liveWorldRegions,
    cachedRiverPolylines,
    cachedBridges
  );
}

export async function fetchAndApplyLiveWorldRegions(): Promise<WorldRegionsConfig> {
  try {
    const res = await fetch('/api/world-regions', { cache: 'no-store' });
    if (!res.ok) return liveWorldRegions;
    const data = (await res.json()) as { ok?: boolean; config?: unknown; version?: number };
    if (data?.config) {
      return applyLiveWorldRegions(data.config, data.version);
    }
  } catch {
    // Offline fallback keeps defaults
  }
  return liveWorldRegions;
}
