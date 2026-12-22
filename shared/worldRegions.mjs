/**
 * Shared World Regions, Biomes, Waterways & Bridges Core (Client + Server).
 * 100% Data-Driven & Deterministic (mulberry32 + organic 2D noise SDF blending).
 */

import {
  buildDefaultAssetSpawnsFromWeights,
  sanitizeRegionAssetSpawns,
} from './mapAssetTypes.mjs';
import {
  sanitizeRegionBossSpawns,
  sanitizeRegionMobSpawns,
} from './creatureAssetTypes.mjs';
import { sanitizeRegionNpcSpawns } from './npcTypes.mjs';
import {
  buildDefaultRegionWeatherConfig,
  sanitizeRegionWeatherConfig,
} from './weatherTypes.mjs';
import {
  DEFAULT_REGION_TERRAIN,
  DEFAULT_TERRAIN_MATERIALS,
  DEFAULT_TERRAIN_SURFACES,
  FALLBACK_COVER_ID,
  FALLBACK_GROUND_ID,
  sanitizeBankMaterialRef,
  sanitizeRegionTerrainRefs,
  sanitizeTerrainMaterials,
  sanitizeTerrainSurfaces,
  sanitizeWaterMaterialRef,
} from './terrainMaterials.mjs';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x, z, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function clamp(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function clampInt(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(min, Math.min(max, n)));
}

function clampFloat(v, fallback, min, max, decimals = 3) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  const c = Math.max(min, Math.min(max, n));
  const f = Math.pow(10, decimals);
  return Math.round(c * f) / f;
}

function sanitizeHexColor(raw, fallback) {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return fallback;
}

function sanitizeLocalized(raw, fallbackVi, fallbackEn) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const vi = typeof src.vi === 'string' && src.vi.trim() ? src.vi.trim().slice(0, 80) : fallbackVi;
  const en = typeof src.en === 'string' && src.en.trim() ? src.en.trim().slice(0, 80) : fallbackEn;
  return { vi, en };
}

export const DEFAULT_PROP_WEIGHTS = {
  pineTree: 1.0,
  oakTree: 1.0,
  rock: 1.0,
  mushroom: 0.6,
  flowerBush: 1.0,
  ruinArch: 0.5,
  stealthBush: 1.0,
  mudPuddle: 0.4,
};

export const DEFAULT_REGION_NPC_SPAWNS = {
  the_greenwood: [
    {
      id: 'npc_spawn_greenwood_merchant',
      npcId: 'npc_merchant',
      enabled: true,
      placementMode: 'FIXED_PLACEMENTS',
      fixedPoints: [{ x: 11, z: 18, rotationYDeg: -35, scale: 1.0 }],
      count: 1,
      minSpacing: 16,
      movementMode: 'ROAM_RADIUS',
      roamRadius: 7,
      moveSpeed: 1.9,
      pauseMinSec: 3,
      pauseMaxSec: 7,
      activeTime: 'ALWAYS',
      avoidWater: true,
      preferNearWaypoint: true,
    },
    {
      id: 'npc_spawn_greenwood_blacksmith',
      npcId: 'npc_blacksmith',
      enabled: true,
      placementMode: 'FIXED_PLACEMENTS',
      fixedPoints: [{ x: -13, z: 15, rotationYDeg: 35, scale: 1.04 }],
      count: 1,
      minSpacing: 16,
      movementMode: 'STATIONARY',
      roamRadius: 0,
      moveSpeed: 1.6,
      pauseMinSec: 4,
      pauseMaxSec: 8,
      activeTime: 'ALWAYS',
      avoidWater: true,
      preferNearWaypoint: true,
    },
    {
      id: 'npc_spawn_greenwood_chronicler',
      npcId: 'npc_chronicler',
      enabled: true,
      placementMode: 'FIXED_PLACEMENTS',
      fixedPoints: [{ x: 4, z: 24, rotationYDeg: 180, scale: 1.0 }],
      count: 1,
      minSpacing: 16,
      movementMode: 'ROAM_RADIUS',
      roamRadius: 5,
      moveSpeed: 1.6,
      pauseMinSec: 3.5,
      pauseMaxSec: 7.5,
      activeTime: 'ALWAYS',
      avoidWater: true,
      preferNearWaypoint: true,
    },
  ],
  flower_meadow: [
    {
      id: 'npc_spawn_meadow_alchemist',
      npcId: 'npc_alchemist',
      enabled: true,
      placementMode: 'PROCEDURAL',
      fixedPoints: [],
      count: 1,
      minSpacing: 20,
      movementMode: 'ROAM_REGION',
      roamRadius: 24,
      moveSpeed: 2.0,
      pauseMinSec: 2.5,
      pauseMaxSec: 6,
      activeTime: 'ALWAYS',
      avoidWater: true,
      preferNearWaypoint: true,
    },
  ],
  autumn_wood: [
    {
      id: 'npc_spawn_world_scout',
      npcId: 'npc_scout',
      enabled: true,
      placementMode: 'PROCEDURAL',
      fixedPoints: [],
      count: 1,
      minSpacing: 24,
      movementMode: 'ROAM_WORLD',
      roamRadius: 40,
      moveSpeed: 2.5,
      pauseMinSec: 2.0,
      pauseMaxSec: 5.5,
      activeTime: 'ALWAYS',
      avoidWater: true,
      preferNearWaypoint: false,
    },
  ],
};

/**
 * 10-Region Expanded Open World inspired by the painted biome map:
 * NW Snowfell Hills, N Cherry Grove, NE Mushroom Hollow,
 * W Autumn Wood, Center The Greenwood, ENE Bamboo Hush, E Misty Fen,
 * SW Red Dunes, S Flower Meadow, SE The Quiet Shore.
 * Default map size: 1120x1120m (halfSize = 560m), Admin configurable 100..1000m (up to 2000x2000m).
 */
