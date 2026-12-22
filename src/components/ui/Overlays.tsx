import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Crown,
  Flame,
  Gauge,
  Globe,
  GraduationCap,
  HeartPulse,
  Leaf,
  Loader2,
  Lock,
  LogOut,
  Map as MapIcon,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Skull,
  SlidersHorizontal,
  Sparkles,
  Sword,
  Swords,
  Trash2,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { getLiveGameConfig, subscribeGameConfig, type GameModesConfig } from '../../data/gameConfig';
import { getActiveCharacterDef, getActiveSkinDef, useCharacterStore } from '../../store/useCharacterStore';
import { gameRefs } from '../../store/gameRefs';
import { CLOAK_PRESETS, multiplayerClient } from '../../net/multiplayerClient';
import {
  clearOpenWorldSave,
  fetchAuthMe,
  fetchMyProfile,
  fetchOpenWorldSaves,
  OpenWorldSaveData,
  PersistentPlayerProfile,
  subscribeAuthUser,
  syncPlayerProfileToDb,
} from '../../net/dbClient';
import { AuthModal } from './AuthModal';
import { LeaderboardModal } from './LeaderboardModal';
import {
  computeCustomRewardMult,
  computeScaledBossStats,
  DIFFICULTY_META,
  DIFFICULTY_PRESETS,
  getBossArenaCountForMode,
} from '../../data/difficulty';
import { DifficultyConfig, DifficultyPreset } from '../../types/game';
import { GraphicsQuality } from '../../utils/graphicsQuality';
import { getCurrencyLabel, Language, tr } from '../../i18n/translations';
import {
  detectTouchDevice,
  isIosSafariBrowser,
  requestFullscreenLandscape,
  useMobileEnv,
} from '../../utils/mobile';

const PRESET_ORDER: Exclude<DifficultyPreset, 'CUSTOM'>[] = ['EASY', 'NORMAL', 'HARD', 'NIGHTMARE'];

