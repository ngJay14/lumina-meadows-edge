import { BossArena, BossEntity, GameMode } from '../types/game';
import { OPEN_WORLD_BOSS_META } from './worldLayout';

export interface TeleportPortalNode {
  id: string; // 'sanctuary' | 'boss-1' .. 'boss-5'
  x: number;
  z: number;
  arriveX: number;
  arriveZ: number;
  nameVi: string;
  nameEn: string;
  bossName: string | null;
  accentColor: string;
  isHub: boolean;
  unlocked: boolean;
  /** True when the 3D teleport_portal.glb should be rendered at this location */
  visibleInWorld: boolean;
}

export const SANCTUARY_PORTAL_POS: [number, number] = [-4.6, 29.6];

/**
 * Returns all Open World Teleport Portals for Solo & Co-op (returns [] in PvP or Tutorial).
 * - Sanctuary Hub Portal at Start Clearing is visible once in Open World.
 * - Each Boss Arena Portal appears & unlocks ONLY AFTER that Boss is defeated!
 */
export function buildOpenWorldPortals(
  mode: GameMode,
  tutorialMode: boolean,
  bossArenas: BossArena[],
  bosses: BossEntity[],
  unlockedPortalIds: string[]
): TeleportPortalNode[] {
  if (mode === 'PVP' || tutorialMode) return [];

  const unlockedSet = new Set(unlockedPortalIds);
  const bossById = new Map(bosses.map((b) => [b.id, b]));

  const bossPortals: TeleportPortalNode[] = bossArenas.map((arena, idx) => {
    const meta = OPEN_WORLD_BOSS_META[idx] ?? {
      arenaId: arena.arenaId,
      bossName: `Boss ${arena.romanNumeral}`,
      zoneNameVi: `Phòng Boss ${arena.romanNumeral}`,
      zoneNameEn: `Boss Sanctum ${arena.romanNumeral}`,
      hpTierMult: 1,
      atkTierMult: 1,
      accentColor: '#38bdf8',
    };
    const boss = bossById.get(arena.arenaId);
    const unlocked = Boolean(boss?.defeated || unlockedSet.has(arena.arenaId));
    const px = Number((arena.center[0] + 4.4).toFixed(2));
    const pz = Number((arena.center[1] - 4.2).toFixed(2));
    return {
      id: arena.arenaId,
      x: px,
      z: pz,
      arriveX: px,
      arriveZ: Number((pz + 2.5).toFixed(2)),
      nameVi: meta.zoneNameVi,
      nameEn: meta.zoneNameEn,
      bossName: boss?.name ?? meta.bossName,
      accentColor: meta.accentColor,
      isHub: false,
      unlocked,
      visibleInWorld: unlocked,
    };
  });

  const hub: TeleportPortalNode = {
    id: 'sanctuary',
    x: SANCTUARY_PORTAL_POS[0],
    z: SANCTUARY_PORTAL_POS[1],
    arriveX: Number((SANCTUARY_PORTAL_POS[0] + 1.8).toFixed(2)),
    arriveZ: Number((SANCTUARY_PORTAL_POS[1] - 1.2).toFixed(2)),
    nameVi: 'Khu Khởi Đầu (Thánh Địa An Toàn)',
    nameEn: 'Start Clearing (Safe Sanctuary)',
    bossName: null,
    accentColor: '#38bdf8',
    isHub: true,
    unlocked: true,
    visibleInWorld: true,
  };

  return [hub, ...bossPortals];
}