export const DEFAULT_WORLD_REGIONS_CONFIG = {
  worldBounds: {
    soloHalfSize: 560,
    coopBaseHalfSize: 560,
    coopHalfSizePerPlayer: 30,
    pvpBaseHalfSize: 64,
    defaultBlendWidth: 52,
    defaultBlendNoiseScale: 0.014,
  },
  regions: [
    {
      id: 'the_greenwood',
      name: { vi: 'Rừng Xanh Trung Tâm', en: 'The Greenwood' },
      subtitle: { vi: 'Đồng Cỏ Khởi Nguyên', en: 'Verdant Heartlands' },
      enabled: true,
      sortOrder: 1,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: -20,
      centerZ: 15,
      width: 440,
      height: 420,
      rotationDeg: 0,
      polygonPoints: [],
      blendWidth: 54,
      blendNoiseScale: 0.014,
      levelMin: 1,
      levelMax: 3,
      mobDensityMult: 0.95,
      mobHpMult: 1.05,
      mobAtkMult: 1.05,
      hasBossArena: false,
      bossName: 'Ancient Forest Guardian',
      waypoint: { x: 0, z: 27.5, color: '#10b981', unlockedByDefault: true },
      connectedRegionIds: [
        'cherry_grove',
        'autumn_wood',
        'bamboo_hush',
        'misty_fen',
        'flower_meadow',
        'the_quiet_shore',
      ],
      theme: {
        groundColor: '#4c7a44',
        groundAccentColor: '#3a6235',
        mapColor: '#4b7b44',
        foliageTint: '#72b85c',
        grassTint: '#5e964d',
        fogColor: '#cce8d4',
        skyColor: '#cce8d4',
        sunColor: '#fff1cc',
        ambientTint: '#fff7e6',
        fogDensityMult: 1.0,
      },
      propWeights: {
        pineTree: 0.95,
        oakTree: 1.15,
        rock: 0.7,
        mushroom: 0.5,
        flowerBush: 1.0,
        ruinArch: 0.4,
        stealthBush: 1.0,
        mudPuddle: 0.35,
      },
    },
    {
      id: 'snowfell_hills',
      name: { vi: 'Đồi Tuyết Rơi', en: 'Snowfell Hills' },
      subtitle: { vi: 'Đỉnh Băng Đầu Nguồn', en: 'Frostbound Headwaters' },
      enabled: true,
      sortOrder: 2,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: -355,
      centerZ: -360,
      width: 480,
      height: 430,
      rotationDeg: -8,
      polygonPoints: [],
      blendWidth: 56,
      blendNoiseScale: 0.015,
      levelMin: 6,
      levelMax: 9,
      mobDensityMult: 1.15,
      mobHpMult: 1.85,
      mobAtkMult: 1.55,
      hasBossArena: true,
      bossName: 'Frostspire Guardian',
      waypoint: { x: -320, z: -335, color: '#60a5fa', unlockedByDefault: false },
      connectedRegionIds: ['cherry_grove', 'autumn_wood'],
      theme: {
        groundColor: '#dae6ee',
        groundAccentColor: '#b7cedc',
        mapColor: '#dce8f0',
        foliageTint: '#c8dfe8',
        grassTint: '#b8d3df',
        fogColor: '#d0e4f2',
        skyColor: '#d8ebf7',
        sunColor: '#f0f8ff',
        ambientTint: '#dcebf7',
        fogDensityMult: 1.12,
      },
      propWeights: {
        pineTree: 1.6,
        oakTree: 0.1,
        rock: 1.45,
        mushroom: 0.1,
        flowerBush: 0.05,
        ruinArch: 0.6,
        stealthBush: 0.45,
        mudPuddle: 0.1,
      },
    },
    {
      id: 'cherry_grove',
      name: { vi: 'Rừng Anh Đào', en: 'Cherry Grove' },
      subtitle: { vi: 'Thung Lũng Hoa Bay', en: 'Blossom Canopy' },
      enabled: true,
      sortOrder: 3,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: -10,
      centerZ: -375,
      width: 450,
      height: 390,
      rotationDeg: 0,
      polygonPoints: [],
      blendWidth: 54,
      blendNoiseScale: 0.014,
      levelMin: 3,
      levelMax: 6,
      mobDensityMult: 1.05,
      mobHpMult: 1.45,
      mobAtkMult: 1.3,
      hasBossArena: true,
      bossName: 'Sakura Spirit Warden',
      waypoint: { x: 0, z: -345, color: '#ec4899', unlockedByDefault: false },
      connectedRegionIds: ['snowfell_hills', 'the_greenwood', 'mushroom_hollow', 'bamboo_hush'],
      theme: {
        groundColor: '#8ba870',
        groundAccentColor: '#d69eb0',
        mapColor: '#c9a3b3',
        foliageTint: '#f5a6be',
        grassTint: '#9fc27e',
        fogColor: '#f2dae5',
        skyColor: '#f7e1eb',
        sunColor: '#ffeae0',
        ambientTint: '#f7e6ed',
        fogDensityMult: 0.95,
      },
      propWeights: {
        pineTree: 0.2,
        oakTree: 1.55,
        rock: 0.5,
        mushroom: 0.35,
        flowerBush: 2.3,
        ruinArch: 0.55,
        stealthBush: 0.9,
        mudPuddle: 0.2,
      },
    },
    {
      id: 'mushroom_hollow',
      name: { vi: 'Thung Lũng Nấm', en: 'Mushroom Hollow' },
      subtitle: { vi: 'Rừng Chạng Vạng Huyền Bí', en: 'Twilight Sporewood' },
      enabled: true,
      sortOrder: 4,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: 360,
      centerZ: -360,
      width: 490,
      height: 430,
      rotationDeg: 10,
      polygonPoints: [],
      blendWidth: 56,
      blendNoiseScale: 0.016,
      levelMin: 8,
      levelMax: 12,
      mobDensityMult: 1.35,
      mobHpMult: 2.25,
      mobAtkMult: 1.85,
      hasBossArena: true,
      bossName: 'Mycelium Sovereign',
      waypoint: { x: 325, z: -335, color: '#a855f7', unlockedByDefault: false },
      connectedRegionIds: ['cherry_grove', 'bamboo_hush', 'misty_fen'],
      theme: {
        groundColor: '#253959',
        groundAccentColor: '#3b4d82',
        mapColor: '#2b4068',
        foliageTint: '#6f73f0',
        grassTint: '#395480',
        fogColor: '#232e54',
        skyColor: '#2b3863',
        sunColor: '#a8b2e6',
        ambientTint: '#55649e',
        fogDensityMult: 1.22,
      },
      propWeights: {
        pineTree: 0.7,
        oakTree: 0.4,
        rock: 1.0,
        mushroom: 2.9,
        flowerBush: 0.3,
        ruinArch: 0.85,
        stealthBush: 1.0,
        mudPuddle: 0.6,
      },
    },
    {
      id: 'autumn_wood',
      name: { vi: 'Rừng Lá Đỏ', en: 'Autumn Wood' },
      subtitle: { vi: 'Rừng Thu Hổ Phách', en: 'Amberleaf Wilds' },
      enabled: true,
      sortOrder: 5,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: -370,
      centerZ: 10,
      width: 460,
      height: 440,
      rotationDeg: 0,
      polygonPoints: [],
      blendWidth: 54,
      blendNoiseScale: 0.014,
      levelMin: 3,
      levelMax: 6,
      mobDensityMult: 1.1,
      mobHpMult: 1.45,
      mobAtkMult: 1.32,
      hasBossArena: true,
      bossName: 'Elder Amber Warden',
      waypoint: { x: -330, z: 15, color: '#f97316', unlockedByDefault: false },
      connectedRegionIds: ['snowfell_hills', 'the_greenwood', 'red_dunes'],
      theme: {
        groundColor: '#9c6838',
        groundAccentColor: '#ba5c2f',
        mapColor: '#ba7741',
        foliageTint: '#e37e34',
        grassTint: '#b87d3d',
        fogColor: '#e8c49a',
        skyColor: '#f0cfa0',
        sunColor: '#ffd494',
        ambientTint: '#f0d6b2',
        fogDensityMult: 1.02,
      },
      propWeights: {
        pineTree: 0.5,
        oakTree: 1.8,
        rock: 0.8,
        mushroom: 0.9,
        flowerBush: 0.7,
        ruinArch: 0.5,
        stealthBush: 1.35,
        mudPuddle: 0.5,
      },
    },
    {
      id: 'bamboo_hush',
      name: { vi: 'Rừng Trúc Tĩnh Lặng', en: 'Bamboo Hush' },
      subtitle: { vi: 'Lục Bảo Thanh Tịnh', en: 'Jade Stalks' },
      enabled: true,
      sortOrder: 6,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: 245,
      centerZ: -115,
      width: 375,
      height: 340,
      rotationDeg: -12,
      polygonPoints: [],
      blendWidth: 48,
      blendNoiseScale: 0.015,
      levelMin: 5,
      levelMax: 8,
      mobDensityMult: 1.1,
      mobHpMult: 1.75,
      mobAtkMult: 1.5,
      hasBossArena: false,
      bossName: 'Jade Stalk Sentinel',
      waypoint: { x: 250, z: -115, color: '#84cc16', unlockedByDefault: false },
      connectedRegionIds: ['the_greenwood', 'cherry_grove', 'mushroom_hollow', 'misty_fen'],
      theme: {
        groundColor: '#5c8f43',
        groundAccentColor: '#7eb854',
        mapColor: '#6ca34d',
        foliageTint: '#8cd424',
        grassTint: '#75ba49',
        fogColor: '#d4ebc0',
        skyColor: '#daf0c8',
        sunColor: '#f5ffd4',
        ambientTint: '#e3f5d0',
        fogDensityMult: 0.98,
      },
      propWeights: {
        pineTree: 2.2,
        oakTree: 0.2,
        rock: 0.7,
        mushroom: 0.45,
        flowerBush: 0.6,
        ruinArch: 0.5,
        stealthBush: 1.4,
        mudPuddle: 0.3,
      },
    },
    {
      id: 'misty_fen',
      name: { vi: 'Đầm Lầy Sương Mù', en: 'Misty Fen' },
      subtitle: { vi: 'Đầm Bùn Ẩn Sương', en: 'Shrouded Marsh' },
      enabled: true,
      sortOrder: 7,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: 395,
      centerZ: 105,
      width: 420,
      height: 410,
      rotationDeg: 5,
      polygonPoints: [],
      blendWidth: 54,
      blendNoiseScale: 0.016,
      levelMin: 7,
      levelMax: 10,
      mobDensityMult: 1.25,
      mobHpMult: 2.05,
      mobAtkMult: 1.7,
      hasBossArena: true,
      bossName: 'Blighted Fen Titan',
      waypoint: { x: 370, z: 95, color: '#06b6d4', unlockedByDefault: false },
      connectedRegionIds: ['the_greenwood', 'bamboo_hush', 'mushroom_hollow', 'the_quiet_shore'],
      theme: {
        groundColor: '#2f5452',
        groundAccentColor: '#244347',
        mapColor: '#325c5c',
        foliageTint: '#3f7d75',
        grassTint: '#3a665f',
        fogColor: '#98bdb8',
        skyColor: '#a2c4c0',
        sunColor: '#d8ebe8',
        ambientTint: '#b4d4cf',
        fogDensityMult: 1.25,
      },
      propWeights: {
        pineTree: 0.6,
        oakTree: 0.65,
        rock: 0.9,
        mushroom: 1.55,
        flowerBush: 0.2,
        ruinArch: 0.85,
        stealthBush: 1.2,
        mudPuddle: 2.6,
      },
    },
    {
      id: 'red_dunes',
      name: { vi: 'Đồi Cát Đỏ', en: 'Red Dunes' },
      subtitle: { vi: 'Hoang Mạc Đất Đỏ', en: 'Crimson Badlands' },
      enabled: true,
      sortOrder: 8,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: -365,
      centerZ: 365,
      width: 470,
      height: 430,
      rotationDeg: 8,
      polygonPoints: [],
      blendWidth: 54,
      blendNoiseScale: 0.014,
      levelMin: 6,
      levelMax: 9,
      mobDensityMult: 1.2,
      mobHpMult: 1.9,
      mobAtkMult: 1.6,
      hasBossArena: false,
      bossName: 'Dune Colossus',
      waypoint: { x: -335, z: 355, color: '#ef4444', unlockedByDefault: false },
      connectedRegionIds: ['autumn_wood', 'flower_meadow'],
      theme: {
        groundColor: '#b55f3c',
        groundAccentColor: '#99482a',
        mapColor: '#bf6945',
        foliageTint: '#cc7b49',
        grassTint: '#b56e3f',
        fogColor: '#e8b590',
        skyColor: '#f0c49e',
        sunColor: '#ffd4a3',
        ambientTint: '#f2cba8',
        fogDensityMult: 1.05,
      },
      propWeights: {
        pineTree: 0.08,
        oakTree: 0.12,
        rock: 2.3,
        mushroom: 0.05,
        flowerBush: 0.15,
        ruinArch: 1.7,
        stealthBush: 0.4,
        mudPuddle: 0.1,
      },
    },
    {
      id: 'flower_meadow',
      name: { vi: 'Đồng Hoa Rực Rỡ', en: 'Flower Meadow' },
      subtitle: { vi: 'Thảo Nguyên Nắng Vàng', en: 'Sunlit Wildflowers' },
      enabled: true,
      sortOrder: 9,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: -20,
      centerZ: 380,
      width: 445,
      height: 395,
      rotationDeg: 0,
      polygonPoints: [],
      blendWidth: 52,
      blendNoiseScale: 0.014,
      levelMin: 2,
      levelMax: 5,
      mobDensityMult: 1.0,
      mobHpMult: 1.35,
      mobAtkMult: 1.25,
      hasBossArena: false,
      bossName: 'Meadow Sovereign',
      waypoint: { x: -15, z: 355, color: '#eab308', unlockedByDefault: false },
      connectedRegionIds: ['the_greenwood', 'red_dunes', 'the_quiet_shore'],
      theme: {
        groundColor: '#769c46',
        groundAccentColor: '#9fb856',
        mapColor: '#86ad52',
        foliageTint: '#a5d15c',
        grassTint: '#8cb851',
        fogColor: '#e5f0bd',
        skyColor: '#edf5c9',
        sunColor: '#fff6c2',
        ambientTint: '#f7f5d0',
        fogDensityMult: 0.92,
      },
      propWeights: {
        pineTree: 0.2,
        oakTree: 0.55,
        rock: 0.4,
        mushroom: 0.3,
        flowerBush: 3.0,
        ruinArch: 0.3,
        stealthBush: 0.85,
        mudPuddle: 0.2,
      },
    },
    {
      id: 'the_quiet_shore',
      name: { vi: 'Bờ Biển Yên Bình', en: 'The Quiet Shore' },
      subtitle: { vi: 'Vịnh Cát Vàng', en: 'Golden Coastline' },
      enabled: true,
      sortOrder: 10,
      isSafeZone: false,
      shape: 'ELLIPSE',
      centerX: 335,
      centerZ: 365,
      width: 470,
      height: 420,
      rotationDeg: -10,
      polygonPoints: [],
      blendWidth: 52,
      blendNoiseScale: 0.013,
      levelMin: 4,
      levelMax: 7,
      mobDensityMult: 1.05,
      mobHpMult: 1.55,
      mobAtkMult: 1.4,
      hasBossArena: false,
      bossName: 'Tidecaller Warden',
      waypoint: { x: 290, z: 335, color: '#38bdf8', unlockedByDefault: false },
      connectedRegionIds: ['the_greenwood', 'flower_meadow', 'misty_fen'],
      theme: {
        groundColor: '#d9c698',
        groundAccentColor: '#c7b07f',
        mapColor: '#decb9e',
        foliageTint: '#7ab86b',
        grassTint: '#b8b872',
        fogColor: '#d4ebf5',
        skyColor: '#cde8f7',
        sunColor: '#fff5d6',
        ambientTint: '#e8f4fa',
        fogDensityMult: 0.9,
      },
      propWeights: {
        pineTree: 0.15,
        oakTree: 0.35,
        rock: 1.15,
        mushroom: 0.1,
        flowerBush: 0.5,
        ruinArch: 0.65,
        stealthBush: 0.4,
        mudPuddle: 0.15,
      },
    },
  ],
  waterways: {
    rivers: [
      {
        id: 'main_river',
        name: { vi: 'Sông Lumina Chính', en: 'Great Lumina River' },
        depth: 'DEEP',
        width: 18,
        slowFactor: 1.0,
        color: '#2b6cb0',
        points: [
          [-260, -460],
          [-155, -380],
          [-72, -255],
          [48, -110],
          [86, 38],
          [44, 195],
          [76, 365],
          [145, 550],
        ],
      },
      {
        id: 'misty_stream',
        name: { vi: 'Suối Sương Mù', en: 'Misty Stream' },
        depth: 'SHALLOW',
        width: 9.5,
        slowFactor: 0.72,
        color: '#3b8299',
        points: [
          [335, -275],
          [400, -118],
          [440, 65],
          [462, 250],
          [486, 430],
        ],
      },
    ],
    lakes: [
      {
        id: 'snowfell_lake',
        name: { vi: 'Hồ Băng Đầu Nguồn', en: 'Glacial Headwater' },
        x: -275,
        z: -465,
        radiusX: 52,
        radiusZ: 32,
        rotationDeg: -10,
        depth: 'DEEP',
        slowFactor: 1.0,
        color: '#2c699a',
      },
      {
        id: 'quiet_bay',
        name: { vi: 'Vịnh Yên Bình', en: 'Quiet Sea Bay' },
        x: 510,
        z: 505,
        radiusX: 188,
        radiusZ: 148,
        rotationDeg: -26,
        depth: 'DEEP',
        slowFactor: 1.0,
        color: '#1e4e79',
      },
      {
        id: 'autumn_pond',
        name: { vi: 'Hồ Lá Thu', en: 'Amber Pond' },
        x: -385,
        z: 118,
        radiusX: 28,
        radiusZ: 22,
        rotationDeg: 12,
        depth: 'SHALLOW',
        slowFactor: 0.74,
        color: '#2f7a96',
      },
      {
        id: 'fen_pool_1',
        name: { vi: 'Đầm Sương Bắc', en: 'North Fen Pool' },
        x: 320,
        z: 148,
        radiusX: 30,
        radiusZ: 22,
        rotationDeg: -15,
        depth: 'SHALLOW',
        slowFactor: 0.7,
        color: '#2a6f7d',
      },
      {
        id: 'fen_pool_2',
        name: { vi: 'Đầm Sương Nam', en: 'South Fen Pool' },
        x: 415,
        z: 185,
        radiusX: 34,
        radiusZ: 24,
        rotationDeg: 18,
        depth: 'SHALLOW',
        slowFactor: 0.7,
        color: '#2a6f7d',
      },
      {
        id: 'red_oasis',
        name: { vi: 'Ốc Đảo Cát Đỏ', en: 'Crimson Oasis' },
        x: -415,
        z: 460,
        radiusX: 25,
        radiusZ: 19,
        rotationDeg: 5,
        depth: 'SHALLOW',
        slowFactor: 0.75,
        color: '#2d7d9a',
      },
    ],
    bridges: [],
    waterAnimation: {
      enabled: true,
      flowSpeed: 0.95,
      waveScale: 1.15,
      shimmerStrength: 0.55,
      foamWidth: 0.12,
      deepOpacity: 0.92,
      shallowOpacity: 0.72,
    },
  },
};

