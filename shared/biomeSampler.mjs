/**
 * Shared Biome Sampler & Pre-Baked 512x512 Index+Weight Lookup Texture Baker.
 * Used identically by Client (terrain shader, atmosphere/BGM lerp, border props) and Server.
 *
 * Features:
 * - Zero-allocation 2D Simplex Noise
 * - Exact Signed Distance Functions (SDF) for CIRCLE, ROUNDED_RECT, and POLYGON maps
 * - Priority tie-breaking via `sort_order`
 * - Fast CPU pre-bake (< 50ms for >= 5 adjacent polygon maps at 512x512)
 */

import { normalizePolygon2D, computePolygonBounds2D } from './assetSpawner.mjs';

// =============================================================================
// 2D SIMPLEX NOISE (Zero per-call heap allocations)
// =============================================================================
const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

const GRAD2_X = new Float64Array([1, -1, 1, -1, 1, -1, 0, 0, 1, -1, 1, -1]);
const GRAD2_Y = new Float64Array([1, 1, -1, -1, 0, 0, 1, -1, 1, -1, -1, 1]);

// Deterministic permutation table (seeded fixed table for 100% client/server parity)
const PERM = new Uint8Array(512);
const PERM_MOD12 = new Uint8Array(512);
(function initSimplexTables() {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let seed = 0x9e3779b9;
  for (let i = 255; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) {
    PERM[i] = p[i & 255];
    PERM_MOD12[i] = PERM[i] % 12;
  }
})();

/**
 * Deterministic 2D Simplex Noise in [-1, 1].
 */
export function simplex2D(xin, yin) {
  let n0 = 0;
  let n1 = 0;
  let n2 = 0;

  const s = (xin + yin) * F2;
  const i = Math.floor(xin + s);
  const j = Math.floor(yin + s);
  const t = (i + j) * G2;
  const X0 = i - t;
  const Y0 = j - t;
  const x0 = xin - X0;
  const y0 = yin - Y0;

  let i1 = 0;
  let j1 = 0;
  if (x0 > y0) {
    i1 = 1;
    j1 = 0;
  } else {
    i1 = 0;
    j1 = 1;
  }

  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1.0 + 2.0 * G2;
  const y2 = y0 - 1.0 + 2.0 * G2;

  const ii = i & 255;
  const jj = j & 255;

  let t0 = 0.5 - x0 * x0 - y0 * y0;
  if (t0 >= 0) {
    const gi0 = PERM_MOD12[ii + PERM[jj]];
    t0 *= t0;
    n0 = t0 * t0 * (GRAD2_X[gi0] * x0 + GRAD2_Y[gi0] * y0);
  }

  let t1 = 0.5 - x1 * x1 - y1 * y1;
  if (t1 >= 0) {
    const gi1 = PERM_MOD12[ii + i1 + PERM[jj + j1]];
    t1 *= t1;
    n1 = t1 * t1 * (GRAD2_X[gi1] * x1 + GRAD2_Y[gi1] * y1);
  }

  let t2 = 0.5 - x2 * x2 - y2 * y2;
  if (t2 >= 0) {
    const gi2 = PERM_MOD12[ii + 1 + PERM[jj + 1]];
    t2 *= t2;
    n2 = t2 * t2 * (GRAD2_X[gi2] * x2 + GRAD2_Y[gi2] * y2);
  }

  return 70.0 * (n0 + n1 + n2);
}