function DifficultySelector({
  value,
  onChange,
  language,
  partySize,
  mode,
  readOnly = false,
  compact = false,
}: {
  value: DifficultyConfig;
  onChange: (cfg: DifficultyConfig) => void;
  language: Language;
  partySize: number;
  mode: 'SOLO' | 'COOP' | 'PVP';
  readOnly?: boolean;
  compact?: boolean;
}) {
  const [customOpen, setCustomOpen] = useState(value.preset === 'CUSTOM');

  useEffect(() => {
    if (value.preset === 'CUSTOM') {
      setCustomOpen(true);
    }
  }, [value.preset]);

  const bossStats = computeScaledBossStats(partySize, value);
  const arenaCount = getBossArenaCountForMode(mode, partySize);
  const meta = DIFFICULTY_META[value.preset];

  const handlePresetClick = (preset: Exclude<DifficultyPreset, 'CUSTOM'>) => {
    if (readOnly) return;
    setCustomOpen(false);
    onChange({ ...DIFFICULTY_PRESETS[preset] });
  };

  const handleToggleCustom = () => {
    if (readOnly) return;
    if (!customOpen) {
      setCustomOpen(true);
      if (value.preset !== 'CUSTOM') {
        onChange({
          ...value,
          preset: 'CUSTOM',
          rewardMult: computeCustomRewardMult(value),
        });
      }
    } else {
      setCustomOpen(false);
    }
  };

  const handleSliderChange = (
    field: 'enemyHpMult' | 'enemyAtkMult' | 'bossHpMult' | 'bossAtkMult' | 'bossSpeedMult',
    nextVal: number
  ) => {
    if (readOnly) return;
    const updated = {
      ...value,
      preset: 'CUSTOM' as const,
      [field]: nextVal,
    };
    updated.rewardMult = computeCustomRewardMult(updated);
    onChange(updated);
  };

  const sliders: {
    key: 'enemyHpMult' | 'enemyAtkMult' | 'bossHpMult' | 'bossAtkMult' | 'bossSpeedMult';
    label: string;
    accent: string;
  }[] = [
    { key: 'enemyHpMult', label: tr(language, 'HP Quái', 'Enemy HP'), accent: 'text-emerald-300' },
    { key: 'enemyAtkMult', label: tr(language, 'ATK Quái', 'Enemy ATK'), accent: 'text-amber-300' },
    { key: 'bossHpMult', label: tr(language, 'HP Boss', 'Boss HP'), accent: 'text-rose-300' },
    { key: 'bossAtkMult', label: tr(language, 'ATK Boss', 'Boss ATK'), accent: 'text-orange-300' },
    { key: 'bossSpeedMult', label: tr(language, 'Tốc độ Boss', 'Boss Speed'), accent: 'text-sky-300' },
  ];

  return (
    <div
      className={`rounded-xl bg-[#16100c]/85 border border-[#6e5034]/75 text-left shadow-inner ${
        compact ? 'p-2 space-y-1.5' : 'p-2.5 sm:p-3 space-y-2'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
          <Skull className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>{tr(language, 'Độ khó & Boss', 'Difficulty & Bosses')}</span>
          <span
            className={`px-1.5 py-0.5 rounded border text-[10px] font-extrabold uppercase ${meta.badgeCls}`}
          >
            {meta.label[language]}
          </span>
        </div>
        <div className="text-[10px] font-mono text-amber-100/80 flex flex-wrap items-center gap-1.5">
          <span className="text-rose-300 font-bold">
            {arenaCount} Boss • {bossStats.maxHp} HP / {bossStats.attack} ATK
          </span>
          <span className="text-emerald-300 font-bold">
            {tr(language, 'Thưởng', 'Loot')} {value.rewardMult.toFixed(2)}×
          </span>
        </div>
      </div>

      {!readOnly ? (
        <div className="flex flex-wrap items-center gap-1">
          {PRESET_ORDER.map((preset) => {
            const pMeta = DIFFICULTY_META[preset];
            const isActive = value.preset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => handlePresetClick(preset)}
                className={`px-2 py-1 rounded-lg border text-[10px] sm:text-[11px] font-extrabold transition active:scale-95 ${
                  isActive
                    ? pMeta.activeCls
                    : 'bg-[#0f0b08]/85 border-[#5a412a] text-amber-100/75 hover:text-amber-50'
                }`}
              >
                {pMeta.label[language]}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleToggleCustom}
            className={`px-2 py-1 rounded-lg border text-[10px] sm:text-[11px] font-extrabold inline-flex items-center gap-1 transition active:scale-95 ${
              value.preset === 'CUSTOM' || customOpen
                ? DIFFICULTY_META.CUSTOM.activeCls
                : 'bg-[#0f0b08]/85 border-[#5a412a] text-amber-100/75 hover:text-amber-50'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            {tr(language, 'Tùy chỉnh', 'Custom')}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-amber-100/80">
          <span>
            {tr(language, 'Quái', 'Mob')}: {value.enemyHpMult.toFixed(2)}× HP /{' '}
            {value.enemyAtkMult.toFixed(2)}× ATK
          </span>
          <span>•</span>
          <span>
            Boss: {value.bossHpMult.toFixed(2)}× HP / {value.bossAtkMult.toFixed(2)}× ATK /{' '}
            {value.bossSpeedMult.toFixed(2)}× SPD
          </span>
          <span className="text-amber-300/75 ml-auto">
            ({tr(language, 'Chủ phòng chỉnh', 'Host controlled')})
          </span>
        </div>
      )}

      {!readOnly && customOpen && (
        <div className="pt-1.5 border-t border-[#4d3724]/80 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5">
          {sliders.map((s) => (
            <label key={s.key} className="flex flex-col gap-0.5 text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-amber-100/85 font-semibold">{s.label}</span>
                <span className={`font-mono font-extrabold ${s.accent}`}>
                  {value[s.key].toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.1}
                value={value[s.key]}
                onChange={(e) => handleSliderChange(s.key, parseFloat(e.target.value))}
                className="w-full h-1.5 accent-amber-400 cursor-pointer"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function LobbyChatPanel({ language }: { language: Language }) {
  const chatMessages = useGameStore((s) => s.chatMessages);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [chatMessages.length]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    multiplayerClient.sendChatMessage(clean);
    setDraft('');
  };

  return (
    <div className="rounded-xl bg-[#0f0b08]/85 border border-[#6e5034]/80 overflow-hidden text-left">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#4d3724] bg-[#1a130e]/90">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-200/90">
          <MessageCircle className="w-3.5 h-3.5 text-amber-400" />
          {tr(language, 'Chat phòng chờ', 'Lobby Room Chat')}
        </span>
        <span className="text-[10px] text-amber-200/55">
          {tr(language, 'Cả phòng đều thấy', 'Visible to room')}
        </span>
      </div>
      <div
        ref={listRef}
        className="max-h-24 overflow-y-auto px-3 py-1.5 space-y-1 text-xs"
      >
        {chatMessages.length === 0 ? (
          <div className="text-[11px] text-amber-100/45 italic py-1">
            {tr(language, 'Chưa có tin nhắn nào. Nhắn chào mọi người nhé!', 'No messages yet. Say hello to the room!')}
          </div>
        ) : (
          chatMessages.map((m) => (
            <div key={m.id} className="leading-snug break-words">
              <span
                className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                style={{ backgroundColor: m.cloakColor || '#fbbf24' }}
              />
              <span
                className="font-bold mr-1"
                style={{ color: m.senderId === myPlayerId ? '#fcd34d' : '#fef3c7' }}
              >
                {m.senderName}:
              </span>
              <span className="text-amber-50/90">{m.text}</span>
            </div>
          ))
        )}
      </div>
      <form
        onSubmit={handleSend}
        className="flex items-center gap-1.5 p-1.5 border-t border-[#4d3724] bg-[#16100c]"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={140}
          placeholder={tr(language, 'Nhắn tin cho cả phòng...', 'Type a message to the room...')}
          className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[#0d0907] border border-[#6e5034]/75 text-xs text-amber-50 placeholder:text-amber-100/40 focus:outline-none focus:border-amber-400"
        />
        <button
          type="submit"
          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-stone-950 font-bold text-xs inline-flex items-center gap-1 transition"
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{tr(language, 'Gửi', 'Send')}</span>
        </button>
      </form>
    </div>
  );
}

export function Overlays() {
  const { isCompactLandscape } = useMobileEnv();
  const started = useGameStore((s) => s.started);
  const gameOver = useGameStore((s) => s.gameOver);
  const victory = useGameStore((s) => s.victory);
  const victoryDismissed = useGameStore((s) => s.victoryDismissed);
  const player = useGameStore((s) => s.player);
  const localMatchStats = useGameStore((s) => s.localMatchStats);

  const mapSeed = useGameStore((s) => s.mapSeed);
  const mapGenerating = useGameStore((s) => s.mapGenerating);
  const mapGenProgress = useGameStore((s) => s.mapGenProgress);
  const mapGenMessage = useGameStore((s) => s.mapGenMessage);

  const mode = useGameStore((s) => s.mode);
  const roomMode = useGameStore((s) => s.roomMode);
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const playerName = useGameStore((s) => s.playerName);
  const cloakColor = useGameStore((s) => s.cloakColor);
  const roomCode = useGameStore((s) => s.roomCode);
  const isHost = useGameStore((s) => s.isHost);
  const maxPlayers = useGameStore((s) => s.maxPlayers);
  const roomPlayers = useGameStore((s) => s.roomPlayers);
  const publicRooms = useGameStore((s) => s.publicRooms);
  const roomError = useGameStore((s) => s.roomError);
  const roomNotice = useGameStore((s) => s.roomNotice);
  const coopRespawnAt = useGameStore((s) => s.coopRespawnAt);

  const pvpMatchEnded = useGameStore((s) => s.pvpMatchEnded);
  const pvpWinnerName = useGameStore((s) => s.pvpWinnerName);
  const pvpLeaderboard = useGameStore((s) => s.pvpLeaderboard);

  const launchWithGeneratedMap = useGameStore((s) => s.launchWithGeneratedMap);
  const resumeSavedOpenWorld = useGameStore((s) => s.resumeSavedOpenWorld);
  const resetGame = useGameStore((s) => s.resetGame);
  const continueAfterVictory = useGameStore((s) => s.continueAfterVictory);
  const setPlayerProfile = useGameStore((s) => s.setPlayerProfile);
  const setMultiplayerPatch = useGameStore((s) => s.setMultiplayerPatch);
  const respawnLocalCoopPlayer = useGameStore((s) => s.respawnLocalCoopPlayer);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const setGraphicsQuality = useGameStore((s) => s.setGraphicsQuality);
  const difficultyConfig = useGameStore((s) => s.difficultyConfig);
  const setDifficultyConfig = useGameStore((s) => s.setDifficultyConfig);
  const language = useGameStore((s) => s.language);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const tutorialCompleted = useGameStore((s) => s.tutorialCompleted);
  const startTutorial = useGameStore((s) => s.startTutorial);

  const [tab, setTab] = useState<'SOLO' | 'COOP' | 'PVP'>('SOLO');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [respawnCountdown, setRespawnCountdown] = useState(5);
  const [showIosTip, setShowIosTip] = useState(() => isIosSafariBrowser());
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardInitTab, setLeaderboardInitTab] = useState<'LEADERBOARD' | 'HISTORY'>('LEADERBOARD');
  const [leaderboardOnlyMine, setLeaderboardOnlyMine] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authUser, setAuthUser] = useState<PersistentPlayerProfile | null>(null);
  const [savedSolo, setSavedSolo] = useState<OpenWorldSaveData | null>(null);
  const [savedCoop, setSavedCoop] = useState<OpenWorldSaveData | null>(null);
  const [loadingSave, setLoadingSave] = useState(false);
  const [gameModes, setGameModes] = useState<GameModesConfig>(() => getLiveGameConfig().gameModes);

  useEffect(() => {
    const unsub = subscribeGameConfig((cfg) => {
      setGameModes(cfg.gameModes);
    });
    return unsub;
  }, []);

  // Auto-switch away from a locked tab if Admin disables it live
  useEffect(() => {
    const isLocked =
      (tab === 'SOLO' && !gameModes.soloEnabled) ||
      (tab === 'COOP' && !gameModes.coopEnabled) ||
      (tab === 'PVP' && !gameModes.pvpEnabled);
    if (!isLocked) return;
    if (gameModes.soloEnabled) setTab('SOLO');
    else if (gameModes.coopEnabled) setTab('COOP');
    else if (gameModes.pvpEnabled) setTab('PVP');
  }, [tab, gameModes.soloEnabled, gameModes.coopEnabled, gameModes.pvpEnabled]);

  // Fetch registered user's separate Solo & Co-op Open World saves when on Title Screen
  useEffect(() => {
    if (started || !authUser?.isRegistered) {
      if (!authUser?.isRegistered) {
        setSavedSolo(null);
        setSavedCoop(null);
      }
      return;
    }
    let active = true;
    setLoadingSave(true);
    void fetchOpenWorldSaves().then((slots) => {
      if (!active) return;
      setSavedSolo(slots.solo);
      setSavedCoop(slots.coop);
      setLoadingSave(false);
    });
    return () => {
      active = false;
    };
  }, [authUser, started]);

  // Restore signed-in session (or guest PostgreSQL profile) once on mount
  useEffect(() => {
    let active = true;
    const unsub = subscribeAuthUser((u) => {
      if (active) {
        setAuthUser(u);
        void useCharacterStore.getState().loadCatalogAndProfile(u?.profileId);
      }
    });
    void fetchAuthMe().then(async ({ authenticated, user }) => {
      if (!active) return;
      if (authenticated && user) {
        setAuthUser(user);
        setPlayerProfile(user.displayName, user.cloakColor);
        void useCharacterStore.getState().loadCatalogAndProfile(user.profileId);
        if (user.language === 'en' || user.language === 'vi') {
          setLanguage(user.language);
        }
        return;
      }
      const guest = await fetchMyProfile();
      if (active && guest.profile) {
        setPlayerProfile(guest.profile.displayName, guest.profile.cloakColor);
        void useCharacterStore.getState().loadCatalogAndProfile(guest.profile.profileId);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [setPlayerProfile, setLanguage]);

  // Debounced sync when player edits name / cloak / language on the Title Screen
  useEffect(() => {
    if (started) return;
    const t = setTimeout(() => {
      void syncPlayerProfileToDb({
        displayName: playerName || 'Warden',
        cloakColor,
        language,
      });
    }, 650);
    return () => clearTimeout(t);
  }, [playerName, cloakColor, language, started]);

  // Sync lobby tab with actual joined room mode
  useEffect(() => {
    if (roomCode) {
      setTab(roomMode === 'PVP' ? 'PVP' : 'COOP');
    }
  }, [roomCode, roomMode]);

  // Connect to WebSocket room server when user opens Co-op or PvP tab
  useEffect(() => {
    if (!started && (tab === 'COOP' || tab === 'PVP')) {
      multiplayerClient.connect();
      multiplayerClient.requestRoomList();
    }
  }, [tab, started]);

  // Countdown tick for Co-op Respawn
  useEffect(() => {
    if (!coopRespawnAt) return;
    const id = setInterval(() => {
      const rem = Math.max(0, Math.ceil((coopRespawnAt - performance.now()) / 1000));
      setRespawnCountdown(rem);
    }, 150);
    return () => clearInterval(id);
  }, [coopRespawnAt]);

  const handleCopyCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // 1. Dynamic Procedural Map Generation Loading Overlay (Highest Priority)
  if (mapGenerating) {
    const seedHex = Math.abs(mapSeed).toString(16).toUpperCase().padStart(6, '0').slice(0, 6);
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/88 p-2.5 sm:p-4">
        <div className={`w-full ${isCompactLandscape ? 'max-w-[460px]' : 'max-w-lg'}`}>
          <div
            className={`ui-menu-board w-full text-center ${
              isCompactLandscape
                ? 'px-[12%] py-[clamp(26px,9dvh,44px)]'
                : 'px-[12%] py-[clamp(44px,8dvh,64px)]'
            }`}
          >
            <div
              className={`mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-center ${
                isCompactLandscape ? 'w-10 h-10 mb-2' : 'w-14 h-14 mb-3.5'
              }`}
            >
              <MapIcon className={isCompactLandscape ? 'w-5 h-5 text-amber-300 animate-pulse' : 'w-7 h-7 text-amber-300 animate-pulse'} />
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#16100c]/85 border border-amber-500/40 text-[10px] sm:text-[11px] font-mono text-amber-300 mb-1.5">
              SEED #{seedHex}
            </div>

            <h2
              className={`font-display font-extrabold tracking-wider text-amber-100 drop-shadow ${
                isCompactLandscape ? 'text-base' : 'text-xl sm:text-2xl'
              }`}
            >
              {tr(language, 'ĐANG TẠO BẢN ĐỒ NGẪU NHIÊN', 'GENERATING PROCEDURAL MAP')}
            </h2>
            {!isCompactLandscape && (
              <p className="mt-1.5 text-xs text-amber-100/75">
                {tr(
                  language,
                  'Đang phân bố ngẫu nhiên cây cối, tảng đá rêu và bụi rậm ẩn thân...',
                  'Scattering pine trees, mossy rocks, mud puddles, and stealth bushes...'
                )}
              </p>
            )}

            <div className={isCompactLandscape ? 'mt-3' : 'mt-5'}>
              <div className="flex items-center justify-between text-[11px] sm:text-xs mb-1">
                <span className="text-amber-200 font-medium flex items-center gap-1.5 truncate pr-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                  <span className="truncate">
                    {mapGenMessage || tr(language, 'Đang khởi tạo...', 'Initializing...')}
                  </span>
                </span>
                <span className="font-mono font-bold text-amber-300 shrink-0">
                  {Math.round(mapGenProgress)}%
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-[#140e0a] border border-amber-700/60 overflow-hidden shadow-inner">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-400 transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.min(100, mapGenProgress))}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Post-Match PvP KDA & Combat Stats Leaderboard Modal (Framed in Stylized 3D Oak/Stone Board)
  if (started && mode === 'PVP' && pvpMatchEnded) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/84 p-2 sm:p-4 overflow-y-auto">
        <div className={`w-full ${isCompactLandscape ? 'max-w-[740px]' : 'max-w-4xl'}`}>
          <div
            className={`ui-menu-board w-full max-h-[94dvh] flex flex-col ${
              isCompactLandscape
                ? 'px-[9.5%] py-[clamp(22px,8dvh,38px)]'
                : 'px-[9.5%] py-[clamp(42px,8dvh,60px)]'
            }`}
          >
          <div className="overflow-y-auto pr-0.5">
          <div className="text-center">
            <div
              className={`ui-title-banner mx-auto flex flex-col items-center justify-center ${
                isCompactLandscape ? 'max-w-xs px-6 py-2' : 'max-w-md px-8 py-3.5'
              }`}
            >
              <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.2em] text-amber-300 font-bold flex items-center gap-1">
                <Trophy className="w-3 h-3 text-amber-300" />
                {tr(language, 'KẾT THÚC TRẬN ĐỐI KHÁNG', 'PVP MATCH COMPLETE')}
              </div>
              <h2
                className={`font-display font-extrabold tracking-wider text-amber-100 drop-shadow mt-0.5 truncate max-w-full ${
                  isCompactLandscape ? 'text-lg' : 'text-2xl sm:text-3xl'
                }`}
              >
                {pvpWinnerName
                  ? `🏆 ${pvpWinnerName}`
                  : tr(language, 'TRẬN ĐẤU KẾT THÚC', 'MATCH ENDED')}
              </h2>
            </div>
            {!isCompactLandscape && (
              <p className="mt-2 text-xs text-amber-100/80">
                {tr(
                  language,
                  'Bảng tổng kết KDA, sát thương gây/nhận, máu đã hồi và nguyên nhân bị loại',
                  'Post-match KDA, damage dealt/taken, healing done & elimination cause'
                )}
              </p>
            )}
          </div>

          <div className="mt-3 sm:mt-4 rounded-xl bg-[#16100c]/88 border border-[#6e5034]/75 overflow-x-auto shadow-inner">
            <table className="w-full min-w-[600px] text-left border-collapse text-[11px] sm:text-xs">
              <thead>
                <tr className="bg-[#110c09]/95 text-[10px] uppercase tracking-wider text-amber-200/85 border-b border-[#5b4129]/75">
                  <th className="py-2 px-2.5 text-center w-10">#</th>
                  <th className="py-2 px-2.5">{tr(language, 'Người chơi', 'Player')}</th>
                  <th className="py-2 px-2 text-center">K/D/A</th>
                  <th className="py-2 px-2 text-center">{tr(language, 'Quái', 'Mobs')}</th>
                  <th className="py-2 px-2 text-right">{tr(language, 'DMG Gây', 'Dealt')}</th>
                  <th className="py-2 px-2 text-right">{tr(language, 'DMG Nhận', 'Taken')}</th>
                  <th className="py-2 px-2 text-right">{tr(language, 'Hồi Máu', 'Healed')}</th>
                  <th className="py-2 px-2.5 text-right">
                    {tr(language, 'Nguyên nhân / Trạng thái', 'Cause / Status')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#423020]/70">
                {pvpLeaderboard.map((entry, idx) => {
                  const isMe = entry.id === myPlayerId;
                  const liveRemote = !isMe ? gameRefs.remotePlayers.get(entry.id) : undefined;
                  const rank = entry.placement || idx + 1;
                  const dmgDealt = isMe
                    ? Math.max(entry.damageDealt ?? 0, localMatchStats.damageDealt)
                    : Math.max(entry.damageDealt ?? 0, liveRemote?.damageDealt ?? 0);
                  const dmgTaken = isMe
                    ? Math.max(entry.damageTaken ?? 0, localMatchStats.damageTaken)
                    : Math.max(entry.damageTaken ?? 0, liveRemote?.damageTaken ?? 0);
                  const healed = isMe
                    ? Math.max(entry.healingDone ?? 0, localMatchStats.healingDone)
                    : Math.max(entry.healingDone ?? 0, liveRemote?.healingDone ?? 0);
                  const causeText =
                    entry.deathCause ||
                    (isMe ? localMatchStats.deathCause : liveRemote?.deathCause) ||
                    tr(language, 'Bị loại', 'Eliminated');

                  return (
                    <tr
                      key={entry.id}
                      className={
                        isMe
                          ? 'bg-amber-500/15 text-amber-100'
                          : rank === 1
                          ? 'bg-emerald-950/30 text-stone-100'
                          : 'text-stone-100'
                      }
                    >
                      <td className="py-2 px-2.5 text-center font-mono font-extrabold">
                        {rank === 1 ? (
                          <span className="text-amber-300">#1</span>
                        ) : rank === 2 ? (
                          <span className="text-stone-200">#2</span>
                        ) : rank === 3 ? (
                          <span className="text-amber-500">#3</span>
                        ) : (
                          <span className="text-stone-400">#{rank}</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-white/70 shrink-0"
                            style={{ backgroundColor: entry.cloakColor }}
                          />
                          <span className="font-bold truncate max-w-[105px] sm:max-w-[140px]">
                            {entry.name}
                          </span>
                          <span className="font-mono text-[10px] text-amber-300/90 shrink-0">
                            Lv.{entry.level}
                          </span>
                          {isMe && (
                            <span className="px-1 py-0.2 rounded bg-amber-500/25 text-amber-200 text-[9px] font-bold shrink-0">
                              {tr(language, 'Bạn', 'You')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-bold whitespace-nowrap">
                        <span className="text-emerald-300">{entry.kills}</span>
                        <span className="text-stone-500">/</span>
                        <span className="text-rose-400">{entry.deaths}</span>
                        <span className="text-stone-500">/</span>
                        <span className="text-sky-300">{entry.assists}</span>
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-bold text-purple-300">
                        {entry.mobKills ?? 0}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold text-amber-300 whitespace-nowrap">
                        {dmgDealt.toLocaleString()}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold text-rose-300 whitespace-nowrap">
                        {dmgTaken.toLocaleString()}
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold text-emerald-300 whitespace-nowrap">
                        +{healed.toLocaleString()}
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        {entry.alive ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold whitespace-nowrap">
                            <Crown className="w-3 h-3 shrink-0" />
                            {tr(language, 'Sống sót', 'Survived')}
                          </span>
                        ) : (
                          <span
                            title={causeText}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-950/80 border border-rose-500/50 text-rose-200 text-[10px] font-semibold max-w-[175px] truncate"
                          >
                            <Skull className="w-3 h-3 text-rose-400 shrink-0" />
                            <span className="truncate">{causeText}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row gap-3 items-stretch">
            {isHost ? (
              <button
                type="button"
                disabled={roomPlayers.length < 2}
                onClick={() => multiplayerClient.startRoomGame()}
                className="ui-btn-primary flex-1 py-3.5 px-6 text-amber-50 font-display font-extrabold tracking-wider text-xs sm:text-sm flex items-center justify-center gap-2 hover:scale-[1.03] hover:brightness-110 active:scale-95 disabled:opacity-45 disabled:hover:scale-100 disabled:cursor-not-allowed transition-all duration-150"
              >
                <RotateCcw className="w-4 h-4" />
                {roomPlayers.length < 2
                  ? tr(
                      language,
                      `CẦN TỐI THIỂU 2 NGƯỜI (${roomPlayers.length}/${maxPlayers})`,
                      `NEED AT LEAST 2 PLAYERS (${roomPlayers.length}/${maxPlayers})`
                    )
                  : tr(language, 'CHƠI TRẬN MỚI (MAP NGẪU NHIÊN)', 'PLAY AGAIN (NEW MAP)')}
              </button>
            ) : (
              <div className="flex-1 py-3 px-4 rounded-xl bg-[#16100c]/85 border border-amber-500/35 text-amber-200 text-xs font-semibold flex items-center justify-center">
                {tr(
                  language,
                  'Đang chờ Chủ phòng bắt đầu trận mới...',
                  'Waiting for Host to start a new match...'
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => multiplayerClient.leaveRoom()}
              className="ui-tab-pill py-3 px-6 text-amber-100 font-display font-bold tracking-wider text-xs sm:text-sm flex items-center justify-center gap-1.5 hover:scale-105 hover:brightness-110 active:scale-95 transition-all duration-150"
            >
              <LogOut className="w-4 h-4" />
              {tr(language, 'RỜI PHÒNG', 'LEAVE ROOM')}
            </button>
          </div>
          </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Stylized Low-Poly 3D Wooden/Stone Main Menu & Multiplayer Lobby
  if (!started) {
    const isPvpTab = tab === 'PVP';
    const lobbyIsPvp = roomCode ? roomMode === 'PVP' : isPvpTab;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-b from-stone-950/65 via-stone-950/55 to-stone-950/88 p-2 sm:p-4 overflow-y-auto">
        <div
          className={`relative w-full max-h-[96dvh] flex flex-col items-center ${
            isCompactLandscape ? 'max-w-[600px]' : 'max-w-[720px]'
          }`}
        >
          {/* Floating Carved 3D Wooden Ribbon Title Banner */}
          <div
            className={`ui-title-banner relative z-20 text-center shrink-0 ${
              isCompactLandscape
                ? 'w-[76%] max-w-sm px-6 py-1.5 -mb-3.5'
                : 'w-[82%] max-w-lg px-10 py-3.5 -mb-6'
            }`}
          >
            <h1
              className={`font-display font-extrabold tracking-[0.14em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] leading-none ${
                isCompactLandscape ? 'text-xl' : 'text-3xl sm:text-4xl'
              }`}
            >
              LUMINA
            </h1>
            <p
              className={`font-display font-bold text-amber-200 tracking-[0.22em] uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ${
                isCompactLandscape ? 'text-[8px] mt-0.5' : 'text-[10px] sm:text-xs mt-1'
              }`}
            >
              Meadow&apos;s Edge • Stylized 3D ARPG
            </p>
          </div>

          {/* Main 3D Hand-Hewn Oak & Mossy Stone Menu Board (viewport-height-safe padding!) */}
          <div
            className={`ui-menu-board w-full flex flex-col text-center ${
              isCompactLandscape
                ? 'max-h-[84dvh] px-[11.5%] pt-[clamp(26px,9.5dvh,46px)] pb-[clamp(22px,8.5dvh,40px)]'
                : 'max-h-[84dvh] px-[12%] pt-[clamp(48px,8.5dvh,68px)] pb-[clamp(42px,7.5dvh,60px)]'
            }`}
          >
            <div className="overflow-y-auto px-1">
            {/* Top Utility Row: Immediate Language Picker (VI / EN) + Newbie Tutorial Button */}
            <div className={`flex flex-wrap items-center justify-between gap-2 ${isCompactLandscape ? 'mb-2' : 'mb-3'}`}>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[#16100c]/90 border border-[#7c5a3a]/80 shadow-inner">
                <span className="pl-2 pr-1 text-[10px] font-bold text-amber-200/80 inline-flex items-center gap-1">
                  <Globe className="w-3 h-3 text-amber-300" />
                  {tr(language, 'Ngôn ngữ', 'Lang')}
                </span>
                <button
                  type="button"
                  onClick={() => setLanguage('vi')}
                  className={`px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold transition ${
                    language === 'vi'
                      ? 'bg-amber-500 text-stone-950 shadow'
                      : 'text-amber-100/75 hover:text-amber-50'
                  }`}
                >
                  🇻🇳 Tiếng Việt
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold transition ${
                    language === 'en'
                      ? 'bg-amber-500 text-stone-950 shadow'
                      : 'text-amber-100/75 hover:text-amber-50'
                  }`}
                >
                  🇬🇧 English
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className={`px-3 py-1.5 rounded-xl border text-[10px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md active:scale-95 transition ${
                    authUser
                      ? 'bg-[#1b140e]/95 hover:bg-[#2a1e14] border-emerald-400/75 text-emerald-200'
                      : 'bg-gradient-to-r from-sky-600/90 to-indigo-600/90 hover:brightness-110 border-sky-300/75 text-sky-50'
                  }`}
                >
                  {authUser ? (
                    <>
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/80 shrink-0"
                        style={{ backgroundColor: authUser.cloakColor }}
                      />
                      <span className="truncate max-w-[110px]">@{authUser.username}</span>
                    </>
                  ) : (
                    <>
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span>{tr(language, 'Đăng nhập / Đăng ký', 'Sign In / Register')}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLeaderboardInitTab('LEADERBOARD');
                    setLeaderboardOnlyMine(false);
                    setLeaderboardOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-600/90 to-orange-600/90 hover:brightness-110 border border-amber-300/75 text-amber-50 text-[10px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md active:scale-95 transition"
                >
                  <Trophy className="w-3.5 h-3.5 shrink-0 text-amber-200" />
                  <span>{tr(language, 'Xếp hạng & Lịch sử', 'Leaderboard')}</span>
                </button>
                <button
                  type="button"
                  disabled={!gameModes.tutorialEnabled}
                  onClick={() => {
                    if (!gameModes.tutorialEnabled) return;
                    if (detectTouchDevice()) {
                      void requestFullscreenLandscape();
                    }
                    if (roomCode) multiplayerClient.leaveRoom();
                    startTutorial();
                  }}
                  title={
                    !gameModes.tutorialEnabled
                      ? language === 'en'
                        ? gameModes.lockReasonEn
                        : gameModes.lockReasonVi
                      : undefined
                  }
                  className={`relative px-3 py-1.5 rounded-xl border text-[10px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md transition ${
                    gameModes.tutorialEnabled
                      ? 'bg-gradient-to-r from-emerald-600/90 to-teal-600/90 hover:brightness-110 border-emerald-300/70 text-emerald-50 active:scale-95'
                      : 'bg-stone-900/80 border-stone-600/60 text-stone-400 cursor-not-allowed opacity-70'
                  }`}
                >
                  {gameModes.tutorialEnabled ? (
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                  )}
                  <span>{tr(language, 'Hướng dẫn Tân thủ', 'Newbie Tutorial')}</span>
                  {gameModes.tutorialEnabled && !tutorialCompleted && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-300 text-stone-950 text-[9px] font-black uppercase animate-pulse">
                      {tr(language, 'Mới', 'New')}
                    </span>
                  )}
                </button>
              </div>
            </div>

            <AuthModal
              open={authModalOpen}
              onClose={() => setAuthModalOpen(false)}
              language={language}
              currentUser={authUser}
              defaultDisplayName={playerName}
              defaultCloakColor={cloakColor}
              onAuthSuccess={(user) => {
                setAuthUser(user);
                setPlayerProfile(user.displayName, user.cloakColor);
                if (user.language === 'en' || user.language === 'vi') {
                  setLanguage(user.language);
                }
              }}
              onLoggedOut={() => {
                setAuthUser(null);
              }}
              onOpenFullHistory={() => {
                setLeaderboardInitTab('HISTORY');
                setLeaderboardOnlyMine(true);
                setLeaderboardOpen(true);
              }}
            />

            <LeaderboardModal
              open={leaderboardOpen}
              onClose={() => setLeaderboardOpen(false)}
              language={language}
              initialTab={leaderboardInitTab}
              initialOnlyMine={leaderboardOnlyMine}
            />

            {/* Compact iOS Safari toolbar hiding hint */}
            {showIosTip && (
              <div className="mb-2 px-2.5 py-1 rounded-lg bg-[#16100c]/85 border border-amber-500/45 text-[10px] sm:text-[11px] text-amber-100 flex items-center justify-between gap-2 text-left">
                <span>
                  {language === 'en' ? (
                    <>
                      <strong className="text-amber-300">Hide Safari Bar:</strong> Tap{' '}
                      <strong className="text-white">☰</strong> → <strong>Hide Toolbar</strong> or{' '}
                      <strong className="text-white">⬆️</strong> → <strong>Add to Home Screen</strong>
                    </>
                  ) : (
                    <>
                      <strong className="text-amber-300">Mất thanh Safari:</strong> Bấm{' '}
                      <strong className="text-white">☰</strong> → <strong>Ẩn thanh công cụ</strong> hoặc{' '}
                      <strong className="text-white">⬆️</strong> → <strong>Thêm vào Màn hình chính</strong>
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowIosTip(false)}
                  className="px-1.5 py-0.5 rounded bg-[#2a1f17] text-amber-200 text-[10px] font-bold shrink-0"
                >
                  ✕
                </button>
              </div>
            )}

            {/* 3 Carved Low-Poly 3D Tab Pills (respecting Admin Game Mode toggles) */}
            <div className={`grid grid-cols-3 ${isCompactLandscape ? 'gap-1.5' : 'gap-2 sm:gap-2.5'}`}>
              <button
                type="button"
                disabled={!gameModes.soloEnabled}
                title={
                  !gameModes.soloEnabled
                    ? language === 'en'
                      ? gameModes.lockReasonEn
                      : gameModes.lockReasonVi
                    : undefined
                }
                onClick={() => {
                  if (!gameModes.soloEnabled) return;
                  if (roomCode) multiplayerClient.leaveRoom();
                  setMultiplayerPatch({ mode: 'SOLO', roomError: null });
                  setTab('SOLO');
                }}
                className={`font-extrabold tracking-wide flex items-center justify-center gap-1 transition-all duration-150 ${
                  isCompactLandscape ? 'py-1.5 px-2 text-[10px]' : 'py-2.5 px-3 text-[11px] sm:text-xs'
                } ${
                  !gameModes.soloEnabled
                    ? 'ui-tab-pill opacity-50 cursor-not-allowed text-stone-400'
                    : tab === 'SOLO'
                      ? 'ui-tab-pill-active text-amber-50 hover:scale-105 hover:brightness-110 active:scale-95'
                      : 'ui-tab-pill text-amber-100/90 hover:scale-105 hover:brightness-110 active:scale-95'
                }`}
              >
                {gameModes.soloEnabled ? (
                  <User className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                ) : (
                  <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-rose-400" />
                )}
                <span>{tr(language, 'Chơi Đơn', 'Solo')}</span>
              </button>
              <button
                type="button"
                disabled={!gameModes.coopEnabled}
                title={
                  !gameModes.coopEnabled
                    ? language === 'en'
                      ? gameModes.lockReasonEn
                      : gameModes.lockReasonVi
                    : undefined
                }
                onClick={() => {
                  if (!gameModes.coopEnabled) return;
                  if (roomCode && roomMode !== 'COOP') multiplayerClient.leaveRoom();
                  setMultiplayerPatch({ mode: 'COOP', roomMode: 'COOP', roomError: null });
                  setTab('COOP');
                }}
                className={`font-extrabold tracking-wide flex items-center justify-center gap-1 transition-all duration-150 ${
                  isCompactLandscape ? 'py-1.5 px-2 text-[10px]' : 'py-2.5 px-3 text-[11px] sm:text-xs'
                } ${
                  !gameModes.coopEnabled
                    ? 'ui-tab-pill opacity-50 cursor-not-allowed text-stone-400'
                    : tab === 'COOP'
                      ? 'ui-tab-pill-active text-amber-50 hover:scale-105 hover:brightness-110 active:scale-95'
                      : 'ui-tab-pill text-amber-100/90 hover:scale-105 hover:brightness-110 active:scale-95'
                }`}
              >
                {gameModes.coopEnabled ? (
                  <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                ) : (
                  <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-rose-400" />
                )}
                <span>{tr(language, 'Hợp Tác (1–5)', 'Co-op (1–5)')}</span>
              </button>
              <button
                type="button"
                disabled={!gameModes.pvpEnabled}
                title={
                  !gameModes.pvpEnabled
                    ? language === 'en'
                      ? gameModes.lockReasonEn
                      : gameModes.lockReasonVi
                    : undefined
                }
                onClick={() => {
                  if (!gameModes.pvpEnabled) return;
                  if (roomCode && roomMode !== 'PVP') multiplayerClient.leaveRoom();
                  setMultiplayerPatch({ mode: 'PVP', roomMode: 'PVP', roomError: null });
                  setTab('PVP');
                }}
                className={`font-extrabold tracking-wide flex items-center justify-center gap-1 transition-all duration-150 ${
                  isCompactLandscape ? 'py-1.5 px-2 text-[10px]' : 'py-2.5 px-3 text-[11px] sm:text-xs'
                } ${
                  !gameModes.pvpEnabled
                    ? 'ui-tab-pill opacity-50 cursor-not-allowed text-stone-400'
                    : tab === 'PVP'
                      ? 'ui-tab-pill-active text-amber-50 hover:scale-105 hover:brightness-110 active:scale-95'
                      : 'ui-tab-pill text-amber-100/90 hover:scale-105 hover:brightness-110 active:scale-95'
                }`}
              >
                {gameModes.pvpEnabled ? (
                  <Swords className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                ) : (
                  <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-rose-400" />
                )}
                <span>{tr(language, 'Đối Kháng (2–5)', 'PvP (2–5)')}</span>
              </button>
            </div>

            {(() => {
              const lockedModeNames: string[] = [];
              if (!gameModes.soloEnabled) lockedModeNames.push(tr(language, 'Chơi Đơn', 'Solo'));
              if (!gameModes.coopEnabled) lockedModeNames.push(tr(language, 'Hợp Tác', 'Co-op'));
              if (!gameModes.pvpEnabled) lockedModeNames.push(tr(language, 'Đối Kháng', 'PvP'));
              if (!gameModes.tutorialEnabled) {
                lockedModeNames.push(tr(language, 'Hướng dẫn Tân thủ', 'Newbie Tutorial'));
              }
              if (lockedModeNames.length === 0) return null;
              return (
                <div className="mt-2 px-3 py-1.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-[10px] sm:text-[11px] text-rose-200 flex items-start gap-1.5 text-left leading-snug">
                  <Lock className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-rose-100 font-extrabold">
                      {lockedModeNames.join(', ')}:
                    </strong>{' '}
                    {language === 'en' ? gameModes.lockReasonEn : gameModes.lockReasonVi}
                  </span>
                </div>
              );
            })()}

            {/* Character & Skin Locker Banner inside Main Menu */}
            {(() => {
              const charState = useCharacterStore.getState();
              const activeChar = getActiveCharacterDef(charState);
              const activeSkin = getActiveSkinDef(charState.selectedCharacterId, charState);
              const charName = activeChar ? (language === 'en' ? activeChar.name.en : activeChar.name.vi) : (language === 'en' ? 'Forest Warden' : 'Kiếm Sĩ Rừng');
              const skinName = activeSkin ? (language === 'en' ? activeSkin.name.en : activeSkin.name.vi) : '';
              return (
                <button
                  type="button"
                  onClick={() => useCharacterStore.getState().setLockerOpen(true)}
                  className="mt-2.5 w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-950/55 hover:bg-amber-900/60 border border-amber-400/50 text-left transition active:scale-[0.99] shadow-md"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-amber-100 truncate">
                        {tr(language, 'Kho Nhân Vật & Skin', 'Character & Skin Locker')}: {charName}
                      </div>
                      {skinName && (
                        <div className="text-[10px] text-amber-200/75 truncate">
                          Skin: {skinName} · {tr(language, 'Xem 3D & 4 Kỹ Năng', '3D Preview & 4 Skills')}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-500 text-stone-950 font-extrabold text-[10px]">
                    {tr(language, 'Đổi Tướng', 'Change')}
                  </span>
                </button>
              );
            })()}

            {tab === 'SOLO' ? (
              <>
                <p className="mt-3.5 text-xs sm:text-sm text-amber-50/90 leading-relaxed drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  {language === 'en' ? (
                    <>
                      Explore the expanded <span className="text-amber-300 font-bold">Open World</span>{' '}
                      with 5 Boss Sanctums, ancient ruins, oak groves &amp; glowing mushrooms. Defeat each{' '}
                      <span className="text-rose-300 font-bold">Boss</span> to unlock its{' '}
                      <span className="text-sky-300 font-bold">Teleport Portal</span> and save progress automatically!
                    </>
                  ) : (
                    <>
                      Khám phá <span className="text-amber-300 font-bold">Thế Giới Mở</span> rộng lớn với
                      5 phòng Boss, cổng tàn tích cổ, rừng sồi &amp; nấm phát sáng. Đánh bại từng{' '}
                      <span className="text-rose-300 font-bold">Boss</span> để mở{' '}
                      <span className="text-sky-300 font-bold">Cổng Dịch Chuyển</span> và tự động lưu tiến trình!
                    </>
                  )}
                </p>

                <div className="mt-3.5 grid grid-cols-2 gap-2 text-left text-xs bg-[#16100c]/80 border border-[#6e5034]/65 rounded-xl p-3 text-amber-50/90 shadow-inner">
                  <div>
                    <span className="font-bold text-amber-300">
                      {tr(language, 'WASD / Mũi tên', 'WASD / Arrows')}
                    </span>{' '}
                    — {tr(language, 'Di chuyển', 'Move')}
                  </div>
                  <div>
                    <span className="font-bold text-amber-300">
                      {tr(language, 'Chuột trái', 'Left Click')}
                    </span>{' '}
                    — {tr(language, 'Combo kiếm 3 nhịp', '3-hit melee combo')}
                  </div>
                  <div>
                    <span className="font-bold text-amber-300">
                      {tr(language, 'Chuột phải / E', 'Right Click / E')}
                    </span>{' '}
                    — {tr(language, 'Bắn cung', 'Bow shot')}
                  </div>
                  <div>
                    <span className="font-bold text-amber-300">Space</span> —{' '}
                    {tr(language, 'Lộn né (lướt nhanh)', 'Dodge roll (dash)')}
                  </div>
                  <div>
                    <span className="font-bold text-amber-300">R / G / T</span> —{' '}
                    {tr(language, 'Tuyệt kỹ • Chiến thuật • Đuốc', 'Weapon Art • Gadget • Torch')}
                  </div>
                  <div>
                    <span className="font-bold text-amber-300">Q / B / F / I</span> —{' '}
                    {tr(language, 'Máu • Bàn Rèn • Nhặt • Túi', 'Heal • Forge • Loot • Bag')}
                  </div>
                </div>

                <div className={isCompactLandscape ? 'mt-2' : 'mt-3'}>
                  <DifficultySelector
                    value={difficultyConfig}
                    onChange={setDifficultyConfig}
                    language={language}
                    partySize={1}
                    mode="SOLO"
                    compact={isCompactLandscape}
                  />
                </div>

                {authUser?.isRegistered && savedSolo && !loadingSave && (
                  <div className="mt-3 rounded-xl bg-gradient-to-r from-sky-950/90 via-cyan-950/85 to-stone-950/90 border border-sky-400/65 p-2.5 shadow-[0_0_24px_rgba(56,189,248,0.22)]">
                    <div className="flex items-center justify-between gap-2 mb-2 text-left">
                      <div className="flex items-center gap-2 min-w-0">
                        <Compass className="w-4 h-4 text-sky-300 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[11px] sm:text-xs font-extrabold text-sky-200 truncate">
                            {tr(language, 'Tiến trình Chơi Đơn (Solo) đã lưu', 'Saved Solo Progress')}
                          </div>
                          <div className="text-[10px] text-sky-100/75 font-mono">
                            Lv.{savedSolo.level} • {savedSolo.defeatedBossIds?.length ?? 0}/
                            {savedSolo.bossCount ?? 5} Boss • {savedSolo.embers}{' '}
                            {getCurrencyLabel(language)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        title={tr(language, 'Xóa bản lưu Solo', 'Delete Solo Save')}
                        onClick={async () => {
                          const ok = await clearOpenWorldSave('SOLO');
                          if (ok) setSavedSolo(null);
                        }}
                        className="px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-[10px] font-bold inline-flex items-center gap-1 shrink-0 transition"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{tr(language, 'Xóa', 'Reset')}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (detectTouchDevice()) {
                          void requestFullscreenLandscape();
                        }
                        setMultiplayerPatch({ mode: 'SOLO' });
                        void resumeSavedOpenWorld(savedSolo);
                      }}
                      className="w-full py-2.5 px-5 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:brightness-110 active:scale-[0.98] text-stone-950 font-display font-extrabold text-xs sm:text-sm tracking-[0.12em] flex items-center justify-center gap-2 shadow-lg transition"
                    >
                      <Play className="w-4 h-4 fill-stone-950" />
                      <span>
                        {tr(
                          language,
                          `TIẾP TỤC SOLO (LV.${savedSolo.level})`,
                          `CONTINUE SOLO (LV.${savedSolo.level})`
                        )}
                      </span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!gameModes.soloEnabled}
                  onClick={() => {
                    if (!gameModes.soloEnabled) return;
                    if (detectTouchDevice()) {
                      void requestFullscreenLandscape();
                    }
                    setMultiplayerPatch({ mode: 'SOLO' });
                    void launchWithGeneratedMap('SOLO', undefined, undefined, undefined, 1, undefined, difficultyConfig);
                  }}
                  className={`ui-btn-primary w-full px-8 text-amber-50 font-display font-extrabold tracking-[0.16em] flex items-center justify-center gap-2 transition-all duration-150 ${
                    !gameModes.soloEnabled ? 'opacity-50 cursor-not-allowed' : 'hover:scale-[1.03] hover:brightness-110 active:scale-95'
                  } ${
                    isCompactLandscape ? 'mt-2.5 py-2.5 text-xs' : 'mt-3.5 py-3.5 sm:py-4 text-sm sm:text-base'
                  }`}
                >
                  <Play className={isCompactLandscape ? 'w-4 h-4 fill-amber-50' : 'w-5 h-5 fill-amber-50'} />
                  {savedSolo
                    ? tr(language, 'BẮT ĐẦU HÀNH TRÌNH MỚI', 'START NEW JOURNEY')
                    : tr(language, 'BẮT ĐẦU HÀNH TRÌNH', 'BEGIN JOURNEY')}
                </button>
              </>
            ) : (
              <div className={`text-left ${isCompactLandscape ? 'mt-2 space-y-2' : 'mt-3.5 space-y-3'}`}>
                {/* Saved Co-op Progress Preview Card (shown on Co-op tab before creating/joining a room) */}
                {!lobbyIsPvp && !roomCode && authUser?.isRegistered && savedCoop && !loadingSave && (
                  <div className="rounded-xl bg-gradient-to-r from-emerald-950/90 via-teal-950/85 to-stone-950/90 border border-emerald-400/60 p-2.5 shadow-[0_0_20px_rgba(16,185,129,0.2)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Users className="w-4 h-4 text-emerald-300 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[11px] sm:text-xs font-extrabold text-emerald-200 truncate">
                            {tr(language, 'Tiến trình Co-op đã lưu', 'Saved Co-op Progress')}
                          </div>
                          <div className="text-[10px] text-emerald-100/75 font-mono">
                            {savedCoop.defeatedBossIds?.length ?? 0}/{savedCoop.bossCount ?? 5} Boss •{' '}
                            {savedCoop.players?.length ?? 1}{' '}
                            {tr(language, 'người chơi', 'players')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await clearOpenWorldSave('COOP');
                          if (ok) setSavedCoop(null);
                        }}
                        className="px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-[10px] font-bold inline-flex items-center gap-1 shrink-0 transition"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{tr(language, 'Xóa', 'Reset')}</span>
                      </button>
                    </div>
                    {Array.isArray(savedCoop.players) && savedCoop.players.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {savedCoop.players.map((pl, idx) => (
                          <span
                            key={`${pl.profileId || pl.name}-${idx}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-950/80 border border-emerald-500/35 text-[10px] text-emerald-100"
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: pl.cloakColor || '#34d399' }}
                            />
                            <span className="font-bold">{pl.name}</span>
                            <span className="font-mono text-emerald-300">Lv.{pl.level}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-[10px] text-emerald-200/80">
                      {tr(
                        language,
                        'Tạo phòng Co-op để mời đồng đội vào sảnh, sau đó nhấn "Tiếp tục tiến trình Co-op" để khôi phục đúng vị trí & trang bị của tất cả mọi người.',
                        'Create a Co-op room so teammates can join the lobby, then click "Resume Co-op Save" to restore everyone’s exact positions & gear.'
                      )}
                    </p>
                  </div>
                )}

                {/* PvP Rules Banner */}
                {lobbyIsPvp && !roomCode && (
                  <div className="rounded-xl bg-[#271222]/80 border border-fuchsia-500/45 p-3 text-xs text-amber-50/95 space-y-1 shadow-inner">
                    <div className="font-bold text-amber-300 flex items-center gap-1.5">
                      <Swords className="w-3.5 h-3.5 text-rose-400" />
                      {tr(
                        language,
                        'Luật Chế Độ Đối Kháng (Battle Royale 2–5 Người)',
                        'PvP Battle Royale Rules (2–5 Players)'
                      )}
                    </div>
                    <p className="text-[11px] text-amber-100/85 leading-relaxed">
                      {language === 'en' ? (
                        <>
                          Map scales dynamically by player count • Farm mobs &amp; Boss up to{' '}
                          <span className="text-amber-300 font-bold">LV.15</span> • Toxic Fog
                          shrinks faster with fewer survivors; staying inside for over{' '}
                          <span className="text-rose-300 font-bold">2 seconds</span> deals damage •
                          Last Warden standing wins!
                        </>
                      ) : (
                        <>
                          Bản đồ tự co giãn theo số người • Farm quái &amp; săn Boss lên tối đa{' '}
                          <span className="text-amber-300 font-bold">LV.15</span> • Mây sương độc thu hẹp
                          nhanh hơn khi ít người, đứng trong sương quá{' '}
                          <span className="text-rose-300 font-bold">2 giây</span> sẽ mất máu • Người sống
                          sót cuối cùng chiến thắng!
                        </>
                      )}
                    </p>
                  </div>
                )}

                {/* Player Name & Cloak Color Picker */}
                {!roomCode && (
                  <div className="rounded-xl bg-[#16100c]/82 border border-[#6e5034]/65 p-3 shadow-inner">
                    <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                      <div className="flex-1">
                        <label className="block text-[11px] font-bold text-amber-200/90 mb-1">
                          {tr(language, 'Tên nhân vật', 'Character Name')}
                        </label>
                        <input
                          type="text"
                          maxLength={18}
                          value={playerName}
                          onChange={(e) => setPlayerProfile(e.target.value, cloakColor)}
                          placeholder={tr(language, 'Nhập tên Warden...', 'Enter Warden name...')}
                          className="w-full px-3 py-2 rounded-lg bg-[#0f0b08] border border-[#7c5a3a]/80 text-amber-50 placeholder:text-stone-500 text-sm focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-amber-200/90 mb-1">
                          {tr(language, 'Màu áo choàng', 'Cloak Color')}
                        </label>
                        <div className="flex items-center gap-2">
                          {CLOAK_PRESETS.map((preset) => (
                            <button
                              key={preset.hex}
                              type="button"
                              title={preset.name}
                              onClick={() => setPlayerProfile(playerName, preset.hex)}
                              className={`w-7 h-7 rounded-full border-2 transition ${
                                cloakColor === preset.hex
                                  ? 'border-amber-300 scale-110 shadow-[0_0_10px_rgba(250,204,21,0.75)]'
                                  : 'border-[#5c432d] opacity-80 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: preset.hex }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Connection indicator */}
                <div className="flex items-center justify-between text-xs px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        connectionStatus === 'CONNECTED'
                          ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                          : connectionStatus === 'CONNECTING'
                          ? 'bg-amber-400 animate-pulse'
                          : 'bg-rose-500'
                      }`}
                    />
                    <span className="text-amber-100/90 font-medium">
                      {connectionStatus === 'CONNECTED'
                        ? tr(language, 'Đã kết nối máy chủ phòng chơi', 'Connected to room server')
                        : connectionStatus === 'CONNECTING'
                        ? tr(language, 'Đang kết nối máy chủ...', 'Connecting to server...')
                        : tr(language, 'Chưa kết nối máy chủ phòng', 'Disconnected from server')}
                    </span>
                  </div>
                  {!roomCode && (
                    <button
                      type="button"
                      onClick={() => {
                        multiplayerClient.connect();
                        multiplayerClient.requestRoomList();
                      }}
                      className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 font-bold"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {tr(language, 'Làm mới', 'Refresh')}
                    </button>
                  )}
                </div>

                {roomError && (
                  <div className="px-3.5 py-2 rounded-xl bg-rose-950/85 border border-rose-400/65 text-rose-100 text-xs font-semibold">
                    {roomError}
                  </div>
                )}

                {!roomCode ? (
                  <>
                    {/* Difficulty Selector before creating Co-op / PvP Room */}
                    <DifficultySelector
                      value={difficultyConfig}
                      onChange={setDifficultyConfig}
                      language={language}
                      partySize={isPvpTab ? 2 : 1}
                      mode={isPvpTab ? 'PVP' : 'COOP'}
                      compact={isCompactLandscape}
                    />

                    {/* Create Room (3D Plaque Button) & Join by Code */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                      <button
                        type="button"
                        onClick={() =>
                          multiplayerClient.createRoom(
                            playerName || 'Warden',
                            cloakColor,
                            isPvpTab ? 'PVP' : 'COOP',
                            difficultyConfig
                          )
                        }
                        className={`py-3 px-6 text-amber-50 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 hover:scale-[1.03] hover:brightness-110 active:scale-95 transition-all duration-150 ${
                          isPvpTab ? 'ui-btn-pvp' : 'ui-btn-primary'
                        }`}
                      >
                        <Plus className="w-4 h-4 stroke-[2.5] shrink-0" />
                        <span>
                          {isPvpTab
                            ? tr(language, 'Tạo Phòng Đối Kháng (2–5)', 'Create PvP Room (2–5)')
                            : tr(language, 'Tạo Phòng Co-op (1–5)', 'Create Co-op Room (1–5)')}
                        </span>
                      </button>

                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          maxLength={8}
                          value={joinCodeInput}
                          onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                          placeholder={tr(language, 'Mã phòng...', 'Room code...')}
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#0f0b08] border border-[#7c5a3a]/80 text-amber-50 placeholder:text-stone-500 text-sm font-mono uppercase tracking-widest focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          disabled={!joinCodeInput.trim()}
                          onClick={() =>
                            multiplayerClient.joinRoom(
                              joinCodeInput,
                              playerName || 'Warden',
                              cloakColor
                            )
                          }
                          className="ui-tab-pill px-4 py-2 text-amber-200 text-xs font-extrabold whitespace-nowrap hover:scale-105 hover:brightness-110 active:scale-95 disabled:opacity-45 disabled:hover:scale-100 transition-all duration-150"
                        >
                          {tr(language, 'Vào Phòng', 'Join')}
                        </button>
                      </div>
                    </div>

                    {/* Active Public Rooms List */}
                    <div className="rounded-xl bg-[#16100c]/82 border border-[#6e5034]/65 p-3 shadow-inner">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-200/80 mb-2">
                        {tr(
                          language,
                          `Phòng đang hoạt động (${publicRooms.length})`,
                          `Active Rooms (${publicRooms.length})`
                        )}
                      </div>
                      {publicRooms.length === 0 ? (
                        <div className="text-xs text-amber-100/60 py-2.5 text-center">
                          {tr(
                            language,
                            'Chưa có phòng nào. Hãy tạo phòng mới rồi gửi mã cho bạn bè!',
                            'No active rooms yet. Create a room and share the code with friends!'
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                          {publicRooms.map((r) => {
                            const isFull = r.playerCount >= r.maxPlayers;
                            const isLocked = isFull || (r.roomMode === 'PVP' && r.started);
                            return (
                              <div
                                key={r.code}
                                className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0f0b08]/90 border border-[#563d27]/70 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold shrink-0 ${
                                      r.roomMode === 'PVP'
                                        ? 'bg-purple-500/25 text-purple-200 border border-purple-400/50'
                                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                    }`}
                                  >
                                    {r.roomMode === 'PVP' ? 'PVP' : 'CO-OP'}
                                  </span>
                                  {(() => {
                                    const dMeta =
                                      DIFFICULTY_META[r.difficultyPreset ?? 'NORMAL'] ??
                                      DIFFICULTY_META.NORMAL;
                                    return (
                                      <span
                                        className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold shrink-0 ${dMeta.badgeCls}`}
                                      >
                                        {dMeta.label[language]}
                                      </span>
                                    );
                                  })()}
                                  <span className="font-mono font-bold text-amber-300 tracking-wider">
                                    {r.code}
                                  </span>
                                  <span className="text-amber-50/90 truncate">{r.hostName}</span>
                                  <span className="px-1.5 py-0.5 rounded bg-[#271d15] text-amber-200/80 text-[10px] shrink-0">
                                    {r.started
                                      ? tr(language, 'Đang đấu', 'In Match')
                                      : tr(language, 'Đang chờ', 'Waiting')}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`font-mono font-bold ${
                                      isFull ? 'text-rose-400' : 'text-emerald-400'
                                    }`}
                                  >
                                    {r.playerCount}/{r.maxPlayers}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() =>
                                      multiplayerClient.joinRoom(
                                        r.code,
                                        playerName || 'Warden',
                                        cloakColor
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-md bg-amber-500/25 hover:bg-amber-500/40 disabled:opacity-40 border border-amber-400/70 text-amber-100 font-bold transition"
                                  >
                                    {isFull
                                      ? tr(language, 'Đầy', 'Full')
                                      : r.roomMode === 'PVP' && r.started
                                      ? tr(language, 'Đã bắt đầu', 'Started')
                                      : tr(language, 'Vào', 'Join')}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* Inside Room Waiting Lobby */
                  <div className="rounded-xl bg-[#16100c]/85 border border-[#7c5a3a]/75 p-3.5 space-y-3 shadow-inner">
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#4d3724]">
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-amber-200/80 font-semibold">
                          {lobbyIsPvp
                            ? tr(language, 'Mã Phòng Đối Kháng PvP', 'PvP Room Code')
                            : tr(language, 'Mã Phòng Co-op', 'Co-op Room Code')}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono text-2xl font-extrabold tracking-[0.2em] text-amber-300">
                            {roomCode}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2a1f17] hover:bg-[#3a2b20] border border-[#7c5a3a]/70 text-xs text-amber-100 font-semibold transition"
                          >
                            {copied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                {tr(language, 'Đã chép', 'Copied')}
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                {tr(language, 'Copy mã', 'Copy code')}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-bold text-emerald-400">
                          {roomPlayers.length} / {maxPlayers} {tr(language, 'Người chơi', 'Players')}
                        </div>
                        <div className="text-[11px] text-amber-100/70">
                          {lobbyIsPvp
                            ? tr(language, 'Sinh ngẫu nhiên cách xa nhau', 'Random spaced spawns')
                            : tr(language, 'Gửi mã cho bạn bè cùng mạng', 'Share code with friends')}
                        </div>
                      </div>
                    </div>

                    {/* Room Activity Notification (Join / Leave / Disconnect / Host Handover) */}
                    {roomNotice && (
                      <div
                        className={`rounded-lg px-3 py-2 text-xs font-bold border flex items-center justify-between gap-2 ${
                          roomNotice.includes('🚪') || roomNotice.includes('📡')
                            ? 'bg-rose-950/75 border-rose-400/60 text-rose-100'
                            : 'bg-emerald-950/70 border-emerald-400/50 text-emerald-100'
                        }`}
                      >
                        <span className="leading-snug">{roomNotice}</span>
                        <button
                          type="button"
                          onClick={() => setMultiplayerPatch({ roomNotice: null })}
                          className="text-[10px] opacity-70 hover:opacity-100 px-1 shrink-0"
                        >
                          ✕
                        </button>
                      </div>
                    )}

                    {/* 5 Player Slots */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {Array.from({ length: maxPlayers }).map((_, idx) => {
                        const member = roomPlayers[idx];
                        if (!member) {
                          return (
                            <div
                              key={`empty-${idx}`}
                              className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-dashed border-[#5c432d] text-xs text-amber-100/45"
                            >
                              <span className="w-3 h-3 rounded-full bg-[#2a1f17]" />
                              {tr(
                                language,
                                `Ô trống #${idx + 1} — Đang chờ người chơi...`,
                                `Open Slot #${idx + 1} — Waiting for player...`
                              )}
                            </div>
                          );
                        }
                        return (
                          <div
                            key={member.id}
                            className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0f0b08]/90 border border-[#6e5034]/80 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-amber-200/80 shrink-0"
                                style={{ backgroundColor: member.cloakColor }}
                              />
                              <span className="font-bold text-amber-50 truncate">{member.name}</span>
                            </div>
                            {member.isHost && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0">
                                <Crown className="w-3 h-3" /> {tr(language, 'Chủ phòng', 'Host')}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Difficulty Selector inside Waiting Lobby (Host editable, Guest read-only) */}
                    <DifficultySelector
                      value={difficultyConfig}
                      onChange={setDifficultyConfig}
                      language={language}
                      partySize={Math.max(1, roomPlayers.length)}
                      mode={lobbyIsPvp ? 'PVP' : 'COOP'}
                      readOnly={!isHost}
                      compact={isCompactLandscape}
                    />

                    {/* Room-Wide Waiting Lobby Chat */}
                    <LobbyChatPanel language={language} />

                    {/* Co-op Saved Progress Resume Banner inside Waiting Lobby (Host can launch saved world for ALL teammates!) */}
                    {!lobbyIsPvp && isHost && authUser?.isRegistered && savedCoop && (
                      <div className="rounded-xl bg-gradient-to-r from-emerald-950/90 via-teal-950/85 to-stone-950/90 border border-emerald-400/65 p-2.5 space-y-2 shadow-[0_0_24px_rgba(16,185,129,0.22)]">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-extrabold text-emerald-200 flex items-center gap-1.5">
                              <Compass className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                              <span>
                                {tr(language, 'Tiến trình Co-op đã lưu', 'Saved Co-op Progress')}
                              </span>
                            </div>
                            <div className="text-[10px] text-emerald-100/80 font-mono">
                              {savedCoop.defeatedBossIds?.length ?? 0}/{savedCoop.bossCount ?? 5}{' '}
                              Boss • {savedCoop.players?.length ?? 1}{' '}
                              {tr(language, 'người đã lưu', 'saved players')}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await clearOpenWorldSave('COOP');
                              if (ok) setSavedCoop(null);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-[10px] font-bold inline-flex items-center gap-1 shrink-0 transition"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{tr(language, 'Xóa', 'Reset')}</span>
                          </button>
                        </div>
                        {Array.isArray(savedCoop.players) && savedCoop.players.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {savedCoop.players.map((pl, idx) => (
                              <span
                                key={`lobby-save-${pl.profileId || pl.name}-${idx}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-950/80 border border-emerald-500/35 text-[10px] text-emerald-100"
                              >
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: pl.cloakColor || '#34d399' }}
                                />
                                <span className="font-bold">{pl.name}</span>
                                <span className="font-mono text-emerald-300">Lv.{pl.level}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => multiplayerClient.startRoomGame(savedCoop)}
                          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 active:scale-[0.98] text-stone-950 font-display font-extrabold text-xs sm:text-sm tracking-wider flex items-center justify-center gap-2 shadow-lg transition"
                        >
                          <Play className="w-4 h-4 fill-stone-950" />
                          <span>
                            {tr(
                              language,
                              `TIẾP TỤC TIẾN TRÌNH CO-OP (${roomPlayers.length}/${maxPlayers})`,
                              `RESUME CO-OP SAVE (${roomPlayers.length}/${maxPlayers})`
                            )}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* Lobby Action Buttons */}
                    <div className="flex items-center gap-2.5 pt-1">
                      {isHost ? (
                        <button
                          type="button"
                          disabled={lobbyIsPvp && roomPlayers.length < 2}
                          onClick={() => multiplayerClient.startRoomGame()}
                          className={`flex-1 py-3.5 px-6 text-amber-50 font-display font-extrabold tracking-wider text-xs sm:text-sm flex items-center justify-center gap-2 hover:scale-[1.03] hover:brightness-110 active:scale-95 disabled:opacity-45 disabled:hover:scale-100 disabled:cursor-not-allowed transition-all duration-150 ${
                            lobbyIsPvp ? 'ui-btn-pvp' : 'ui-btn-primary'
                          }`}
                        >
                          <Play className="w-4 h-4 fill-current" />
                          {lobbyIsPvp
                            ? roomPlayers.length < 2
                              ? tr(
                                  language,
                                  `CẦN TỐI THIỂU 2 NGƯỜI (${roomPlayers.length}/${maxPlayers})`,
                                  `NEED AT LEAST 2 PLAYERS (${roomPlayers.length}/${maxPlayers})`
                                )
                              : tr(
                                  language,
                                  `BẮT ĐẦU ĐỐI KHÁNG (${roomPlayers.length}/${maxPlayers})`,
                                  `START PVP (${roomPlayers.length}/${maxPlayers})`
                                )
                            : tr(
                                language,
                                `BẮT ĐẦU CHƠI (${roomPlayers.length}/${maxPlayers})`,
                                `START CO-OP (${roomPlayers.length}/${maxPlayers})`
                              )}
                        </button>
                      ) : (
                        <div className="flex-1 py-3 px-4 rounded-xl bg-[#0f0b08]/90 border border-amber-500/35 text-amber-200 text-xs font-semibold text-center">
                          {tr(
                            language,
                            'Đang chờ Chủ phòng nhấn Bắt đầu...',
                            'Waiting for Host to start...'
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => multiplayerClient.leaveRoom()}
                        className="ui-tab-pill py-3 px-4 text-amber-100 text-xs font-extrabold flex items-center gap-1.5 hover:scale-105 hover:brightness-110 active:scale-95 transition-all duration-150"
                      >
                        <LogOut className="w-4 h-4" />
                        {tr(language, 'Rời', 'Leave')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Compact Graphics / Thermal Quality Selector (Eco / Balanced / High) */}
            <div className="mt-3 pt-2.5 border-t border-[#5a412a]/70 flex flex-wrap items-center justify-between gap-2 text-[10px] sm:text-[11px]">
              <span className="text-amber-200/80 font-semibold">
                {tr(language, 'Đồ họa & Tản nhiệt:', 'Graphics & Thermal:')}
              </span>
              <div className="flex items-center gap-1">
                {(
                  [
                    {
                      id: 'ECO',
                      label: tr(language, 'Tiết kiệm pin', 'Eco'),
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
                ).map(({ id, label, icon: Icon, activeCls }) => {
                  const isActive = graphicsQuality === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setGraphicsQuality(id as GraphicsQuality)}
                      className={`px-2 py-1 rounded-lg border font-bold inline-flex items-center gap-1 transition active:scale-95 ${
                        isActive
                          ? activeCls
                          : 'bg-[#16100c]/85 border-[#5a412a] text-amber-100/70 hover:text-amber-50'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Co-op Respawn Overlay
  if (gameOver && mode === 'COOP') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/82 p-3 sm:p-4">
        <div className={`w-full ${isCompactLandscape ? 'max-w-md' : 'max-w-lg'}`}>
          <div
            className={`ui-menu-board w-full text-center ${
              isCompactLandscape
                ? 'px-[12%] py-[clamp(22px,8dvh,38px)]'
                : 'px-[12%] py-[clamp(40px,8dvh,56px)]'
            }`}
          >
            <div className="w-12 h-12 sm:w-14 sm:h-14 mx-auto rounded-full bg-rose-500/20 border-2 border-rose-400 flex items-center justify-center mb-2.5">
              <HeartPulse className="w-6 h-6 sm:w-7 sm:h-7 text-rose-300 animate-pulse" />
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-wider text-rose-300 drop-shadow">
              {tr(language, 'BẠN ĐÃ GỤC NGÃ', 'YOU HAVE FALLEN')}
            </h2>
            {localMatchStats.deathCause && (
              <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/85 border border-rose-500/55 text-rose-200 text-xs font-bold">
                <Skull className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>
                  {tr(language, 'Nguyên nhân:', 'Cause:')} {localMatchStats.deathCause}
                </span>
              </div>
            )}
            <p className="mt-2 text-xs sm:text-sm text-amber-50/90 leading-relaxed">
              {language === 'en' ? (
                <>
                  Your allies are still fighting! You will respawn at Start Clearing in{' '}
                  <span className="font-mono font-bold text-amber-300">{respawnCountdown}s</span>{' '}
                  (keeping your level and gear).
                </>
              ) : (
                <>
                  Đồng đội của bạn vẫn đang chiến đấu! Bạn sẽ tự động hồi sinh tại Bãi Cỏ Khởi Đầu sau{' '}
                  <span className="font-mono font-bold text-amber-300">{respawnCountdown}s</span> (giữ
                  nguyên cấp độ và trang bị).
                </>
              )}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#16100c]/88 border border-[#6e5034]/75 p-2 text-[11px]">
              <div>
                <div className="text-amber-200/70">{tr(language, 'DMG Gây', 'Dmg Dealt')}</div>
                <div className="font-mono font-extrabold text-amber-300">
                  {localMatchStats.damageDealt.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-amber-200/70">{tr(language, 'DMG Nhận', 'Dmg Taken')}</div>
                <div className="font-mono font-extrabold text-rose-300">
                  {localMatchStats.damageTaken.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-amber-200/70">{tr(language, 'Hồi Máu', 'Healed')}</div>
                <div className="font-mono font-extrabold text-emerald-300">
                  +{localMatchStats.healingDone.toLocaleString()}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={respawnLocalCoopPlayer}
              className="ui-btn-primary mt-4 w-full py-3 px-6 text-amber-50 font-display font-extrabold tracking-wider text-sm hover:scale-[1.03] hover:brightness-110 active:scale-95 transition-all duration-150"
            >
              {tr(language, 'HỒI SINH NGAY', 'RESPAWN NOW')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5. Solo Game Over Modal
  if (gameOver && mode === 'SOLO') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/84 p-3 sm:p-4">
        <div className={`w-full ${isCompactLandscape ? 'max-w-md' : 'max-w-lg'}`}>
          <div
            className={`ui-menu-board w-full text-center ${
              isCompactLandscape
                ? 'px-[12%] py-[clamp(22px,8dvh,38px)]'
                : 'px-[12%] py-[clamp(40px,8dvh,56px)]'
            }`}
          >
            <div className="w-12 h-12 sm:w-14 sm:h-14 mx-auto rounded-full bg-red-500/20 border-2 border-red-400 flex items-center justify-center mb-2.5">
              <Skull className="w-6 h-6 sm:w-7 sm:h-7 text-red-300" />
            </div>
            <h2 className="font-display text-xl sm:text-3xl font-extrabold tracking-wider text-rose-300 drop-shadow">
              {tr(language, 'GỤC NGÃ TRÊN ĐỒNG CỎ', 'FALLEN IN THE MEADOW')}
            </h2>
            {localMatchStats.deathCause && (
              <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/85 border border-rose-500/55 text-rose-200 text-xs font-bold">
                <Skull className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>
                  {tr(language, 'Nguyên nhân:', 'Cause:')} {localMatchStats.deathCause}
                </span>
              </div>
            )}

            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#16100c]/88 border border-[#6e5034]/75 p-2.5 text-xs">
              <div>
                <div className="text-[10px] text-amber-200/70">{tr(language, 'DMG Gây', 'Dmg Dealt')}</div>
                <div className="font-mono font-extrabold text-amber-300">
                  {localMatchStats.damageDealt.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-amber-200/70">{tr(language, 'DMG Nhận', 'Dmg Taken')}</div>
                <div className="font-mono font-extrabold text-rose-300">
                  {localMatchStats.damageTaken.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-amber-200/70">{tr(language, 'Hồi Máu', 'Healed')}</div>
                <div className="font-mono font-extrabold text-emerald-300">
                  +{localMatchStats.healingDone.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="mt-3 flex justify-center gap-6 text-xs sm:text-sm text-amber-50">
              <div className="flex items-center gap-1.5">
                <Sword className="w-4 h-4 text-amber-300" />
                {tr(language, 'Cấp', 'Level')} <span className="font-bold text-amber-300">{player.level}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-orange-400" />
                <span className="font-bold text-orange-300">{player.embers}</span>{' '}
                {getCurrencyLabel(language)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void launchWithGeneratedMap('SOLO')}
              className="ui-btn-pvp mt-4 w-full py-3.5 px-6 text-amber-50 font-display font-extrabold tracking-widest text-sm flex items-center justify-center gap-2 hover:scale-[1.03] hover:brightness-110 active:scale-95 transition-all duration-150"
            >
              <RotateCcw className="w-4 h-4" />
              {tr(language, 'THỬ LẠI', 'TRY AGAIN')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 6. PvE Victory Modal (Solo summary & Full Co-op Match Result Table!)
  if (victory && !victoryDismissed && mode !== 'PVP') {
    const isCoopVictory = mode === 'COOP';
    const coopRows = isCoopVictory
      ? (roomPlayers.length > 0
          ? roomPlayers
          : [
              {
                id: myPlayerId ?? 'LOCAL',
                name: playerName || 'Warden',
                cloakColor,
                level: player.level,
                hp: player.currentHp,
                maxHp: player.maxHp,
                isHost,
                mobKills: 0,
                deaths: localMatchStats.deaths,
                damageDealt: localMatchStats.damageDealt,
                damageTaken: localMatchStats.damageTaken,
                healingDone: localMatchStats.healingDone,
                deathCause: localMatchStats.deathCause,
              },
            ]
        )
          .map((member) => {
            const isMe = member.id === myPlayerId || (!myPlayerId && member.id === 'LOCAL');
            const liveRemote = !isMe ? gameRefs.remotePlayers.get(member.id) : undefined;
            const damageDealt = isMe
              ? Math.max(member.damageDealt ?? 0, localMatchStats.damageDealt)
              : Math.max(member.damageDealt ?? 0, liveRemote?.damageDealt ?? 0);
            const damageTaken = isMe
              ? Math.max(member.damageTaken ?? 0, localMatchStats.damageTaken)
              : Math.max(member.damageTaken ?? 0, liveRemote?.damageTaken ?? 0);
            const healingDone = isMe
              ? Math.max(member.healingDone ?? 0, localMatchStats.healingDone)
              : Math.max(member.healingDone ?? 0, liveRemote?.healingDone ?? 0);
            const deaths = isMe
              ? Math.max(member.deaths ?? 0, localMatchStats.deaths)
              : Math.max(member.deaths ?? 0, liveRemote?.deaths ?? 0);
            const deathCause = isMe
              ? localMatchStats.deathCause ?? member.deathCause ?? null
              : liveRemote?.deathCause ?? member.deathCause ?? null;
            const level = isMe ? player.level : Math.max(member.level, liveRemote?.level ?? 1);
            return {
              id: member.id,
              name: member.name,
              cloakColor: member.cloakColor,
              isHost: member.isHost,
              isMe,
              level,
              mobKills: member.mobKills ?? 0,
              damageDealt,
              damageTaken,
              healingDone,
              deaths,
              deathCause,
            };
          })
          .sort((a, b) => b.damageDealt - a.damageDealt || b.mobKills - a.mobKills)
      : [];

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/84 p-2 sm:p-4 overflow-y-auto">
        <div
          className={`w-full ${
            isCoopVictory
              ? isCompactLandscape
                ? 'max-w-[740px]'
                : 'max-w-4xl'
              : isCompactLandscape
              ? 'max-w-md'
              : 'max-w-lg'
          }`}
        >
          <div
            className={`ui-menu-board w-full max-h-[94dvh] flex flex-col text-center ${
              isCoopVictory
                ? isCompactLandscape
                  ? 'px-[9.5%] py-[clamp(22px,8dvh,38px)]'
                  : 'px-[9.5%] py-[clamp(42px,8dvh,58px)]'
                : isCompactLandscape
                ? 'px-[12%] py-[clamp(24px,9dvh,40px)]'
                : 'px-[12%] py-[clamp(42px,8dvh,60px)]'
            }`}
          >
            <div className="overflow-y-auto pr-0.5">
              <div
                className={`ui-title-banner mx-auto flex flex-col items-center justify-center ${
                  isCompactLandscape ? 'max-w-sm px-6 py-2' : 'max-w-lg px-8 py-3'
                }`}
              >
                <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.2em] text-amber-300 font-bold flex items-center gap-1">
                  <Trophy className="w-3.5 h-3.5 text-amber-300" />
                  {isCoopVictory
                    ? tr(language, 'CHIẾN THẮNG HỢP TÁC (CO-OP)', 'CO-OP VICTORY')
                    : tr(language, 'CHIẾN THẮNG', 'VICTORY')}
                </div>
                <h2
                  className={`font-display font-extrabold tracking-wider text-amber-100 drop-shadow mt-0.5 ${
                    isCompactLandscape ? 'text-base' : 'text-xl sm:text-2xl'
                  }`}
                >
                  {tr(language, 'ĐÈN LINH HỒN ĐÃ THẮP SÁNG!', 'SPIRIT LANTERN LIT!')}
                </h2>
              </div>

              <p className="mt-2 text-xs sm:text-sm text-amber-50/90 leading-relaxed">
                {isCoopVictory
                  ? tr(
                      language,
                      'Cả đội đã thanh tẩy tất cả Đấu trường Boss! Bảng tổng kết chiến đấu của đội:',
                      'Your party cleared all Boss Arenas! Party combat results:'
                    )
                  : tr(
                      language,
                      'Bạn đã đánh bại Thần Rừng Cổ Đại! Ánh nắng ấm áp trở lại Đồng Cỏ Lumina.',
                      "You defeated the Ancient Forest Guardian! Warm sunlight floods Meadow's Edge once more."
                    )}
              </p>

              {isCoopVictory ? (
                <div className="mt-3 rounded-xl bg-[#16100c]/88 border border-[#6e5034]/75 overflow-x-auto shadow-inner text-left">
                  <table className="w-full min-w-[580px] border-collapse text-[11px] sm:text-xs">
                    <thead>
                      <tr className="bg-[#110c09]/95 text-[10px] uppercase tracking-wider text-amber-200/85 border-b border-[#5b4129]/75">
                        <th className="py-2 px-2.5">{tr(language, 'Người chơi', 'Player')}</th>
                        <th className="py-2 px-2 text-center">{tr(language, 'Quái', 'Mobs')}</th>
                        <th className="py-2 px-2 text-right">{tr(language, 'DMG Gây', 'Dealt')}</th>
                        <th className="py-2 px-2 text-right">{tr(language, 'DMG Nhận', 'Taken')}</th>
                        <th className="py-2 px-2 text-right">{tr(language, 'Hồi Máu', 'Healed')}</th>
                        <th className="py-2 px-2.5 text-right">
                          {tr(language, 'Nguyên nhân gục', 'Death Cause')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#423020]/70">
                      {coopRows.map((row) => (
                        <tr
                          key={row.id}
                          className={row.isMe ? 'bg-amber-500/15 text-amber-100' : 'text-stone-100'}
                        >
                          <td className="py-2 px-2.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-white/70 shrink-0"
                                style={{ backgroundColor: row.cloakColor }}
                              />
                              <span className="font-bold truncate max-w-[115px] sm:max-w-[150px]">
                                {row.name}
                              </span>
                              {row.isHost && <Crown className="w-3 h-3 text-amber-300 shrink-0" />}
                              <span className="font-mono text-[10px] text-amber-300/90 shrink-0">
                                Lv.{row.level}
                              </span>
                              {row.isMe && (
                                <span className="px-1 py-0.2 rounded bg-amber-500/25 text-amber-200 text-[9px] font-bold shrink-0">
                                  {tr(language, 'Bạn', 'You')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-center font-mono font-bold text-purple-300">
                            {row.mobKills}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-amber-300 whitespace-nowrap">
                            {row.damageDealt.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-rose-300 whitespace-nowrap">
                            {row.damageTaken.toLocaleString()}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-emerald-300 whitespace-nowrap">
                            +{row.healingDone.toLocaleString()}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            {row.deaths === 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold whitespace-nowrap">
                                <Sparkles className="w-3 h-3 shrink-0" />
                                {tr(language, 'Chưa gục ngã', 'No Deaths')}
                              </span>
                            ) : (
                              <span
                                title={row.deathCause ?? undefined}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-950/80 border border-rose-500/50 text-rose-200 text-[10px] font-semibold max-w-[185px] truncate"
                              >
                                <Skull className="w-3 h-3 text-rose-400 shrink-0" />
                                <span className="truncate">
                                  {row.deathCause || tr(language, 'Quái vật', 'Monster')}
                                  {row.deaths > 1 ? ` (×${row.deaths})` : ''}
                                </span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#16100c]/88 border border-[#6e5034]/75 p-2.5 text-xs">
                    <div>
                      <div className="text-[10px] text-amber-200/70">
                        {tr(language, 'DMG Gây', 'Dmg Dealt')}
                      </div>
                      <div className="font-mono font-extrabold text-amber-300">
                        {localMatchStats.damageDealt.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-amber-200/70">
                        {tr(language, 'DMG Nhận', 'Dmg Taken')}
                      </div>
                      <div className="font-mono font-extrabold text-rose-300">
                        {localMatchStats.damageTaken.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-amber-200/70">
                        {tr(language, 'Hồi Máu', 'Healed')}
                      </div>
                      <div className="font-mono font-extrabold text-emerald-300">
                        +{localMatchStats.healingDone.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex justify-center gap-6 text-sm text-amber-50">
                    <div>
                      {tr(language, 'Cấp', 'Level')}{' '}
                      <span className="font-bold text-amber-300">{player.level}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Flame className="w-4 h-4 text-orange-400" />
                      <span className="font-bold text-orange-300">{player.embers}</span>{' '}
                {getCurrencyLabel(language)}
                    </div>
                  </div>
                </>
              )}

              <div className="mt-4 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={continueAfterVictory}
                  className="ui-btn-primary flex-1 py-3.5 px-5 text-amber-50 font-display font-extrabold tracking-wider text-xs sm:text-sm hover:scale-[1.03] hover:brightness-110 active:scale-95 transition-all duration-150"
                >
                  {tr(language, 'TIẾP TỤC KHÁM PHÁ', 'CONTINUE EXPLORING')}
                </button>
                {(mode === 'SOLO' || isHost) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (mode === 'SOLO') {
                        void launchWithGeneratedMap('SOLO');
                      } else {
                        resetGame();
                      }
                    }}
                    className="ui-tab-pill py-3.5 px-5 text-amber-100 font-display font-bold tracking-wider text-xs sm:text-sm flex items-center justify-center gap-1.5 hover:scale-105 hover:brightness-110 active:scale-95 transition-all duration-150"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {tr(language, 'CHƠI LẠI', 'REPLAY')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
