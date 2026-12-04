import {
  Flame,
  Gauge,
  Globe,
  Leaf,
  Loader2,
  LogOut,
  Pause,
  Play,
  Save,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { getActiveAuthUser } from '../../net/dbClient';
import { DIFFICULTY_META } from '../../data/difficulty';
import { GraphicsQuality } from '../../utils/graphicsQuality';
import { tr } from '../../i18n/translations';
import { useMobileEnv } from '../../utils/mobile';

export function PauseModal() {
  const { isCompactLandscape } = useMobileEnv();
  const started = useGameStore((s) => s.started);
  const pauseOpen = useGameStore((s) => s.pauseOpen);
  const mode = useGameStore((s) => s.mode);
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const roomCode = useGameStore((s) => s.roomCode);
  const player = useGameStore((s) => s.player);
  const difficultyConfig = useGameStore((s) => s.difficultyConfig);
  const muted = useGameStore((s) => s.muted);
  const language = useGameStore((s) => s.language);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const lastSavedAt = useGameStore((s) => s.lastSavedAt);
  const isSavingProgress = useGameStore((s) => s.isSavingProgress);

  const togglePause = useGameStore((s) => s.togglePause);
  const quitToMainMenu = useGameStore((s) => s.quitToMainMenu);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const setGraphicsQuality = useGameStore((s) => s.setGraphicsQuality);
  const saveCurrentOpenWorldProgress = useGameStore((s) => s.saveCurrentOpenWorldProgress);

  if (!started || !pauseOpen) return null;

  const isOnline = (mode === 'COOP' || mode === 'PVP') && Boolean(roomCode);
  const canSaveOpenWorld = !tutorialMode && (mode === 'SOLO' || mode === 'COOP');
  const authUser = getActiveAuthUser();
  const isRegisteredUser = Boolean(authUser?.isRegistered);
  const formattedSaveTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString(language === 'en' ? 'en-US' : 'vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;
  const diffMeta = DIFFICULTY_META[difficultyConfig.preset] ?? DIFFICULTY_META.NORMAL;
  const modeLabel = tutorialMode
    ? tr(language, 'Hướng dẫn Tân thủ', 'Newbie Tutorial')
    : mode === 'PVP'
    ? tr(language, 'Đối kháng (PvP)', 'PvP Battle')
    : mode === 'COOP'
    ? tr(language, 'Hợp tác (Co-op)', 'Co-op Party')
    : tr(language, 'Chơi Đơn (Solo)', 'Solo Adventure');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/78 backdrop-blur-[2px] p-2.5 sm:p-4"
      onClick={() => togglePause(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-h-[95dvh] flex flex-col items-center ${
          isCompactLandscape ? 'max-w-[440px]' : 'max-w-[490px]'
        }`}
      >
        {/* Floating Carved 3D Wooden Ribbon Title Banner */}
        <div
          className={`ui-title-banner relative z-20 text-center shrink-0 ${
            isCompactLandscape
              ? 'w-[74%] max-w-xs px-5 py-1.5 -mb-3.5'
              : 'w-[82%] max-w-sm px-8 py-3 -mb-5'
          }`}
        >
          <div className="inline-flex items-center justify-center gap-1.5 text-amber-200">
            <Pause className={isCompactLandscape ? 'w-4 h-4 text-amber-300' : 'w-5 h-5 text-amber-300'} />
            <h2
              className={`font-display font-extrabold tracking-[0.14em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] leading-none ${
                isCompactLandscape ? 'text-lg' : 'text-2xl sm:text-3xl'
              }`}
            >
              {tr(language, 'TẠM DỪNG', 'PAUSED')}
            </h2>
          </div>
        </div>

        {/* Main 3D Hand-Hewn Oak & Mossy Stone Menu Board */}
        <div
          className={`ui-menu-board w-full flex flex-col text-center ${
            isCompactLandscape
              ? 'max-h-[86dvh] px-[12%] pt-[clamp(24px,8.5dvh,40px)] pb-[clamp(20px,7.5dvh,34px)]'
              : 'max-h-[86dvh] px-[12.5%] pt-[clamp(42px,8dvh,58px)] pb-[clamp(36px,7dvh,52px)]'
          }`}
        >
          <div className="overflow-y-auto px-0.5 space-y-2.5 sm:space-y-3.5">
            {/* Session Status Badge Strip */}
            <div className="rounded-xl bg-[#16100c]/88 border border-[#6e5034]/75 px-3 py-2 shadow-inner space-y-1.5">
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
                <span className="px-2 py-0.5 rounded-md bg-[#2a1f17] border border-amber-500/40 text-amber-200">
                  {modeLabel}
                </span>
                {!tutorialMode && (
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${diffMeta.badgeCls}`}
                  >
                    {diffMeta.label[language]}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-md bg-[#2a1f17] border border-[#6e5034]/80 text-amber-100 font-mono text-[10px]">
                  LV.{player.level}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2a1f17] border border-orange-500/40 text-orange-300 font-mono text-[10px]">
                  <Flame className="w-3 h-3 text-orange-400" />
                  {player.embers}
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-amber-100/75 leading-snug">
                {isOnline
                  ? tr(
                      language,
                      `Phòng ${roomCode} — Trận đấu trực tuyến vẫn tiếp diễn trong khi mở menu.`,
                      `Room ${roomCode} — Online match continues while this menu is open.`
                    )
                  : tr(
                      language,
                      'Trò chơi đã tạm dừng an toàn. Chọn Tiếp tục hoặc Thoát ra màn hình chính.',
                      'Gameplay is safely paused. Choose Continue or Quit to Main Menu.'
                    )}
              </p>
            </div>

            {/* Quick Settings Strip inside Carved Dark Oak Panel */}
            <div className="rounded-xl bg-[#16100c]/88 border border-[#6e5034]/75 p-2.5 space-y-2 shadow-inner text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-amber-200/85 font-semibold">
                  {tr(language, 'Âm thanh & Ngôn ngữ', 'Audio & Language')}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 transition active:scale-95 ${
                      muted
                        ? 'bg-rose-950/85 border-rose-500/60 text-rose-200'
                        : 'bg-[#2a1f17] border-amber-500/50 text-amber-100 hover:brightness-110'
                    }`}
                  >
                    {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-amber-300" />}
                    <span>{muted ? tr(language, 'Tắt', 'Muted') : tr(language, 'Bật', 'On')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
                    className="px-2.5 py-1 rounded-lg bg-[#2a1f17] hover:brightness-110 border border-amber-500/50 text-amber-100 font-extrabold inline-flex items-center gap-1 transition active:scale-95"
                  >
                    <Globe className="w-3.5 h-3.5 text-amber-300" />
                    <span>{language === 'vi' ? '🇻🇳 VI' : '🇬🇧 EN'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#4a3522]/70">
                <span className="text-amber-200/85 font-semibold">
                  {tr(language, 'Đồ họa', 'Graphics')}
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      {
                        id: 'ECO',
                        label: tr(language, 'Nhẹ', 'Eco'),
                        icon: Leaf,
                        activeCls: 'bg-emerald-900/90 border-emerald-400 text-emerald-100',
                      },
                      {
                        id: 'BALANCED',
                        label: tr(language, 'Cân bằng', 'Balanced'),
                        icon: Gauge,
                        activeCls: 'bg-amber-800/90 border-amber-400 text-amber-50',
                      },
                      {
                        id: 'HIGH',
                        label: tr(language, 'Cao', 'High'),
                        icon: Sparkles,
                        activeCls: 'bg-sky-900/90 border-sky-400 text-sky-100',
                      },
                    ] as const
                  ).map(({ id, label, icon: Icon, activeCls }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setGraphicsQuality(id as GraphicsQuality)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 transition active:scale-95 ${
                        graphicsQuality === id
                          ? activeCls
                          : 'bg-[#0f0b08]/85 border-[#5a412a] text-amber-100/70 hover:text-amber-50'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Primary Actions: Continue, Save Progress & Quit Game */}
            <div className="space-y-2 pt-0.5">
              <button
                type="button"
                onClick={() => togglePause(false)}
                className={`ui-btn-primary w-full px-6 text-amber-50 font-display font-extrabold tracking-[0.14em] flex items-center justify-center gap-2 hover:scale-[1.03] hover:brightness-110 active:scale-95 transition-all duration-150 ${
                  isCompactLandscape ? 'py-2.5 text-xs' : 'py-3.5 text-sm sm:text-base'
                }`}
              >
                <Play className="w-4 h-4 fill-amber-50 shrink-0" />
                <span>{tr(language, 'TIẾP TỤC CHƠI', 'CONTINUE GAME')}</span>
              </button>

              {canSaveOpenWorld && (
                isRegisteredUser ? (
                  <button
                    type="button"
                    disabled={isSavingProgress}
                    onClick={() => void saveCurrentOpenWorldProgress(false)}
                    className={`w-full px-5 rounded-xl bg-gradient-to-r from-sky-700/90 to-cyan-700/90 hover:brightness-110 disabled:opacity-60 border border-sky-300/60 text-sky-50 font-display font-extrabold tracking-[0.1em] flex items-center justify-center gap-2 shadow-md active:scale-95 transition ${
                      isCompactLandscape ? 'py-2 text-xs' : 'py-2.5 text-xs sm:text-sm'
                    }`}
                  >
                    {isSavingProgress ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <Save className="w-4 h-4 shrink-0 text-sky-200" />
                    )}
                    <span>
                      {isSavingProgress
                        ? tr(language, 'ĐANG LƯU TIẾN TRÌNH...', 'SAVING PROGRESS...')
                        : tr(language, 'LƯU TIẾN TRÌNH', 'SAVE PROGRESS')}
                    </span>
                    {formattedSaveTime && !isSavingProgress && (
                      <span className="text-[10px] font-mono text-sky-200/85 font-semibold">
                        ({formattedSaveTime})
                      </span>
                    )}
                  </button>
                ) : (
                  <div className="rounded-xl bg-[#16100c]/85 border border-sky-500/35 px-3 py-1.5 text-[10px] text-sky-200/80">
                    {tr(
                      language,
                      '🔒 Đăng nhập tài khoản đã đăng ký để tự động & thủ công lưu tiến trình Thế Giới Mở.',
                      '🔒 Sign in with a registered account to save your Open World progress.'
                    )}
                  </div>
                )
              )}

              <button
                type="button"
                onClick={() => quitToMainMenu()}
                className={`ui-btn-pvp w-full px-6 text-amber-50 font-display font-extrabold tracking-[0.12em] flex items-center justify-center gap-2 hover:scale-[1.03] hover:brightness-110 active:scale-95 transition-all duration-150 ${
                  isCompactLandscape ? 'py-2.5 text-xs' : 'py-3.5 text-sm sm:text-base'
                }`}
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>
                  {isOnline
                    ? tr(language, 'RỜI PHÒNG & THOÁT GAME', 'LEAVE ROOM & QUIT')
                    : tr(language, 'THOÁT RA MENU CHÍNH', 'QUIT TO MAIN MENU')}
                </span>
              </button>
            </div>

            {!isCompactLandscape && (
              <div className="text-[10px] text-amber-200/65 font-medium">
                {tr(language, 'Nhấn phím ESC để tiếp tục nhanh', 'Press ESC to resume')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
