/**
 * Spatial Grid & 64x64m Chunk Helpers shared between Client (streaming) and Server (20Hz AOI hibernation).
 * Designed for O(1) cell lookup and minimal allocations during simulation ticks.
 */

export const CHUNK_SIZE = 64;
export const FOG_CELL_SIZE = 8;

export const CHUNK_TIER_RADIUS = Object.freeze({
  ECO: 1,       // 3x3 = 9 chunks
  BALANCED: 2,  // 5x5 = 25 chunks
  HIGH: 3,      // 7x7 = 49 chunks
});

/**
 * Returns Chebyshev chunk radius for a graphics tier: ECO=1 (3x3), BALANCED=2 (5x5), HIGH=3 (7x7).
 */
export function getChunkTierRadius(tier) {
  const key = String(tier || 'BALANCED').toUpperCase();
  return CHUNK_TIER_RADIUS[key] ?? CHUNK_TIER_RADIUS.BALANCED;
}

/**
 * Populates `outSet` (cleared first) with all chunk keys for a graphics tier ring around `(cx, cz)`.
 * Reuses `outSet` for zero allocations in hot loops.
 */
export function collectChunksForTier(cx, cz, tier = 'BALANCED', outSet = new Set()) {
  outSet.clear();
  return collectChunksInRadius(cx, cz, getChunkTierRadius(tier), outSet);
}

/**
 * Converts world (x, z) coordinates to integer chunk coordinates (cx, cz).
 */
export function worldToChunkCoord(x, z, chunkSize = CHUNK_SIZE) {
  return {
    cx: Math.floor(x / chunkSize),
    cz: Math.floor(z / chunkSize),
  };
}

/**
 * Converts world (x, z) directly into a canonical chunk key `"cx,cz"`.
 */
export function worldToChunkKey(x, z, chunkSize = CHUNK_SIZE) {
  return `${Math.floor(x / chunkSize)},${Math.floor(z / chunkSize)}`;
}

/**
 * Formats integer chunk coordinates into `"cx,cz"`.
 */
export function chunkKey(cx, cz) {
  return `${cx},${cz}`;
}

/**
 * Parses `"cx,cz"` back into `{ cx, cz }`, or returns null if malformed.
 */
export function parseChunkKey(key) {
  if (typeof key !== 'string') return null;
  const comma = key.indexOf(',');
  if (comma <= 0 || comma >= key.length - 1) return null;
  const cx = Number(key.slice(0, comma));
  const cz = Number(key.slice(comma + 1));
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) return null;
  return { cx, cz };
}

/**
 * Populates `outSet` with all chunk keys within Chebyshev radius `tierRadius` of `(cx, cz)`.
 * Reuses `outSet` to avoid per-tick allocations.
 */
export function collectChunksInRadius(cx, cz, tierRadius = 2, outSet = new Set()) {
  const r = Math.max(0, Math.floor(tierRadius));
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      outSet.add(`${cx + dx},${cz + dz}`);
    }
  }
  return outSet;
}

/**
 * Computes union(AOI(alivePlayers)) into `outSet` (cleared first) for active-chunk hibernation.
 * Each player object needs `{ x, z }` (and optional `alive !== false`).
 */
export function computeUnionAoiChunks(
  players,
  tierRadius = 2,
  chunkSize = CHUNK_SIZE,
  outSet = new Set()
) {
  outSet.clear();
  if (!players) return outSet;
  for (const p of players) {
    if (!p || p.alive === false) continue;
    const cx = Math.floor((p.x || 0) / chunkSize);
    const cz = Math.floor((p.z || 0) / chunkSize);
    collectChunksInRadius(cx, cz, tierRadius, outSet);
  }
  return outSet;
}

/**
 * O(1) Spatial Grid Hash for fast entity insertion, movement updates, and radius/chunk queries.
 */
export class SpatialGridHash {
  constructor(cellSize = CHUNK_SIZE) {
    this.cellSize = Math.max(1, Number(cellSize) || CHUNK_SIZE);
    /** @type {Map<string, Set<string>>} */
    this.cells = new Map();
    /** @type {Map<string, { id: string, x: number, z: number, cellKey: string }>} */
    this.entries = new Map();
  }

  get size() {
    return this.entries.size;
  }

  _keyFor(x, z) {
    return `${Math.floor(x / this.cellSize)},${Math.floor(z / this.cellSize)}`;
  }

  upsert(id, x, z) {
    const nextKey = this._keyFor(x, z);
    const prev = this.entries.get(id);
    if (prev) {
      if (prev.cellKey === nextKey) {
        prev.x = x;
        prev.z = z;
        return;
      }
      const oldBucket = this.cells.get(prev.cellKey);
      if (oldBucket) {
        oldBucket.delete(id);
        if (oldBucket.size === 0) this.cells.delete(prev.cellKey);
      }
      prev.x = x;
      prev.z = z;
      prev.cellKey = nextKey;
    } else {
      this.entries.set(id, { id, x, z, cellKey: nextKey });
    }
    let bucket = this.cells.get(nextKey);
    if (!bucket) {
      bucket = new Set();
      this.cells.set(nextKey, bucket);
    }
    bucket.add(id);
  }

  remove(id) {
    const prev = this.entries.get(id);
    if (!prev) return false;
    this.entries.delete(id);
    const bucket = this.cells.get(prev.cellKey);
    if (bucket) {
      bucket.delete(id);
      if (bucket.size === 0) this.cells.delete(prev.cellKey);
    }
    return true;
  }

  clear() {
    this.cells.clear();
    this.entries.clear();
  }

  /**
   * Returns the raw Set of IDs in the given chunk key, or undefined if empty.
   */
  getCell(key) {
    return this.cells.get(key);
  }

  /**
   * O(1) lookup of an entity's stored coordinates & cellKey.
   */
  getEntry(id) {
    return this.entries.get(id) || null;
  }

  /**
   * Appends all entity IDs located in any chunk key within `chunkKeySet` into `outIds` (cleared first).
   * Reuses `outIds` for zero allocations in 20Hz simulation ticks.
   */
  queryInChunks(chunkKeySet, outIds = []) {
    outIds.length = 0;
    if (!chunkKeySet || chunkKeySet.size === 0) return outIds;
    for (const key of chunkKeySet) {
      const bucket = this.cells.get(key);
      if (!bucket) continue;
      for (const id of bucket) {
        outIds.push(id);
      }
    }
    return outIds;
  }

  /**
   * Appends entity IDs within circular `radius` of `(x, z)` into `outIds` (cleared first).
   * Handles arbitrary chunk boundaries (positive & negative coordinates) in O(k) where k = cells touched.
   */
  queryRadius(x, z, radius, outIds = []) {
    outIds.length = 0;
    const r = Math.max(0, Number(radius) || 0);
    const rSq = r * r;
    const minCx = Math.floor((x - r) / this.cellSize);
    const maxCx = Math.floor((x + r) / this.cellSize);
    const minCz = Math.floor((z - r) / this.cellSize);
    const maxCz = Math.floor((z + r) / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.cells.get(`${cx},${cz}`);
        if (!bucket) continue;
        for (const id of bucket) {
          const entry = this.entries.get(id);
          if (!entry) continue;
          const dx = entry.x - x;
          const dz = entry.z - z;
          if (dx * dx + dz * dz <= rSq) {
            outIds.push(id);
          }
        }
      }
    }
    return outIds;
  }
}