// =============================================================================
// COLOR PARSING & INTERPOLATION HELPERS
// =============================================================================
export function hexToRgbNorm(hex, fallback = [0.42, 0.6, 0.31]) {
  if (typeof hex !== 'string') return [fallback[0], fallback[1], fallback[2]];
  let h = hex.trim();
  if (h.startsWith('#')) h = h.slice(1);
  if (h.length === 3) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  }
  if (h.length !== 6) return [fallback[0], fallback[1], fallback[2]];
  const num = parseInt(h, 16);
  if (!Number.isFinite(num)) return [fallback[0], fallback[1], fallback[2]];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep01(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

// =============================================================================
// MAP PREPARATION & SIGNED DISTANCE FUNCTIONS (CIRCLE, ROUNDED_RECT, POLYGON)
// =============================================================================

const DEFAULT_THEME = Object.freeze({
  groundColor: '#6a994e',
  accentColor: '#a7c957',
  fogColor: '#cce8d4',
  skyTop: '#5fa8d3',
  skyHorizon: '#eaf4f4',
  ambientIntensity: 0.75,
  sunColor: '#fff1cc',
  bgmMood: 'MEADOW',
  bgmGain: 1.0,
});

/**
 * Prepares manifest maps into flat, cache-friendly geometry structures sorted by `sortOrder` ascending.
 * Higher `sortOrder` takes priority on overlapping borders.
 */
export function prepareBiomeMaps(rawMaps = []) {
  if (!Array.isArray(rawMaps) || rawMaps.length === 0) return [];

  const sorted = rawMaps
    .filter((m) => m && m.id)
    .slice()
    .sort((a, b) => {
      const sa = Number(a.sortOrder ?? a.sort_order ?? 0);
      const sb = Number(b.sortOrder ?? b.sort_order ?? 0);
      if (sa !== sb) return sa - sb;
      return String(a.id).localeCompare(String(b.id));
    });

  return sorted.map((m, index) => {
    const shape = String(m.shape || 'ROUNDED_RECT').toUpperCase();
    const originX = Number(m.originX ?? m.origin_x ?? 0);
    const originZ = Number(m.originZ ?? m.origin_z ?? 0);
    const width = Math.max(8, Number(m.width ?? 256));
    const height = Math.max(8, Number(m.height ?? 256));
    const halfW = width * 0.5;
    const halfH = height * 0.5;
    const blendWidth = Math.max(2, Number(m.blendWidth ?? m.blend_width ?? 32));
    const blendNoiseScale = Math.max(0.001, Number(m.blendNoiseScale ?? m.blend_noise_scale ?? 0.035));
    const sortOrder = Number(m.sortOrder ?? m.sort_order ?? index);

    const rawPoly = normalizePolygon2D(m.polygon ?? m.polygonPoints ?? m.polygon_points);
    const usePolygon = shape === 'POLYGON' && rawPoly.length >= 3;

    let minX = originX - halfW;
    let maxX = originX + halfW;
    let minZ = originZ - halfH;
    let maxZ = originZ + halfH;

    let polyX = null;
    let polyZ = null;
    let edgeEx = null;
    let edgeEz = null;
    let edgeInvLenSq = null;
    let polyCount = 0;

    if (usePolygon) {
      const b = computePolygonBounds2D(rawPoly);
      minX = b.minX;
      maxX = b.maxX;
      minZ = b.minZ;
      maxZ = b.maxZ;
      polyCount = rawPoly.length;
      polyX = new Float64Array(polyCount);
      polyZ = new Float64Array(polyCount);
      edgeEx = new Float64Array(polyCount);
      edgeEz = new Float64Array(polyCount);
      edgeInvLenSq = new Float64Array(polyCount);
      for (let i = 0; i < polyCount; i++) {
        polyX[i] = rawPoly[i][0];
        polyZ[i] = rawPoly[i][1];
      }
      for (let i = 0; i < polyCount; i++) {
        const next = (i + 1) % polyCount;
        const ex = polyX[next] - polyX[i];
        const ez = polyZ[next] - polyZ[i];
        edgeEx[i] = ex;
        edgeEz[i] = ez;
        const lenSq = ex * ex + ez * ez;
        edgeInvLenSq[i] = lenSq > 1e-12 ? 1.0 / lenSq : 0;
      }
    }

    const radius = shape === 'CIRCLE' ? Math.min(halfW, halfH) : Math.min(halfW, halfH) * 0.14;
    const rawTheme = (m.themeConfig ?? m.theme_config ?? {}) || {};
    const theme = {
      groundColor: typeof rawTheme.groundColor === 'string' ? rawTheme.groundColor : DEFAULT_THEME.groundColor,
      accentColor: typeof rawTheme.accentColor === 'string' ? rawTheme.accentColor : DEFAULT_THEME.accentColor,
      fogColor: typeof rawTheme.fogColor === 'string' ? rawTheme.fogColor : DEFAULT_THEME.fogColor,
      skyTop: typeof rawTheme.skyTop === 'string' ? rawTheme.skyTop : DEFAULT_THEME.skyTop,
      skyHorizon: typeof rawTheme.skyHorizon === 'string' ? rawTheme.skyHorizon : DEFAULT_THEME.skyHorizon,
      sunColor: typeof rawTheme.sunColor === 'string' ? rawTheme.sunColor : DEFAULT_THEME.sunColor,
      ambientIntensity: Number.isFinite(Number(rawTheme.ambientIntensity))
        ? Number(rawTheme.ambientIntensity)
        : DEFAULT_THEME.ambientIntensity,
      bgmMood: typeof rawTheme.bgmMood === 'string' ? rawTheme.bgmMood.toUpperCase() : DEFAULT_THEME.bgmMood,
      bgmGain: Number.isFinite(Number(rawTheme.bgmGain)) ? Number(rawTheme.bgmGain) : DEFAULT_THEME.bgmGain,
      groundRgb: hexToRgbNorm(rawTheme.groundColor, [0.416, 0.6, 0.306]),
      accentRgb: hexToRgbNorm(rawTheme.accentColor, [0.655, 0.788, 0.341]),
      fogRgb: hexToRgbNorm(rawTheme.fogColor, [0.8, 0.91, 0.83]),
      skyTopRgb: hexToRgbNorm(rawTheme.skyTop, [0.373, 0.659, 0.827]),
      skyHorizonRgb: hexToRgbNorm(rawTheme.skyHorizon, [0.918, 0.957, 0.957]),
      sunRgb: hexToRgbNorm(rawTheme.sunColor, [1.0, 0.945, 0.8]),
    };

    const margin = blendWidth * 1.4;
    return {
      index,
      id: String(m.id),
      slug: String(m.slug || m.id),
      mapType: String(m.mapType ?? m.map_type ?? 'open_world'),
      shape: usePolygon ? 'POLYGON' : shape,
      originX,
      originZ,
      width,
      height,
      halfW,
      halfH,
      radius,
      blendWidth,
      halfBlend: blendWidth * 0.5,
      blendNoiseScale,
      sortOrder,
      noiseOffsetX: (index * 37.3 + 11.7) * 0.13,
      noiseOffsetZ: (index * 53.1 + 29.3) * 0.17,
      minX,
      maxX,
      minZ,
      maxZ,
      expMinX: minX - margin,
      expMaxX: maxX + margin,
      expMinZ: minZ - margin,
      expMaxZ: maxZ + margin,
      polyCount,
      polyX,
      polyZ,
      edgeEx,
      edgeEz,
      edgeInvLenSq,
      theme,
    };
  });
}

/**
 * Signed Distance Function (negative inside, 0 on border, positive outside).
 */
export function evaluateMapSdf(x, z, map) {
  if (map.shape === 'CIRCLE') {
    const dx = x - map.originX;
    const dz = z - map.originZ;
    return Math.sqrt(dx * dx + dz * dz) - map.radius;
  }

  if (map.shape === 'POLYGON' && map.polyCount >= 3) {
    const n = map.polyCount;
    const px = map.polyX;
    const pz = map.polyZ;
    const exArr = map.edgeEx;
    const ezArr = map.edgeEz;
    const invArr = map.edgeInvLenSq;

    let minDistSq = Infinity;
    let inside = false;

    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = px[i];
      const zi = pz[i];
      const xj = px[j];
      const zj = pz[j];

      // Point-in-polygon ray test
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) {
        inside = !inside;
      }

      // Distance squared to edge i -> (i+1)%n
      const vx = x - xi;
      const vz = z - zi;
      const ex = exArr[i];
      const ez = ezArr[i];
      let t = (vx * ex + vz * ez) * invArr[i];
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const dx = vx - ex * t;
      const dz = vz - ez * t;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq) minDistSq = dSq;
    }

    const dist = Math.sqrt(minDistSq);
    return inside ? -dist : dist;
  }

  // Default: ROUNDED_RECT
  const r = map.radius;
  const qx = Math.abs(x - map.originX) - (map.halfW - r);
  const qz = Math.abs(z - map.originZ) - (map.halfH - r);
  const outX = qx > 0 ? qx : 0;
  const outZ = qz > 0 ? qz : 0;
  const outsideDist = Math.sqrt(outX * outX + outZ * outZ);
  const insideDist = Math.min(Math.max(qx, qz), 0);
  return outsideDist + insideDist - r;
}

