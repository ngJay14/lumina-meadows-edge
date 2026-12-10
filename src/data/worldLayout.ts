import {
  BossArena,
  ForgeAltarPlacement,
  GameMode,
  MudPuddle,
  SmokeCloudEntity,
  ZoneId,
} from '../types/game';
import { getBossArenaCountForMode } from './difficulty';
import { getLiveGameConfig } from './gameConfig';
import {
  canPlaceLiveSolidPropAt,
  getCachedRoadSegments,
  getLiveWorldRegions,
  sampleLiveBiomeAt,
} from './worldRegionsStore';
import { distanceToRoadNetwork } from '../../shared/worldRegions.mjs';

/** Legacy default constant; use getActiveWorldHalfSize() for dynamic player-scaled map width */
export const WORLD_HALF_SIZE = 40;
export const SHRINE_CENTER: [number, number] = [0, -27.5];
export const SHRINE_RADIUS = 13.5;
export const SHRINE_WALL_RADIUS = 14.8;
export const PLAYER_SPAWN: [number, number, number] = [0, 0.9, 29];
export const START_CHEST_POS: [number, number, number] = [5.2, 0, 26.5];
export const SIGNPOST_POS: [number, number, number] = [-4.2, 0, 25.5];

export const BUSH_REVEAL_DISTANCE = 2.6;
export const PLAYER_BODY_RADIUS = 0.62;
export const STEALTH_BREAK_DURATION_MS = 3000;

/** Randomized Blender stealth bush scale range & normalized base canopy radius */
export const BUSH_MIN_SCALE = 0.85;
export const BUSH_MAX_SCALE = 1.55;
export const BUSH_BASE_RADIUS = 1.85;

/** Natural mud puddle sizing & safe-spacing constraints (varied small, medium & large puddles) */
export const MUD_MIN_SCALE = 0.6;
export const MUD_MAX_SCALE = 1.95;
export const MUD_BASE_RADIUS = 1.35; // Matches ~2.7m diameter in mud_puddle.glb
export const MUD_MIN_INTER_DIST = 8.0;
export const MUD_SPAWN_SAFE_RADIUS = 6.0;

/**
 * Dynamic map half-size:
 * - Solo Open World: admin-configurable `soloHalfSize` (default 108m -> 216x216m)
 * - Co-op Open World: admin-configurable `coopBaseHalfSize + (players - 1) * coopHalfSizePerPlayer`
 * - Battle Royale Arena (PVP): `baseHalfSize + (players - 1) * halfSizePerPlayer`
 */
export function getWorldHalfSizeForPlayers(playerCount: number, mode: GameMode = 'SOLO'): number {
  const cfg = getLiveGameConfig().map;
  const bounds = getLiveWorldRegions().worldBounds;
  const clamped = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  if (mode === 'PVP') {
    return cfg.baseHalfSize + (clamped - 1) * cfg.halfSizePerPlayer;
  }
  if (mode === 'SOLO') {
    return Math.max(100, Math.min(600, bounds?.soloHalfSize ?? cfg.soloHalfSize));
  }
  const coopBase = bounds?.coopBaseHalfSize ?? cfg.coopBaseHalfSize;
  const coopPer = bounds?.coopHalfSizePerPlayer ?? cfg.coopHalfSizePerPlayer;
  return Math.max(100, Math.min(600, coopBase + (clamped - 1) * coopPer));
}

export function getRoadCenterX(z: number): number {
  const raw = Math.sin(z * 0.13 + 0.4) * 5.2;
  const topFade = clamp01((24 - z) / 8);
  const bottomFade = clamp01((z - -15) / 7);
  return raw * topFade * bottomFade;
}

export function getRoadHalfWidth(z: number): number {
  if (z > 21) return 3.6;
  return 2.65;
}

export function isOnRoad(x: number, z: number, extraMargin = 0): boolean {
  if (z <= 33 && z >= -15.5) {
    const cx = getRoadCenterX(z);
    const half = getRoadHalfWidth(z) + extraMargin;
    if (Math.abs(x - cx) <= half) return true;
  }
  const segs = getCachedRoadSegments();
  if (segs.length > 0 && distanceToRoadNetwork(x, z, segs) <= 2.9 + extraMargin) {
    return true;
  }
  return false;
}

export function isInWorldWater(x: number, z: number, footprintRadius = 1.2): boolean {
  return !canPlaceLiveSolidPropAt(x, z, footprintRadius);
}

function passesBiomePropWeight(
  x: number,
  z: number,
  key: keyof ReturnType<typeof sampleLiveBiomeAt>['primaryRegion']['propWeights'],
  rng: () => number,
  isPvp: boolean
): boolean {
  if (isPvp) return true;
  const w = sampleLiveBiomeAt(x, z).primaryRegion.propWeights[key] ?? 1.0;
  if (w <= 0.01) return false;
  if (w >= 1.45) return true;
  return rng() <= w / 1.45;
}

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V'] as const;

export interface OpenWorldBossMeta {
  arenaId: string;
  bossName: string;
  zoneNameVi: string;
  zoneNameEn: string;
  hpTierMult: number;
  atkTierMult: number;
  accentColor: string;
}

export const OPEN_WORLD_BOSS_META: OpenWorldBossMeta[] = [
  {
    arenaId: 'boss-1',
    bossName: 'Ancient Forest Guardian I',
    zoneNameVi: 'Đền Cổ Phía Bắc',
    zoneNameEn: 'North Spirit Shrine',
    hpTierMult: 1.0,
    atkTierMult: 1.0,
    accentColor: '#34d399',
  },
  {
    arenaId: 'boss-2',
    bossName: 'Elder Root Warden II',
    zoneNameVi: 'Rừng Sồi Phía Tây',
    zoneNameEn: 'Western Oak Grove',
    hpTierMult: 1.18,
    atkTierMult: 1.1,
    accentColor: '#38bdf8',
  },
  {
    arenaId: 'boss-3',
    bossName: 'Blighted Grove Titan III',
    zoneNameVi: 'Tàn Tích Phía Đông',
    zoneNameEn: 'Eastern Ruin Arch',
    hpTierMult: 1.35,
    atkTierMult: 1.2,
    accentColor: '#a855f7',
  },
  {
    arenaId: 'boss-4',
    bossName: 'Mossbound Colossus IV',
    zoneNameVi: 'Đầm Nấm Tây Nam',
    zoneNameEn: 'Southwest Hollow',
    hpTierMult: 1.55,
    atkTierMult: 1.3,
    accentColor: '#f59e0b',
  },
  {
    arenaId: 'boss-5',
    bossName: 'Shadowheart Sovereign V',
    zoneNameVi: 'Thánh Địa Đông Nam',
    zoneNameEn: 'Southeast Sanctum',
    hpTierMult: 1.8,
    atkTierMult: 1.4,
    accentColor: '#f43f5e',
  },
];

/**
 * Computes Boss Arena placements based on mode, playerCount & map halfSize:
 * - Solo & Co-op (Open World): 5 distinct Boss Sanctums spread across North, West, East, SW, SE
 * - Tutorial: 1 classic Arena at North [0, -27.5]
 * - PvP: 1–3 Arenas scaled by player count (unchanged)
 */
