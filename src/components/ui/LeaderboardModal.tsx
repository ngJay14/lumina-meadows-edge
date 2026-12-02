import { useEffect, useState } from 'react';
import {
  Clock,
  Crown,
  Database,
  History,
  RefreshCw,
  Skull,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  fetchLeaderboard,
  fetchMatchHistory,
  fetchMyProfile,
  fetchServerHealth,
  getOrCreateProfileId,
  PersistentMatchRecord,
  PersistentPlayerProfile,
  ServerHealthSnapshot,
} from '../../net/dbClient';
import { Language, tr } from '../../i18n/translations';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  initialTab?: 'LEADERBOARD' | 'HISTORY';
  initialOnlyMine?: boolean;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function LeaderboardModal({
  open,
  onClose,
  language,
  initialTab = 'LEADERBOARD',
  initialOnlyMine = false,
}: LeaderboardModalProps) {
  const [tab, setTab] = useState<'LEADERBOARD' | 'HISTORY'>(initialTab);
  const [lbMode, setLbMode] = useState<'ALL' | 'PVP' | 'COOP' | 'SOLO'>('ALL');
  const [onlyMyHistory, setOnlyMyHistory] = useState(initialOnlyMine);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setOnlyMyHistory(initialOnlyMine);
  }, [open, initialTab, initialOnlyMine]);
  const [loading, setLoading] = useState(false);

  const [health, setHealth] = useState<ServerHealthSnapshot | null>(null);
  const [myProfile, setMyProfile] = useState<PersistentPlayerProfile | null>(null);
  const [entries, setEntries] = useState<PersistentPlayerProfile[]>([]);
  const [matches, setMatches] = useState<PersistentMatchRecord[]>([]);
  const [dbConnected, setDbConnected] = useState<boolean>(true);

  const myProfileId = getOrCreateProfileId();

  const loadData = async () => {
    setLoading(true);
    try {
      const [h, prof, lb, hist] = await Promise.all([
        fetchServerHealth(),
        fetchMyProfile(),
        fetchLeaderboard(lbMode, 25),
        fetchMatchHistory(onlyMyHistory, 18),
      ]);
      if (h) setHealth(h);
      setDbConnected(Boolean(h?.db?.connected ?? lb.dbConnected));
      setMyProfile(prof.profile);
      setEntries(lb.entries);
      setMatches(hist.matches);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadData();
  }, [open, lbMode, onlyMyHistory]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-2xl bg-gradient-to-b from-[#231912] via-[#18110c] to-[#120d09] border-2 border-[#a87c4f]/80 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden text-amber-50"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#5b4129] bg-[#140e0a]/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/70 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm sm:text-base tracking-wide text-amber-200 truncate">
                {tr(language, 'Bảng Xếp Hạng & Hồ Sơ Chiến Tích', 'Global Leaderboard & Match History')}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-[10px] sm:text-[11px] text-amber-100/70">
                <span className="inline-flex items-center gap-1">
                  <Database
                    className={`w-3 h-3 ${dbConnected ? 'text-emerald-400' : 'text-rose-400'}`}
                  />
                  <span className={dbConnected ? 'text-emerald-300 font-semibold' : 'text-rose-300'}>
                    PostgreSQL: {dbConnected ? health?.db?.database || 'lumina_game' : 'Offline'}
                  </span>
                </span>
                {health && (
                  <>
                    <span className="text-stone-600">•</span>
                    <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                      <Users className="w-3 h-3" />
                      {health.activeRooms} {tr(language, 'phòng', 'rooms')} • {health.onlinePlayers}{' '}
                      online
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="p-2 rounded-xl bg-[#271c14] hover:bg-[#35261b] border border-[#7c5a3a]/70 text-amber-200 transition active:scale-95"
              title={tr(language, 'Làm mới dữ liệu', 'Refresh data')}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-[#271c14] hover:bg-rose-950/80 border border-[#7c5a3a]/70 text-amber-200 transition active:scale-95"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* My Career Profile Summary Banner */}
        <div className="px-4 py-2.5 bg-[#1a130e]/90 border-b border-[#4d3724]">
          {myProfile ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="w-3.5 h-3.5 rounded-full border border-amber-200/80 shrink-0"
                  style={{ backgroundColor: myProfile.cloakColor }}
                />
                <span className="font-bold text-amber-200">{myProfile.displayName}</span>
                {myProfile.username && (
                  <span className="font-mono text-[10px] text-emerald-300">
                    @{myProfile.username}
                  </span>
                )}
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold">
                  Max LV.{myProfile.highestLevel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
                <span className="text-stone-300">
                  {tr(language, 'Trận', 'Matches')}:{' '}
                  <strong className="text-amber-200">{myProfile.matchesPlayed}</strong>
                </span>
                <span className="text-purple-300">
                  PvP W: <strong>{myProfile.pvpWins}</strong>
                </span>
                <span className="text-emerald-300">
                  Co-op W: <strong>{myProfile.coopWins}</strong>
                </span>
                <span className="text-sky-300">
                  Solo W: <strong>{myProfile.soloWins}</strong>
                </span>
                <span className="text-amber-300">
                  DMG: <strong>{myProfile.totalDamageDealt.toLocaleString()}</strong>
                </span>
                <span className="text-lime-300">
                  Heal: <strong>{myProfile.totalHealingDone.toLocaleString()}</strong>
                </span>
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-amber-100/65">
              {tr(
                language,
                'Hoàn thành trận Solo, Co-op hoặc PvP đầu tiên để lưu chiến tích vĩnh viễn vào PostgreSQL!',
                'Complete your first Solo, Co-op, or PvP match to persist your career stats in PostgreSQL!'
              )}
            </div>
          )}
        </div>

        {/* Main Tab Switcher */}
        <div className="flex items-center justify-between flex-wrap gap-2 px-4 py-2 border-b border-[#4d3724] bg-[#140e0a]/60">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('LEADERBOARD')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                tab === 'LEADERBOARD'
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'bg-[#1c140e] border-[#5c432d] text-amber-100/70 hover:text-amber-100'
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
              {tr(language, 'Bảng Xếp Hạng', 'Leaderboard')}
            </button>
            <button
              type="button"
              onClick={() => setTab('HISTORY')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                tab === 'HISTORY'
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                  : 'bg-[#1c140e] border-[#5c432d] text-amber-100/70 hover:text-amber-100'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              {tr(language, 'Lịch Sử Trận Đấu', 'Match History')}
            </button>
          </div>

          {tab === 'LEADERBOARD' ? (
            <div className="flex items-center gap-1">
              {(['ALL', 'PVP', 'COOP', 'SOLO'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLbMode(m)}
                  className={`px-2 py-1 rounded-md text-[10px] font-extrabold border transition ${
                    lbMode === m
                      ? 'bg-amber-500 text-stone-950 border-amber-300'
                      : 'bg-[#1e1610] text-amber-200/75 border-[#5c432d] hover:text-amber-100'
                  }`}
                >
                  {m === 'ALL' ? tr(language, 'Tất cả', 'All') : m}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setOnlyMyHistory(false)}
                className={`px-2 py-1 rounded-md text-[10px] font-extrabold border transition ${
                  !onlyMyHistory
                    ? 'bg-amber-500 text-stone-950 border-amber-300'
                    : 'bg-[#1e1610] text-amber-200/75 border-[#5c432d]'
                }`}
              >
                {tr(language, 'Toàn Server', 'Global')}
              </button>
              <button
                type="button"
                onClick={() => setOnlyMyHistory(true)}
                className={`px-2 py-1 rounded-md text-[10px] font-extrabold border transition ${
                  onlyMyHistory
                    ? 'bg-amber-500 text-stone-950 border-amber-300'
                    : 'bg-[#1e1610] text-amber-200/75 border-[#5c432d]'
                }`}
              >
                {tr(language, 'Của tôi', 'My Matches')}
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {tab === 'LEADERBOARD' ? (
            entries.length === 0 ? (
              <div className="text-center py-10 text-xs text-amber-100/60">
                {tr(
                  language,
                  'Chưa có chiến tích nào trong bảng xếp hạng. Hãy chơi 1 trận để lên Top 1!',
                  'No leaderboard records yet. Complete a match to claim #1!'
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#5b4129] text-[10px] uppercase tracking-wider text-amber-300/80">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2 pr-2">{tr(language, 'Chiến binh', 'Warden')}</th>
                      <th className="py-2 px-2 text-center">{tr(language, 'Thắng', 'Wins')}</th>
                      <th className="py-2 px-2 text-center">K/D/A</th>
                      <th className="py-2 px-2 text-center">{tr(language, 'Quái', 'Mobs')}</th>
                      <th className="py-2 px-2 text-right">{tr(language, 'Sát thương', 'DMG')}</th>
                      <th className="py-2 pl-2 text-right">{tr(language, 'Hồi máu', 'Heal')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#3a2a1c]">
                    {entries.map((p, idx) => {
                      const isMe = p.profileId === myProfileId;
                      const totalWins =
                        lbMode === 'PVP'
                          ? p.pvpWins
                          : lbMode === 'COOP'
                          ? p.coopWins
                          : lbMode === 'SOLO'
                          ? p.soloWins
                          : p.pvpWins + p.coopWins + p.soloWins;
                      return (
                        <tr
                          key={p.profileId}
                          className={isMe ? 'bg-amber-500/15' : 'hover:bg-white/[0.03]'}
                        >
                          <td className="py-2 pr-2 font-mono font-extrabold text-amber-300">
                            {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                          </td>
                          <td className="py-2 pr-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                                style={{ backgroundColor: p.cloakColor }}
                              />
                              <span className="font-bold text-amber-50 truncate max-w-[140px]">
                                {p.displayName}
                              </span>
                              {isMe && (
                                <span className="px-1 py-0.2 rounded bg-amber-400/25 text-amber-200 text-[9px] font-bold">
                                  YOU
                                </span>
                              )}
                              <span className="text-[10px] font-mono text-stone-400">
                                LV.{p.highestLevel}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-2 text-center font-mono font-bold text-emerald-300">
                            {totalWins}
                            <span className="text-stone-500 font-normal">/{p.matchesPlayed}</span>
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-[11px]">
                            <span className="text-emerald-300">{p.totalKills}</span>/
                            <span className="text-rose-400">{p.totalDeaths}</span>/
                            <span className="text-sky-300">{p.totalAssists}</span>
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-purple-300">
                            {p.totalMobKills}
                          </td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-amber-200">
                            {p.totalDamageDealt.toLocaleString()}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono text-lime-300">
                            {p.totalHealingDone.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : matches.length === 0 ? (
            <div className="text-center py-10 text-xs text-amber-100/60">
              {tr(language, 'Chưa có trận đấu nào được ghi nhận.', 'No match history recorded yet.')}
            </div>
          ) : (
            <div className="space-y-2.5">
              {matches.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl bg-[#130d09]/90 border border-[#5c432d]/80 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-extrabold text-[10px] ${
                          m.mode === 'PVP'
                            ? 'bg-purple-500/25 text-purple-200 border border-purple-400/50'
                            : m.mode === 'COOP'
                            ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                            : 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        }`}
                      >
                        {m.mode}
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-800 text-stone-300">
                        {m.difficultyPreset}
                      </span>
                      {m.roomCode && (
                        <span className="font-mono text-[10px] text-amber-300/80">
                          #{m.roomCode}
                        </span>
                      )}
                      <span className={m.victory ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                        {m.mode === 'PVP'
                          ? `👑 ${m.winnerName || '—'}`
                          : m.victory
                          ? tr(language, '🏆 Chiến thắng', '🏆 Victory')
                          : tr(language, '💀 Thất bại', '💀 Defeat')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-stone-400 font-mono">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDuration(m.durationSec)}
                      </span>
                      <span>•</span>
                      <span>{new Date(m.endedAt).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {m.participants.map((p, i) => (
                      <div
                        key={`${m.id}-${i}`}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] border ${
                          p.won
                            ? 'bg-amber-500/10 border-amber-400/40'
                            : 'bg-stone-950/60 border-stone-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: p.cloakColor }}
                            />
                            <span className="font-bold text-amber-50 truncate">{p.playerName}</span>
                            <span className="text-[9px] font-mono text-amber-300/80">LV.{p.level}</span>
                          </div>
                          {p.deathCause && (
                            <div className="text-[9px] text-rose-300/85 truncate flex items-center gap-1 mt-0.5">
                              <Skull className="w-2.5 h-2.5 shrink-0" />
                              {p.deathCause}
                            </div>
                          )}
                        </div>
                        <div className="text-right font-mono text-[10px] shrink-0">
                          <div className="flex items-center justify-end gap-1.5">
                            {m.mode === 'PVP' && (
                              <span className="text-purple-300 inline-flex items-center gap-0.5">
                                <Swords className="w-2.5 h-2.5" />
                                {p.kills}/{p.deaths}/{p.assists}
                              </span>
                            )}
                            <span className="text-amber-200">{p.damageDealt} DMG</span>
                          </div>
                          <div className="text-lime-300/85">+{p.healingDone} HP</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
