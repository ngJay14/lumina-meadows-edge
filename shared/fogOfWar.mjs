/**
 * Shared 8x8m Fog of War Bitmask Helper (Client + Server).
 * 1 bit per 8x8m world cell, packed into a compact Uint8Array stored in
 * PostgreSQL `player_fog_of_war.revealed_bitset BYTEA` separated by `(player_id, mode, map_id)`.
 */

export const FOW_CELL_SIZE = 8;
export const DEFAULT_FOW_WORLD_HALF_SIZE = 192;

/**
 * Computes grid dimensions for a square/rectangular world bounding box.
 */
export function getFogGridMetrics(worldHalfSize = DEFAULT_FOW_WORLD_HALF_SIZE, cellSize = FOW_CELL_SIZE) {
  const half = Math.max(cellSize, Number(worldHalfSize) || DEFAULT_FOW_WORLD_HALF_SIZE);
  const cols = Math.ceil((half * 2) / cellSize);
  const rows = cols;
  const totalBits = cols * rows;
  const byteLength = Math.ceil(totalBits / 8);
  return {
    cellSize,
    minX: -half,
    minZ: -half,
    maxX: half,
    maxZ: half,
    cols,
    rows,
    totalBits,
    byteLength,
  };
}

/**
 * Allocates a blank Fog of War bitset for the given world half-size.
 */
export function createFogBitset(worldHalfSize = DEFAULT_FOW_WORLD_HALF_SIZE, cellSize = FOW_CELL_SIZE) {
  const metrics = getFogGridMetrics(worldHalfSize, cellSize);
  return new Uint8Array(metrics.byteLength);
}

/**
 * Converts world (x, z) to grid cell coordinates (gx, gz).
 */
export function worldToFogCell(x, z, metrics) {
  const gx = Math.floor((x - metrics.minX) / metrics.cellSize);
  const gz = Math.floor((z - metrics.minZ) / metrics.cellSize);
  return [gx, gz];
}

/**
 * Checks whether grid cell (gx, gz) is revealed.
 */
export function isFogCellRevealed(bitset, gx, gz, metrics) {
  if (!bitset || gx < 0 || gz < 0 || gx >= metrics.cols || gz >= metrics.rows) return false;
  const bitIdx = gz * metrics.cols + gx;
  const byteIdx = bitIdx >> 3;
  if (byteIdx >= bitset.length) return false;
  return (bitset[byteIdx] & (1 << (bitIdx & 7))) !== 0;
}

/**
 * Checks whether world point (x, z) is revealed in the bitset.
 */
export function isWorldPointRevealed(bitset, x, z, metrics) {
  const gx = Math.floor((x - metrics.minX) / metrics.cellSize);
  const gz = Math.floor((z - metrics.minZ) / metrics.cellSize);
  return isFogCellRevealed(bitset, gx, gz, metrics);
}

/**
 * Reveals all 8x8m cells whose centers fall within `radiusM` of `(worldX, worldZ)`.
 * Returns the number of newly revealed cells (0 if nothing changed).
 */
export function revealFogRadius(bitset, worldX, worldZ, radiusM, metrics) {
  if (!bitset || !metrics) return 0;
  const r = Math.max(metrics.cellSize * 0.5, Number(radiusM) || 0);
  const rSq = r * r;
  const cs = metrics.cellSize;

  const minGx = Math.max(0, Math.floor((worldX - r - metrics.minX) / cs));
  const maxGx = Math.min(metrics.cols - 1, Math.floor((worldX + r - metrics.minX) / cs));
  const minGz = Math.max(0, Math.floor((worldZ - r - metrics.minZ) / cs));
  const maxGz = Math.min(metrics.rows - 1, Math.floor((worldZ + r - metrics.minZ) / cs));

  let newlyRevealed = 0;
  for (let gz = minGz; gz <= maxGz; gz++) {
    const cellCenterZ = metrics.minZ + (gz + 0.5) * cs;
    const dz = cellCenterZ - worldZ;
    const dzSq = dz * dz;
    const rowBase = gz * metrics.cols;
    for (let gx = minGx; gx <= maxGx; gx++) {
      const cellCenterX = metrics.minX + (gx + 0.5) * cs;
      const dx = cellCenterX - worldX;
      if (dx * dx + dzSq > rSq) continue;
      const bitIdx = rowBase + gx;
      const byteIdx = bitIdx >> 3;
      if (byteIdx >= bitset.length) continue;
      const mask = 1 << (bitIdx & 7);
      if ((bitset[byteIdx] & mask) === 0) {
        bitset[byteIdx] |= mask;
        newlyRevealed++;
      }
    }
  }
  return newlyRevealed;
}

/**
 * Counts total revealed cells in a bitset.
 */
export function countRevealedFogCells(bitset) {
  if (!bitset) return 0;
  let total = 0;
  for (let i = 0; i < bitset.length; i++) {
    let b = bitset[i];
    while (b !== 0) {
      b &= b - 1;
      total++;
    }
  }
  return total;
}

/**
 * Bitwise OR merge of two bitsets into a new Uint8Array.
 */
export function mergeFogBitsets(a, b) {
  const lenA = a ? a.length : 0;
  const lenB = b ? b.length : 0;
  const out = new Uint8Array(Math.max(lenA, lenB));
  for (let i = 0; i < out.length; i++) {
    out[i] = (i < lenA ? a[i] : 0) | (i < lenB ? b[i] : 0);
  }
  return out;
}

/**
 * Encodes Uint8Array to base64 (works in both Node.js and Browser).
 */
export function encodeFogBitsetBase64(bitset) {
  if (!bitset || bitset.length === 0) return '';
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bitset.buffer, bitset.byteOffset, bitset.byteLength).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bitset.length; i++) {
    binary += String.fromCharCode(bitset[i]);
  }
  return btoa(binary);
}

/**
 * Decodes base64 string into Uint8Array (works in both Node.js and Browser).
 */
export function decodeFogBitsetBase64(base64, expectedByteLength = 0) {
  if (!base64 || typeof base64 !== 'string') {
    return new Uint8Array(Math.max(0, expectedByteLength));
  }
  let raw;
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    raw = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } else {
    const binary = atob(base64);
    raw = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      raw[i] = binary.charCodeAt(i);
    }
  }
  if (expectedByteLength > 0 && raw.length !== expectedByteLength) {
    const resized = new Uint8Array(expectedByteLength);
    resized.set(raw.subarray(0, expectedByteLength));
    return resized;
  }
  return new Uint8Array(raw);
}