export function computeBossArenasForWorld(
  mode: GameMode,
  playerCount: number,
  halfSize: number,
  tutorialMode = false
): BossArena[] {
  const count = getBossArenaCountForMode(mode, playerCount, tutorialMode);
  const maxEdge = Math.max(20, halfSize - 18.5);

  const worldRegions = getLiveWorldRegions();

  // Data-driven Boss Spawns from Region Boss Rules (Open World SOLO/COOP)
  if (!tutorialMode && mode !== 'PVP') {
    const explicitArenas: BossArena[] = [];
    for (const r of worldRegions.regions) {
      if (!r.enabled) continue;
      if (Array.isArray(r.bossSpawns) && r.bossSpawns.length > 0) {
        for (const bs of r.bossSpawns) {
          if (!bs.enabled) continue;
          const idx = explicitArenas.length;
          const bx = Math.max(-maxEdge, Math.min(maxEdge, Number(bs.arenaX.toFixed(1))));
          const bz = Math.max(-maxEdge, Math.min(maxEdge, Number(bs.arenaZ.toFixed(1))));
          const rad = Math.max(10, Math.min(34, bs.arenaRadius || SHRINE_RADIUS));
          explicitArenas.push({
            arenaId: `boss-${idx + 1}`,
            index: idx,
            romanNumeral: ROMAN_NUMERALS[idx] ?? String(idx + 1),
            center: [bx, bz],
            radius: rad,
            wallRadius: Math.max(rad - 1.0, 9.0),
            isAwakened: false,
            isCleared: false,
            regionId: r.id,
            creatureId: bs.creatureId,
            customName: bs.customNameOverride?.vi || bs.customNameOverride?.en || undefined,
            hpMult: bs.hpMult,
            atkMult: bs.atkMult,
            respawnSec: bs.respawnSec,
          });
        }
      }
    }
    if (explicitArenas.length > 0) {
      return explicitArenas.slice(0, 12);
    }
  }

  let centers: [number, number][];
  const bossRegions =
    !tutorialMode && mode !== 'PVP'
      ? worldRegions.regions.filter((r) => r.enabled && r.hasBossArena)
      : [];

  if (bossRegions.length > 0 && count > 1) {
    centers = bossRegions.slice(0, Math.min(5, count)).map((r) => {
      // Offset boss arena slightly away from region waypoint so they don't overlap
      const bx = Math.max(-maxEdge, Math.min(maxEdge, Math.round(r.centerX + 26)));
      const bz = Math.max(-maxEdge, Math.min(maxEdge, Math.round(r.centerZ - 22)));
      return [bx, bz] as [number, number];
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
    // 4 or 5 Open World Boss Sanctums (North, West, East, South-West, South-East)
    const northZ = -Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.48)));
    const sideX = Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.62)));
    const sideZ = -Math.round(halfSize * 0.16);
    const southX = Math.min(maxEdge - 4, Math.max(26, Math.round(halfSize * 0.54)));
    const southZ = Math.min(maxEdge - 2, Math.max(28, Math.round(halfSize * 0.54)));
    const allFive: [number, number][] = [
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
    romanNumeral: ROMAN_NUMERALS[index] ?? String(index + 1),
    center,
    radius: SHRINE_RADIUS,
    wallRadius: SHRINE_WALL_RADIUS,
    isAwakened: false,
    isCleared: false,
  }));
}

// Active Boss Arenas mirror (updated before procedural generation & on setActiveWorld)
let activeBossArenas: BossArena[] = computeBossArenasForWorld('SOLO', 1, 108, false);

export function getActiveBossArenas(): BossArena[] {
  return activeBossArenas;
}

export function getBossArenaAtPoint(x: number, z: number, extraMargin = 0): BossArena | null {
  for (let i = 0; i < activeBossArenas.length; i++) {
    const a = activeBossArenas[i];
    const dx = x - a.center[0];
    const dz = z - a.center[1];
    const r = a.radius + extraMargin;
    if (dx * dx + dz * dz <= r * r) return a;
  }
  return null;
}

export function isInShrine(x: number, z: number, extraMargin = 0): boolean {
  return getBossArenaAtPoint(x, z, extraMargin) !== null;
}

export function isInStartClearing(x: number, z: number, extraMargin = 0): boolean {
  const dx = x - 0;
  const dz = z - 27.5;
  const r = 8.2 + extraMargin;
  return dx * dx + dz * dz <= r * r;
}

export function getZoneForPosition(x: number, z: number): ZoneId {
  if (isInShrine(x, z, 2.0) || (activeBossArenas.length === 1 && z < -15)) {
    return 'SPIRIT_SHRINE';
  }
  if (z >= 20) {
    return 'START_CLEARING';
  }
  return 'MEADOW_ROAD';
}

export const ZONE_LABELS: Record<ZoneId, { title: string; subtitle: string }> = {
  START_CLEARING: {
    title: 'START CLEARING',
    subtitle: 'Safe Haven',
  },
  MEADOW_ROAD: {
    title: 'MEADOW ROAD',
    subtitle: 'Whispering Wilds',
  },
  SPIRIT_SHRINE: {
    title: 'SPIRIT SHRINE',
    subtitle: 'Ancient Sanctum',
  },
};

export interface PropPlacement {
  id: string;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  variant: number;
}

export interface StealthBush {
  id: string;
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  radius: number;
}

export type ObstacleKind =
  | 'TREE'
  | 'ROCK'
  | 'FENCE'
  | 'LANTERN'
  | 'PILLAR'
  | 'CHEST'
  | 'SIGNPOST'
  | 'FORGE'
  | 'WIND_SHRINE';

export interface ObstacleCircle {
  x: number;
  z: number;
  radius: number;
  kind: ObstacleKind;
}

export interface WorldPropsData {
  seed: number;
  trees: PropPlacement[];
  oakTrees: PropPlacement[];
  rocks: PropPlacement[];
  ruinArches: PropPlacement[];
  mushrooms: PropPlacement[];
  flowerBushes: PropPlacement[];
  fences: PropPlacement[];
  lanterns: PropPlacement[];
  shrinePillars: PropPlacement[];
}

export interface ExplosivePodSpawn {
  id: string;
  x: number;
  z: number;
}

export interface WindShrineSpawn {
  id: string;
  x: number;
  z: number;
  rotationY: number;
}

export interface ActiveWorldBundle {
  seed: number;
  halfSize: number;
  playerCount: number;
  bossArenas: BossArena[];
  props: WorldPropsData;
  bushes: StealthBush[];
  mudPuddles: MudPuddle[];
  forgeAltars: ForgeAltarPlacement[];
  windShrines: WindShrineSpawn[];
  explosivePods: ExplosivePodSpawn[];
  obstacles: ObstacleCircle[];
}

interface PlacedFootprint {
  x: number;
  z: number;
  radius: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Guarantees zero visual/physics overlap AND generous navigable spacing between ALL world props.
 */
function canPlaceFootprint(
  x: number,
  z: number,
  radius: number,
  minExtraGap: number,
  placed: PlacedFootprint[]
): boolean {
  for (let i = 0; i < placed.length; i++) {
    const p = placed[i];
    const minDist = radius + p.radius + minExtraGap;
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < minDist * minDist) {
      return false;
    }
  }
  return true;
}

function buildObstaclesForWorld(
  props: WorldPropsData,
  includeStartClearingProps: boolean,
  forgeAltars: ForgeAltarPlacement[],
  windShrines: WindShrineSpawn[],
  bossArenas: BossArena[]
): ObstacleCircle[] {
  const obstacles: ObstacleCircle[] = [];

  for (const t of props.trees) {
    obstacles.push({
      x: t.position[0],
      z: t.position[2],
      radius: 0.48 * t.scale,
      kind: 'TREE',
    });
  }

  for (const oak of props.oakTrees) {
    obstacles.push({
      x: oak.position[0],
      z: oak.position[2],
      radius: 0.56 * oak.scale,
      kind: 'TREE',
    });
  }

  for (const arch of props.ruinArches) {
    const cos = Math.cos(arch.rotationY);
    const sin = Math.sin(arch.rotationY);
    const span = 1.65 * arch.scale;
    obstacles.push({
      x: arch.position[0] - cos * span,
      z: arch.position[2] + sin * span,
      radius: 0.52 * arch.scale,
      kind: 'PILLAR',
    });
    obstacles.push({
      x: arch.position[0] + cos * span,
      z: arch.position[2] - sin * span,
      radius: 0.52 * arch.scale,
      kind: 'PILLAR',
    });
  }

  for (const r of props.rocks) {
    obstacles.push({
      x: r.position[0],
      z: r.position[2],
      radius: 0.88 * r.scale,
      kind: 'ROCK',
    });
  }

  for (const f of props.fences) {
    const sin = Math.sin(f.rotationY);
    const cos = Math.cos(f.rotationY);
    for (const localZ of [-0.85, 0, 0.85]) {
      obstacles.push({
        x: f.position[0] + sin * localZ,
        z: f.position[2] + cos * localZ,
        radius: 0.34,
        kind: 'FENCE',
      });
    }
  }

  for (const l of props.lanterns) {
    obstacles.push({
      x: l.position[0],
      z: l.position[2],
      radius: 0.24,
      kind: 'LANTERN',
    });
  }

  for (const p of props.shrinePillars) {
    obstacles.push({
      x: p.position[0],
      z: p.position[2],
      radius: 0.72,
      kind: 'PILLAR',
    });
  }

  // Boss Spirit Shrine Altars (1-3 arenas depending on playerCount & mode!)
  for (const arena of bossArenas) {
    obstacles.push({
      x: arena.center[0],
      z: arena.center[1] - 9.8,
      radius: 1.65,
      kind: 'PILLAR',
    });
  }

  if (includeStartClearingProps) {
    obstacles.push({
      x: START_CHEST_POS[0],
      z: START_CHEST_POS[2],
      radius: 0.68,
      kind: 'CHEST',
    });
    obstacles.push({
      x: SIGNPOST_POS[0],
      z: SIGNPOST_POS[2],
      radius: 0.28,
      kind: 'SIGNPOST',
    });
  }

  for (const fa of forgeAltars) {
    obstacles.push({
      x: fa.x,
      z: fa.z,
      radius: 1.48,
      kind: 'FORGE',
    });
  }

  for (const ws of windShrines) {
    obstacles.push({
      x: ws.x,
      z: ws.z,
      radius: 0.68,
      kind: 'WIND_SHRINE',
    });
  }

  return obstacles;
}

