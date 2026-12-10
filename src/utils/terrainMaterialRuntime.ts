/**
 * Terrain Material Runtime (client).
 *
 *  - Resolves GROUND / TRAIL detail layers (Blender `.glb` texture or procedural default) into a single
 *    `DataArrayTexture` (one layer per material) sampled by the biome ground shader.
 *  - Loads BRIDGE / GROUND_COVER / WATER `.glb` models lazily with a bounded cache.
 *
 * Everything is synchronous-first: built-in procedural data is available immediately, `.glb` data swaps in
 * when loaded and bumps `getTerrainRuntimeVersion()` so consumers re-bake. Missing / broken glb never crashes.
 */
import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { TerrainMaterial, TerrainStyle } from '../../shared/terrainMaterials.mjs';

export const TERRAIN_DETAIL_SIZE = 256;
export const MAX_GROUND_LAYERS = 16;

type Listener = () => void;
const listeners = new Set<Listener>();
let runtimeVersion = 1;

export function getTerrainRuntimeVersion(): number {
  return runtimeVersion;
}

export function subscribeTerrainRuntime(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function bump() {
  runtimeVersion += 1;
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // keep other subscribers safe
    }
  });
}

// ---------------------------------------------------------------------------
// GLB loading (bounded LRU, dispose on evict)
// ---------------------------------------------------------------------------
const MAX_CACHED_GLBS = 12;
const glbCache = new Map<string, GLTF>();
const glbPending = new Map<string, Promise<GLTF | null>>();
const glbFailed = new Set<string>();
let sharedLoader: GLTFLoader | null = null;

function disposeGltf(g: GLTF) {
  g.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        m.dispose();
      }
    }
  });
}

export function getCachedTerrainGlb(sha: string): GLTF | null {
  const g = glbCache.get(sha);
  if (!g) return null;
  glbCache.delete(sha);
  glbCache.set(sha, g);
  return g;
}

export function requestTerrainGlb(sha: string): Promise<GLTF | null> {
  const cached = getCachedTerrainGlb(sha);
  if (cached) return Promise.resolve(cached);
  if (glbFailed.has(sha)) return Promise.resolve(null);
  const pending = glbPending.get(sha);
  if (pending) return pending;
  if (!sharedLoader) sharedLoader = new GLTFLoader();
  const p = sharedLoader
    .loadAsync(`/api/blobs/${sha}`)
    .then((gltf) => {
      glbCache.set(sha, gltf);
      while (glbCache.size > MAX_CACHED_GLBS) {
        const oldest = glbCache.keys().next().value;
        if (!oldest) break;
        const old = glbCache.get(oldest);
        glbCache.delete(oldest);
        if (old) disposeGltf(old);
      }
      return gltf;
    })
    .catch(() => {
      glbFailed.add(sha);
      return null;
    })
    .finally(() => {
      glbPending.delete(sha);
    });
  glbPending.set(sha, p);
  return p;
}

// ---------------------------------------------------------------------------
// Procedural tileable detail (ratio texture: 128 = neutral, shader multiplies by tex*2)
// ---------------------------------------------------------------------------
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const w = (n: number) => ((n % period) + period) % period;
  const a = hash2(w(x0), w(y0), seed);
  const b = hash2(w(x0 + 1), w(y0), seed);
  const c = hash2(w(x0), w(y0 + 1), seed);
  const d = hash2(w(x0 + 1), w(y0 + 1), seed);
  return a * (1 - sx) * (1 - sy) + b * sx * (1 - sy) + c * (1 - sx) * sy + d * sx * sy;
}

function tileWorley(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let best = 9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox;
      const cy = yi + oy;
      const wx = ((cx % cells) + cells) % cells;
      const wy = ((cy % cells) + cells) % cells;
      const px = cx + hash2(wx, wy, seed) ;
      const py = cy + hash2(wy, wx, seed + 7);
      const d = Math.hypot(x - px, y - py);
      if (d < best) best = d;
    }
  }
  return Math.min(1, best);
}

