import {
  countRevealedFogCells,
  createFogBitset,
  decodeFogBitsetBase64,
  encodeFogBitsetBase64,
  FOW_CELL_SIZE,
  getFogGridMetrics,
  isPointInZone,
  mergeFogBitsets,
  revealFogRadius,
  type FogGridMetrics,
} from '../../shared/index.mjs';
import { getManifestZones, isDraftPreviewMode } from '../data/worldManifest';
import { getActiveAuthUser, getOrCreateProfileId, getStoredAuthToken } from '../net/dbClient';

export type FogMode = 'solo' | 'coop';

export interface FogOfWarRuntimeState {
  enabled: boolean;
  loaded: boolean;
  playerId: string;
  mode: FogMode;
  mapId: string;
  worldHalfSize: number;
  metrics: FogGridMetrics;
  bitset: Uint8Array;
  revealedCells: number;
  version: number;
  dirty: boolean;
  lastSavedAt: string | null;
}

const DEFAULT_WALK_REVEAL_RADIUS_M = 20;
const DEFAULT_PORTAL_REVEAL_RADIUS_M = 40;
const DEBOUNCE_SAVE_MS = 1800;
const MAX_DIRTY_WAIT_MS = 4500;

let state: FogOfWarRuntimeState = {
  enabled: true,
  loaded: false,
  playerId: '',
  mode: 'solo',
  mapId: 'map_meadows_edge',
  worldHalfSize: 192,
  metrics: getFogGridMetrics(192, FOW_CELL_SIZE),
  bitset: createFogBitset(192, FOW_CELL_SIZE),
  revealedCells: 0,
  version: 0,
  dirty: false,
  lastSavedAt: null,
};

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let firstDirtyAt = 0;
let saveInFlight = false;
let boundUnload = false;

function resolveActivePlayerId(): string {
  const user = getActiveAuthUser();
  if (user?.profileId) return user.profileId;
  return getOrCreateProfileId();
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getStoredAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export function getFogOfWarState(): FogOfWarRuntimeState {
  return state;
}

/**
 * Loads (or initializes) Fog of War bitmask for `(playerId, mode, mapId)`.
 * PvP mode disables FoW so PvP Toxic Fog remains clean.
 */
export async function initFogOfWarSession(params: {
  gameMode: 'SOLO' | 'COOP' | 'PVP' | string;
  mapId?: string;
  worldHalfSize?: number;
  initialRevealPos?: [number, number];
}): Promise<FogOfWarRuntimeState> {
  const isPvp = String(params.gameMode || 'SOLO').toUpperCase() === 'PVP';
  if (isPvp) {
    state = {
      ...state,
      enabled: false,
      loaded: true,
      dirty: false,
    };
    return state;
  }

  const fogMode: FogMode =
    String(params.gameMode || 'SOLO').toUpperCase() === 'COOP' ? 'coop' : 'solo';
  const mapId = params.mapId || 'map_meadows_edge';
  const worldHalfSize = Math.max(64, Number(params.worldHalfSize) || 192);
  const playerId = resolveActivePlayerId();

  // Flush previous session if switching mode/map
  if (state.dirty && (state.mode !== fogMode || state.mapId !== mapId || state.playerId !== playerId)) {
    await flushFogOfWarNow();
  }

  const metrics = getFogGridMetrics(worldHalfSize, FOW_CELL_SIZE);
  const freshBitset = createFogBitset(worldHalfSize, FOW_CELL_SIZE);

  state = {
    enabled: true,
    loaded: false,
    playerId,
    mode: fogMode,
    mapId,
    worldHalfSize,
    metrics,
    bitset: freshBitset,
    revealedCells: 0,
    version: state.version + 1,
    dirty: false,
    lastSavedAt: null,
  };

  bindPageUnloadFlush();

  // Fetch persisted bitmask from server (skip in Draft preview sandbox)
  if (typeof window !== 'undefined' && !isDraftPreviewMode()) {
    try {
      const qs = new URLSearchParams({
        mode: fogMode,
        mapId,
        playerId,
      });
      const res = await fetch(`/api/fog-of-war?${qs.toString()}`, {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          bitsetBase64?: string;
          updatedAt?: string | null;
        };
        if (
          data.ok &&
          state.mode === fogMode &&
          state.mapId === mapId &&
          state.playerId === playerId
        ) {
          const decoded = decodeFogBitsetBase64(data.bitsetBase64 || '', metrics.byteLength);
          const merged = mergeFogBitsets(decoded, state.bitset);
          state.bitset = merged;
          state.revealedCells = countRevealedFogCells(merged);
          state.lastSavedAt = data.updatedAt ?? null;
          state.version++;
        }
      }
    } catch {
      // Offline fallback: keep local in-memory bitmask
    }
  }

  state.loaded = true;
  if (params.initialRevealPos) {
    revealFogAtWorldPos(params.initialRevealPos[0], params.initialRevealPos[1], DEFAULT_WALK_REVEAL_RADIUS_M);
  }
  exposeDebugHandle();
  return state;
}

function scheduleDebouncedSave(): void {
  if (!state.enabled || !state.dirty || isDraftPreviewMode()) return;
  const now = performance.now();
  if (firstDirtyAt === 0) firstDirtyAt = now;

  if (now - firstDirtyAt >= MAX_DIRTY_WAIT_MS) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    void flushFogOfWarNow();
    return;
  }

  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void flushFogOfWarNow();
  }, DEBOUNCE_SAVE_MS);
}