function populateFixedLandmarks(
  seed: number,
  rng: () => number,
  isPvp: boolean,
  placed: PlacedFootprint[],
  reservedSpawns: [number, number, number][],
  bossArenas: BossArena[]
): {
  fences: PropPlacement[];
  lanterns: PropPlacement[];
  shrinePillars: PropPlacement[];
} {
  const fences: PropPlacement[] = [];
  const lanterns: PropPlacement[] = [];
  const shrinePillars: PropPlacement[] = [];

  // Reserve EVERY Boss Shrine Altar + Start Clearing props + Player Spawns first so nothing overlaps them
  for (const arena of bossArenas) {
    placed.push({ x: arena.center[0], z: arena.center[1] - 9.8, radius: 2.2 });
  }

  if (!isPvp) {
    placed.push({ x: START_CHEST_POS[0], z: START_CHEST_POS[2], radius: 1.8 });
    placed.push({ x: SIGNPOST_POS[0], z: SIGNPOST_POS[2], radius: 1.6 });
    placed.push({ x: PLAYER_SPAWN[0], z: PLAYER_SPAWN[2], radius: 2.5 });
  }

  for (const sp of reservedSpawns) {
    placed.push({ x: sp[0], z: sp[2], radius: 3.2 });
  }

  // Boss Shrine Ruined Pillars around EVERY Boss Arena (entrance faces map center [0,0]!)
  const pillarCount = 12;
  for (const arena of bossArenas) {
    const cx = arena.center[0];
    const cz = arena.center[1];
    const entryAngle = Math.atan2(0 - cz, 0 - cx);
    for (let i = 0; i < pillarCount; i++) {
      const angle = (i / pillarCount) * Math.PI * 2;
      let diff = angle - entryAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < 0.36) continue; // Open entrance facing inward toward the meadow!

      const px = cx + Math.cos(angle) * (arena.radius + 1.2);
      const pz = cz + Math.sin(angle) * (arena.radius + 1.2);

      shrinePillars.push({
        id: `pillar-${seed}-${arena.arenaId}-${i}`,
        position: [Number(px.toFixed(2)), 0, Number(pz.toFixed(2))],
        rotationY: -angle,
        scale: 0.85 + (i % 3) * 0.28,
        variant: i % 3,
      });
      placed.push({ x: px, z: pz, radius: 1.35 });
    }
  }

  // Meadow Road Fences & Lanterns (spaced cleanly without overlapping each other)
  const fenceZs = [18.5, 13.5, 7.5, -3.0, -8.0];
  fenceZs.forEach((z, idx) => {
    if (rng() < 0.15) return;
    const cx = getRoadCenterX(z);
    const side = idx % 2 === 0 ? 1 : -1;
    const nextCx = getRoadCenterX(z - 2.5);
    const angle = Math.atan2(nextCx - cx, -2.5);
    const fx = cx + side * 4.0;
    if (!canPlaceFootprint(fx, z, 1.35, 1.2, placed)) return;
    fences.push({
      id: `fence-${seed}-${idx}`,
      position: [fx, 0, z],
      rotationY: angle,
      scale: 1,
      variant: 0,
    });
    placed.push({ x: fx, z, radius: 1.45 });
  });

  const lanternZs = [22, 11.5, 1.5, -9.5, -14.5];
  lanternZs.forEach((z, idx) => {
    const cx = getRoadCenterX(z);
    const side = idx % 2 === 0 ? -1 : 1;
    const lx = cx + side * 3.8;
    if (!canPlaceFootprint(lx, z, 0.9, 1.4, placed)) return;
    lanterns.push({
      id: `lantern-${seed}-${idx}`,
      position: [lx, 0, z],
      rotationY: side > 0 ? Math.PI : 0,
      scale: 1,
      variant: 0,
    });
    placed.push({ x: lx, z, radius: 1.05 });
  });

  return { fences, lanterns, shrinePillars };
}

function canPlaceMudPuddle(
  x: number,
  z: number,
  radius: number,
  isPvp: boolean,
  reservedSpawns: [number, number, number][],
  mudPuddles: MudPuddle[],
  placed: PlacedFootprint[]
): boolean {
  // Never overlap rivers, lakes, shorelines, or bridges
  if (!isPvp && isInWorldWater(x, z, radius + 0.6)) return false;
  // Never overlap Meadow Road (margin scales with puddle radius so large puddles stay clear)
  if (isOnRoad(x, z, 1.8 + radius)) return false;
  // Never spawn in Start Clearing or within 6m of player spawn in PvE
  if (!isPvp) {
    if (isInStartClearing(x, z, 1.2 + radius)) return false;
    if (Math.hypot(x - PLAYER_SPAWN[0], z - PLAYER_SPAWN[2]) < MUD_SPAWN_SAFE_RADIUS + radius) {
      return false;
    }
  }
  // Never spawn within 6m of any reserved spawn (PvP / Co-op)
  for (let i = 0; i < reservedSpawns.length; i++) {
    const sp = reservedSpawns[i];
    if (Math.hypot(x - sp[0], z - sp[2]) < MUD_SPAWN_SAFE_RADIUS + radius) {
      return false;
    }
  }
  // Never spawn inside Spirit Shrine or right in front of its southern entrance
  if (isInShrine(x, z, 3.8 + radius)) return false;
  if (
    Math.abs(x - SHRINE_CENTER[0]) < 4.5 + radius &&
    z > SHRINE_CENTER[1] &&
    z < SHRINE_CENTER[1] + SHRINE_RADIUS + 5.5 + radius
  ) {
    return false;
  }
  // Maintain minimum 8m center-to-center distance (and generous edge gap for large puddles)
  for (let i = 0; i < mudPuddles.length; i++) {
    const m = mudPuddles[i];
    const minDist = Math.max(MUD_MIN_INTER_DIST, radius + m.radius + 3.0);
    const dx = x - m.x;
    const dz = z - m.z;
    if (dx * dx + dz * dz < minDist * minDist) return false;
  }
  // Keep clear of all placed landmarks/bushes/props
  return canPlaceFootprint(x, z, radius, 2.0, placed);
}