/**
 * Computes world bounds covering all prepared maps (with optional padding).
 */
export function computeBiomeWorldBounds(preparedMaps, padding = 32) {
  if (!preparedMaps || preparedMaps.length === 0) {
    return { minX: -192, maxX: 192, minZ: -192, maxZ: 192, spanX: 384, spanZ: 384 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < preparedMaps.length; i++) {
    const m = preparedMaps[i];
    if (m.minX < minX) minX = m.minX;
    if (m.maxX > maxX) maxX = m.maxX;
    if (m.minZ < minZ) minZ = m.minZ;
    if (m.maxZ > maxZ) maxZ = m.maxZ;
  }
  minX -= padding;
  maxX += padding;
  minZ -= padding;
  maxZ += padding;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    spanX: Math.max(1, maxX - minX),
    spanZ: Math.max(1, maxZ - minZ),
  };
}

// Module-level scratch buffers for zero-allocation sampleBiomeAt
const _scratchWeights = new Float64Array(64);

/**
 * Samples normalized biome blend at world coordinate (x, z).
 * Uses SDF + 2D Simplex Noise within each map's `blend_width`, ordered by `sort_order` priority.
 */
export function sampleBiomeAt(x, z, preparedMaps, out = null) {
  const result = out || {
    primaryIndex: 0,
    secondaryIndex: 0,
    blendWeight: 0,
    accent: 0.5,
    primaryMapId: '',
    secondaryMapId: '',
    primaryWeight: 1,
    secondaryWeight: 0,
  };

  const count = preparedMaps ? preparedMaps.length : 0;
  if (count === 0) {
    result.primaryIndex = 0;
    result.secondaryIndex = 0;
    result.blendWeight = 0;
    result.accent = 0.5;
    result.primaryMapId = '';
    result.secondaryMapId = '';
    result.primaryWeight = 1;
    result.secondaryWeight = 0;
    return result;
  }

  if (count === 1) {
    const m0 = preparedMaps[0];
    const nAccent = simplex2D(x * 0.032, z * 0.032) * 0.5 + 0.5;
    result.primaryIndex = 0;
    result.secondaryIndex = 0;
    result.blendWeight = 0;
    result.accent = clamp01(nAccent);
    result.primaryMapId = m0.id;
    result.secondaryMapId = m0.id;
    result.primaryWeight = 1;
    result.secondaryWeight = 0;
    return result;
  }

  const limit = count < 64 ? count : 64;
  let remaining = 1.0;
  let totalWeight = 0.0;
  let nearestIdx = 0;
  let nearestSdf = Infinity;

  // Walk from highest sort_order (end of sorted array) down to lowest
  for (let i = limit - 1; i >= 0; i--) {
    const m = preparedMaps[i];
    _scratchWeights[i] = 0;

    // Fast AABB check for outside-blend rejection
    if (x < m.expMinX || x > m.expMaxX || z < m.expMinZ || z > m.expMaxZ) {
      // Only compute cheap AABB distance for fallback nearest tracking
      const dx = x < m.minX ? m.minX - x : x > m.maxX ? x - m.maxX : 0;
      const dz = z < m.minZ ? m.minZ - z : z > m.maxZ ? z - m.maxZ : 0;
      const boxD = Math.sqrt(dx * dx + dz * dz);
      if (boxD < nearestSdf) {
        nearestSdf = boxD;
        nearestIdx = i;
      }
      continue;
    }

    const rawSdf = evaluateMapSdf(x, z, m);
    if (rawSdf < nearestSdf) {
      nearestSdf = rawSdf;
      nearestIdx = i;
    }

    if (remaining <= 1e-4) continue;

    const hb = m.halfBlend;
    let cov = 0;
    if (rawSdf <= -hb * 1.4) {
      cov = 1.0;
    } else if (rawSdf >= hb * 1.4) {
      cov = 0.0;
    } else {
      const n = simplex2D(
        x * m.blendNoiseScale + m.noiseOffsetX,
        z * m.blendNoiseScale + m.noiseOffsetZ
      );
      const perturbed = rawSdf + n * hb * 0.42;
      cov = smoothstep01((hb - perturbed) / m.blendWidth);
    }

    if (cov > 1e-4) {
      const eff = cov * remaining;
      _scratchWeights[i] = eff;
      totalWeight += eff;
      remaining *= 1.0 - cov;
    }
  }

  let topIdx = nearestIdx;
  let topW = 0;
  let secIdx = nearestIdx;
  let secW = 0;

  if (totalWeight > 1e-5) {
    const invTotal = 1.0 / totalWeight;
    for (let i = 0; i < limit; i++) {
      const w = _scratchWeights[i] * invTotal;
      if (w > topW) {
        secW = topW;
        secIdx = topIdx;
        topW = w;
        topIdx = i;
      } else if (w > secW) {
        secW = w;
        secIdx = i;
      }
    }
  } else {
    topIdx = nearestIdx;
    topW = 1.0;
    secIdx = nearestIdx;
    secW = 0.0;
  }

  const pairSum = topW + secW;
  const blendWeight = pairSum > 1e-5 && secIdx !== topIdx ? clamp01(secW / pairSum) : 0;
  const accentNoise = simplex2D(x * 0.035 + 4.1, z * 0.035 - 7.3) * 0.5 + 0.5;

  result.primaryIndex = topIdx;
  result.secondaryIndex = secIdx;
  result.blendWeight = blendWeight;
  result.accent = clamp01(accentNoise);
  result.primaryMapId = preparedMaps[topIdx].id;
  result.secondaryMapId = preparedMaps[secIdx].id;
  result.primaryWeight = pairSum > 1e-5 ? topW / pairSum : 1;
  result.secondaryWeight = pairSum > 1e-5 && secIdx !== topIdx ? secW / pairSum : 0;
  return result;
}