// Curated per-biome default timed weather schedules (5–10m calm interval, 7–10m active weather)
export const DEFAULT_REGION_WEATHER_BY_ID = {
  the_greenwood: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_clear',
    allowedWeatherIds: ['weather_rain', 'weather_thunderstorm'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 12,
    intensityMult: 0.95,
  }),
  snowfell_hills: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_snow',
    allowedWeatherIds: ['weather_snow', 'weather_blizzard'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 14,
    intensityMult: 1.0,
  }),
  cherry_grove: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_sakura_petals',
    allowedWeatherIds: ['weather_sakura_petals', 'weather_rain'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 12,
    intensityMult: 1.0,
  }),
  mushroom_hollow: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_spore_mist',
    allowedWeatherIds: ['weather_spore_mist', 'weather_rain'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 14,
    intensityMult: 1.0,
  }),
  autumn_wood: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_autumn_leaves',
    allowedWeatherIds: ['weather_autumn_leaves', 'weather_rain'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 12,
    intensityMult: 1.0,
  }),
  bamboo_hush: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_clear',
    allowedWeatherIds: ['weather_rain', 'weather_thunderstorm'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 12,
    intensityMult: 0.95,
  }),
  misty_fen: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_rain',
    allowedWeatherIds: ['weather_rain', 'weather_thunderstorm', 'weather_spore_mist'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 14,
    intensityMult: 1.05,
  }),
  red_dunes: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_sandstorm',
    allowedWeatherIds: ['weather_sandstorm', 'weather_heatwave'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 14,
    intensityMult: 1.0,
  }),
  flower_meadow: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_clear',
    allowedWeatherIds: ['weather_sakura_petals', 'weather_rain'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 12,
    intensityMult: 0.9,
  }),
  the_quiet_shore: buildDefaultRegionWeatherConfig({
    mode: 'SCHEDULED_EVENTS',
    baseWeatherId: 'weather_clear',
    defaultWeatherId: 'weather_clear',
    allowedWeatherIds: ['weather_rain', 'weather_thunderstorm', 'weather_heatwave'],
    intervalMinSec: 300,
    intervalMaxSec: 600,
    durationMinSec: 420,
    durationMaxSec: 600,
    transitionFadeSec: 12,
    intensityMult: 0.95,
  }),
};

function mkSpawn(id, assetId, targetCount, minSpacing, scaleMin = 0.85, scaleMax = 1.35) {
  return {
    id,
    assetId,
    enabled: true,
    placementMode: 'PROCEDURAL_REGION',
    targetCount,
    minSpacing,
    scaleMin,
    scaleMax,
    randomRotationY: true,
    fixedPoints: [],
  };
}