function generateNaturalMudPuddles(
  seed: number,
  rng: () => number,
  maxCoord: number,
  isPvp: boolean,
  reservedSpawns: [number, number, number][],
  placed: PlacedFootprint[]
): MudPuddle[] {
  // Low density (~10-15% of environment prop density): strictly 4 to 6 puddles per map
  // Guaranteed mix of SMALL (0.60-0.85), MEDIUM (1.00-1.32), and LARGE (1.52-1.95) puddles!
  const targetMud = 4 + Math.floor(rng() * 3); // 4, 5, or 6
  const sizeTiers: Array<[number, number]> = [
    [1.52, 1.95], // Large swamp mire (~4.1m - 5.3m)
    [0.6, 0.85],  // Small mud patch (~1.6m - 2.3m)
    [1.0, 1.32],  // Medium puddle (~2.7m - 3.6m)
    [1.48, 1.88], // Second Large mire
    [0.62, 0.88], // Second Small patch
    [0.98, 1.35], // Second Medium puddle
  ];
  // Shuffle tier order deterministically per seed (while keeping large puddles placed early for clean fit)
  const mudPuddles: MudPuddle[] = [];
  let attempts = 0;

  while (mudPuddles.length < targetMud && attempts < 280) {
    attempts++;
    const [minS, maxS] = sizeTiers[mudPuddles.length % sizeTiers.length];
    const scale = Number((minS + rng() * (maxS - minS)).toFixed(2));
    const radius = Number((MUD_BASE_RADIUS * scale).toFixed(2));
    const x = (rng() * 2 - 1) * (maxCoord - Math.max(2.6, radius + 1.0));
    const z = (rng() * 2 - 1) * (maxCoord - Math.max(2.6, radius + 1.0));

    if (!canPlaceMudPuddle(x, z, radius, isPvp, reservedSpawns, mudPuddles, placed)) {
      continue;
    }

    mudPuddles.push({
      id: `mud-${seed}-${mudPuddles.length + 1}`,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      scale,
      rotationY: Number((rng() * Math.PI * 2).toFixed(3)),
      radius,
    });
    placed.push({ x, z, radius });
  }

  return mudPuddles;
}

function generateInteractiveLandmarks(
  seed: number,
  rng: () => number,
  maxCoord: number,
  isPvp: boolean,
  reservedSpawns: [number, number, number][],
  placed: PlacedFootprint[]
): {
  forgeAltars: ForgeAltarPlacement[];
  windShrines: WindShrineSpawn[];
  explosivePods: ExplosivePodSpawn[];
} {
  const forgeAltars: ForgeAltarPlacement[] = [];
  const windShrines: WindShrineSpawn[] = [];
  const explosivePods: ExplosivePodSpawn[] = [];

  const farFromSpawns = (x: number, z: number, minDist: number) => {
    if (!isPvp && Math.hypot(x - PLAYER_SPAWN[0], z - PLAYER_SPAWN[2]) < minDist) return false;
    for (let i = 0; i < reservedSpawns.length; i++) {
      if (Math.hypot(x - reservedSpawns[i][0], z - reservedSpawns[i][2]) < minDist) return false;
    }
    return true;
  };

  // 1. Forge Altars (2-4 well-spaced across expanded Open World)
  const forgeCandidates: [number, number][] = [
    [getRoadCenterX(9) + 5.4, 9],
    [getRoadCenterX(-5) - 5.6, -5],
    [-Math.round(maxCoord * 0.42), Math.round(maxCoord * 0.22)],
    [Math.round(maxCoord * 0.42), -Math.round(maxCoord * 0.14)],
    [-Math.round(maxCoord * 0.34), -Math.round(maxCoord * 0.36)],
    [Math.round(maxCoord * 0.34), Math.round(maxCoord * 0.34)],
    [getRoadCenterX(17) - 5.5, 17],
    [0, 6],
  ];
  const targetForges = isPvp ? (maxCoord >= 56 ? 3 : 2) : maxCoord >= 95 ? 4 : 2;
  for (const [fx, fz] of forgeCandidates) {
    if (forgeAltars.length >= targetForges) break;
    if (!isPvp && isInWorldWater(fx, fz, 2.2)) continue;
    if (isInShrine(fx, fz, 4.5)) continue;
    if (!farFromSpawns(fx, fz, 5.0)) continue;
    if (!canPlaceFootprint(fx, fz, 1.8, 2.2, placed)) continue;
    forgeAltars.push({
      id: `forge-${seed}-${forgeAltars.length + 1}`,
      x: Number(fx.toFixed(2)),
      z: Number(fz.toFixed(2)),
      rotationY: Number((rng() * Math.PI * 2).toFixed(3)),
    });
    placed.push({ x: fx, z: fz, radius: 1.9 });
  }
  // Fallback search if candidate slots were occupied
  let attempts = 0;
  while (forgeAltars.length < 1 && attempts < 80) {
    attempts++;
    const x = (rng() * 2 - 1) * Math.min(18, maxCoord - 4);
    const z = -10 + rng() * 26;
    if (!isPvp && isInWorldWater(x, z, 2.2)) continue;
    if (isOnRoad(x, z, 2.2) || isInShrine(x, z, 4.8) || !farFromSpawns(x, z, 5.0)) continue;
    if (!canPlaceFootprint(x, z, 1.8, 2.0, placed)) continue;
    forgeAltars.push({
      id: `forge-${seed}-${forgeAltars.length + 1}`,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      rotationY: Number((rng() * Math.PI * 2).toFixed(3)),
    });
    placed.push({ x, z, radius: 1.9 });
  }

  // 2. Wind Shrines (3-7 across the expanded Open World)
  const targetShrines = isPvp
    ? Math.min(5, Math.max(3, Math.round(maxCoord / 16)))
    : Math.min(8, Math.max(5, Math.round(maxCoord / 16)));
  attempts = 0;
  while (windShrines.length < targetShrines && attempts < 160) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 3.5);
    const z = (rng() * 2 - 1) * (maxCoord - 3.5);
    if (!isPvp && isInWorldWater(x, z, 1.8)) continue;
    if (!isPvp && isOnRoad(x, z, 3.0)) continue;
    if (!isPvp && isInStartClearing(x, z, 2.5)) continue;
    if (isInShrine(x, z, 4.8)) continue;
    if (!farFromSpawns(x, z, 6.0)) continue;
    if (windShrines.some((ws) => Math.hypot(ws.x - x, ws.z - z) < 12)) continue;
    if (!canPlaceFootprint(x, z, 1.2, 2.5, placed)) continue;
    windShrines.push({
      id: `wind-${seed}-${windShrines.length + 1}`,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      rotationY: Number((rng() * Math.PI * 2).toFixed(3)),
    });
    placed.push({ x, z, radius: 1.25 });
  }

  // 3. Explosive Blight Pods (8-16 scattered across the map)
  const targetPods = isPvp
    ? Math.min(12, Math.max(8, Math.round(maxCoord / 6.5)))
    : Math.min(16, Math.max(10, Math.round(maxCoord / 7.5)));
  const mobCampAnchors: [number, number][] = [
    [-6.5, 15],
    [6.5, 13.5],
    [-8.5, 6.5],
    [8.2, 5.5],
    [-6.0, -3.5],
    [6.5, -4.5],
    [-10.5, -10.5],
    [10.0, -11.0],
  ];
  attempts = 0;
  while (explosivePods.length < targetPods && attempts < 180) {
    attempts++;
    let x: number;
    let z: number;
    if (attempts <= mobCampAnchors.length * 3) {
      const anchor = mobCampAnchors[attempts % mobCampAnchors.length];
      x = anchor[0] + (rng() * 2 - 1) * 4.5;
      z = anchor[1] + (rng() * 2 - 1) * 4.5;
    } else {
      x = (rng() * 2 - 1) * (maxCoord - 3.0);
      z = (rng() * 2 - 1) * (maxCoord - 3.0);
    }
    if (Math.abs(x) > maxCoord - 2.5 || Math.abs(z) > maxCoord - 2.5) continue;
    if (!isPvp && isInWorldWater(x, z, 1.4)) continue;
    if (!isPvp && isOnRoad(x, z, 2.2)) continue;
    if (!isPvp && isInStartClearing(x, z, 2.5)) continue;
    if (isInShrine(x, z, 4.5)) continue;
    if (!farFromSpawns(x, z, 6.0)) continue;
    if (explosivePods.some((p) => Math.hypot(p.x - x, p.z - z) < 5.5)) continue;
    if (!canPlaceFootprint(x, z, 0.9, 1.8, placed)) continue;
    explosivePods.push({
      id: `pod-${seed}-${explosivePods.length + 1}`,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
    });
    placed.push({ x, z, radius: 0.95 });
  }

  return { forgeAltars, windShrines, explosivePods };
}