interface StyleParams {
  amp: number;
  freq: number;
  fine: number;
  streak: number;
  speck: number;
  cell: number;
}

const STYLE_PARAMS: Record<TerrainStyle, StyleParams> = {
  GRASS: { amp: 0.2, freq: 6, fine: 0.35, streak: 0.12, speck: 0.0, cell: 0 },
  SNOW: { amp: 0.06, freq: 4, fine: 0.15, streak: 0, speck: 0.1, cell: 0 },
  SAND: { amp: 0.1, freq: 5, fine: 0.2, streak: 0.18, speck: 0.04, cell: 0 },
  MUD: { amp: 0.26, freq: 4, fine: 0.2, streak: 0, speck: 0.06, cell: 0 },
  LEAF: { amp: 0.28, freq: 8, fine: 0.5, streak: 0, speck: 0.16, cell: 0 },
  MOSS: { amp: 0.24, freq: 6, fine: 0.45, streak: 0, speck: 0.05, cell: 0 },
  DIRT: { amp: 0.2, freq: 5, fine: 0.4, streak: 0, speck: 0.14, cell: 0 },
  COBBLE: { amp: 0.14, freq: 4, fine: 0.2, streak: 0, speck: 0, cell: 6 },
  TIMBER: { amp: 0.15, freq: 4, fine: 0.2, streak: 0.3, speck: 0, cell: 0 },
  STONE: { amp: 0.18, freq: 4, fine: 0.3, streak: 0, speck: 0, cell: 5 },
  ROPE: { amp: 0.16, freq: 6, fine: 0.25, streak: 0.28, speck: 0.05, cell: 0 },
  WATER: { amp: 0.05, freq: 4, fine: 0.1, streak: 0, speck: 0, cell: 0 },
};

function buildProceduralDetail(style: TerrainStyle, seed: number): Uint8ClampedArray {
  const size = TERRAIN_DETAIL_SIZE;
  const p = STYLE_PARAMS[style] || STYLE_PARAMS.GRASS;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let n =
        tileNoise(u, v, p.freq, seed) * 0.55 +
        tileNoise(u, v, p.freq * 2, seed + 1) * 0.3 +
        tileNoise(u, v, p.freq * 4, seed + 2) * 0.15 * (1 + p.fine);
      n = n / (1 + 0.15 * p.fine) - 0.5;
      let ratio = 1 + n * 2 * p.amp;
      if (p.streak > 0) {
        ratio += (tileNoise(u * 0.25 + v * 0.0, v, 24, seed + 3) - 0.5) * p.streak;
      }
      if (p.speck > 0) {
        const s = tileNoise(u, v, 48, seed + 4);
        if (s > 0.78) ratio -= p.speck * ((s - 0.78) / 0.22) * 2;
      }
      if (p.cell > 0) {
        const w = tileWorley(u, v, p.cell, seed + 5);
        // Bright stone centres, dark mortar gaps
        ratio *= 0.7 + 0.45 * Math.min(1, (1 - w) * 1.3) ;
      }
      const o = (y * size + x) * 4;
      const val = Math.max(0, Math.min(255, Math.round(ratio * 128)));
      data[o] = val;
      data[o + 1] = val;
      data[o + 2] = val;
      data[o + 3] = 255;
    }
  }
  return data;
}

// ---------------------------------------------------------------------------
// Ground / trail detail entries
// ---------------------------------------------------------------------------
export interface GroundDetailEntry {
  /** TERRAIN_DETAIL_SIZE^2 RGBA, 128 = neutral */
  data: Uint8ClampedArray;
  /** Average albedo 0..255 when derived from a glb texture, otherwise null (use material.color) */
  avgRgb: [number, number, number] | null;
  fromGlb: boolean;
}

const detailCache = new Map<string, GroundDetailEntry>();
const detailLoading = new Set<string>();

function styleSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