export function buildThemedAssetSpawnsForRegion(region) {
  const rid = String(region?.id || '');
  switch (rid) {
    case 'the_greenwood':
      return [
        mkSpawn('gw_oak', 'builtin_oak_tree', 42, 10.5, 0.9, 1.35),
        mkSpawn('gw_pine', 'builtin_pine_tree', 32, 9.5, 0.85, 1.3),
        mkSpawn('gw_flowers', 'builtin_flower_bush', 40, 6.0, 0.85, 1.35),
        mkSpawn('gw_stealth', 'builtin_stealth_bush', 26, 8.0, 0.9, 1.4),
        mkSpawn('gw_rock', 'builtin_rock', 22, 9.5, 0.8, 1.4),
        mkSpawn('gw_tent', 'builtin_camp_tent', 6, 36.0, 0.95, 1.15),
        mkSpawn('gw_sign', 'builtin_wooden_signpost', 9, 26.0, 0.95, 1.1),
        mkSpawn('gw_ruin', 'builtin_ruin_arch', 5, 34.0, 0.95, 1.15),
      ];
    case 'snowfell_hills':
      return [
        mkSpawn('sf_snow_pine', 'builtin_snow_pine', 64, 8.5, 0.9, 1.45),
        mkSpawn('sf_ice_crystal', 'builtin_ice_crystal', 24, 14.0, 0.85, 1.4),
        mkSpawn('sf_rock', 'builtin_rock', 34, 8.5, 0.85, 1.5),
        mkSpawn('sf_ruin', 'builtin_ruin_arch', 6, 30.0, 0.95, 1.15),
        mkSpawn('sf_stealth', 'builtin_stealth_bush', 16, 10.5, 0.85, 1.3),
      ];
    case 'cherry_grove':
      return [
        mkSpawn('cg_sakura', 'builtin_sakura_tree', 58, 9.5, 0.9, 1.4),
        mkSpawn('cg_lantern', 'builtin_stone_lantern', 22, 15.0, 0.9, 1.15),
        mkSpawn('cg_flowers', 'builtin_flower_bush', 48, 5.5, 0.85, 1.35),
        mkSpawn('cg_stealth', 'builtin_stealth_bush', 22, 8.5, 0.85, 1.35),
        mkSpawn('cg_rock', 'builtin_rock', 16, 10.5, 0.8, 1.3),
        mkSpawn('cg_ruin', 'builtin_ruin_arch', 6, 30.0, 0.95, 1.15),
      ];
    case 'mushroom_hollow':
      return [
        mkSpawn('mh_giant_shroom', 'builtin_giant_glowshroom', 48, 9.5, 0.85, 1.45),
        mkSpawn('mh_mush_cluster', 'builtin_mushroom_cluster', 52, 6.0, 0.8, 1.4),
        mkSpawn('mh_spore_pod', 'builtin_spore_pod', 15, 18.0, 0.9, 1.2),
        mkSpawn('mh_rock', 'builtin_rock', 24, 9.0, 0.85, 1.4),
        mkSpawn('mh_stealth', 'builtin_stealth_bush', 22, 9.0, 0.9, 1.4),
        mkSpawn('mh_mud', 'builtin_mud_puddle', 12, 13.0, 0.75, 1.5),
      ];
    case 'autumn_wood':
      return [
        mkSpawn('aw_maple', 'builtin_maple_tree', 60, 9.5, 0.9, 1.4),
        mkSpawn('aw_fallen_log', 'builtin_fallen_log', 24, 13.0, 0.85, 1.3),
        mkSpawn('aw_oak', 'builtin_oak_tree', 20, 11.5, 0.9, 1.3),
        mkSpawn('aw_stealth', 'builtin_stealth_bush', 26, 8.5, 0.9, 1.4),
        mkSpawn('aw_mush', 'builtin_mushroom_cluster', 24, 7.5, 0.8, 1.3),
        mkSpawn('aw_rock', 'builtin_rock', 18, 10.0, 0.8, 1.35),
      ];
    case 'bamboo_hush':
      return [
        mkSpawn('bh_bamboo', 'builtin_bamboo_cluster', 72, 6.8, 0.85, 1.45),
        mkSpawn('bh_shrine', 'builtin_bamboo_shrine', 6, 34.0, 0.95, 1.15),
        mkSpawn('bh_stealth', 'builtin_stealth_bush', 24, 8.0, 0.9, 1.35),
        mkSpawn('bh_rock', 'builtin_rock', 18, 9.5, 0.8, 1.35),
        mkSpawn('bh_lantern', 'builtin_stone_lantern', 12, 18.0, 0.9, 1.15),
      ];
    case 'misty_fen':
      return [
        mkSpawn('mf_cypress', 'builtin_cypress_tree', 46, 9.5, 0.9, 1.4),
        mkSpawn('mf_reeds', 'builtin_swamp_reed', 40, 7.5, 0.85, 1.35),
        mkSpawn('mf_mud', 'builtin_mud_puddle', 30, 10.0, 0.75, 1.6),
        mkSpawn('mf_mush', 'builtin_mushroom_cluster', 28, 7.5, 0.8, 1.35),
        mkSpawn('mf_rock', 'builtin_rock', 18, 10.0, 0.8, 1.4),
        mkSpawn('mf_ruin', 'builtin_ruin_arch', 6, 30.0, 0.95, 1.15),
      ];
    case 'red_dunes':
      return [
        mkSpawn('rd_cactus', 'builtin_desert_cactus', 48, 8.5, 0.8, 1.4),
        mkSpawn('rd_arch', 'builtin_sandstone_arch', 11, 28.0, 0.95, 1.35),
        mkSpawn('rd_rock', 'builtin_rock', 42, 8.5, 0.85, 1.55),
        mkSpawn('rd_ruin', 'builtin_ruin_arch', 6, 32.0, 0.95, 1.15),
      ];
    case 'flower_meadow':
      return [
        mkSpawn('fm_sunflower', 'builtin_sunflower_patch', 56, 6.5, 0.85, 1.35),
        mkSpawn('fm_flowers', 'builtin_flower_bush', 54, 5.5, 0.85, 1.35),
        mkSpawn('fm_windmill', 'builtin_meadow_windmill', 5, 42.0, 0.95, 1.15),
        mkSpawn('fm_oak', 'builtin_oak_tree', 18, 13.0, 0.9, 1.3),
        mkSpawn('fm_stealth', 'builtin_stealth_bush', 22, 9.0, 0.85, 1.35),
        mkSpawn('fm_tent', 'builtin_camp_tent', 4, 44.0, 0.95, 1.1),
      ];
    case 'the_quiet_shore':
      return [
        mkSpawn('qs_palm', 'builtin_palm_tree', 48, 9.0, 0.9, 1.45),
        mkSpawn('qs_boat', 'builtin_driftwood_boat', 9, 28.0, 0.95, 1.25),
        mkSpawn('qs_rock', 'builtin_rock', 30, 9.0, 0.8, 1.45),
        mkSpawn('qs_reeds', 'builtin_swamp_reed', 18, 10.5, 0.8, 1.25),
        mkSpawn('qs_ruin', 'builtin_ruin_arch', 5, 34.0, 0.95, 1.15),
      ];
    default:
      return buildDefaultAssetSpawnsFromWeights(region?.propWeights, region);
  }
}

export function applyBiomeThemePresetsToWorld(config) {
  const next = JSON.parse(JSON.stringify(config));
  if (Array.isArray(next.regions)) {
    for (const reg of next.regions) {
      reg.assetSpawns = buildThemedAssetSpawnsForRegion(reg);
      reg.weather = sanitizeRegionWeatherConfig(
        DEFAULT_REGION_WEATHER_BY_ID[reg.id] || reg.weather,
        DEFAULT_REGION_WEATHER_BY_ID[reg.id]
      );
    }
  }
  return next;
}

// Populate curated themed assetSpawns & default weather for every default region
for (const reg of DEFAULT_WORLD_REGIONS_CONFIG.regions) {
  if (!Array.isArray(reg.assetSpawns)) {
    reg.assetSpawns = buildThemedAssetSpawnsForRegion(reg);
  }
  reg.weather = sanitizeRegionWeatherConfig(
    reg.weather,
    DEFAULT_REGION_WEATHER_BY_ID[reg.id]
  );
  const terr = DEFAULT_REGION_TERRAIN[reg.id];
  reg.groundMaterialId = terr?.ground || FALLBACK_GROUND_ID;
  reg.groundCoverId = terr?.cover || FALLBACK_COVER_ID;
}
DEFAULT_WORLD_REGIONS_CONFIG.terrainMaterials = JSON.parse(JSON.stringify(DEFAULT_TERRAIN_MATERIALS));
DEFAULT_WORLD_REGIONS_CONFIG.terrainSurfaces = { ...DEFAULT_TERRAIN_SURFACES };
const DEFAULT_WATER_MATERIAL_BY_ID = {
  misty_stream: 'water_swamp',
  snowfell_lake: 'water_glacial',
  fen_pool_1: 'water_swamp',
  fen_pool_2: 'water_swamp',
};
const DEFAULT_BANK_MATERIAL_BY_ID = {
  main_river: 'bank_sand',
  misty_stream: 'bank_mud',
  snowfell_lake: 'bank_snow_ice',
  quiet_bay: 'bank_sand',
  autumn_pond: 'bank_pebble',
  fen_pool_1: 'bank_mud',
  fen_pool_2: 'bank_mud',
  red_oasis: 'bank_sand',
};
for (const w of [
  ...DEFAULT_WORLD_REGIONS_CONFIG.waterways.rivers,
  ...DEFAULT_WORLD_REGIONS_CONFIG.waterways.lakes,
]) {
  w.waterMaterialId = DEFAULT_WATER_MATERIAL_BY_ID[w.id] || 'water_default';
  w.bankMaterialId = DEFAULT_BANK_MATERIAL_BY_ID[w.id] || 'bank_sand';
}

export function cloneDefaultWorldRegionsConfig() {
  return JSON.parse(JSON.stringify(DEFAULT_WORLD_REGIONS_CONFIG));
}

export function sanitizeWorldRegionsConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_WORLD_REGIONS_CONFIG;
  const wb = src.worldBounds && typeof src.worldBounds === 'object' ? src.worldBounds : {};

  const worldBounds = {
    soloHalfSize: clampInt(wb.soloHalfSize, d.worldBounds.soloHalfSize, 100, 1000),
    coopBaseHalfSize: clampInt(wb.coopBaseHalfSize, d.worldBounds.coopBaseHalfSize, 100, 1000),
    coopHalfSizePerPlayer: clampInt(wb.coopHalfSizePerPlayer, d.worldBounds.coopHalfSizePerPlayer, 0, 80),
    pvpBaseHalfSize: clampInt(wb.pvpBaseHalfSize, d.worldBounds.pvpBaseHalfSize, 40, 180),
    defaultBlendWidth: clampInt(wb.defaultBlendWidth, d.worldBounds.defaultBlendWidth, 4, 150),
    defaultBlendNoiseScale: clampFloat(
      wb.defaultBlendNoiseScale,
      d.worldBounds.defaultBlendNoiseScale,
      0.002,
      0.08,
      4
    ),
  };

  const terrainMaterials = sanitizeTerrainMaterials(src.terrainMaterials);
  const terrainSurfaces = sanitizeTerrainSurfaces(src.terrainSurfaces, terrainMaterials);

  const rawRegions = Array.isArray(src.regions) && src.regions.length > 0 ? src.regions : d.regions;
  const seenIds = new Set();
  const regions = [];

  for (let i = 0; i < rawRegions.length && regions.length < 48; i++) {
    const r = rawRegions[i] && typeof rawRegions[i] === 'object' ? rawRegions[i] : {};
    const fallback = d.regions[i % d.regions.length];
    let id =
      typeof r.id === 'string' && /^[a-z0-9_-]{2,40}$/.test(r.id.trim().toLowerCase())
        ? r.id.trim().toLowerCase()
        : `region_${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}_${i + 1}`;
    }
    seenIds.add(id);

    const shape = ['CIRCLE', 'ELLIPSE', 'ROUNDED_RECT', 'POLYGON'].includes(r.shape)
      ? r.shape
      : 'ELLIPSE';
    const rawPoly = Array.isArray(r.polygonPoints) ? r.polygonPoints : [];
    const polygonPoints = rawPoly
      .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
      .slice(0, 32)
      .map((pt) => [clampFloat(pt[0], 0, -1100, 1100, 1), clampFloat(pt[1], 0, -1100, 1100, 1)]);

    const th = r.theme && typeof r.theme === 'object' ? r.theme : {};
    const pw = r.propWeights && typeof r.propWeights === 'object' ? r.propWeights : {};
    const wp = r.waypoint && typeof r.waypoint === 'object' ? r.waypoint : {};
    const levelMin = clampInt(r.levelMin, fallback.levelMin, 1, 99);
    const levelMax = clampInt(r.levelMax, Math.max(levelMin, fallback.levelMax), levelMin, 99);

    const centerX = clampFloat(r.centerX, fallback.centerX, -1050, 1050, 1);
    const centerZ = clampFloat(r.centerZ, fallback.centerZ, -1050, 1050, 1);

    regions.push({
      id,
      name: sanitizeLocalized(r.name, fallback.name.vi, fallback.name.en),
      subtitle: sanitizeLocalized(r.subtitle, fallback.subtitle.vi, fallback.subtitle.en),
      enabled: r.enabled !== false,
      sortOrder: clampInt(r.sortOrder, i + 1, 0, 999),
      isSafeZone: Boolean(r.isSafeZone),
      shape,
      centerX,
      centerZ,
      width: clampFloat(r.width, fallback.width, 30, 1800, 1),
      height: clampFloat(r.height, fallback.height, 30, 1800, 1),
      rotationDeg: clampFloat(r.rotationDeg, fallback.rotationDeg, -180, 180, 1),
      polygonPoints,
      blendWidth: clampFloat(r.blendWidth, worldBounds.defaultBlendWidth, 4, 150, 1),
      blendNoiseScale: clampFloat(r.blendNoiseScale, worldBounds.defaultBlendNoiseScale, 0.002, 0.08, 4),
      levelMin,
      levelMax,
      mobDensityMult: clampFloat(r.mobDensityMult, fallback.mobDensityMult, 0, 4, 2),
      maxActiveMobs: clampInt(r.maxActiveMobs, 22, 0, 120),
      mobRespawnMult: clampFloat(r.mobRespawnMult, 1.0, 0.2, 5.0, 2),
      mobExpMult: clampFloat(r.mobExpMult, 1.0, 0.2, 10.0, 2),
      nightDensityMult: clampFloat(r.nightDensityMult, 1.25, 0.5, 3.0, 2),
      mobHpMult: clampFloat(r.mobHpMult, fallback.mobHpMult, 0.2, 10, 2),
      mobAtkMult: clampFloat(r.mobAtkMult, fallback.mobAtkMult, 0.2, 10, 2),
      hasBossArena: Boolean(r.hasBossArena),
      bossName:
        typeof r.bossName === 'string' && r.bossName.trim()
          ? r.bossName.trim().slice(0, 60)
          : fallback.bossName,
      waypoint: {
        x: clampFloat(wp.x, centerX, -1050, 1050, 1),
        z: clampFloat(wp.z, centerZ, -1050, 1050, 1),
        color: sanitizeHexColor(wp.color, fallback.waypoint.color),
        unlockedByDefault: Boolean(wp.unlockedByDefault),
      },
      connectedRegionIds: Array.isArray(r.connectedRegionIds)
        ? r.connectedRegionIds
            .filter((cid) => typeof cid === 'string' && cid.trim().length > 0)
            .map((cid) => cid.trim().toLowerCase())
            .slice(0, 16)
        : [...fallback.connectedRegionIds],
      ...sanitizeRegionTerrainRefs(r, id, terrainMaterials),
      theme: {
        groundColor: sanitizeHexColor(th.groundColor, fallback.theme.groundColor),
        groundAccentColor: sanitizeHexColor(th.groundAccentColor, fallback.theme.groundAccentColor),
        mapColor: sanitizeHexColor(th.mapColor, fallback.theme.mapColor),
        foliageTint: sanitizeHexColor(th.foliageTint, fallback.theme.foliageTint),
        grassTint: sanitizeHexColor(th.grassTint, fallback.theme.grassTint),
        fogColor: sanitizeHexColor(th.fogColor, fallback.theme.fogColor),
        skyColor: sanitizeHexColor(th.skyColor, fallback.theme.skyColor),
        sunColor: sanitizeHexColor(th.sunColor, fallback.theme.sunColor),
        ambientTint: sanitizeHexColor(th.ambientTint, fallback.theme.ambientTint),
        fogDensityMult: clampFloat(th.fogDensityMult, fallback.theme.fogDensityMult, 0.5, 2.5, 2),
      },
      propWeights: {
        pineTree: clampFloat(pw.pineTree, fallback.propWeights.pineTree, 0, 3.5, 2),
        oakTree: clampFloat(pw.oakTree, fallback.propWeights.oakTree, 0, 3.5, 2),
        rock: clampFloat(pw.rock, fallback.propWeights.rock, 0, 3.5, 2),
        mushroom: clampFloat(pw.mushroom, fallback.propWeights.mushroom, 0, 3.5, 2),
        flowerBush: clampFloat(pw.flowerBush, fallback.propWeights.flowerBush, 0, 3.5, 2),
        ruinArch: clampFloat(pw.ruinArch, fallback.propWeights.ruinArch, 0, 3.5, 2),
        stealthBush: clampFloat(pw.stealthBush, fallback.propWeights.stealthBush, 0, 3.5, 2),
        mudPuddle: clampFloat(pw.mudPuddle, fallback.propWeights.mudPuddle, 0, 3.5, 2),
      },
      assetSpawns: sanitizeRegionAssetSpawns(
        r.assetSpawns,
        {
          pineTree: clampFloat(pw.pineTree, fallback.propWeights.pineTree, 0, 3.5, 2),
          oakTree: clampFloat(pw.oakTree, fallback.propWeights.oakTree, 0, 3.5, 2),
          rock: clampFloat(pw.rock, fallback.propWeights.rock, 0, 3.5, 2),
          mushroom: clampFloat(pw.mushroom, fallback.propWeights.mushroom, 0, 3.5, 2),
          flowerBush: clampFloat(pw.flowerBush, fallback.propWeights.flowerBush, 0, 3.5, 2),
          ruinArch: clampFloat(pw.ruinArch, fallback.propWeights.ruinArch, 0, 3.5, 2),
          stealthBush: clampFloat(pw.stealthBush, fallback.propWeights.stealthBush, 0, 3.5, 2),
          mudPuddle: clampFloat(pw.mudPuddle, fallback.propWeights.mudPuddle, 0, 3.5, 2),
        },
        {
          width: clampFloat(r.width, fallback.width, 30, 1200, 1),
          height: clampFloat(r.height, fallback.height, 30, 1200, 1),
        }
      ),
      weather: sanitizeRegionWeatherConfig(
        r.weather,
        DEFAULT_REGION_WEATHER_BY_ID[id] || fallback.weather
      ),
      mobSpawns: sanitizeRegionMobSpawns(r.mobSpawns, {
        isSafeZone: Boolean(r.isSafeZone),
        levelMin,
        mobDensityMult: clampFloat(r.mobDensityMult, fallback.mobDensityMult, 0, 4, 2),
        width: clampFloat(r.width, fallback.width, 30, 1200, 1),
        height: clampFloat(r.height, fallback.height, 30, 1200, 1),
      }),
      bossSpawns: sanitizeRegionBossSpawns(r.bossSpawns, {
        id,
        hasBossArena: Boolean(r.hasBossArena),
        bossName:
          typeof r.bossName === 'string' && r.bossName.trim()
            ? r.bossName.trim().slice(0, 60)
            : fallback.bossName,
        centerX,
        centerZ,
        mobHpMult: clampFloat(r.mobHpMult, fallback.mobHpMult, 0.2, 10, 2),
        mobAtkMult: clampFloat(r.mobAtkMult, fallback.mobAtkMult, 0.2, 10, 2),
      }),
      npcSpawns: sanitizeRegionNpcSpawns(r.npcSpawns, DEFAULT_REGION_NPC_SPAWNS[id] || []),
    });
  }

  // Keep only valid cross-region connections
  const validIds = new Set(regions.map((r) => r.id));
  for (const r of regions) {
    r.connectedRegionIds = r.connectedRegionIds.filter((cid) => cid !== r.id && validIds.has(cid));
  }

  const rawWater = src.waterways && typeof src.waterways === 'object' ? src.waterways : d.waterways;
  const rawRivers = Array.isArray(rawWater.rivers) ? rawWater.rivers : d.waterways.rivers;
  const rivers = rawRivers
    .slice(0, 16)
    .map((rv, idx) => {
      const pts = Array.isArray(rv?.points)
        ? rv.points
            .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
            .slice(0, 40)
            .map((p) => [clampFloat(p[0], 0, -1100, 1100, 1), clampFloat(p[1], 0, -1100, 1100, 1)])
        : [];
      const depth = rv?.depth === 'SHALLOW' ? 'SHALLOW' : 'DEEP';
      return {
        id:
          typeof rv?.id === 'string' && /^[a-z0-9_-]{2,40}$/.test(rv.id.trim().toLowerCase())
            ? rv.id.trim().toLowerCase()
            : `river_${idx + 1}`,
        name: sanitizeLocalized(rv?.name, `Sông ${idx + 1}`, `River ${idx + 1}`),
        depth,
        width: clampFloat(rv?.width, depth === 'DEEP' ? 14 : 7.5, 3, 45, 1),
        slowFactor: clampFloat(rv?.slowFactor, depth === 'SHALLOW' ? 0.72 : 1.0, 0.35, 1.0, 2),
        color: sanitizeHexColor(rv?.color, depth === 'DEEP' ? '#2b6cb0' : '#3b8299'),
        waterMaterialId: sanitizeWaterMaterialRef(rv?.waterMaterialId, terrainMaterials),
        bankMaterialId: sanitizeBankMaterialRef(
          rv?.bankMaterialId,
          terrainMaterials,
          DEFAULT_BANK_MATERIAL_BY_ID[rv?.id] || terrainSurfaces.bankMaterialId
        ),
        points: pts,
      };
    })
    .filter((rv) => rv.points.length >= 2);

  const rawLakes = Array.isArray(rawWater.lakes) ? rawWater.lakes : d.waterways.lakes;
  const lakes = rawLakes.slice(0, 32).map((lk, idx) => {
    const depth = lk?.depth === 'SHALLOW' ? 'SHALLOW' : 'DEEP';
    return {
      id:
        typeof lk?.id === 'string' && /^[a-z0-9_-]{2,40}$/.test(lk.id.trim().toLowerCase())
          ? lk.id.trim().toLowerCase()
          : `lake_${idx + 1}`,
      name: sanitizeLocalized(lk?.name, `Hồ ${idx + 1}`, `Lake ${idx + 1}`),
      x: clampFloat(lk?.x, 0, -1100, 1100, 1),
      z: clampFloat(lk?.z, 0, -1100, 1100, 1),
      radiusX: clampFloat(lk?.radiusX, 18, 4, 380, 1),
      radiusZ: clampFloat(lk?.radiusZ, 14, 4, 380, 1),
      rotationDeg: clampFloat(lk?.rotationDeg, 0, -180, 180, 1),
      depth,
      slowFactor: clampFloat(lk?.slowFactor, depth === 'SHALLOW' ? 0.74 : 1.0, 0.35, 1.0, 2),
      color: sanitizeHexColor(lk?.color, depth === 'DEEP' ? '#1e4e79' : '#2f7a96'),
      waterMaterialId: sanitizeWaterMaterialRef(lk?.waterMaterialId, terrainMaterials),
      bankMaterialId: sanitizeBankMaterialRef(
        lk?.bankMaterialId,
        terrainMaterials,
        DEFAULT_BANK_MATERIAL_BY_ID[lk?.id] || terrainSurfaces.bankMaterialId
      ),
    };
  });

  const rawBridges = Array.isArray(rawWater.bridges) ? rawWater.bridges : [];
  const bridges = rawBridges.slice(0, 32).map((br, idx) => ({
    id:
      typeof br?.id === 'string' && /^[a-z0-9_-]{2,40}$/.test(br.id.trim().toLowerCase())
        ? br.id.trim().toLowerCase()
        : `bridge_${idx + 1}`,
    x: clampFloat(br?.x, 0, -1050, 1050, 1),
    z: clampFloat(br?.z, 0, -1050, 1050, 1),
    angle: clampFloat(br?.angle, 0, -Math.PI * 2, Math.PI * 2, 3),
    length: clampFloat(br?.length, 22, 8, 70, 1),
    width: clampFloat(br?.width, 6.2, 3.5, 16, 1),
    auto: false,
  }));

  const rawAnim =
    rawWater.waterAnimation && typeof rawWater.waterAnimation === 'object'
      ? rawWater.waterAnimation
      : d.waterways.waterAnimation;
  const waterAnimation = {
    enabled: rawAnim.enabled !== false,
    flowSpeed: clampFloat(rawAnim.flowSpeed, d.waterways.waterAnimation.flowSpeed, 0, 3.0, 2),
    waveScale: clampFloat(rawAnim.waveScale, d.waterways.waterAnimation.waveScale, 0.3, 3.0, 2),
    shimmerStrength: clampFloat(
      rawAnim.shimmerStrength,
      d.waterways.waterAnimation.shimmerStrength,
      0,
      1.5,
      2
    ),
    foamWidth: clampFloat(rawAnim.foamWidth, d.waterways.waterAnimation.foamWidth, 0, 0.35, 3),
    deepOpacity: clampFloat(
      rawAnim.deepOpacity,
      d.waterways.waterAnimation.deepOpacity,
      0.4,
      1.0,
      2
    ),
    shallowOpacity: clampFloat(
      rawAnim.shallowOpacity,
      d.waterways.waterAnimation.shallowOpacity,
      0.3,
      0.95,
      2
    ),
  };

  return {
    worldBounds,
    regions,
    terrainMaterials,
    terrainSurfaces,
    waterways: {
      rivers,
      lakes,
      bridges,
      waterAnimation,
    },
  };
}