/**
 * Pre-bakes a regional `size x size` (default `512x512`) RGBA `Index + Weight` Biome Lookup Texture:
 * - R = mapA_idx (0..255)
 * - G = mapB_idx (0..255)
 * - B = blendWeight (0..255, mix factor from mapA -> mapB)
 * - A = accent (0..255, organic surface detail variation)
 *
 * Highly optimized with scanline AABB pruning + band-only Simplex Noise so >= 5 adjacent
 * polygon maps bake in < 50ms on CPU.
 */
export function bakeBiomeLookupTexture(rawOrPreparedMaps, bounds = null, size = 512) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prepared =
    Array.isArray(rawOrPreparedMaps) &&
    rawOrPreparedMaps.length > 0 &&
    typeof rawOrPreparedMaps[0].halfBlend === 'number'
      ? rawOrPreparedMaps
      : prepareBiomeMaps(rawOrPreparedMaps || []);

  const worldBounds = bounds || computeBiomeWorldBounds(prepared, 32);
  const data = new Uint8Array(size * size * 4);
  const count = prepared.length;

  if (count === 0) {
    for (let i = 0; i < size * size; i++) {
      const off = i * 4;
      data[off] = 0;
      data[off + 1] = 0;
      data[off + 2] = 0;
      data[off + 3] = 128;
    }
    const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return { data, width: size, height: size, bounds: worldBounds, mapCount: 0, elapsedMs };
  }

  const minX = worldBounds.minX;
  const minZ = worldBounds.minZ;
  const stepX = worldBounds.spanX / size;
  const stepZ = worldBounds.spanZ / size;
  const limit = count < 64 ? count : 64;

  // Pre-compute integer pixel row ranges for each map to skip irrelevant maps per scanline
  const activeIndices = new Int32Array(limit);
  const weights = new Float64Array(limit);

  for (let py = 0; py < size; py++) {
    const wz = minZ + (py + 0.5) * stepZ;

    // Collect maps whose expanded Z-band overlaps this scanline (stored highest sort_order first)
    let activeCount = 0;
    for (let i = limit - 1; i >= 0; i--) {
      const m = prepared[i];
      if (wz >= m.expMinZ && wz <= m.expMaxZ) {
        activeIndices[activeCount++] = i;
      }
    }

    const rowOffset = py * size * 4;

    for (let px = 0; px < size; px++) {
      const wx = minX + (px + 0.5) * stepX;

      let remaining = 1.0;
      let totalWeight = 0.0;
      let topIdx = 0;
      let topW = 0.0;
      let secIdx = 0;
      let secW = 0.0;

      if (activeCount > 0) {
        for (let a = 0; a < activeCount; a++) {
          const idx = activeIndices[a];
          const m = prepared[idx];
          if (wx < m.expMinX || wx > m.expMaxX) {
            weights[a] = 0;
            continue;
          }

          const rawSdf = evaluateMapSdf(wx, wz, m);
          const hb = m.halfBlend;
          let cov = 0.0;

          if (rawSdf <= -hb * 1.4) {
            cov = 1.0;
          } else if (rawSdf >= hb * 1.4) {
            cov = 0.0;
          } else {
            const n = simplex2D(
              wx * m.blendNoiseScale + m.noiseOffsetX,
              wz * m.blendNoiseScale + m.noiseOffsetZ
            );
            const perturbed = rawSdf + n * hb * 0.42;
            const t = (hb - perturbed) / m.blendWidth;
            if (t <= 0) cov = 0;
            else if (t >= 1) cov = 1;
            else cov = t * t * (3 - 2 * t);
          }

          if (cov > 1e-4) {
            const eff = cov * remaining;
            weights[a] = eff;
            totalWeight += eff;
            remaining *= 1.0 - cov;
            if (eff > topW) {
              secW = topW;
              secIdx = topIdx;
              topW = eff;
              topIdx = idx;
            } else if (eff > secW) {
              secW = eff;
              secIdx = idx;
            }
            if (remaining <= 1e-4) break;
          } else {
            weights[a] = 0;
          }
        }
      }

      if (totalWeight <= 1e-5) {
        // Fallback outside all maps: cheapest AABB nearest map
        let bestIdx = 0;
        let bestDistSq = Infinity;
        for (let i = 0; i < limit; i++) {
          const m = prepared[i];
          const dx = wx < m.minX ? m.minX - wx : wx > m.maxX ? wx - m.maxX : 0;
          const dz = wz < m.minZ ? m.minZ - wz : wz > m.maxZ ? wz - m.maxZ : 0;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = i;
          }
        }
        topIdx = bestIdx;
        secIdx = bestIdx;
        topW = 1;
        secW = 0;
      }

      const pairSum = topW + secW;
      const blendByte =
        pairSum > 1e-5 && secIdx !== topIdx
          ? Math.max(0, Math.min(255, Math.round((secW / pairSum) * 255)))
          : 0;

      // Fast deterministic organic accent pattern (sin-hash + low-cost trig keeps 512x512 bake ultra-fast)
      const acc =
        0.5 +
        0.28 * Math.sin(wx * 0.045 + Math.cos(wz * 0.038) * 1.4) +
        0.22 * Math.cos(wz * 0.052 - Math.sin(wx * 0.041) * 1.2);
      const accentByte = acc <= 0 ? 0 : acc >= 1 ? 255 : (acc * 255) | 0;

      const off = rowOffset + px * 4;
      data[off] = topIdx & 255;
      data[off + 1] = secIdx & 255;
      data[off + 2] = blendByte;
      data[off + 3] = accentByte;
    }
  }

  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return {
    data,
    width: size,
    height: size,
    bounds: worldBounds,
    mapCount: prepared.length,
    elapsedMs,
  };
}