function pickGlbMaterial(gltf: GLTF, kind: string): THREE.MeshStandardMaterial | null {
  const re =
    kind === 'TRAIL'
      ? /^lumina_trail/i
      : kind === 'WATER'
        ? /^lumina_water/i
        : kind === 'BANK'
          ? /^lumina_bank/i
          : /^lumina_ground/i;
  let named: THREE.MeshStandardMaterial | null = null;
  let first: THREE.MeshStandardMaterial | null = null;
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std) continue;
      if (!first) first = std;
      if (!named && re.test(std.name || '')) named = std;
    }
  });
  return named || first;
}

function extractGlbDetail(gltf: GLTF, kind: string): GroundDetailEntry | null {
  const std = pickGlbMaterial(gltf, kind);
  if (!std) return null;
  const size = TERRAIN_DETAIL_SIZE;
  const factor = std.color ? [std.color.r, std.color.g, std.color.b] : [1, 1, 1];
  const toSrgb = (c: number) => Math.round(Math.pow(Math.max(0, Math.min(1, c)), 1 / 2.2) * 255);
  const image = std.map?.image as CanvasImageSource | undefined;
  if (!image || typeof document === 'undefined') {
    return {
      data: new Uint8ClampedArray(size * size * 4).fill(128),
      avgRgb: [toSrgb(factor[0]), toSrgb(factor[1]), toSrgb(factor[2])],
      fromGlb: true,
    };
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, size, size);
  const src = ctx.getImageData(0, 0, size, size).data;
  let r = 0;
  let g = 0;
  let b = 0;
  const px = size * size;
  for (let i = 0; i < px; i++) {
    r += src[i * 4];
    g += src[i * 4 + 1];
    b += src[i * 4 + 2];
  }
  r = Math.max(8, r / px);
  g = Math.max(8, g / px);
  b = Math.max(8, b / px);
  const out = new Uint8ClampedArray(px * 4);
  for (let i = 0; i < px; i++) {
    out[i * 4] = Math.max(0, Math.min(255, (src[i * 4] / r) * 128));
    out[i * 4 + 1] = Math.max(0, Math.min(255, (src[i * 4 + 1] / g) * 128));
    out[i * 4 + 2] = Math.max(0, Math.min(255, (src[i * 4 + 2] / b) * 128));
    out[i * 4 + 3] = 255;
  }
  return {
    data: out,
    avgRgb: [
      Math.round(Math.min(255, r * factor[0])),
      Math.round(Math.min(255, g * factor[1])),
      Math.round(Math.min(255, b * factor[2])),
    ],
    fromGlb: true,
  };
}

/** Synchronous: procedural now, swaps to glb detail (and bumps the runtime version) once loaded. */
export function getGroundDetail(material: TerrainMaterial): GroundDetailEntry {
  const sha = material.blobSha256;
  const key = `${material.id}|${sha || 'proc'}|${material.style}`;
  const hit = detailCache.get(key);
  if (hit) return hit;

  const proc: GroundDetailEntry = {
    data: buildProceduralDetail(material.style, styleSeed(material.id)),
    avgRgb: null,
    fromGlb: false,
  };
  detailCache.set(key, proc);

  if (sha && !detailLoading.has(key)) {
    detailLoading.add(key);
    void requestTerrainGlb(sha).then((gltf) => {
      detailLoading.delete(key);
      if (!gltf) return;
      const entry = extractGlbDetail(gltf, material.kind);
      if (entry) {
        detailCache.set(key, entry);
        bump();
      }
    });
  }
  return proc;
}

export function getGroundAverageColorHex(material: TerrainMaterial): string {
  const d = getGroundDetail(material);
  if (!d.avgRgb) return material.color;
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return `#${h(d.avgRgb[0])}${h(d.avgRgb[1])}${h(d.avgRgb[2])}`;
}

export interface TerrainLayerSet {
  texture: THREE.DataArrayTexture;
  /** material id -> layer index */
  layerOf: Map<string, number>;
  tileSizes: number[];
  layerCount: number;
  dispose: () => void;
}