/** Signed distance to a region shape (negative = inside, positive = outside) */
export function signedDistanceToRegion(x, z, region) {
  const dx = x - region.centerX;
  const dz = z - region.centerZ;
  const rad = -(region.rotationDeg || 0) * (Math.PI / 180);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const rx = Math.max(10, (region.width || 100) * 0.5);
  const rz = Math.max(10, (region.height || 100) * 0.5);

  if (region.shape === 'CIRCLE') {
    return Math.hypot(lx, lz) - rx;
  }

  if (region.shape === 'ROUNDED_RECT') {
    const corner = Math.min(rx, rz) * 0.28;
    const qx = Math.abs(lx) - (rx - corner);
    const qz = Math.abs(lz) - (rz - corner);
    return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - corner;
  }

  if (region.shape === 'POLYGON' && Array.isArray(region.polygonPoints) && region.polygonPoints.length >= 3) {
    const pts = region.polygonPoints;
    let minDistSq = Infinity;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0];
      const zi = pts[i][1];
      const xj = pts[j][0];
      const zj = pts[j][1];
      const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
      if (intersect) inside = !inside;

      const vx = xj - xi;
      const vz = zj - zi;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-6 ? clamp(((x - xi) * vx + (z - zi) * vz) / lenSq, 0, 1) : 0;
      const px = xi + vx * t;
      const pz = zi + vz * t;
      const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (dSq < minDistSq) minDistSq = dSq;
    }
    const dist = Math.sqrt(minDistSq);
    return inside ? -dist : dist;
  }

  // Default: ELLIPSE (approximate Euclidean signed distance)
  const nx = lx / rx;
  const nz = lz / rz;
  const k0 = Math.hypot(nx, nz);
  if (k0 < 1e-5) return -Math.min(rx, rz);
  const k1 = Math.hypot(nx / rx, nz / rz);
  return (k0 * (k0 - 1)) / Math.max(1e-5, k1);
}

/**
 * Samples the top 2 biomes and smooth organic blend factor at world (x, z).
 * Returns { primaryIndex, secondaryIndex, primaryRegion, secondaryRegion, blendWeight, accentNoise }
 * blendWeight is in [0..0.5]: 0 = 100% primary, 0.5 = 50/50 border between primary & secondary.
 */
export function sampleBiomeAt(x, z, config) {
  const cfg = config || DEFAULT_WORLD_REGIONS_CONFIG;
  const regions = cfg.regions;
  const n = regions.length;
  if (n === 0) {
    return {
      primaryIndex: 0,
      secondaryIndex: 0,
      primaryRegion: DEFAULT_WORLD_REGIONS_CONFIG.regions[0],
      secondaryRegion: DEFAULT_WORLD_REGIONS_CONFIG.regions[0],
      blendWeight: 0,
      accentNoise: 0.5,
    };
  }

  const noiseScale = cfg.worldBounds?.defaultBlendNoiseScale || 0.016;
  const warpNoise = (fbm2D(x * noiseScale + 11.3, z * noiseScale - 7.1, 3) - 0.5) * 2;
  const accentNoise = fbm2D(x * 0.045 - 3.7, z * 0.045 + 19.2, 2);

  let bestIdx = 0;
  let secondIdx = 0;
  let bestScore = Infinity;
  let secondScore = Infinity;

  for (let i = 0; i < n; i++) {
    const r = regions[i];
    if (r.enabled === false) continue;
    const bw = r.blendWidth || cfg.worldBounds?.defaultBlendWidth || 38;
    const sdf = signedDistanceToRegion(x, z, r);
    // Organic border perturbation scaled to blendWidth
    const organicSdf = sdf + warpNoise * (bw * 0.62);
    // Small tie-breaker by sortOrder
    const score = organicSdf + (r.sortOrder || 0) * 0.001;

    if (score < bestScore) {
      secondScore = bestScore;
      secondIdx = bestIdx;
      bestScore = score;
      bestIdx = i;
    } else if (score < secondScore) {
      secondScore = score;
      secondIdx = i;
    }
  }

  const primaryRegion = regions[bestIdx] || regions[0];
  const secondaryRegion = regions[secondIdx] || primaryRegion;
  const blendWidth = Math.max(6, primaryRegion.blendWidth || cfg.worldBounds?.defaultBlendWidth || 38);
  const gap = Math.max(0, secondScore - bestScore);
  // Smoothstep from 0.5 at gap=0 to 0 at gap>=blendWidth
  const t = clamp(1 - gap / blendWidth, 0, 1);
  const blendWeight = 0.5 * t * t * (3 - 2 * t);

  return {
    primaryIndex: bestIdx,
    secondaryIndex: secondIdx,
    primaryRegion,
    secondaryRegion,
    blendWeight,
    accentNoise,
  };
}

/** Catmull-Rom spline sampling for smooth rivers */
export function sampleRiverPolyline(points, subdivisionsPerSeg = 10) {
  if (!Array.isArray(points) || points.length < 2) return [];
  const out = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];
    const steps = i === n - 2 ? subdivisionsPerSeg : subdivisionsPerSeg;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
  }
  out.push([points[n - 1][0], points[n - 1][1]]);
  return out;
}

