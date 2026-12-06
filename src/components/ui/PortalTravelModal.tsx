import { Compass, Lock, MapPin, Sparkles, X } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { buildOpenWorldPortals } from '../../data/portals';
import { getManifestPortals, getManifestZones } from '../../data/worldManifest';
import { localizeText } from '../../../shared/index.mjs';
import { revealPortalZoneFog } from '../../store/useFogOfWarStore';
import { tr, getLocalizedBossName } from '../../i18n/translations';

export function PortalTravelModal() {
  const portalModalOpen = useGameStore((s) => s.portalModalOpen);
  const togglePortalModal = useGameStore((s) => s.togglePortalModal);
  const teleportToPortal = useGameStore((s) => s.teleportToPortal);
  const mode = useGameStore((s) => s.mode);
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const bossArenas = useGameStore((s) => s.bossArenas);
  const bosses = useGameStore((s) => s.bosses);
  const unlockedPortals = useGameStore((s) => s.unlockedPortals);
  const nearbyPortalId = useGameStore((s) => s.nearbyPortalId);
  const language = useGameStore((s) => s.language);

  if (!portalModalOpen) return null;

  const manifestPortals = getManifestPortals();
  const manifestZones = getManifestZones();
  const unlockedSet = new Set(unlockedPortals);
  const lp = gameRefs.playerPosition;

  const hybridPortals = manifestPortals.map((mp) => {
    const zone = mp.zoneId ? manifestZones.find((z) => z.id === mp.zoneId) : null;
    const isUnlocked = Boolean(mp.unlockedByDefault || unlockedSet.has(mp.id));
    return {
      id: mp.id,
      nameVi: localizeText(mp.name, 'vi'),
      nameEn: localizeText(mp.name, 'en'),
      x: mp.teleportMode === 'FIXED_DESTINATION' ? mp.destX : mp.posX,
      z: mp.teleportMode === 'FIXED_DESTINATION' ? mp.destZ : mp.posZ,
      destMapId: mp.destMapId || zone?.mapId || 'map_meadows_edge',
      teleportMode: mp.teleportMode,
      fogRevealRadius: zone?.fogRevealRadius ?? 32,
      unlocked: isUnlocked,
      isHub: mp.unlockedByDefault,
      accentColor: mp.teleportMode === 'FIXED_DESTINATION' ? '#f59e0b' : '#38bdf8',
      bossName: null as string | null,
    };
  });

  const portals =
    hybridPortals.length > 0
      ? hybridPortals
      : buildOpenWorldPortals(mode, tutorialMode, bossArenas, bosses, unlockedPortals).map((p) => ({
          ...p,
          destMapId: 'map_meadows_edge',
          teleportMode: 'WAYPOINT_NETWORK' as const,
          fogRevealRadius: 32,
        }));

  const unlockedBossCount = portals.filter((p) => !p.isHub && p.unlocked).length;
  const totalBossCount = portals.filter((p) => !p.isHub).length;

  const handleWarp = (portal: (typeof portals)[number]) => {
    // Reveal destination Zone fog_reveal_radius on Fog of War bitmask
    revealPortalZoneFog(portal.x, portal.z, portal.fogRevealRadius);
    if (hybridPortals.length > 0) {
      gameRefs.playerPosition.set(portal.x, 0.9, portal.z);
      gameRefs.pendingTeleportPos = [portal.x, 0.9, portal.z];
      togglePortalModal(false);
    } else {
      teleportToPortal(portal.id);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/72 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pointer-events-auto"
      onClick={() => togglePortalModal(false)}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-stone-950/95 border-2 border-sky-400/55 shadow-[0_0_40px_rgba(56,189,248,0.28)] p-4 sm:p-5 text-stone-100 max-h-[88dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/60 flex items-center justify-center">
              <Compass className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <h2 className="font-display font-extrabold text-base sm:text-lg text-sky-200 tracking-wide">
                {tr(language, 'CỔNG DỊCH CHUYỂN THẾ GIỚI MỞ', 'OPEN WORLD TELEPORT PORTALS')}
              </h2>
              <p className="text-[11px] text-stone-400">
                {tr(
                  language,
                  `Đã mở khóa ${unlockedBossCount}/${totalBossCount} cổng phòng Boss • Đánh bại Boss để mở cổng mới`,
                  `Unlocked ${unlockedBossCount}/${totalBossCount} Boss Portals • Defeat Bosses to unlock`
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => togglePortalModal(false)}
            className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2 overflow-y-auto pr-0.5">
          {portals.map((portal) => {
            const dist = Math.round(Math.hypot(lp.x - portal.x, lp.z - portal.z));
            const isHere = nearbyPortalId === portal.id || dist <= 5;
            const title = language === 'en' ? portal.nameEn : portal.nameVi;

            return (
              <div
                key={portal.id}
                className={`rounded-xl border p-3 flex items-center justify-between gap-3 transition ${
                  portal.unlocked
                    ? isHere
                      ? 'bg-sky-950/45 border-sky-400/70'
                      : 'bg-stone-900/90 border-stone-700/90 hover:border-sky-400/60'
                    : 'bg-stone-950/70 border-stone-800/80 opacity-65'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center border shrink-0"
                    style={{
                      backgroundColor: portal.unlocked ? `${portal.accentColor}22` : '#1c1917',
                      borderColor: portal.unlocked ? `${portal.accentColor}88` : '#44403c',
                    }}
                  >
                    {portal.unlocked ? (
                      <MapPin className="w-4 h-4" style={{ color: portal.accentColor }} />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-stone-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs sm:text-sm font-bold text-stone-100 truncate">
                        {title}
                      </span>
                      {isHere && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-400/60 text-[9px] font-extrabold text-sky-200">
                          {tr(language, 'ĐANG Ở ĐÂY', 'HERE')}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-stone-400">
                      {portal.bossName
                        ? `${getLocalizedBossName(portal.bossName, language)} • ${dist}m`
                        : `${portal.teleportMode === 'FIXED_DESTINATION' ? tr(language, `Dịch chuyển cố định → ${portal.destMapId}`, `Fixed Rift → ${portal.destMapId}`) : tr(language, 'Mạng lưới điểm dịch chuyển', 'Waypoint Network')} • ${dist}m`}
                    </div>
                  </div>
                </div>

                {portal.unlocked ? (
                  <button
                    type="button"
                    disabled={isHere}
                    onClick={() => handleWarp(portal)}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-cyan-400 hover:brightness-110 text-stone-950 text-xs font-extrabold shadow transition disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {tr(language, 'Dịch chuyển', 'Warp')}
                  </button>
                ) : (
                  <span className="shrink-0 px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-800 text-[10px] font-bold text-stone-500">
                    {tr(language, 'Chưa hạ Boss', 'Boss Alive')}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