/** Builds a DataArrayTexture with one detail layer per (unique) material. Caller owns disposal. */
export function buildTerrainLayerSet(materials: TerrainMaterial[]): TerrainLayerSet {
  const unique: TerrainMaterial[] = [];
  const layerOf = new Map<string, number>();
  for (const m of materials) {
    if (layerOf.has(m.id)) continue;
    if (unique.length >= MAX_GROUND_LAYERS) break;
    layerOf.set(m.id, unique.length);
    unique.push(m);
  }
  if (unique.length === 0) {
    const fallback = { id: 'fallback', style: 'GRASS', tileSizeM: 4, blobSha256: null, kind: 'GROUND' } as TerrainMaterial;
    unique.push(fallback);
    layerOf.set(fallback.id, 0);
  }
  const size = TERRAIN_DETAIL_SIZE;
  const layerBytes = size * size * 4;
  const buf = new Uint8Array(layerBytes * unique.length);
  const tileSizes: number[] = [];
  unique.forEach((m, i) => {
    buf.set(getGroundDetail(m).data, i * layerBytes);
    tileSizes.push(Math.max(0.5, m.tileSizeM || 4));
  });
  const texture = new THREE.DataArrayTexture(buf, size, size, unique.length);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return {
    texture,
    layerOf,
    tileSizes,
    layerCount: unique.length,
    dispose: () => texture.dispose(),
  };
}

// ---------------------------------------------------------------------------
// Water overrides from glb extras.luminaWater + material colour
// ---------------------------------------------------------------------------
export interface WaterOverride {
  color: string;
  flowSpeed?: number;
  waveScale?: number;
  shimmerStrength?: number;
  foamWidth?: number;
  opacity?: number;
}

const waterOverrideCache = new Map<string, WaterOverride>();

export function resolveWaterOverride(material: TerrainMaterial | null): WaterOverride | null {
  if (!material || material.id === 'water_default') return null;
  const sha = material.blobSha256;
  const key = `${material.id}|${sha || 'proc'}`;
  const cached = waterOverrideCache.get(key);
  if (cached) return cached;
  const p = material.params || {};
  const base: WaterOverride = {
    color: material.color,
    flowSpeed: p.flowSpeed,
    waveScale: p.waveScale,
    shimmerStrength: p.shimmerStrength,
    foamWidth: p.foamWidth,
    opacity: p.opacity,
  };
  waterOverrideCache.set(key, base);
  if (sha) {
    void requestTerrainGlb(sha).then((gltf) => {
      if (!gltf) return;
      const std = pickGlbMaterial(gltf, 'WATER');
      const next: WaterOverride = { ...base };
      if (std?.color && !p.flowSpeed) {
        next.color = `#${std.color.getHexString(THREE.SRGBColorSpace)}`;
      }
      let extras: Record<string, number> | undefined;
      gltf.scene.traverse((o) => {
        const ex = (o.userData as { luminaWater?: Record<string, number> } | undefined)?.luminaWater;
        if (ex && !extras) extras = ex;
      });
      const ex = extras || (gltf.userData as { luminaWater?: Record<string, number> })?.luminaWater;
      if (ex) {
        const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
        next.flowSpeed = base.flowSpeed ?? n(ex.flowSpeed);
        next.waveScale = base.waveScale ?? n(ex.waveScale);
        next.shimmerStrength = base.shimmerStrength ?? n(ex.shimmerStrength);
        next.foamWidth = base.foamWidth ?? n(ex.foamWidth);
        next.opacity = base.opacity ?? n(ex.opacity);
      }
      waterOverrideCache.set(key, next);
      bump();
    });
  }
  return base;
}

// ---------------------------------------------------------------------------
// Riverbank / Shoreline repeating DataTexture (procedural or Blender .glb)
// ---------------------------------------------------------------------------
const bankTexCache = new Map<string, THREE.DataTexture>();
const MAX_BANK_TEX = 12;