function populateOpenWorldFloraAndRuins(
  seed: number,
  rng: () => number,
  maxCoord: number,
  isPvp: boolean,
  areaScale: number,
  placed: PlacedFootprint[]
): {
  oakTrees: PropPlacement[];
  ruinArches: PropPlacement[];
  mushrooms: PropPlacement[];
  flowerBushes: PropPlacement[];
} {
  const oakTrees: PropPlacement[] = [];
  const ruinArches: PropPlacement[] = [];
  const mushrooms: PropPlacement[] = [];
  const flowerBushes: PropPlacement[] = [];

  const targetOaks = isPvp ? Math.min(18, Math.round(10 * Math.sqrt(areaScale))) : Math.min(260, Math.round(32 * Math.sqrt(areaScale)));
  const targetArches = isPvp ? 0 : Math.min(34, Math.max(12, Math.round(6 * Math.sqrt(areaScale))));
  const targetMushrooms = isPvp ? Math.min(16, Math.round(8 * Math.sqrt(areaScale))) : Math.min(210, Math.round(28 * Math.sqrt(areaScale)));
  const targetFlowerBushes = isPvp ? Math.min(18, Math.round(10 * Math.sqrt(areaScale))) : Math.min(250, Math.round(32 * Math.sqrt(areaScale)));

  // 1. Ancient Ruin Arches (majestic landmarks along exploration corridors)
  let attempts = 0;
  while (ruinArches.length < targetArches && attempts < targetArches * 28) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 6);
    const z = (rng() * 2 - 1) * (maxCoord - 6);
    if (!isPvp && isInWorldWater(x, z, 3.4)) continue;
    if (!passesBiomePropWeight(x, z, 'ruinArch', rng, isPvp)) continue;
    if (isOnRoad(x, z, 4.5) || isInStartClearing(x, z, 5.5) || isInShrine(x, z, 6.0)) continue;
    if (!canPlaceFootprint(x, z, 3.0, 5.5, placed)) continue;
    const scale = Number((0.92 + rng() * 0.28).toFixed(2));
    ruinArches.push({
      id: `arch-${seed}-${ruinArches.length}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: ruinArches.length % 2,
    });
    placed.push({ x, z, radius: 3.1 * scale });
  }

  // 2. Ancient Oak Trees (lush deciduous canopy variety alongside Pine Trees)
  attempts = 0;
  while (oakTrees.length < targetOaks && attempts < targetOaks * 20) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 1.5);
    const z = (rng() * 2 - 1) * (maxCoord - 1.5);
    if (!isPvp && isInWorldWater(x, z)) continue;
    if (!passesBiomePropWeight(x, z, 'oakTree', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 4.2)) continue;
    if (!isPvp && isInStartClearing(x, z, 3.6)) continue;
    if (isInShrine(x, z, 4.6)) continue;
    const scale = Number((0.88 + rng() * 0.52).toFixed(2));
    const r = 1.95 * scale;
    if (!isPvp && isInWorldWater(x, z, r)) continue;
    if (!canPlaceFootprint(x, z, r, 3.1, placed)) continue;
    oakTrees.push({
      id: `oak-${seed}-${oakTrees.length}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: oakTrees.length % 3,
    });
    placed.push({ x, z, radius: r });
  }

  // 3. Bioluminescent Meadow Mushroom Clusters (no collider — lightweight visual delight!)
  attempts = 0;
  while (mushrooms.length < targetMushrooms && attempts < targetMushrooms * 20) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 2);
    const z = (rng() * 2 - 1) * (maxCoord - 2);
    if (!isPvp && isInWorldWater(x, z)) continue;
    if (!passesBiomePropWeight(x, z, 'mushroom', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 2.2)) continue;
    if (isInShrine(x, z, 2.8)) continue;
    if (!canPlaceFootprint(x, z, 0.7, 1.4, placed)) continue;
    mushrooms.push({
      id: `shroom-${seed}-${mushrooms.length}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale: Number((0.85 + rng() * 0.65).toFixed(2)),
      variant: mushrooms.length % 2,
    });
  }

  // 4. Wildflower Shrubs (decorative low-poly flora)
  attempts = 0;
  while (flowerBushes.length < targetFlowerBushes && attempts < targetFlowerBushes * 20) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 2);
    const z = (rng() * 2 - 1) * (maxCoord - 2);
    if (!isPvp && isInWorldWater(x, z)) continue;
    if (!passesBiomePropWeight(x, z, 'flowerBush', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 2.2)) continue;
    if (isInShrine(x, z, 2.6)) continue;
    if (!canPlaceFootprint(x, z, 0.8, 1.5, placed)) continue;
    flowerBushes.push({
      id: `fbush-${seed}-${flowerBushes.length}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale: Number((0.78 + rng() * 0.55).toFixed(2)),
      variant: flowerBushes.length % 3,
    });
  }

  return { oakTrees, ruinArches, mushrooms, flowerBushes };
}