/**
 * Smoothly interpolates atmosphere, lighting, and BGM crossfade weights from a `sampleBiomeAt` result.
 * Zero allocations when `out` is provided.
 */
export function interpolateBiomeAtmosphere(sample, preparedMaps, out = null) {
  const res = out || {
    fogRgb: [0.8, 0.91, 0.83],
    skyTopRgb: [0.373, 0.659, 0.827],
    skyHorizonRgb: [0.918, 0.957, 0.957],
    groundRgb: [0.416, 0.6, 0.306],
    accentRgb: [0.655, 0.788, 0.341],
    sunRgb: [1.0, 0.945, 0.8],
    ambientIntensity: 0.75,
    bgmMoodA: 'MEADOW',
    bgmMoodB: 'MEADOW',
    bgmWeightB: 0,
    bgmGain: 1.0,
  };

  if (!preparedMaps || preparedMaps.length === 0 || !sample) {
    return res;
  }

  const mapA = preparedMaps[sample.primaryIndex] || preparedMaps[0];
  const mapB = preparedMaps[sample.secondaryIndex] || mapA;
  const w = clamp01(sample.blendWeight || 0);
  const invW = 1.0 - w;

  const tA = mapA.theme;
  const tB = mapB.theme;

  res.fogRgb[0] = tA.fogRgb[0] * invW + tB.fogRgb[0] * w;
  res.fogRgb[1] = tA.fogRgb[1] * invW + tB.fogRgb[1] * w;
  res.fogRgb[2] = tA.fogRgb[2] * invW + tB.fogRgb[2] * w;

  res.skyTopRgb[0] = tA.skyTopRgb[0] * invW + tB.skyTopRgb[0] * w;
  res.skyTopRgb[1] = tA.skyTopRgb[1] * invW + tB.skyTopRgb[1] * w;
  res.skyTopRgb[2] = tA.skyTopRgb[2] * invW + tB.skyTopRgb[2] * w;

  res.skyHorizonRgb[0] = tA.skyHorizonRgb[0] * invW + tB.skyHorizonRgb[0] * w;
  res.skyHorizonRgb[1] = tA.skyHorizonRgb[1] * invW + tB.skyHorizonRgb[1] * w;
  res.skyHorizonRgb[2] = tA.skyHorizonRgb[2] * invW + tB.skyHorizonRgb[2] * w;

  res.groundRgb[0] = tA.groundRgb[0] * invW + tB.groundRgb[0] * w;
  res.groundRgb[1] = tA.groundRgb[1] * invW + tB.groundRgb[1] * w;
  res.groundRgb[2] = tA.groundRgb[2] * invW + tB.groundRgb[2] * w;

  res.accentRgb[0] = tA.accentRgb[0] * invW + tB.accentRgb[0] * w;
  res.accentRgb[1] = tA.accentRgb[1] * invW + tB.accentRgb[1] * w;
  res.accentRgb[2] = tA.accentRgb[2] * invW + tB.accentRgb[2] * w;

  res.sunRgb[0] = tA.sunRgb[0] * invW + tB.sunRgb[0] * w;
  res.sunRgb[1] = tA.sunRgb[1] * invW + tB.sunRgb[1] * w;
  res.sunRgb[2] = tA.sunRgb[2] * invW + tB.sunRgb[2] * w;

  res.ambientIntensity = tA.ambientIntensity * invW + tB.ambientIntensity * w;
  res.bgmMoodA = tA.bgmMood;
  res.bgmMoodB = tB.bgmMood;
  res.bgmWeightB = w;
  res.bgmGain = tA.bgmGain * invW + tB.bgmGain * w;
  return res;
}