export function getBankSurfaceTexture(material: TerrainMaterial): THREE.DataTexture {
  const detail = getGroundDetail(material);
  const tileSize = Math.max(0.5, material.tileSizeM || 4);
  const key = `${material.id}|${material.blobSha256 || 'proc'}|${material.style}|${material.color}|${tileSize}|${detail.fromGlb ? 'g' : 'p'}`;
  const hit = bankTexCache.get(key);
  if (hit) {
    bankTexCache.delete(key);
    bankTexCache.set(key, hit);
    return hit;
  }

  const size = TERRAIN_DETAIL_SIZE;
  const rgb: [number, number, number] = detail.avgRgb ?? (() => {
    const n = parseInt(material.color.replace('#', ''), 16);
    if (!Number.isFinite(n)) return [191, 169, 130];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  })();
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const r = (detail.data[i * 4] / 128) * rgb[0];
    const g = (detail.data[i * 4 + 1] / 128) * rgb[1];
    const b = (detail.data[i * 4 + 2] / 128) * rgb[2];
    out[i * 4] = Math.max(0, Math.min(255, Math.round(r)));
    out[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(g)));
    out[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(b)));
    out[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const rep = Math.max(1, Math.min(12, 12 / tileSize));
  tex.repeat.set(rep, rep);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  bankTexCache.set(key, tex);
  while (bankTexCache.size > MAX_BANK_TEX) {
    const oldest = bankTexCache.keys().next().value;
    if (!oldest) break;
    const old = bankTexCache.get(oldest);
    bankTexCache.delete(oldest);
    old?.dispose();
  }
  return tex;
}

// ---------------------------------------------------------------------------
// Realistic Procedural Bridge Deck Texture (TIMBER / STONE / ROPE)
// ---------------------------------------------------------------------------
const bridgeTexCache = new Map<string, THREE.DataTexture>();
const MAX_BRIDGE_TEX = 12;