export function generateWorldSync(
  seed: number,
  mode: GameMode = 'SOLO',
  playerCount = 1,
  reservedSpawns: [number, number, number][] = []
): ActiveWorldBundle {
  const rng = createRng(seed);
  const isPvp = mode === 'PVP';
  const halfSize = getWorldHalfSizeForPlayers(playerCount, mode);
  const areaScale = (halfSize * halfSize) / (40 * 40);
  const bossArenas = computeBossArenasForWorld(mode, playerCount, halfSize, false);
  activeBossArenas = bossArenas;

  const placed: PlacedFootprint[] = [];
  const { fences, lanterns, shrinePillars } = populateFixedLandmarks(
    seed,
    rng,
    isPvp,
    placed,
    reservedSpawns,
    bossArenas
  );

  const trees: PropPlacement[] = [];
  const rocks: PropPlacement[] = [];
  const bushes: StealthBush[] = [];

  // Mobile-friendly density caps on huge Open World maps (chunk-streamed & instanced!)
  const targetTrees = isPvp
    ? Math.min(185, Math.round((48 + Math.floor(rng() * 18)) * Math.sqrt(areaScale)))
    : Math.min(420, Math.round((50 + Math.floor(rng() * 16)) * Math.sqrt(areaScale)));
  const targetRocks = isPvp
    ? Math.min(90, Math.round((18 + Math.floor(rng() * 10)) * Math.sqrt(areaScale)))
    : Math.min(220, Math.round((22 + Math.floor(rng() * 10)) * Math.sqrt(areaScale)));
  const targetBushes = isPvp
    ? Math.min(34, Math.round((10 + Math.floor(rng() * 5)) * Math.sqrt(areaScale)))
    : Math.min(90, Math.round((12 + Math.floor(rng() * 5)) * Math.sqrt(areaScale)));

  const margin = 3.2;
  const maxCoord = halfSize - margin;

  // 1. Stealth Bushes first (medium-large footprint, min/max randomized scale)
  let attempts = 0;
  while (bushes.length < targetBushes && attempts < targetBushes * 26) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 2.5);
    const z = (rng() * 2 - 1) * (maxCoord - 2.5);
    if (!isPvp && isInWorldWater(x, z)) continue;
    if (!passesBiomePropWeight(x, z, 'stealthBush', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 3.2)) continue;
    if (!isPvp && isInStartClearing(x, z, 2.2)) continue;
    if (isInShrine(x, z, 4.2)) continue;

    const scale = Number((BUSH_MIN_SCALE + rng() * (BUSH_MAX_SCALE - BUSH_MIN_SCALE)).toFixed(2));
    const radius = Number((BUSH_BASE_RADIUS * scale).toFixed(2));
    if (!isPvp && isInWorldWater(x, z, radius)) continue;

    // Generous gap between bushes & any landmark
    if (!canPlaceFootprint(x, z, radius, 3.6, placed)) continue;

    bushes.push({
      id: `bush-${seed}-${bushes.length + 1}`,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      scale,
      rotationY: rng() * Math.PI * 2,
      radius,
    });
    placed.push({ x, z, radius });
  }

  // 1b. Natural Mud Puddles (low density: 4-6 puddles, >=8m apart, >=6m from spawns, off road & Shrine)
  const mudPuddles = generateNaturalMudPuddles(seed, rng, maxCoord, isPvp, reservedSpawns, placed);

  // 1c. Interactive Landmarks: Forge Altars (1-2), Wind Shrines (2-3), Explosive Pods (5-8)
  const { forgeAltars, windShrines, explosivePods } = generateInteractiveLandmarks(
    seed,
    rng,
    maxCoord,
    isPvp,
    reservedSpawns,
    placed
  );

  // 2. Mossy Rocks (placed before dense forest so every map size has balanced rocks + trees with zero overlap!)
  attempts = 0;
  while (rocks.length < targetRocks && attempts < targetRocks * 22) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 1.2);
    const z = (rng() * 2 - 1) * (maxCoord - 1.2);
    if (!isPvp && isInWorldWater(x, z)) continue;
    if (!passesBiomePropWeight(x, z, 'rock', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 3.0)) continue;
    if (!isPvp && isInStartClearing(x, z, 2.2)) continue;
    if (isInShrine(x, z, 3.8)) continue;

    const scale = Number((0.68 + rng() * 0.78).toFixed(2));
    const rockRadius = 1.05 * scale;
    if (!isPvp && isInWorldWater(x, z, rockRadius)) continue;
    if (!canPlaceFootprint(x, z, rockRadius, 2.6, placed)) continue;

    rocks.push({
      id: `rock-${seed}-${rocks.length}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: Math.floor(rng() * 3),
    });
    placed.push({ x, z, radius: rockRadius });
  }

  // 3. Pine Trees (strict non-overlap + >= 2.8m navigable gap from all props)
  attempts = 0;
  while (trees.length < targetTrees && attempts < targetTrees * 20) {
    attempts++;
    const x = (rng() * 2 - 1) * maxCoord;
    const z = (rng() * 2 - 1) * maxCoord;
    if (!isPvp && isInWorldWater(x, z)) continue;
    if (!passesBiomePropWeight(x, z, 'pineTree', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 4.0)) continue;
    if (!isPvp && isInStartClearing(x, z, 2.8)) continue;
    if (isInShrine(x, z, 4.4)) continue;
    if (!isPvp && Math.abs(x) < 11 && z > -14 && z < 19 && rng() < 0.6) continue;

    const scale = Number((0.82 + rng() * 0.6).toFixed(2));
    const canopyRadius = 1.55 * scale;
    if (!isPvp && isInWorldWater(x, z, canopyRadius)) continue;
    if (!canPlaceFootprint(x, z, canopyRadius, 2.8, placed)) continue;

    trees.push({
      id: `tree-${seed}-${trees.length}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: rng() < 0.72 ? 0 : 1,
    });
    placed.push({ x, z, radius: canopyRadius });
  }

  const extraFlora = populateOpenWorldFloraAndRuins(seed, rng, maxCoord, isPvp, areaScale, placed);
  const props: WorldPropsData = {
    seed,
    trees,
    oakTrees: extraFlora.oakTrees,
    rocks,
    ruinArches: extraFlora.ruinArches,
    mushrooms: extraFlora.mushrooms,
    flowerBushes: extraFlora.flowerBushes,
    fences,
    lanterns,
    shrinePillars,
  };
  const obstacles = buildObstaclesForWorld(props, !isPvp, forgeAltars, windShrines, bossArenas);
  return {
    seed,
    halfSize,
    playerCount,
    bossArenas,
    props,
    bushes,
    mudPuddles,
    forgeAltars,
    windShrines,
    explosivePods,
    obstacles,
  };
}

function sleepFrame(ms = 45): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Asynchronous multi-stage procedural map generator that yields between stages
 * so the UI displays a smooth real-time progress bar & generation status notice,
 * scaling map size by player count and preventing ANY prop overlap!
 */
export async function generateDynamicWorldAsync(
  seed: number,
  mode: GameMode,
  playerCount: number,
  onProgress: (percent: number, label: string) => void,
  reservedSpawns: [number, number, number][] = []
): Promise<ActiveWorldBundle> {
  const rng = createRng(seed);
  const isPvp = mode === 'PVP';
  const halfSize = getWorldHalfSizeForPlayers(playerCount, mode);
  const mapWidth = halfSize * 2;
  const areaScale = (halfSize * halfSize) / (40 * 40);
  const bossArenas = computeBossArenasForWorld(mode, playerCount, halfSize, false);
  activeBossArenas = bossArenas;

  onProgress(
    8,
    `Đang tạo ${isPvp ? 'đấu trường' : 'thế giới mở'} ${mapWidth}m × ${mapWidth}m (${bossArenas.length} Phòng Boss)...`
  );
  await sleepFrame(60);

  const placed: PlacedFootprint[] = [];
  const { fences, lanterns, shrinePillars } = populateFixedLandmarks(
    seed,
    rng,
    isPvp,
    placed,
    reservedSpawns,
    bossArenas
  );

  const trees: PropPlacement[] = [];
  const rocks: PropPlacement[] = [];
  const bushes: StealthBush[] = [];

  const targetTrees = Math.min(185, Math.round((48 + Math.floor(rng() * 18)) * Math.sqrt(areaScale)));
  const targetRocks = Math.min(90, Math.round((18 + Math.floor(rng() * 10)) * Math.sqrt(areaScale)));
  const targetBushes = Math.min(34, Math.round((10 + Math.floor(rng() * 5)) * Math.sqrt(areaScale)));

  const margin = 3.2;
  const maxCoord = halfSize - margin;

  // Stage 1: Blender Stealth Bushes (randomized min-max size, zero overlap) (12% -> 28%)
  onProgress(14, `Đang tạo bụi rậm ẩn thân ngẫu nhiên (${targetBushes} bụi)...`);
  await sleepFrame(80);
  let attempts = 0;
  while (bushes.length < targetBushes && attempts < targetBushes * 24) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 2.5);
    const z = (rng() * 2 - 1) * (maxCoord - 2.5);
    if (!passesBiomePropWeight(x, z, 'stealthBush', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 3.2)) continue;
    if (!isPvp && isInStartClearing(x, z, 2.2)) continue;
    if (isInShrine(x, z, 4.2)) continue;

    const scale = Number((BUSH_MIN_SCALE + rng() * (BUSH_MAX_SCALE - BUSH_MIN_SCALE)).toFixed(2));
    const radius = Number((BUSH_BASE_RADIUS * scale).toFixed(2));
    if (!isPvp && isInWorldWater(x, z, radius)) continue;
    if (!canPlaceFootprint(x, z, radius, 3.6, placed)) continue;

    bushes.push({
      id: `bush-${seed}-${bushes.length + 1}`,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      scale,
      rotationY: rng() * Math.PI * 2,
      radius,
    });
    placed.push({ x, z, radius });
  }

  // Stage 1b: Natural Mud Puddles + Forge Altars + Wind Shrines + Explosive Pods
  onProgress(28, 'Đang dựng Bàn Rèn Cổ, Cột Gió, Bình Blight & Vũng Lầy...');
  await sleepFrame(55);
  const mudPuddles = generateNaturalMudPuddles(seed, rng, maxCoord, isPvp, reservedSpawns, placed);
  const { forgeAltars, windShrines, explosivePods } = generateInteractiveLandmarks(
    seed,
    rng,
    maxCoord,
    isPvp,
    reservedSpawns,
    placed
  );

  // Stage 2: Mossy Rocks (30% -> 52%)
  onProgress(32, `Đang phân bố tảng đá rêu chống chồng lấn (${targetRocks} tảng đá)...`);
  await sleepFrame(75);
  attempts = 0;
  while (rocks.length < targetRocks && attempts < targetRocks * 18) {
    attempts++;
    const x = (rng() * 2 - 1) * (maxCoord - 1.2);
    const z = (rng() * 2 - 1) * (maxCoord - 1.2);
    if (!passesBiomePropWeight(x, z, 'rock', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 3.0)) continue;
    if (!isPvp && isInStartClearing(x, z, 2.2)) continue;
    if (isInShrine(x, z, 3.8)) continue;

    const scale = Number((0.68 + rng() * 0.78).toFixed(2));
    const rockRadius = 1.05 * scale;
    if (!isPvp && isInWorldWater(x, z, rockRadius)) continue;
    if (!canPlaceFootprint(x, z, rockRadius, 2.6, placed)) continue;

    rocks.push({
      id: `rock-${seed}-${rocks.length}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: Math.floor(rng() * 3),
    });
    placed.push({ x, z, radius: rockRadius });

    if (rocks.length % 12 === 0) {
      const pct = 32 + Math.round((rocks.length / targetRocks) * 20);
      onProgress(pct, `Đang phân bố tảng đá rêu (${rocks.length}/${targetRocks})...`);
      await sleepFrame(45);
    }
  }

  // Stage 3: Pine Trees (54% -> 84%)
  onProgress(54, `Đang trồng rừng thông thoáng đãng (${targetTrees} cây)...`);
  await sleepFrame(70);
  attempts = 0;
  while (trees.length < targetTrees && attempts < targetTrees * 14) {
    attempts++;
    const x = (rng() * 2 - 1) * maxCoord;
    const z = (rng() * 2 - 1) * maxCoord;
    if (!passesBiomePropWeight(x, z, 'pineTree', rng, isPvp)) continue;
    if (!isPvp && isOnRoad(x, z, 4.0)) continue;
    if (!isPvp && isInStartClearing(x, z, 2.8)) continue;
    if (isInShrine(x, z, 4.4)) continue;
    if (!isPvp && Math.abs(x) < 11 && z > -14 && z < 19 && rng() < 0.6) continue;

    const scale = Number((0.82 + rng() * 0.6).toFixed(2));
    const canopyRadius = 1.55 * scale;
    if (!isPvp && isInWorldWater(x, z, canopyRadius)) continue;
    if (!canPlaceFootprint(x, z, canopyRadius, 2.8, placed)) continue;

    trees.push({
      id: `tree-${seed}-${trees.length}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: rng() < 0.72 ? 0 : 1,
    });
    placed.push({ x, z, radius: canopyRadius });

    if (trees.length % 25 === 0) {
      const pct = 54 + Math.round((trees.length / targetTrees) * 30);
      onProgress(pct, `Đang trồng rừng thông (${trees.length}/${targetTrees} cây)...`);
      await sleepFrame(45);
    }
  }

  // Stage 4: Oak Trees, Ruin Arches, Glowing Mushrooms & Flower Shrubs (82% -> 94%)
  onProgress(84, 'Đang dựng rừng sồi, cổng tàn tích, cụm nấm phát sáng & cổng dịch chuyển...');
  await sleepFrame(24);
  const extraFlora = populateOpenWorldFloraAndRuins(seed, rng, maxCoord, isPvp, areaScale, placed);

  // Stage 5: Collision index & Shrine Boss Arena finalize (94% -> 100%)
  onProgress(94, 'Đang hoàn thiện Đền Thờ Boss, rìa núi & hệ thống chunk lazy-load...');
  await sleepFrame(30);

  const props: WorldPropsData = {
    seed,
    trees,
    oakTrees: extraFlora.oakTrees,
    rocks,
    ruinArches: extraFlora.ruinArches,
    mushrooms: extraFlora.mushrooms,
    flowerBushes: extraFlora.flowerBushes,
    fences,
    lanterns,
    shrinePillars,
  };
  const obstacles = buildObstaclesForWorld(props, !isPvp, forgeAltars, windShrines, bossArenas);
  const bundle: ActiveWorldBundle = {
    seed,
    halfSize,
    playerCount,
    bossArenas,
    props,
    bushes,
    mudPuddles,
    forgeAltars,
    windShrines,
    explosivePods,
    obstacles,
  };
  setActiveWorld(bundle);

  onProgress(100, `Hoàn tất bản đồ ${mapWidth}m × ${mapWidth}m!`);
  await sleepFrame(80);
  return bundle;
}