/** Unique undirected road segments connecting region waypoints */
export function getWorldRoadSegments(config) {
  const cfg = config || DEFAULT_WORLD_REGIONS_CONFIG;
  const byId = new Map();
  for (const r of cfg.regions) {
    if (r.enabled !== false) byId.set(r.id, r);
  }
  const seen = new Set();
  const segs = [];
  for (const r of cfg.regions) {
    if (r.enabled === false) continue;
    for (const cid of r.connectedRegionIds || []) {
      const target = byId.get(cid);
      if (!target) continue;
      const key = r.id < cid ? `${r.id}|${cid}` : `${cid}|${r.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      segs.push({
        fromId: r.id,
        toId: cid,
        ax: r.waypoint.x,
        az: r.waypoint.z,
        bx: target.waypoint.x,
        bz: target.waypoint.z,
      });
    }
  }
  return segs;
}

function segmentIntersect2D(ax, az, bx, bz, cx, cz, dx, dz) {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const u = ((cx - ax) * rZ - (cz - az) * rX) / denom;
  const t = ((cx - ax) * sZ - (cz - az) * sX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: ax + t * rX, z: az + t * rZ, t, u };
  }
  return null;
}

/**
 * Automatically computes bridges wherever a road crosses a DEEP river,
 * merged with any manual bridges defined in config.waterways.bridges.
 */
export function computeWorldBridges(config) {
  const cfg = config || DEFAULT_WORLD_REGIONS_CONFIG;
  const roads = getWorldRoadSegments(cfg);
  const rivers = cfg.waterways?.rivers || [];
  const manual = cfg.waterways?.bridges || [];
  const result = manual.map((b) => ({ ...b, auto: false }));

  for (const rv of rivers) {
    if (rv.depth !== 'DEEP') continue;
    const poly = sampleRiverPolyline(rv.points, 8);
    if (poly.length < 2) continue;

    for (const road of roads) {
      for (let i = 0; i < poly.length - 1; i++) {
        const hit = segmentIntersect2D(
          road.ax,
          road.az,
          road.bx,
          road.bz,
          poly[i][0],
          poly[i][1],
          poly[i + 1][0],
          poly[i + 1][1]
        );
        if (!hit) continue;

        // Avoid duplicate bridges within 22m
        const dup = result.some((b) => Math.hypot(b.x - hit.x, b.z - hit.z) < 22);
        if (dup) continue;

        // Bridge runs perpendicular to the river segment (aligned with road direction)
        const rdx = poly[i + 1][0] - poly[i][0];
        const rdz = poly[i + 1][1] - poly[i][1];
        const riverAngle = Math.atan2(rdz, rdx);
        const perpAngle = riverAngle + Math.PI * 0.5;

        result.push({
          id: `auto_${rv.id}_${road.fromId}_${road.toId}`,
          x: Math.round(hit.x * 10) / 10,
          z: Math.round(hit.z * 10) / 10,
          angle: perpAngle,
          length: Math.max(16, (rv.width || 15) + 9),
          width: 6.4,
          auto: true,
        });
        break;
      }
    }
  }
  return result;
}

/** Distance from point (x, z) to road network */
export function distanceToRoadNetwork(x, z, roadSegments) {
  let minD = Infinity;
  for (let i = 0; i < roadSegments.length; i++) {
    const s = roadSegments[i];
    const vx = s.bx - s.ax;
    const vz = s.bz - s.az;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-4) continue;
    const t = clamp(((x - s.ax) * vx + (z - s.az) * vz) / lenSq, 0, 1);
    const px = s.ax + vx * t;
    const pz = s.az + vz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < minD) minD = d;
  }
  return minD;
}

export const BRIDGE_DECK_TOP_Y = 0.34;
export const BRIDGE_RAMP_LENGTH = 1.8;

export function getBridgeSurfaceAt(x, z, bridges) {
  if (!Array.isArray(bridges) || bridges.length === 0) {
    return { onBridge: false, elevationY: 0, bridge: null, localX: 0, localZ: 0 };
  }
  for (let i = 0; i < bridges.length; i++) {
    const b = bridges[i];
    const dx = x - b.x;
    const dz = z - b.z;
    const cos = Math.cos(-b.angle);
    const sin = Math.sin(-b.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const halfDeck = b.length * 0.5;
    const halfTotal = halfDeck + BRIDGE_RAMP_LENGTH;
    const halfW = Math.max(1.2, b.width * 0.5 - 0.08);
    const absLx = Math.abs(lx);
    if (absLx <= halfTotal && Math.abs(lz) <= halfW) {
      let elevationY = BRIDGE_DECK_TOP_Y;
      if (absLx > halfDeck) {
        const t = clamp(1 - (absLx - halfDeck) / BRIDGE_RAMP_LENGTH, 0, 1);
        elevationY = BRIDGE_DECK_TOP_Y * t;
      }
      return {
        onBridge: true,
        elevationY,
        bridge: b,
        localX: lx,
        localZ: lz,
      };
    }
  }
  return { onBridge: false, elevationY: 0, bridge: null, localX: 0, localZ: 0 };
}

export function isPointOnBridge(x, z, bridges, extraMargin = 0) {
  for (let i = 0; i < bridges.length; i++) {
    const b = bridges[i];
    const dx = x - b.x;
    const dz = z - b.z;
    const cos = Math.cos(-b.angle);
    const sin = Math.sin(-b.angle);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (
      Math.abs(lx) <= b.length * 0.5 + BRIDGE_RAMP_LENGTH + extraMargin &&
      Math.abs(lz) <= b.width * 0.5 + extraMargin
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Queries water state at (x, z):
 * - On bridge -> { inWater: false, onBridge: true, depth: 'NONE', slowFactor: 1, pushOutX: 0, pushOutZ: 0, bridgeElevationY }
 * - In SHALLOW river/lake -> { inWater: true, onBridge: false, depth: 'SHALLOW', slowFactor, pushOutX: 0, pushOutZ: 0, bridgeElevationY: 0 }
 * - In DEEP river/lake -> { inWater: true, onBridge: false, depth: 'DEEP', slowFactor: 1, pushOutX, pushOutZ, bridgeElevationY: 0 }
 */
export function sampleWaterAt(x, z, config, cachedPolylines, cachedBridges) {
  const bridges = cachedBridges || computeWorldBridges(config);
  const bridgeHit = getBridgeSurfaceAt(x, z, bridges);
  if (bridgeHit.onBridge) {
    return {
      inWater: false,
      onBridge: true,
      depth: 'NONE',
      slowFactor: 1.0,
      pushOutX: 0,
      pushOutZ: 0,
      bridgeElevationY: bridgeHit.elevationY,
    };
  }

  const rivers = config?.waterways?.rivers || [];
  let shallowSlow = 1.0;
  let inShallow = false;

  for (let rIdx = 0; rIdx < rivers.length; rIdx++) {
    const rv = rivers[rIdx];
    const poly = cachedPolylines ? cachedPolylines[rIdx] : sampleRiverPolyline(rv.points, 8);
    if (!poly || poly.length < 2) continue;
    const halfW = (rv.width || 12) * 0.5;
    let bestD = Infinity;
    let bestNx = 0;
    let bestNz = 0;

    for (let i = 0; i < poly.length - 1; i++) {
      const ax = poly[i][0];
      const az = poly[i][1];
      const bx = poly[i + 1][0];
      const bz = poly[i + 1][1];
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-6 ? clamp(((x - ax) * vx + (z - az) * vz) / lenSq, 0, 1) : 0;
      const px = ax + vx * t;
      const pz = az + vz * t;
      const dx = x - px;
      const dz = z - pz;
      const d = Math.hypot(dx, dz);
      if (d < bestD) {
        bestD = d;
        if (d > 1e-4) {
          bestNx = dx / d;
          bestNz = dz / d;
        } else {
          const len = Math.hypot(vx, vz) || 1;
          bestNx = -vz / len;
          bestNz = vx / len;
        }
      }
    }

    if (bestD < halfW) {
      if (rv.depth === 'DEEP') {
        const push = halfW - bestD + 0.15;
        return {
          inWater: true,
          onBridge: false,
          depth: 'DEEP',
          slowFactor: 1.0,
          pushOutX: bestNx * push,
          pushOutZ: bestNz * push,
        };
      }
      inShallow = true;
      shallowSlow = Math.min(shallowSlow, rv.slowFactor || 0.72);
    }
  }

  const lakes = config?.waterways?.lakes || [];
  for (let i = 0; i < lakes.length; i++) {
    const lk = lakes[i];
    const dx = x - lk.x;
    const dz = z - lk.z;
    const rad = -(lk.rotationDeg || 0) * (Math.PI / 180);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const rx = Math.max(4, lk.radiusX || 15);
    const rz = Math.max(4, lk.radiusZ || 15);
    const norm = Math.hypot(lx / rx, lz / rz);
    if (norm < 1.0) {
      if (lk.depth === 'DEEP') {
        // Push radially outward in local ellipse space, then rotate back
        const targetNorm = 1.015;
        let outLx;
        let outLz;
        if (norm < 0.001) {
          outLx = -rx * targetNorm;
          outLz = 0;
        } else {
          outLx = (lx / norm) * targetNorm;
          outLz = (lz / norm) * targetNorm;
        }
        const cosBack = Math.cos(-rad);
        const sinBack = Math.sin(-rad);
        const outDx = outLx * cosBack - outLz * sinBack;
        const outDz = outLx * sinBack + outLz * cosBack;
        return {
          inWater: true,
          onBridge: false,
          depth: 'DEEP',
          slowFactor: 1.0,
          pushOutX: outDx - dx,
          pushOutZ: outDz - dz,
        };
      }
      inShallow = true;
      shallowSlow = Math.min(shallowSlow, lk.slowFactor || 0.74);
    }
  }

  if (inShallow) {
    return {
      inWater: true,
      onBridge: false,
      depth: 'SHALLOW',
      slowFactor: shallowSlow,
      pushOutX: 0,
      pushOutZ: 0,
    };
  }

  return { inWater: false, onBridge: false, depth: 'NONE', slowFactor: 1.0, pushOutX: 0, pushOutZ: 0 };
}

/**
 * Samples raw water body geometry at (x, z) IGNORING bridges.
 * Used by aquatic/amphibious creature AI so:
 * - WATER creatures can swim underneath bridges and stay clamped inside rivers/lakes
 * - LAND creatures are cleanly pushed out of both SHALLOW and DEEP water (except when on a bridge)
 */
export function sampleWaterBodyAt(x, z, config, cachedPolylines, edgeInset = 0) {
  const rivers = config?.waterways?.rivers || [];
  let inWater = false;
  let depth = 'NONE';
  let slowFactor = 1.0;
  let pushOutX = 0;
  let pushOutZ = 0;
  let bestOutsideDist = Infinity;
  let pushInX = 0;
  let pushInZ = 0;
  let inwardNx = 0;
  let inwardNz = 0;

  for (let rIdx = 0; rIdx < rivers.length; rIdx++) {
    const rv = rivers[rIdx];
    const poly = cachedPolylines ? cachedPolylines[rIdx] : sampleRiverPolyline(rv.points, 8);
    if (!poly || poly.length < 2) continue;
    const rawHalfW = (rv.width || 12) * 0.5;
    const halfW = Math.max(1.2, rawHalfW - edgeInset);
    let bestD = Infinity;
    let bestNx = 0;
    let bestNz = 0;

    for (let i = 0; i < poly.length - 1; i++) {
      const ax = poly[i][0];
      const az = poly[i][1];
      const bx = poly[i + 1][0];
      const bz = poly[i + 1][1];
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-6 ? clamp(((x - ax) * vx + (z - az) * vz) / lenSq, 0, 1) : 0;
      const px = ax + vx * t;
      const pz = az + vz * t;
      const dx = x - px;
      const dz = z - pz;
      const d = Math.hypot(dx, dz);
      if (d < bestD) {
        bestD = d;
        if (d > 1e-4) {
          bestNx = dx / d;
          bestNz = dz / d;
        } else {
          const len = Math.hypot(vx, vz) || 1;
          bestNx = -vz / len;
          bestNz = vx / len;
        }
      }
    }

    if (bestD < halfW) {
      inWater = true;
      const push = rawHalfW - bestD + 0.05;
      if (rv.depth === 'DEEP' || depth !== 'DEEP') {
        depth = rv.depth === 'DEEP' ? 'DEEP' : 'SHALLOW';
        pushOutX = bestNx * push;
        pushOutZ = bestNz * push;
      }
      if (rv.depth !== 'DEEP') {
        slowFactor = Math.min(slowFactor, rv.slowFactor || 0.72);
      }
    } else {
      const outside = bestD - halfW;
      if (outside < bestOutsideDist) {
        bestOutsideDist = outside;
        const inward = outside + 0.02;
        pushInX = -bestNx * inward;
        pushInZ = -bestNz * inward;
        inwardNx = -bestNx;
        inwardNz = -bestNz;
      }
    }
  }

  const lakes = config?.waterways?.lakes || [];
  for (let i = 0; i < lakes.length; i++) {
    const lk = lakes[i];
    const dx = x - lk.x;
    const dz = z - lk.z;
    const rad = -(lk.rotationDeg || 0) * (Math.PI / 180);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const rawRx = Math.max(4, lk.radiusX || 15);
    const rawRz = Math.max(4, lk.radiusZ || 15);
    const rx = Math.max(2.0, rawRx - edgeInset);
    const rz = Math.max(2.0, rawRz - edgeInset);
    const norm = Math.hypot(lx / rx, lz / rz);
    const cosBack = Math.cos(-rad);
    const sinBack = Math.sin(-rad);

    if (norm < 1.0) {
      inWater = true;
      const rawNorm = Math.hypot(lx / rawRx, lz / rawRz);
      const targetNorm = 1.005;
      const outLx = rawNorm < 0.001 ? -rawRx * targetNorm : (lx / rawNorm) * targetNorm;
      const outLz = rawNorm < 0.001 ? 0 : (lz / rawNorm) * targetNorm;
      const outDx = outLx * cosBack - outLz * sinBack;
      const outDz = outLx * sinBack + outLz * cosBack;
      if (lk.depth === 'DEEP' || depth !== 'DEEP') {
        depth = lk.depth === 'DEEP' ? 'DEEP' : 'SHALLOW';
        pushOutX = outDx - dx;
        pushOutZ = outDz - dz;
      }
      if (lk.depth !== 'DEEP') {
        slowFactor = Math.min(slowFactor, lk.slowFactor || 0.74);
      }
    } else {
      const avgR = (rx + rz) * 0.5;
      const approxOutside = (norm - 1.0) * avgR;
      if (approxOutside < bestOutsideDist) {
        bestOutsideDist = approxOutside;
        const targetNorm = 0.998;
        const inLx = (lx / norm) * targetNorm;
        const inLz = (lz / norm) * targetNorm;
        const inDx = inLx * cosBack - inLz * sinBack;
        const inDz = inLx * sinBack + inLz * cosBack;
        pushInX = inDx - dx;
        pushInZ = inDz - dz;
        const pLen = Math.hypot(pushInX, pushInZ);
        if (pLen > 1e-5) {
          inwardNx = pushInX / pLen;
          inwardNz = pushInZ / pLen;
        }
      }
    }
  }

  return {
    inWater,
    depth,
    slowFactor,
    pushOutX,
    pushOutZ,
    pushInX,
    pushInZ,
    inwardNx,
    inwardNz,
    nearestWaterDist: inWater ? 0 : bestOutsideDist,
  };
}

export function validateWorldRegionsConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object') {
    return { valid: false, errors: ['Invalid config object'] };
  }
  const regions = Array.isArray(config.regions) ? config.regions : [];
  if (regions.length === 0) {
    errors.push('At least 1 region is required.');
  }
  const ids = new Set();
  for (const r of regions) {
    if (!r.id || !/^[a-z0-9_-]{2,40}$/.test(r.id)) {
      errors.push(`Invalid region id: ${String(r.id)}`);
    } else if (ids.has(r.id)) {
      errors.push(`Duplicate region id: ${r.id}`);
    }
    ids.add(r.id);
    if (!(r.width >= 30) || !(r.height >= 30)) {
      errors.push(`Region ${r.id} width/height must be >= 30m.`);
    }
    if (r.shape === 'POLYGON' && (!Array.isArray(r.polygonPoints) || r.polygonPoints.length < 3)) {
      errors.push(`Polygon region ${r.id} requires at least 3 vertices.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

const BOSS_ARENA_ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const DEFAULT_SHRINE_RADIUS = 12.0;
const DEFAULT_SHRINE_WALL_RADIUS = 15.2;

/**
 * Shared deterministic Boss Arena placement resolver used identically by
 * Client (`src/data/worldLayout.ts`) and Server (`server/roomSim.mjs`, `server/multiplayer.mjs`).
 *
 * Priority order (Open World SOLO / COOP):
 * 1. Explicit data-driven `worldRegions.regions[].bossSpawns` (up to 12)
 * 2. Regions with `hasBossArena: true` (offset `[centerX + 26, centerZ - 22]`)
 * 3. Legacy geometric 1-5 arena layout (also used for PvP & Tutorial)
 */
export function computeBossArenaSpecs(
  worldRegions,
  {
    mode = 'COOP',
    playerCount = 1,
    halfSize = 108,
    tutorialMode = false,
    coopBossCount = 5,
    bossCountOverride = null,
  } = {}
) {
  const clampedPlayers = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  const count = tutorialMode
    ? 1
    : mode === 'PVP'
    ? clampedPlayers >= 5
      ? 3
      : clampedPlayers >= 3
      ? 2
      : 1
    : Math.max(1, Math.min(5, Math.round(bossCountOverride || coopBossCount || 5)));

  const maxEdge = Math.max(20, halfSize - 18.5);
  const regions = Array.isArray(worldRegions?.regions) ? worldRegions.regions : [];

  // 1. Data-driven Boss Spawns from Region Boss Rules (Open World SOLO/COOP)
  if (!tutorialMode && mode !== 'PVP') {
    const explicitArenas = [];
    for (let ri = 0; ri < regions.length; ri++) {
      const r = regions[ri];
      if (!r || !r.enabled) continue;
      if (Array.isArray(r.bossSpawns) && r.bossSpawns.length > 0) {
        for (let bi = 0; bi < r.bossSpawns.length; bi++) {
          const bs = r.bossSpawns[bi];
          if (!bs || !bs.enabled) continue;
          const idx = explicitArenas.length;
          const rawX = Number(bs.arenaX);
          const rawZ = Number(bs.arenaZ);
          const bx = Math.max(-maxEdge, Math.min(maxEdge, Number((Number.isFinite(rawX) ? rawX : 0).toFixed(1))));
          const bz = Math.max(-maxEdge, Math.min(maxEdge, Number((Number.isFinite(rawZ) ? rawZ : 0).toFixed(1))));
          const rad = Math.max(10, Math.min(34, Number(bs.arenaRadius) || DEFAULT_SHRINE_RADIUS));
          explicitArenas.push({
            arenaId: `boss-${idx + 1}`,
            index: idx,
            romanNumeral: BOSS_ARENA_ROMAN_NUMERALS[idx] ?? String(idx + 1),
            center: [bx, bz],
            radius: rad,
            wallRadius: Math.max(rad - 1.0, 9.0),
            regionId: r.id,
            creatureId: bs.creatureId || undefined,
            customName: bs.customNameOverride?.vi || bs.customNameOverride?.en || undefined,
            hpMult: Number.isFinite(Number(bs.hpMult)) ? Number(bs.hpMult) : undefined,
            atkMult: Number.isFinite(Number(bs.atkMult)) ? Number(bs.atkMult) : undefined,
            respawnSec: Number.isFinite(Number(bs.respawnSec)) ? Number(bs.respawnSec) : undefined,
          });
        }
      }
    }
    if (explicitArenas.length > 0) {
      return explicitArenas.slice(0, 12);
    }
  }

  // 2. Legacy region-level `hasBossArena` or geometric 1-5 layout
  let centers;
  const bossRegions =
    !tutorialMode && mode !== 'PVP'
      ? regions.filter((r) => r && r.enabled && r.hasBossArena)
      : [];

  if (bossRegions.length > 0 && count > 1) {
    centers = bossRegions.slice(0, Math.min(5, count)).map((r) => {
      const bx = Math.max(-maxEdge, Math.min(maxEdge, Math.round((r.centerX || 0) + 26)));
      const bz = Math.max(-maxEdge, Math.min(maxEdge, Math.round((r.centerZ || 0) - 22)));
      return [bx, bz];
    });
  } else if (count === 1) {
    const northZ = tutorialMode
      ? -27.5
      : -Math.min(maxEdge - 2, Math.max(27.5, Math.round(halfSize * 0.56)));
    centers = [[0, Number(northZ.toFixed(1))]];
  } else if (count === 2) {
    const cx = Math.min(maxEdge - 2, Math.max(21, Math.round(halfSize * 0.44)));
    const cz = -Math.min(maxEdge - 1, Math.max(22, Math.round(halfSize * 0.46)));
    centers = [
      [-cx, cz],
      [cx, cz],
    ];
  } else if (count === 3) {
    const northZ = -Math.min(maxEdge - 2, Math.round(halfSize * 0.58));
    const sideX = Math.min(maxEdge - 2, Math.round(halfSize * 0.56));
    const southZ = Math.min(maxEdge - 4, Math.round(halfSize * 0.3));
    centers = [
      [0, northZ],
      [-sideX, southZ],
      [sideX, southZ],
    ];
  } else {
    const northZ = -Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.48)));
    const sideX = Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.62)));
    const sideZ = -Math.round(halfSize * 0.16);
    const southX = Math.min(maxEdge - 4, Math.max(26, Math.round(halfSize * 0.54)));
    const southZ = Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.54)));
    const allFive = [
      [0, northZ],
      [-sideX, sideZ],
      [sideX, sideZ],
      [-southX, southZ],
      [southX, southZ],
    ];
    centers = allFive.slice(0, Math.min(5, count));
  }

  return centers.map((center, index) => ({
    arenaId: `boss-${index + 1}`,
    index,
    romanNumeral: BOSS_ARENA_ROMAN_NUMERALS[index] ?? String(index + 1),
    center,
    radius: DEFAULT_SHRINE_RADIUS,
    wallRadius: DEFAULT_SHRINE_WALL_RADIUS,
  }));
}
