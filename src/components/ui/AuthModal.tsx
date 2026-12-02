import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  History,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  Skull,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { CLOAK_PRESETS } from '../../net/multiplayerClient';
import {
  fetchMatchHistory,
  loginAccount,
  logoutAccount,
  PersistentMatchRecord,
  PersistentPlayerProfile,
  registerAccount,
} from '../../net/dbClient';
import { Language, tr } from '../../i18n/translations';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
  currentUser: PersistentPlayerProfile | null;
  defaultDisplayName: string;
  defaultCloakColor: string;
  onAuthSuccess: (user: PersistentPlayerProfile) => void;
  onLoggedOut: () => void;
  onOpenFullHistory: () => void;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function AuthModal({
  open,
  onClose,
  language,
  currentUser,
  defaultDisplayName,
  defaultCloakColor,
  onAuthSuccess,
  onLoggedOut,
  onOpenFullHistory,
}: AuthModalProps) {
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState(defaultDisplayName || 'Warden');
  const [cloakColor, setCloakColor] = useState<string>(defaultCloakColor || CLOAK_PRESETS[0].hex);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [myMatches, setMyMatches] = useState<PersistentMatchRecord[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    setConfirmPassword('');
    if (!currentUser) {
      setDisplayName(defaultDisplayName || 'Warden');
      setCloakColor(defaultCloakColor || CLOAK_PRESETS[0].hex);
    } else {
      setLoadingMatches(true);
      void fetchMatchHistory(true, 6)
        .then((res) => setMyMatches(res.matches))
        .finally(() => setLoadingMatches(false));
    }
  }, [open, currentUser, defaultDisplayName, defaultCloakColor]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normUser = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(normUser)) {
      setError(
        tr(
          language,
          'Tên đăng nhập gồm 3–20 ký tự chữ thường, số hoặc dấu gạch dưới (_).',
          'Username must be 3–20 lowercase letters, numbers, or underscores.'
        )
      );
      return;
    }

    if (password.length < 6) {
      setError(
        tr(language, 'Mật khẩu phải có ít nhất 6 ký tự.', 'Password must be at least 6 characters.')
      );
      return;
    }

    if (mode === 'REGISTER') {
      if (password !== confirmPassword) {
        setError(tr(language, 'Mật khẩu xác nhận không khớp!', 'Passwords do not match!'));
        return;
      }
      setSubmitting(true);
      try {
        const res = await registerAccount({
          username: normUser,
          password,
          displayName: displayName.trim() || normUser,
          cloakColor,
          language,
        });
        if (!res.ok || !res.user) {
          setError(res.error || tr(language, 'Đăng ký thất bại.', 'Registration failed.'));
          return;
        }
        onAuthSuccess(res.user);
        onClose();
      } finally {
        setSubmitting(false);
      }
    } else {
      setSubmitting(true);
      try {
        const res = await loginAccount({
          username: normUser,
          password,
        });
        if (!res.ok || !res.user) {
          setError(res.error || tr(language, 'Đăng nhập thất bại.', 'Login failed.'));
          return;
        }
        onAuthSuccess(res.user);
        onClose();
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    try {
      await logoutAccount();
      onLoggedOut();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-2xl bg-gradient-to-b from-[#251a12] via-[#18110c] to-[#120c08] border-2 border-[#a87c4f]/85 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden text-amber-50"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#5b4129] bg-[#140e0a]/90">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/70 flex items-center justify-center">
              {currentUser ? (
                <UserCheck className="w-5 h-5 text-emerald-300" />
              ) : (
                <KeyRound className="w-5 h-5 text-amber-300" />
              )}
            </div>
            <div>
              <h2 className="font-display font-extrabold text-sm sm:text-base text-amber-200 tracking-wide">
                {currentUser
                  ? tr(language, 'Tài Khoản Chiến Binh', 'Warden Account')
                  : mode === 'LOGIN'
                  ? tr(language, 'Đăng Nhập Tài Khoản', 'Sign In')
                  : tr(language, 'Đăng Ký Tài Khoản Mới', 'Create Account')}
              </h2>
              <p className="text-[10px] text-amber-100/65">
                {tr(
                  language,
                  'Lưu hồ sơ & lịch sử đấu trên PostgreSQL',
                  'Sync profile & match history in PostgreSQL'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-[#271c14] hover:bg-rose-950/80 border border-[#7c5a3a]/70 text-amber-200 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {currentUser ? (
            /* Signed-In Profile + Recent Personal Match History */
            <div className="space-y-3.5">
              <div className="rounded-xl bg-[#130d09]/90 border border-[#6e5034]/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-9 h-9 rounded-full border-2 border-amber-300/80 shrink-0 shadow-inner"
                      style={{ backgroundColor: currentUser.cloakColor }}
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-amber-100 truncate">
                        {currentUser.displayName}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-300">
                        @{currentUser.username}
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 font-mono text-xs font-bold shrink-0">
                    Max LV.{currentUser.highestLevel}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#4d3724] text-center">
                  <div className="rounded-lg bg-[#1c140e] p-2 border border-[#4d3724]/70">
                    <div className="text-[10px] text-amber-100/60">
                      {tr(language, 'Tổng trận', 'Matches')}
                    </div>
                    <div className="font-mono font-extrabold text-sm text-amber-200">
                      {currentUser.matchesPlayed}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#1c140e] p-2 border border-[#4d3724]/70">
                    <div className="text-[10px] text-amber-100/60">PvP / Co-op / Solo</div>
                    <div className="font-mono font-extrabold text-sm text-emerald-300">
                      {currentUser.pvpWins}/{currentUser.coopWins}/{currentUser.soloWins}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#1c140e] p-2 border border-[#4d3724]/70">
                    <div className="text-[10px] text-amber-100/60">K / D / A</div>
                    <div className="font-mono font-extrabold text-sm text-purple-200">
                      {currentUser.totalKills}/{currentUser.totalDeaths}/{currentUser.totalAssists}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-amber-100/80 pt-1">
                  <span>
                    ⚔️ DMG: <strong className="text-amber-300">{currentUser.totalDamageDealt.toLocaleString()}</strong>
                  </span>
                  <span>
                    💚 Heal: <strong className="text-lime-300">{currentUser.totalHealingDone.toLocaleString()}</strong>
                  </span>
                  <span>
                    🐾 Mobs: <strong className="text-purple-300">{currentUser.totalMobKills}</strong>
                  </span>
                </div>
              </div>

              {/* Recent Personal Matches */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-200 inline-flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-amber-400" />
                    {tr(language, 'Lịch sử đấu gần đây của bạn', 'Your Recent Matches')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFullHistory();
                    }}
                    className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline"
                  >
                    {tr(language, 'Xem đầy đủ →', 'View all →')}
                  </button>
                </div>

                {loadingMatches ? (
                  <div className="text-center py-4 text-xs text-amber-100/60">
                    {tr(language, 'Đang tải lịch sử...', 'Loading history...')}
                  </div>
                ) : myMatches.length === 0 ? (
                  <div className="rounded-xl bg-[#130d09]/70 border border-[#4d3724] p-3 text-center text-[11px] text-amber-100/55">
                    {tr(
                      language,
                      'Chưa có trận đấu nào. Hãy vào trận Solo, Co-op hoặc PvP để ghi nhận lịch sử!',
                      'No matches recorded yet. Play Solo, Co-op, or PvP to record your history!'
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {myMatches.map((m) => {
                      const me = m.participants.find((p) => p.profileId === currentUser.profileId);
                      return (
                        <div
                          key={m.id}
                          className="rounded-lg bg-[#130d09]/85 border border-[#5c432d]/70 px-2.5 py-2 text-[11px] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.2 rounded font-extrabold text-[9px] ${
                                  m.mode === 'PVP'
                                    ? 'bg-purple-500/25 text-purple-200'
                                    : m.mode === 'COOP'
                                    ? 'bg-emerald-500/25 text-emerald-200'
                                    : 'bg-amber-500/25 text-amber-200'
                                }`}
                              >
                                {m.mode}
                              </span>
                              <span className={me?.won ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                                {me?.won
                                  ? tr(language, 'Thắng', 'Win')
                                  : tr(language, 'Thua', 'Defeat')}
                              </span>
                              <span className="text-[10px] text-stone-400 font-mono inline-flex items-center gap-0.5">
                                <Clock className="w-2.5 h-2.5" />
                                {formatDuration(m.durationSec)}
                              </span>
                            </div>
                            {me?.deathCause && (
                              <div className="text-[9px] text-rose-300/80 truncate inline-flex items-center gap-1 mt-0.5">
                                <Skull className="w-2.5 h-2.5 shrink-0" />
                                {me.deathCause}
                              </div>
                            )}
                          </div>
                          {me && (
                            <div className="text-right font-mono text-[10px] shrink-0">
                              <div className="text-amber-200 font-bold">{me.damageDealt} DMG</div>
                              <div className="text-lime-300/85">+{me.healingDone} HP</div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleLogout}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-950/85 hover:bg-rose-900/90 border border-rose-500/70 text-rose-100 font-bold text-xs inline-flex items-center justify-center gap-2 transition active:scale-95"
              >
                <LogOut className="w-4 h-4" />
                {tr(language, 'Đăng xuất tài khoản', 'Sign Out')}
              </button>
            </div>
          ) : (
            /* Login / Register Form */
            <div className="space-y-3.5">
              {/* Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#120c08] border border-[#5c432d]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('LOGIN');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
                    mode === 'LOGIN'
                      ? 'bg-amber-500 text-stone-950 shadow'
                      : 'text-amber-100/75 hover:text-amber-50'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {tr(language, 'Đăng nhập', 'Sign In')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('REGISTER');
                    setError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
                    mode === 'REGISTER'
                      ? 'bg-amber-500 text-stone-950 shadow'
                      : 'text-amber-100/75 hover:text-amber-50'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {tr(language, 'Đăng ký', 'Register')}
                </button>
              </div>

              {error && (
                <div className="px-3 py-2 rounded-xl bg-rose-950/90 border border-rose-400/75 text-rose-100 text-xs font-semibold">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3 text-left">
                <div>
                  <label className="block text-[11px] font-bold text-amber-200/90 mb-1">
                    {tr(language, 'Tên đăng nhập', 'Username')}
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    maxLength={20}
                    placeholder="vd: warden_nguyen"
                    className="w-full px-3 py-2 rounded-xl bg-[#0f0a07] border border-[#6e5034] text-sm text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                    required
                  />
                </div>

                {mode === 'REGISTER' && (
                  <div>
                    <label className="block text-[11px] font-bold text-amber-200/90 mb-1">
                      {tr(language, 'Tên hiển thị trong game', 'In-Game Display Name')}
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={20}
                      placeholder={tr(language, 'Tên hiển thị với mọi người', 'Visible to other players')}
                      className="w-full px-3 py-2 rounded-xl bg-[#0f0a07] border border-[#6e5034] text-sm text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-amber-200/90 mb-1">
                    {tr(language, 'Mật khẩu', 'Password')}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'LOGIN' ? 'current-password' : 'new-password'}
                    maxLength={72}
                    placeholder="••••••"
                    className="w-full px-3 py-2 rounded-xl bg-[#0f0a07] border border-[#6e5034] text-sm text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                    required
                  />
                </div>

                {mode === 'REGISTER' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-200/90 mb-1">
                        {tr(language, 'Xác nhận mật khẩu', 'Confirm Password')}
                      </label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        maxLength={72}
                        placeholder="••••••"
                        className="w-full px-3 py-2 rounded-xl bg-[#0f0a07] border border-[#6e5034] text-sm text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-amber-200/90 mb-1.5">
                        {tr(language, 'Màu áo choàng mặc định', 'Default Cloak Color')}
                      </label>
                      <div className="flex items-center gap-2">
                        {CLOAK_PRESETS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => setCloakColor(c.hex)}
                            className={`w-7 h-7 rounded-full border-2 transition ${
                              cloakColor === c.hex
                                ? 'border-amber-200 scale-110 shadow-[0_0_10px_rgba(251,191,36,0.8)]'
                                : 'border-stone-700 opacity-75 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: c.hex }}
                            title={c.name}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-start gap-2 rounded-xl bg-emerald-950/45 border border-emerald-500/35 px-2.5 py-2 text-[10px] text-emerald-200/90">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        {tr(
                          language,
                          'Các trận bạn đã chơi trên trình duyệt này sẽ được tự động gộp vào tài khoản mới!',
                          'Any guest matches played on this browser are automatically linked to your new account!'
                        )}
                      </span>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 disabled:opacity-50 text-stone-950 font-display font-extrabold text-sm tracking-wide inline-flex items-center justify-center gap-2 shadow-lg transition active:scale-95"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {submitting
                    ? tr(language, 'Đang xử lý...', 'Please wait...')
                    : mode === 'LOGIN'
                    ? tr(language, 'Đăng nhập ngay', 'Sign In Now')
                    : tr(language, 'Tạo tài khoản', 'Create Account')}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