export function generateTutorialWorldBundle(): ActiveWorldBundle {
  const seed = 777001;
  const halfSize = 36;
  const rng = createRng(seed);
  const bossArenas = computeBossArenasForWorld('SOLO', 1, halfSize, true);
  activeBossArenas = bossArenas;
  const placed: PlacedFootprint[] = [];
  const fixed = populateFixedLandmarks(seed, rng, false, placed, [], bossArenas);
  const props: WorldPropsData = {
    seed,
    trees: [],
    oakTrees: [],
    rocks: [],
    ruinArches: [],
    mushrooms: [],
    flowerBushes: [],
    fences: fixed.fences,
    lanterns: fixed.lanterns,
    shrinePillars: fixed.shrinePillars,
  };

  // Curated interactive landmarks right along the training clearing
  const bushes: StealthBush[] = [
    {
      id: 'tut-bush-1',
      x: -5.4,
      z: 21.8,
      scale: 1.25,
      rotationY: 0.4,
      radius: Number((BUSH_BASE_RADIUS * 1.25).toFixed(2)),
    },
    {
      id: 'tut-bush-2',
      x: -8.5,
      z: 7.2,
      scale: 1.15,
      rotationY: 1.9,
      radius: Number((BUSH_BASE_RADIUS * 1.15).toFixed(2)),
    },
  ];

  const mudPuddles: MudPuddle[] = [
    {
      id: 'tut-mud-1',
      x: 5.4,
      z: 18.2,
      radius: Number((MUD_BASE_RADIUS * 1.35).toFixed(2)),
      scale: 1.35,
      rotationY: 0.65,
    },
  ];

  const forgeAltars: ForgeAltarPlacement[] = [
    {
      id: 'tut-forge-1',
      x: -5.4,
      z: 15.6,
      rotationY: 0.7,
    },
  ];

  const windShrines: WindShrineSpawn[] = [
    {
      id: 'tut-wind-1',
      x: 0,
      z: 13.8,
      rotationY: 0,
    },
  ];

  const explosivePods: ExplosivePodSpawn[] = [
    { id: 'tut-pod-1', x: 6.4, z: 11.4 },
    { id: 'tut-pod-2', x: 9.0, z: 10.6 },
  ];

  // Reserve generous clear space around all tutorial landmarks & training lane
  const reserved: PlacedFootprint[] = [
    { x: 0, z: 25, radius: 5.5 },
    { x: 4.8, z: 23.5, radius: 3.5 },
    { x: -5.4, z: 21.8, radius: 4.2 },
    { x: 5.4, z: 18.2, radius: 4.2 },
    { x: -5.4, z: 15.6, radius: 4.2 },
    { x: 0, z: 13.8, radius: 4.2 },
    { x: 6.4, z: 11.4, radius: 3.8 },
    { x: 9.0, z: 10.6, radius: 3.5 },
    { x: -4.4, z: 9.6, radius: 4.0 },
    { x: 0.4, z: 6.2, radius: 4.0 },
    { x: 5.2, z: 5.4, radius: 4.0 },
  ];
  for (const r of reserved) placed.push(r);

  // Scenic ring of trees & rocks around the perimeter
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.1;
    const radius = 22 + rng() * 11;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (Math.abs(x) > halfSize - 2.5 || Math.abs(z) > halfSize - 2.5) continue;
    if (isInShrine(x, z, 3.2) || isOnRoad(x, z, 3.2)) continue;
    const scale = 0.92 + rng() * 0.45;
    if (!canPlaceFootprint(x, z, 1.3 * scale, 1.4, placed)) continue;
    placed.push({ x, z, radius: 1.3 * scale });
    props.trees.push({
      id: `tut-tree-${i}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: i % 3,
    });
  }

  for (let i = 0; i < 16; i++) {
    const x = (rng() - 0.5) * (halfSize * 1.75);
    const z = (rng() - 0.5) * (halfSize * 1.75);
    if (isInShrine(x, z, 3.0) || isOnRoad(x, z, 3.0)) continue;
    const scale = 0.85 + rng() * 0.45;
    if (!canPlaceFootprint(x, z, 1.15 * scale, 1.4, placed)) continue;
    placed.push({ x, z, radius: 1.15 * scale });
    props.rocks.push({
      id: `tut-rock-${i}`,
      position: [Number(x.toFixed(2)), 0, Number(z.toFixed(2))],
      rotationY: rng() * Math.PI * 2,
      scale,
      variant: i % 2,
    });
  }

  const obstacles = buildObstaclesForWorld(props, true, forgeAltars, windShrines, bossArenas);
  const bundle: ActiveWorldBundle = {
    seed,
    halfSize,
    playerCount: 1,
    bossArenas,
    props,
    bushes,
    mudPuddles,
    forgeAltars,
    windShrines,
    explosivePods,
    obstacles,
  };
  setActiveWorld(bundle);
  return bundle;
}

// Active mutable world bundle updated each time a map is generated
let activeWorld: ActiveWorldBundle = generateWorldSync(42077, 'SOLO', 1);

export function setActiveWorld(bundle: ActiveWorldBundle): void {
  activeWorld = bundle;
  activeBossArenas = bundle.bossArenas;
}

export function getActiveWorld(): ActiveWorldBundle {
  return activeWorld;
}

export function getActiveWorldHalfSize(): number {
  return activeWorld.halfSize;
}

export function getActiveWorldProps(): WorldPropsData {
  return activeWorld.props;
}

export function getActiveBushes(): StealthBush[] {
  return activeWorld.bushes;
}

export function getActiveMudPuddles(): MudPuddle[] {
  return activeWorld.mudPuddles;
}

export function getActiveForgeAltars(): ForgeAltarPlacement[] {
  return activeWorld.forgeAltars;
}

export function getActiveWindShrines(): WindShrineSpawn[] {
  return activeWorld.windShrines;
}

export function getActiveExplosivePods(): ExplosivePodSpawn[] {
  return activeWorld.explosivePods;
}

// Live Smoke Cloud mirror (updated by Zustand store so stealth checks stay circular-import-free & O(1))
let activeSmokeCloudsForStealth: SmokeCloudEntity[] = [];

export function setActiveSmokeCloudsForStealth(clouds: SmokeCloudEntity[]): void {
  activeSmokeCloudsForStealth = clouds;
}

export function getSmokeCloudIdAt(x: number, z: number): string | null {
  const now = performance.now();
  for (let i = 0; i < activeSmokeCloudsForStealth.length; i++) {
    const c = activeSmokeCloudsForStealth[i];
    if (now - c.createdAt > c.durationMs) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz <= c.radius * c.radius) {
      return c.id;
    }
  }
  return null;
}

export function isPointBlockedBySolidObstacle(x: number, z: number, bodyRadius = 0.55): boolean {
  const half = activeWorld.halfSize - 1.4;
  if (Math.abs(x) > half || Math.abs(z) > half) return true;
  const obs = activeWorld.obstacles;
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    const minD = o.radius + bodyRadius;
    const dx = x - o.x;
    const dz = z - o.z;
    if (dx * dx + dz * dz < minD * minD) return true;
  }
  return false;
}

export function isPointInNaturalMud(x: number, z: number): boolean {
  const puddles = activeWorld.mudPuddles;
  for (let i = 0; i < puddles.length; i++) {
    const m = puddles[i];
    const dx = x - m.x;
    const dz = z - m.z;
    // Slight 0.92 factor matches organic blob inner silhouette
    const effectiveR = m.radius * 0.92;
    if (dx * dx + dz * dz <= effectiveR * effectiveR) {
      return true;
    }
  }
  return false;
}

export function getActiveObstacles(): ObstacleCircle[] {
  return activeWorld.obstacles;
}

/**
 * Returns the bush ID ONLY when the entity's ENTIRE body (radius `entityRadius`)
 * is fully covered inside the bush canopy.
 */
export function getBushIdAt(x: number, z: number, entityRadius = PLAYER_BODY_RADIUS): string | null {
  const bushes = activeWorld.bushes;
  for (let i = 0; i < bushes.length; i++) {
    const b = bushes[i];
    // Match visual canopy closely so stepping inside foliage triggers stealth immediately
    const effectiveR = Math.max(0.45, b.radius - entityRadius * 0.45);
    const dx = x - b.x;
    const dz = z - b.z;
    if (dx * dx + dz * dz <= effectiveR * effectiveR) {
      return b.id;
    }
  }
  return null;
}

let dynamicStealthCoverProvider: ((x: number, z: number) => string | null) | null = null;

export function registerDynamicStealthCoverProvider(
  provider: (x: number, z: number) => string | null
): void {
  dynamicStealthCoverProvider = provider;
}

export function getStealthCoverIdAt(x: number, z: number, entityRadius = PLAYER_BODY_RADIUS): string | null {
  return (
    getBushIdAt(x, z, entityRadius) ??
    getSmokeCloudIdAt(x, z) ??
    dynamicStealthCoverProvider?.(x, z) ??
    null
  );
}

export function canObserverSeeTarget(
  obsX: number,
  obsZ: number,
  targetX: number,
  targetZ: number,
  targetStealthBroken = false,
  targetExplicitStealth = false
): boolean {
  if (targetStealthBroken) return true;

  const targetCover = getStealthCoverIdAt(targetX, targetZ, PLAYER_BODY_RADIUS);
  if (!targetCover) {
    if (!targetExplicitStealth) return true;
    const dx = obsX - targetX;
    const dz = obsZ - targetZ;
    return dx * dx + dz * dz <= BUSH_REVEAL_DISTANCE * BUSH_REVEAL_DISTANCE;
  }

  const obsCover = getStealthCoverIdAt(obsX, obsZ, 0.25);
  if (obsCover !== targetCover) return false;

  const dx = obsX - targetX;
  const dz = obsZ - targetZ;
  return dx * dx + dz * dz <= BUSH_REVEAL_DISTANCE * BUSH_REVEAL_DISTANCE;
}

export function isPointInBossArena(x: number, z: number): boolean {
  for (let i = 0; i < activeBossArenas.length; i++) {
    const a = activeBossArenas[i];
    const dx = x - a.center[0];
    const dz = z - a.center[1];
    if (dx * dx + dz * dz <= a.wallRadius * a.wallRadius) return true;
  }
  return false;
}

export function isPointInSpecificBossArena(
  x: number,
  z: number,
  center: [number, number],
  wallRadius = SHRINE_WALL_RADIUS
): boolean {
  const dx = x - center[0];
  const dz = z - center[1];
  return dx * dx + dz * dz <= wallRadius * wallRadius;
}

export function checkProjectileBlocked(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  projRadius: number,
  bossBarrierOrCenters: boolean | [number, number][]
): { hit: boolean; hitX: number; hitZ: number; kind?: ObstacleKind | 'BARRIER' } {
  const obstacles = activeWorld.obstacles;
  const barrierCenters: [number, number][] = Array.isArray(bossBarrierOrCenters)
    ? bossBarrierOrCenters
    : bossBarrierOrCenters
    ? activeBossArenas.map((a) => a.center)
    : [];

  const steps = 3;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const x = prevX + (nextX - prevX) * t;
    const z = prevZ + (nextZ - prevZ) * t;

    for (let b = 0; b < barrierCenters.length; b++) {
      const bc = barrierCenters[b];
      const prevDist = Math.hypot(prevX - bc[0], prevZ - bc[1]);
      const currDist = Math.hypot(x - bc[0], z - bc[1]);
      const crossedOut = prevDist < SHRINE_WALL_RADIUS - 0.2 && currDist >= SHRINE_WALL_RADIUS - 0.2;
      const crossedIn = prevDist > SHRINE_WALL_RADIUS + 0.2 && currDist <= SHRINE_WALL_RADIUS + 0.2;
      if (crossedOut || crossedIn) {
        return { hit: true, hitX: x, hitZ: z, kind: 'BARRIER' };
      }
    }

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minDist = obs.radius + projRadius * 0.72;
      if (dx * dx + dz * dz <= minDist * minDist) {
        return { hit: true, hitX: x, hitZ: z, kind: obs.kind };
      }
    }
  }

  return { hit: false, hitX: nextX, hitZ: nextZ };
}