/**
 * Reveals 8x8m cells around player position (x, z) and schedules a debounced DB write.
 */
export function revealFogAtWorldPos(
  x: number,
  z: number,
  radiusM = DEFAULT_WALK_REVEAL_RADIUS_M
): number {
  if (!state.enabled) return 0;
  const added = revealFogRadius(state.bitset, x, z, radiusM, state.metrics);
  if (added > 0) {
    state.revealedCells += added;
    state.version++;
    state.dirty = true;
    scheduleDebouncedSave();
  }
  return added;
}

/**
 * Standard Portal Activation Hook (ready for Phase 5B Waypoint/Fixed Portals + current portals):
 * Resolves the containing Zone's `fog_reveal_radius` (or explicit override) and reveals it immediately.
 */
export function revealPortalZoneFog(
  portalX: number,
  portalZ: number,
  explicitFogRevealRadius?: number
): { newlyRevealed: number; appliedRadius: number; zoneId: string | null } {
  if (!state.enabled) {
    return { newlyRevealed: 0, appliedRadius: 0, zoneId: null };
  }
  let radius =
    typeof explicitFogRevealRadius === 'number' && explicitFogRevealRadius > 0
      ? explicitFogRevealRadius
      : 0;
  let matchedZoneId: string | null = null;

  const zones = getManifestZones();
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (z.mapId && z.mapId !== state.mapId) continue;
    if (isPointInZone(portalX, portalZ, z as unknown as Record<string, unknown>)) {
      matchedZoneId = z.id;
      if (radius <= 0) {
        radius = Math.max(16, Number(z.fogRevealRadius || DEFAULT_PORTAL_REVEAL_RADIUS_M));
      }
      break;
    }
  }
  if (radius <= 0) radius = DEFAULT_PORTAL_REVEAL_RADIUS_M;

  const newlyRevealed = revealFogRadius(state.bitset, portalX, portalZ, radius, state.metrics);
  if (newlyRevealed > 0) {
    state.revealedCells += newlyRevealed;
    state.version++;
    state.dirty = true;
    void flushFogOfWarNow();
  }
  return { newlyRevealed, appliedRadius: radius, zoneId: matchedZoneId };
}

/**
 * Immediately persists dirty Fog of War bitmask to PostgreSQL `player_fog_of_war`.
 */
export async function flushFogOfWarNow(): Promise<boolean> {
  if (!state.enabled || !state.dirty || saveInFlight || isDraftPreviewMode()) return false;
  if (typeof window === 'undefined') return false;

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  saveInFlight = true;
  firstDirtyAt = 0;
  const snapshotBase64 = encodeFogBitsetBase64(state.bitset);
  const { playerId, mode, mapId } = state;
  state.dirty = false;

  try {
    const res = await fetch('/api/fog-of-war', {
      method: 'PUT',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        playerId,
        mode,
        mapId,
        bitsetBase64: snapshotBase64,
        merge: true,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; updatedAt?: string | null };
      if (data.ok) {
        state.lastSavedAt = data.updatedAt ?? new Date().toISOString();
        return true;
      }
    }
    state.dirty = true;
    return false;
  } catch {
    state.dirty = true;
    return false;
  } finally {
    saveInFlight = false;
  }
}

function bindPageUnloadFlush(): void {
  if (boundUnload || typeof window === 'undefined') return;
  boundUnload = true;
  window.addEventListener('pagehide', () => {
    if (!state.enabled || !state.dirty || isDraftPreviewMode()) return;
    try {
      const payload = JSON.stringify({
        playerId: state.playerId,
        mode: state.mode,
        mapId: state.mapId,
        bitsetBase64: encodeFogBitsetBase64(state.bitset),
        merge: true,
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          '/api/fog-of-war',
          new Blob([payload], { type: 'application/json' })
        );
      }
    } catch {
      // ignore unload error
    }
  });
}

function exposeDebugHandle(): void {
  if (typeof window === 'undefined') return;
  (window as unknown as Record<string, unknown>).__LUMINA_FOW__ = {
    getState: () => ({
      enabled: state.enabled,
      loaded: state.loaded,
      playerId: state.playerId,
      mode: state.mode,
      mapId: state.mapId,
      cellSize: state.metrics.cellSize,
      cols: state.metrics.cols,
      rows: state.metrics.rows,
      revealedCells: state.revealedCells,
      dirty: state.dirty,
      lastSavedAt: state.lastSavedAt,
    }),
    revealAt: revealFogAtWorldPos,
    revealPortalZoneFog,
    flushNow: flushFogOfWarNow,
    initSession: initFogOfWarSession,
  };
}
