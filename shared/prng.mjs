/**
 * Deterministic PRNG (mulberry32) & seed hashing utilities shared between Client (Solo) and Server (Co-op/PvP).
 * Ensures identical procedural placement and scale_distribution rolls across all peers and server.
 */

const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

/**
 * Hashes one or more string/number seed components into an unsigned 32-bit integer (FNV-1a).
 * Example: hashSeed(worldSeed, zoneId, spawnId)
 */
export function hashSeed(...parts) {
  let h = FNV_OFFSET_BASIS >>> 0;
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i];
    const str = raw === null || raw === undefined ? '' : String(raw);
    for (let j = 0; j < str.length; j++) {
      h ^= str.charCodeAt(j);
      h = Math.imul(h, FNV_PRIME) >>> 0;
    }
    // Delimiter byte between parts so ("ab", "c") !== ("a", "bc")
    h ^= 0xff;
    h = Math.imul(h, FNV_PRIME) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic Mulberry32 PRNG returning a float in [0, 1).
 * @param {number} seed Unsigned 32-bit integer seed
 * @returns {() => number}
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Convenience helper: creates a Mulberry32 PRNG directly from (worldSeed, zoneId, spawnId, ...).
 */
export function createSeededRng(...seedParts) {
  return mulberry32(hashSeed(...seedParts));
}

/**
 * Deterministic float in [min, max).
 */
export function seededRange(rng, min, max) {
  return min + rng() * (max - min);
}

/**
 * Deterministic integer in [min, max] (inclusive).
 */
export function seededInt(rng, min, max) {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  return lo + Math.floor(rng() * (hi - lo + 1));
}

/**
 * Deterministically picks an entry from a weighted list (e.g., scale_distribution or loot weights).
 * Each entry must have a non-negative `weight` (or `probability`) field.
 */
export function seededPickWeighted(rng, entries) {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  let total = 0;
  for (let i = 0; i < entries.length; i++) {
    const w = Number(entries[i]?.probability ?? entries[i]?.weight ?? 0);
    if (Number.isFinite(w) && w > 0) total += w;
  }
  if (total <= 0) return entries[0];
  let roll = rng() * total;
  for (let i = 0; i < entries.length; i++) {
    const w = Number(entries[i]?.probability ?? entries[i]?.weight ?? 0);
    if (!Number.isFinite(w) || w <= 0) continue;
    roll -= w;
    if (roll <= 0) return entries[i];
  }
  return entries[entries.length - 1];
}