export function getBridgeSurfaceTexture(
  material: TerrainMaterial | null,
  repeatX = 4,
  repeatY = 2
): THREE.DataTexture {
  const style: TerrainStyle = material?.style || 'TIMBER';
  const color = material?.color || '#8c5a32';
  const accent = material?.accentColor || '#5c381c';
  const rx = Math.max(1, Math.round(repeatX));
  const ry = Math.max(1, Math.round(repeatY));
  const key = `${material?.id || 'def'}|${style}|${color}|${accent}|${rx}x${ry}`;
  const hit = bridgeTexCache.get(key);
  if (hit) {
    bridgeTexCache.delete(key);
    bridgeTexCache.set(key, hit);
    return hit;
  }

  const size = 256;
  const parseHex = (h: string, fb: [number, number, number]): [number, number, number] => {
    const n = parseInt(h.replace('#', ''), 16);
    return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : fb;
  };
  const baseRgb = parseHex(color, [140, 90, 50]);
  const accRgb = parseHex(accent, [92, 56, 28]);
  const seed = styleSeed(key);
  const out = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let r = baseRgb[0];
      let g = baseRgb[1];
      let b = baseRgb[2];

      if (style === 'STONE' || style === 'COBBLE') {
        // Running-bond stone slabs with dark mortar seams & subtle per-block shading
        const rows = 6;
        const cols = 4;
        const rowIdx = Math.floor(v * rows);
        const uOff = (rowIdx % 2) * 0.5;
        const fx = (u * cols + uOff) % 1;
        const fy = (v * rows) % 1;
        const colIdx = Math.floor((u * cols + uOff) % cols);
        const blockHash = hash2(colIdx, rowIdx, seed);
        const grain = (tileNoise(u, v, 16, seed + 2) - 0.5) * 0.16;
        const edgeDist = Math.min(fx, 1 - fx, fy, 1 - fy);
        const mortar = edgeDist < 0.048 ? 1 : edgeDist < 0.08 ? (0.08 - edgeDist) / 0.032 : 0;
        const shade = 0.86 + blockHash * 0.28 + grain;
        const bevel = edgeDist < 0.11 ? 0.94 + edgeDist * 0.55 : 1.0;
        r = baseRgb[0] * shade * bevel;
        g = baseRgb[1] * shade * bevel;
        b = baseRgb[2] * shade * bevel;
        if (mortar > 0) {
          r = r * (1 - mortar) + accRgb[0] * 0.52 * mortar;
          g = g * (1 - mortar) + accRgb[1] * 0.52 * mortar;
          b = b * (1 - mortar) + accRgb[2] * 0.52 * mortar;
        }
      } else if (style === 'ROPE') {
        // Transverse bamboo/timber slats with gaps + twin longitudinal rope lashings
        const planks = 10;
        const pIdx = Math.floor(u * planks);
        const fu = (u * planks) % 1;
        const pHash = hash2(pIdx, 3, seed);
        const grain = (tileNoise(u * 2, v * 0.4, 20, seed + 5) - 0.5) * 0.18;
        const gap = fu < 0.08 || fu > 0.92 ? 1 : 0;
        const shade = 0.85 + pHash * 0.26 + grain;
        r = baseRgb[0] * shade;
        g = baseRgb[1] * shade;
        b = baseRgb[2] * shade;
        if (gap) {
          r = accRgb[0] * 0.42;
          g = accRgb[1] * 0.42;
          b = accRgb[2] * 0.42;
        }
        // Twin rope lashings running along edges (v near 0.14 & 0.86)
        const dRope = Math.min(Math.abs(v - 0.14), Math.abs(v - 0.86));
        if (dRope < 0.04) {
          const twist = 0.82 + 0.25 * Math.sin(u * Math.PI * 28 + v * 40);
          r = accRgb[0] * 1.12 * twist;
          g = accRgb[1] * 1.05 * twist;
          b = accRgb[2] * 0.88 * twist;
        }
      } else {
        // TIMBER: transverse wood planks, longitudinal wood grain, dark seams & nail heads
        const planks = 8;
        const pIdx = Math.floor(u * planks);
        const fu = (u * planks) % 1;
        const pHash = hash2(pIdx, 1, seed);
        const grain =
          (tileNoise(u * 3.5, v * 0.35, 18, seed + 1) - 0.5) * 0.22 +
          (tileNoise(u * 7.0, v * 0.7, 28, seed + 4) - 0.5) * 0.08;
        const seam = fu < 0.045 || fu > 0.955 ? 1 : fu < 0.08 || fu > 0.92 ? 0.35 : 0;
        const shade = 0.86 + pHash * 0.24 + grain;
        r = baseRgb[0] * shade;
        g = baseRgb[1] * shade;
        b = baseRgb[2] * shade;
        if (seam > 0) {
          r = r * (1 - seam) + accRgb[0] * 0.42 * seam;
          g = g * (1 - seam) + accRgb[1] * 0.42 * seam;
          b = b * (1 - seam) + accRgb[2] * 0.42 * seam;
        }
        // Subtle nail rivets near plank edges
        const dNailX = Math.abs(fu - 0.5);
        const dNailY = Math.min(Math.abs(v - 0.12), Math.abs(v - 0.88));
        if (Math.hypot(dNailX * 0.35, dNailY) < 0.018) {
          r *= 0.45;
          g *= 0.45;
          b *= 0.45;
        }
      }

      const o = (y * size + x) * 4;
      out[o] = Math.max(0, Math.min(255, Math.round(r)));
      out[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
      out[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
      out[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  bridgeTexCache.set(key, tex);
  while (bridgeTexCache.size > MAX_BRIDGE_TEX) {
    const oldest = bridgeTexCache.keys().next().value;
    if (!oldest) break;
    const old = bridgeTexCache.get(oldest);
    bridgeTexCache.delete(oldest);
    old?.dispose();
  }
  return tex;
}
