import { FormEvent, lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  Box,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Lock,
  LogOut,
  Map as MapIcon,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Shield,
  ShieldAlert,
  Sliders,
  Skull,
  Sparkles,
  Sun,
  Sword,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  adminForceLogout,
  adminLogin,
  adminLogout,
  adminResetPassword,
  adminSetLock,
  AdminOverviewResponse,
  AdminUserRecord,
  fetchAdminGameConfig,
  fetchAdminMe,
  fetchAdminOverview,
  fetchAdminUsers,
  resetAdminGameConfig,
  saveAdminGameConfig,
} from '../../net/adminClient';
import {
  applyLiveGameConfig,
  cloneDefaultGameConfig,
  DEFAULT_GAME_CONFIG,
  GameBalanceConfig,
} from '../../data/gameConfig';
import { PersistentPlayerProfile } from '../../net/dbClient';

const AdminSkinsTab = lazy(() =>
  import('./AdminSkinsTab').then((m) => ({ default: m.AdminSkinsTab }))
);

type AdminTab = 'USERS' | 'CONFIG' | 'SKINS' | 'ROOMS';
type UserFilter = 'ALL' | 'REGISTERED' | 'LOCKED' | 'ADMINS';

interface ConfigFieldDef<S extends keyof GameBalanceConfig> {
  key: keyof GameBalanceConfig[S];
  label: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  hint?: string;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour12: false,
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#$';
  let out = 'Lum';
  for (let i = 0; i < 7; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function AdminPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminUser, setAdminUser] = useState<PersistentPlayerProfile | null>(null);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('admin');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<AdminTab>('USERS');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);

  // Users tab state
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [userStats, setUserStats] = useState({ total: 0, lockedCount: 0, registeredCount: 0, dbConnected: true });
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('ALL');
  const [usersLoading, setUsersLoading] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<AdminUserRecord | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [showNewPass, setShowNewPass] = useState(true);

  // Lock Account Modal
  const [lockTarget, setLockTarget] = useState<AdminUserRecord | null>(null);
  const [lockReasonInput, setLockReasonInput] = useState('');

  // Game Config tab state
  const [config, setConfig] = useState<GameBalanceConfig>(() => cloneDefaultGameConfig());
  const [savedConfig, setSavedConfig] = useState<GameBalanceConfig>(() => cloneDefaultGameConfig());
  const [defaults, setDefaults] = useState<GameBalanceConfig>(() => cloneDefaultGameConfig());
  const [configSaving, setConfigSaving] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);

  const pushToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // Verify existing admin session on mount
  useEffect(() => {
    let active = true;
    void fetchAdminMe().then((u) => {
      if (!active) return;
      setAdminUser(u);
      setCheckingAuth(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const loadOverview = useCallback(async () => {
    const data = await fetchAdminOverview();
    if (data?.ok) setOverview(data);
  }, []);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    const data = await fetchAdminUsers({ q: userSearch.trim(), filter: userFilter, limit: 150 });
    setUsersLoading(false);
    if (data?.ok) {
      setUsers(data.users);
      setUserStats({
        total: data.total,
        lockedCount: data.lockedCount,
        registeredCount: data.registeredCount,
        dbConnected: data.dbConnected,
      });
    }
  }, [userSearch, userFilter]);

  const loadGameConfig = useCallback(async () => {
    setConfigLoading(true);
    const data = await fetchAdminGameConfig();
    setConfigLoading(false);
    if (data?.ok && data.config) {
      setConfig(data.config);
      setSavedConfig(data.config);
      if (data.defaults) setDefaults(data.defaults);
      applyLiveGameConfig(data.config);
    }
  }, []);

  // Auto-load dashboard data once authenticated
  useEffect(() => {
    if (!adminUser) return;
    void loadOverview();
    void loadUsers();
    void loadGameConfig();
  }, [adminUser, loadOverview, loadUsers, loadGameConfig]);

  // Periodic live overview refresh every 12s while signed in
  useEffect(() => {
    if (!adminUser) return;
    const id = window.setInterval(() => {
      void loadOverview();
    }, 12000);
    return () => window.clearInterval(id);
  }, [adminUser, loadOverview]);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    const res = await adminLogin(loginUsername, loginPassword);
    setLoginBusy(false);
    if (!res.ok || !res.user) {
      setLoginError(res.error || 'Đăng nhập thất bại.');
      return;
    }
    setAdminUser(res.user);
    setLoginPassword('');
    pushToast('ok', `Xin chào Quản trị viên ${res.user.displayName}!`);
  };

  const handleLogout = async () => {
    await adminLogout();
    setAdminUser(null);
    setOverview(null);
    setUsers([]);
  };

  const handleForceLogoutUser = async (u: AdminUserRecord) => {
    if (!window.confirm(`Buộc đăng xuất toàn bộ phiên của "${u.displayName}" (${u.username || u.profileId})?`)) {
      return;
    }
    setActionBusyId(u.profileId);
    const res = await adminForceLogout(u.profileId);
    setActionBusyId(null);
    if (res.ok) {
      pushToast(
        'ok',
        `Đã Force Logout "${u.displayName}" (thu hồi ${res.revokedSessions ?? 0} phiên, ngắt ${res.kickedConnections ?? 0} kết nối live).`
      );
      void loadUsers();
      void loadOverview();
    } else {
      pushToast('err', res.error || 'Force Logout thất bại.');
    }
  };

  const handleConfirmResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setActionBusyId(resetTarget.profileId);
    const res = await adminResetPassword(resetTarget.profileId, newPasswordInput);
    setActionBusyId(null);
    if (res.ok) {
      pushToast(
        'ok',
        `Đã đặt lại mật khẩu cho "${resetTarget.username}" & buộc đăng xuất (${res.kickedConnections ?? 0} kết nối live).`
      );
      setResetTarget(null);
      setNewPasswordInput('');
      void loadUsers();
    } else {
      pushToast('err', res.error || 'Đặt lại mật khẩu thất bại.');
    }
  };

  const handleConfirmLockUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!lockTarget) return;
    setActionBusyId(lockTarget.profileId);
    const res = await adminSetLock(lockTarget.profileId, true, lockReasonInput);
    setActionBusyId(null);
    if (res.ok) {
      pushToast(
        'ok',
        `Đã khóa tài khoản "${lockTarget.displayName}" & ngắt ${res.kickedConnections ?? 0} kết nối đang chơi.`
      );
      setLockTarget(null);
      setLockReasonInput('');
      void loadUsers();
      void loadOverview();
    } else {
      pushToast('err', res.error || 'Khóa tài khoản thất bại.');
    }
  };

  const handleUnlockUser = async (u: AdminUserRecord) => {
    setActionBusyId(u.profileId);
    const res = await adminSetLock(u.profileId, false, '');
    setActionBusyId(null);
    if (res.ok) {
      pushToast('ok', `Đã mở khóa tài khoản "${u.displayName}".`);
      void loadUsers();
    } else {
      pushToast('err', res.error || 'Mở khóa tài khoản thất bại.');
    }
  };

  const updateConfigField = <S extends keyof GameBalanceConfig, K extends keyof GameBalanceConfig[S]>(
    section: S,
    key: K,
    rawVal: string
  ) => {
    const parsed = Number(rawVal);
    if (Number.isNaN(parsed)) return;
    setConfig((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [key]: parsed,
      },
    }));
  };

  const resetConfigSection = <S extends keyof GameBalanceConfig>(section: S) => {
    setConfig((prev) => ({
      ...prev,
      [section]: { ...defaults[section] },
    }));
  };

  const hasUnsavedConfigChanges = useMemo(
    () => JSON.stringify(config) !== JSON.stringify(savedConfig),
    [config, savedConfig]
  );

  const modifiedFromDefaultsCount = useMemo(() => {
    let count = 0;
    (Object.keys(DEFAULT_GAME_CONFIG) as (keyof GameBalanceConfig)[]).forEach((sec) => {
      const curSec = config[sec] as Record<string, number>;
      const defSec = defaults[sec] as Record<string, number>;
      Object.keys(defSec).forEach((k) => {
        if (curSec[k] !== defSec[k]) count += 1;
      });
    });
    return count;
  }, [config, defaults]);

  const handleSaveConfig = async () => {
    setConfigSaving(true);
    const res = await saveAdminGameConfig(config);
    setConfigSaving(false);
    if (res.ok && res.config) {
      setConfig(res.config);
      setSavedConfig(res.config);
      applyLiveGameConfig(res.config);
      pushToast(
        'ok',
        res.persisted
          ? 'Đã lưu cấu hình vào PostgreSQL & đồng bộ real-time tới tất cả người chơi!'
          : 'Đã áp dụng cấu hình trên RAM server & đồng bộ tới người chơi (DB offline).'
      );
    } else {
      pushToast('err', res.error || 'Không thể lưu cấu hình game.');
    }
  };

  const handleResetAllConfig = async () => {
    if (!window.confirm('Đặt lại TOÀN BỘ thông số game về giá trị mặc định?')) return;
    setConfigSaving(true);
    const res = await resetAdminGameConfig();
    setConfigSaving(false);
    if (res.ok && res.config) {
      setConfig(res.config);
      setSavedConfig(res.config);
      applyLiveGameConfig(res.config);
      pushToast('ok', 'Đã khôi phục toàn bộ thông số game về mặc định!');
    } else {
      pushToast('err', res.error || 'Khôi phục mặc định thất bại.');
    }
  };

  const renderSectionCard = <S extends keyof GameBalanceConfig>(
    section: S,
    title: string,
    subtitle: string,
    icon: React.ReactNode,
    accentCls: string,
    fields: ConfigFieldDef<S>[]
  ) => {
    const curSec = config[section] as Record<string, number>;
    const defSec = defaults[section] as Record<string, number>;
    const secModified = fields.some((f) => curSec[f.key as string] !== defSec[f.key as string]);

    return (
      <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 sm:p-5 shadow-xl flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-stone-800/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${accentCls}`}>
              {icon}
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base text-amber-100 truncate">
                {title}
              </h3>
              <p className="text-[11px] text-stone-400">{subtitle}</p>
            </div>
          </div>
          {secModified && (
            <button
              type="button"
              onClick={() => resetConfigSection(section)}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-[11px] text-stone-300 font-semibold transition"
            >
              <RotateCcw className="w-3 h-3" />
              Mặc định
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fields.map((f) => {
            const k = f.key as string;
            const val = curSec[k];
            const defVal = defSec[k];
            const isChanged = val !== defVal;
            return (
              <label
                key={k}
                className={`flex flex-col gap-1 p-2.5 rounded-xl border transition ${
                  isChanged
                    ? 'bg-amber-950/25 border-amber-500/55'
                    : 'bg-stone-950/65 border-stone-800/90'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-200">{f.label}</span>
                  <span className="text-[10px] font-mono text-stone-400 shrink-0">
                    Mặc định: {defVal}
                    {f.unit ? ` ${f.unit}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    value={val}
                    onChange={(e) => updateConfigField(section, f.key, e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none text-sm font-mono font-bold text-amber-100 select-text"
                  />
                  {f.unit && (
                    <span className="text-xs font-mono text-stone-400 shrink-0 min-w-[28px]">
                      {f.unit}
                    </span>
                  )}
                </div>
                {f.hint && <span className="text-[10px] text-stone-500">{f.hint}</span>}
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  // Loading Splash
  if (checkingAuth) {
    return (
      <div className="min-h-[100dvh] w-screen bg-stone-950 text-stone-100 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Shield className="w-10 h-10 text-amber-400 animate-pulse" />
          <p className="text-sm text-stone-300 font-semibold">Đang xác thực phiên Quản trị viên...</p>
        </div>
      </div>
    );
  }

  // Strict Admin Login Screen
  if (!adminUser) {
    return (
      <div className="min-h-[100dvh] w-screen overflow-y-auto bg-gradient-to-b from-stone-950 via-[#15110d] to-stone-950 text-stone-100 flex items-center justify-center p-4 select-text">
        <div className="w-full max-w-md rounded-2xl bg-stone-900/95 border border-amber-500/40 shadow-2xl p-6 sm:p-8">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500/25 to-orange-900/50 border-2 border-amber-400/70 flex items-center justify-center mb-3 shadow-lg">
              <ShieldAlert className="w-7 h-7 text-amber-300" />
            </div>
            <h1 className="font-display text-2xl font-extrabold text-amber-200 tracking-wide">
              LUMINA ADMIN PORTAL
            </h1>
            <p className="text-xs text-stone-400 mt-1">
              Đăng nhập bằng tài khoản có quyền <span className="text-amber-300 font-bold">ADMIN</span> để quản lý người chơi & cân bằng game
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-stone-300 mb-1.5">
                Tài khoản Admin
              </label>
              <input
                type="text"
                autoComplete="username"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="admin"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none text-sm text-stone-100"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-300 mb-1.5">
                Mật khẩu
              </label>
              <div className="relative">
                <input
                  type={showLoginPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none text-sm text-stone-100"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-amber-300"
                >
                  {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-950/70 border border-rose-500/60 px-3 py-2.5 text-xs text-rose-200 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-orange-500 hover:brightness-110 active:scale-[0.99] text-stone-950 font-extrabold text-sm shadow-lg transition disabled:opacity-60"
            >
              {loginBusy ? 'Đang xác thực...' : 'Đăng nhập Trang Quản Trị'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-stone-800 flex items-center justify-between text-xs text-stone-400">
            <a
              href="/"
              className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Quay về Game
            </a>
            <span className="font-mono text-[11px] text-stone-500">Bảo vệ bằng Bearer Session</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-screen overflow-y-auto bg-stone-950 text-stone-100 select-text">
      {/* Top Sticky Admin Header */}
      <header className="sticky top-0 z-30 bg-stone-950/92 backdrop-blur-md border-b border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/30 to-orange-900/50 border border-amber-400/70 flex items-center justify-center shadow">
              <Shield className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display font-extrabold text-base sm:text-lg text-amber-200 tracking-wide">
                  LUMINA ADMIN CONSOLE
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-300">
                  ADMIN: {adminUser.username}
                </span>
              </div>
              <p className="text-[11px] text-stone-400">
                Quản lý tài khoản người chơi & cân bằng thông số trò chơi real-time
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void loadOverview();
                void loadUsers();
                void loadGameConfig();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-amber-300" />
              Làm mới
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-amber-500/40 text-xs font-semibold text-amber-200 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Về Game
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-xs font-bold text-rose-200 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              Đăng xuất
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md animate-fade-in">
          <div
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 shadow-2xl text-xs font-semibold ${
              toast.kind === 'ok'
                ? 'bg-emerald-950/95 border-emerald-400/70 text-emerald-100'
                : 'bg-rose-950/95 border-rose-400/70 text-rose-100'
            }`}
          >
            {toast.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            )}
            <span className="flex-1">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-stone-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5 pb-16">
        {/* Live Telemetry Summary Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5">
            <div className="flex items-center justify-between text-stone-400 text-[11px] font-semibold">
              <span>Đang Online (WS)</span>
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-1 text-2xl font-mono font-extrabold text-emerald-300">
              {overview?.onlinePlayers ?? 0}
            </div>
            <div className="text-[10px] text-stone-500 mt-0.5">
              {overview?.onlineProfilesCount ?? 0} hồ sơ đã định danh
            </div>
          </div>

          <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5">
            <div className="flex items-center justify-between text-stone-400 text-[11px] font-semibold">
              <span>Phòng đang mở</span>
              <Server className="w-4 h-4 text-sky-400" />
            </div>
            <div className="mt-1 text-2xl font-mono font-extrabold text-sky-300">
              {overview?.activeRooms ?? 0}
              <span className="text-xs text-stone-500 font-normal">/{overview?.maxRooms ?? 300}</span>
            </div>
            <div className="text-[10px] text-stone-500 mt-0.5">
              Uptime: {formatUptime(overview?.uptimeSec ?? 0)}
            </div>
          </div>

          <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5">
            <div className="flex items-center justify-between text-stone-400 text-[11px] font-semibold">
              <span>Tổng Tài khoản</span>
              <Users className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-1 text-2xl font-mono font-extrabold text-amber-200">
              {userStats.total}
            </div>
            <div className="text-[10px] text-stone-500 mt-0.5">
              {userStats.registeredCount} đã đăng ký
            </div>
          </div>

          <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5">
            <div className="flex items-center justify-between text-stone-400 text-[11px] font-semibold">
              <span>Tài khoản bị khóa</span>
              <Ban className="w-4 h-4 text-rose-400" />
            </div>
            <div className="mt-1 text-2xl font-mono font-extrabold text-rose-300">
              {userStats.lockedCount}
            </div>
            <div className="text-[10px] text-stone-500 mt-0.5">Bị chặn login & vào phòng</div>
          </div>

          <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5 col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between text-stone-400 text-[11px] font-semibold">
              <span>PostgreSQL & RAM</span>
              <Database
                className={`w-4 h-4 ${overview?.db?.connected ? 'text-emerald-400' : 'text-rose-400'}`}
              />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`text-sm font-extrabold ${
                  overview?.db?.connected ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {overview?.db?.connected ? 'CONNECTED' : 'OFFLINE'}
              </span>
              <span className="text-xs font-mono text-stone-400 flex items-center gap-1">
                <Cpu className="w-3 h-3" />
                {overview?.memoryMb ?? 0} MB
              </span>
            </div>
            <div className="text-[10px] text-stone-500 mt-0.5 truncate">
              {modifiedFromDefaultsCount > 0
                ? `${modifiedFromDefaultsCount} thông số đang tùy chỉnh`
                : 'Thông số game: Mặc định'}
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <nav className="flex flex-wrap items-center gap-2 border-b border-stone-800 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('USERS')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'USERS'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Users className="w-4 h-4" />
            Quản lý Người dùng ({userStats.total})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('CONFIG')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'CONFIG'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Sliders className="w-4 h-4" />
            Tùy chỉnh Thông số Game
            {hasUnsavedConfigChanges && (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('SKINS')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'SKINS'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Box className="w-4 h-4" />
            Quản lý Skin 3D (.glb)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ROOMS')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'ROOMS'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Server className="w-4 h-4" />
            Phòng đang hoạt động ({overview?.activeRooms ?? 0})
          </button>
        </nav>

        {/* ================= TAB 1: USER MANAGEMENT ================= */}
        {activeTab === 'USERS' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-stone-900/80 border border-stone-800 rounded-2xl p-3.5">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void loadUsers();
                  }}
                  placeholder="Tìm theo username, tên hiển thị, hoặc profileId..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none text-xs sm:text-sm text-stone-100"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['ALL', 'Tất cả'],
                    ['REGISTERED', 'Đã đăng ký'],
                    ['LOCKED', 'Đang bị khóa'],
                    ['ADMINS', 'Admin'],
                  ] as [UserFilter, string][]
                ).map(([f, label]) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setUserFilter(f)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      userFilter === f
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void loadUsers()}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-stone-950 text-xs font-extrabold transition"
                >
                  Tìm
                </button>
              </div>
            </div>

            {!userStats.dbConnected && (
              <div className="rounded-xl bg-amber-950/50 border border-amber-500/50 p-3.5 text-xs text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  PostgreSQL hiện chưa kết nối — danh sách tài khoản cần DB để hiển thị & chỉnh sửa. Bạn vẫn có thể tùy chỉnh thông số Game ở tab bên cạnh.
                </span>
              </div>
            )}

            <div className="rounded-2xl bg-stone-900/85 border border-stone-800 overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <thead>
                    <tr className="bg-stone-950/90 border-b border-stone-800 text-[11px] uppercase tracking-wider text-stone-400">
                      <th className="py-3 px-4">Người dùng</th>
                      <th className="py-3 px-3">Trạng thái</th>
                      <th className="py-3 px-3">Thành tích</th>
                      <th className="py-3 px-3">Phiên & Đăng nhập cuối</th>
                      <th className="py-3 px-4 text-right">Hành động quản trị</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-800/80 text-xs">
                    {usersLoading && users.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-stone-400">
                          Đang tải danh sách người dùng...
                        </td>
                      </tr>
                    ) : users.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-stone-500">
                          Không tìm thấy tài khoản nào phù hợp.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => {
                        const isSelf = u.profileId === adminUser.profileId;
                        const busy = actionBusyId === u.profileId;
                        return (
                          <tr key={u.profileId} className="hover:bg-stone-800/35 transition">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="w-3 h-3 rounded-full shrink-0 border border-white/20"
                                  style={{ backgroundColor: u.cloakColor || '#b83227' }}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-stone-100">{u.displayName}</span>
                                    {u.role === 'ADMIN' && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-[9px] font-extrabold text-amber-300">
                                        ADMIN
                                      </span>
                                    )}
                                    {isSelf && (
                                      <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-[9px] font-bold text-sky-300">
                                        Bạn
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-mono text-stone-400">
                                    {u.username ? `@${u.username}` : 'Khách (Guest)'} •{' '}
                                    <span className="text-stone-500">{u.profileId}</span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-3">
                              <div className="flex flex-col gap-1 items-start">
                                {u.isLocked ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/60 text-[10px] font-extrabold text-rose-300">
                                    <Lock className="w-3 h-3" />
                                    ĐÃ KHÓA
                                  </span>
                                ) : u.online ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-extrabold text-emerald-300">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    ONLINE
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-800 border border-stone-700 text-[10px] font-semibold text-stone-400">
                                    Offline
                                  </span>
                                )}
                                {u.isLocked && u.lockedReason && (
                                  <span className="text-[10px] text-rose-300/90 max-w-[180px] truncate" title={u.lockedReason}>
                                    Lý do: {u.lockedReason}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 font-mono text-[11px] text-stone-300">
                              <div>
                                Trận: <strong className="text-white">{u.matchesPlayed}</strong> • Win:{' '}
                                <strong className="text-amber-300">
                                  {u.pvpWins + u.coopWins + u.soloWins}
                                </strong>
                              </div>
                              <div className="text-stone-400">
                                K/D: {u.totalKills}/{u.totalDeaths} • LvMax: {u.highestLevel}
                              </div>
                            </td>

                            <td className="py-3 px-3 font-mono text-[11px] text-stone-400">
                              <div>
                                Phiên mở:{' '}
                                <strong className={u.activeSessions > 0 ? 'text-emerald-300' : 'text-stone-500'}>
                                  {u.activeSessions}
                                </strong>
                              </div>
                              <div>Login: {formatDateTime(u.lastLoginAt)}</div>
                            </td>

                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  disabled={busy || !u.username}
                                  title={
                                    u.username
                                      ? 'Đặt lại mật khẩu mới'
                                      : 'Tài khoản Guest không có mật khẩu'
                                  }
                                  onClick={() => {
                                    setResetTarget(u);
                                    setNewPasswordInput(generateStrongPassword());
                                    setShowNewPass(true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-950/70 hover:bg-sky-900/80 border border-sky-500/50 text-sky-200 text-[11px] font-bold transition disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  Đặt lại MK
                                </button>

                                <button
                                  type="button"
                                  disabled={busy || isSelf}
                                  onClick={() => void handleForceLogoutUser(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/50 text-amber-200 text-[11px] font-bold transition disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  <LogOut className="w-3.5 h-3.5" />
                                  Force Logout
                                </button>

                                {u.isLocked ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleUnlockUser(u)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-500/60 text-emerald-200 text-[11px] font-bold transition disabled:opacity-35"
                                  >
                                    <Unlock className="w-3.5 h-3.5" />
                                    Mở khóa
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy || isSelf}
                                    onClick={() => {
                                      setLockTarget(u);
                                      setLockReasonInput('');
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900/80 border border-rose-500/60 text-rose-200 text-[11px] font-bold transition disabled:opacity-35 disabled:cursor-not-allowed"
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                    Khóa
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* ================= TAB 2: GAME PARAMETERS CONFIG ================= */}
        {activeTab === 'CONFIG' && (
          <section className="space-y-4">
            {/* Sticky Action Bar */}
            <div className="sticky top-[65px] z-20 rounded-2xl bg-stone-900/95 backdrop-blur-md border border-amber-500/35 p-3.5 shadow-xl flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-amber-100">
                    Cấu hình Thông số Cân bằng Game
                  </span>
                  {hasUnsavedConfigChanges ? (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400 text-[10px] font-extrabold text-amber-200 animate-pulse">
                      Chưa lưu thay đổi
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                      Đã đồng bộ
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  Lưu sẽ đồng bộ ngay lập tức qua WebSocket tới tất cả người chơi và áp dụng cho mọi trận Solo / Co-op / PvP.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={configSaving || configLoading}
                  onClick={() => void handleResetAllConfig()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-bold text-stone-200 transition disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Khôi phục tất cả
                </button>
                <button
                  type="button"
                  disabled={configSaving || configLoading}
                  onClick={() => void handleSaveConfig()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-stone-950 text-xs font-extrabold shadow-lg transition disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {configSaving ? 'Đang lưu...' : 'Lưu & Áp dụng Live'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {/* 1. Map Width */}
              {renderSectionCard(
                'map',
                'Độ rộng Bản đồ (Map Size)',
                `1 người: ${config.map.baseHalfSize * 2}×${config.map.baseHalfSize * 2}m • 5 người: ${(config.map.baseHalfSize + config.map.halfSizePerPlayer * 4) * 2}×${(config.map.baseHalfSize + config.map.halfSizePerPlayer * 4) * 2}m`,
                <MapIcon className="w-4 h-4 text-emerald-300" />,
                'bg-emerald-500/15 border-emerald-500/40',
                [
                  {
                    key: 'baseHalfSize',
                    label: 'Bán kính map cơ bản (1 người)',
                    unit: 'm',
                    min: 32,
                    max: 96,
                    step: 2,
                    hint: 'Chiều rộng thực = bán kính × 2 (VD: 48m → 96×96m)',
                  },
                  {
                    key: 'halfSizePerPlayer',
                    label: 'Mở rộng thêm mỗi người chơi',
                    unit: 'm',
                    min: 0,
                    max: 20,
                    step: 1,
                    hint: 'Cộng thêm vào bán kính cho mỗi thành viên trong phòng (2–5p)',
                  },
                ]
              )}

              {/* 2. Mob Counts */}
              {renderSectionCard(
                'mobs',
                'Số lượng Quái vật trong Map',
                'Điều chỉnh mật độ quái ở Solo, Co-op, PvP và ngưỡng tắt quái cuối bo PvP',
                <Skull className="w-4 h-4 text-rose-300" />,
                'bg-rose-500/15 border-rose-500/40',
                [
                  { key: 'soloCount', label: 'Số quái Solo', unit: 'con', min: 0, max: 80, step: 1 },
                  { key: 'coopBaseCount', label: 'Quái Co-op cơ bản (1p)', unit: 'con', min: 0, max: 80, step: 1 },
                  { key: 'coopPerPlayer', label: 'Quái Co-op cộng thêm / người', unit: 'con', min: 0, max: 20, step: 1 },
                  { key: 'pvpBaseCount', label: 'Quái PvP cơ bản (1p)', unit: 'con', min: 0, max: 80, step: 1 },
                  { key: 'pvpPerPlayer', label: 'Quái PvP cộng thêm / người', unit: 'con', min: 0, max: 20, step: 1 },
                  {
                    key: 'pvpFogZeroMobRadius',
                    label: 'Bán kính bo tắt hết quái PvP',
                    unit: 'm',
                    min: 0,
                    max: 60,
                    step: 1,
                    hint: 'Khi vòng bo thu ≤ mức này, toàn bộ quái biến mất để PvP thuần',
                  },
                ]
              )}

              {/* 3. Player Base Stats */}
              {renderSectionCard(
                'player',
                'Chỉ số cơ bản Người chơi',
                'Áp dụng khi bắt đầu trận mới ở tất cả chế độ',
                <Shield className="w-4 h-4 text-sky-300" />,
                'bg-sky-500/15 border-sky-500/40',
                [
                  { key: 'baseMaxHp', label: 'HP cơ bản (Level 1)', unit: 'HP', min: 30, max: 1000, step: 5 },
                  { key: 'baseAttack', label: 'Sát thương cơ bản (ATK)', unit: 'ATK', min: 1, max: 200, step: 1 },
                  { key: 'baseDefense', label: 'Phòng thủ cơ bản (DEF)', unit: 'DEF', min: 0, max: 100, step: 1 },
                  { key: 'baseMoveSpeed', label: 'Tốc độ di chuyển', unit: 'm/s', min: 3, max: 14, step: 0.2 },
                  {
                    key: 'baseCritChance',
                    label: 'Tỷ lệ Chí mạng gốc',
                    unit: '0–1',
                    min: 0,
                    max: 1,
                    step: 0.05,
                    hint: 'VD: 0.1 = 10% tỷ lệ chí mạng',
                  },
                  {
                    key: 'baseCritMultiplier',
                    label: 'Hệ số sát thương Chí mạng',
                    unit: '×',
                    min: 1,
                    max: 4,
                    step: 0.1,
                  },
                ]
              )}

              {/* 4. Cooldowns */}
              {renderSectionCard(
                'cooldowns',
                'Thời gian Hồi chiêu (Cooldowns)',
                'Thời gian hồi chiêu né và các kỹ năng vũ khí (tính bằng mili-giây)',
                <Clock className="w-4 h-4 text-purple-300" />,
                'bg-purple-500/15 border-purple-500/40',
                [
                  {
                    key: 'dodgeBaseMs',
                    label: 'Hồi chiêu Né / Lăn cơ bản',
                    unit: 'ms',
                    min: 300,
                    max: 10000,
                    step: 100,
                    hint: `= ${(config.cooldowns.dodgeBaseMs / 1000).toFixed(2)} giây`,
                  },
                  {
                    key: 'multiplayerScaleStep',
                    label: 'Tăng CD mỗi người chơi thêm',
                    unit: 'hệ số',
                    min: 0,
                    max: 0.6,
                    step: 0.02,
                    hint: `Co-op/PvP: +${Math.round(config.cooldowns.multiplayerScaleStep * 100)}% CD mỗi người chơi thêm`,
                  },
                  {
                    key: 'dashSlashMs',
                    label: 'CD Dash Slash (Meadow Blade)',
                    unit: 'ms',
                    min: 1000,
                    max: 60000,
                    step: 500,
                    hint: `= ${(config.cooldowns.dashSlashMs / 1000).toFixed(1)}s`,
                  },
                  {
                    key: 'solarWhirlwindMs',
                    label: 'CD Solar Whirlwind (Claymore)',
                    unit: 'ms',
                    min: 1000,
                    max: 60000,
                    step: 500,
                    hint: `= ${(config.cooldowns.solarWhirlwindMs / 1000).toFixed(1)}s`,
                  },
                  {
                    key: 'radiantWaveMs',
                    label: 'CD Radiant Wave (Lightbringer)',
                    unit: 'ms',
                    min: 1000,
                    max: 60000,
                    step: 500,
                    hint: `= ${(config.cooldowns.radiantWaveMs / 1000).toFixed(1)}s`,
                  },
                  {
                    key: 'starlightVolleyMs',
                    label: 'CD Starlight Volley (Longbow)',
                    unit: 'ms',
                    min: 1000,
                    max: 60000,
                    step: 500,
                    hint: `= ${(config.cooldowns.starlightVolleyMs / 1000).toFixed(1)}s`,
                  },
                ]
              )}

              {/* 5. Weapon Damage Bonus */}
              {renderSectionCard(
                'weapons',
                'Sát thương từng Vũ khí (Damage Bonus)',
                'Cộng trực tiếp vào ATK của người chơi (chưa tính cường hóa +5/cấp tại Bàn Rèn)',
                <Sword className="w-4 h-4 text-amber-300" />,
                'bg-amber-500/15 border-amber-500/40',
                [
                  { key: 'rustyShortSword', label: 'Rusty Short Sword (Common)', unit: 'DMG', min: 1, max: 200, step: 1 },
                  { key: 'meadowBlade', label: 'Meadow Blade (Rare)', unit: 'DMG', min: 1, max: 250, step: 1 },
                  { key: 'sunfireClaymore', label: 'Sunfire Claymore (Epic)', unit: 'DMG', min: 1, max: 300, step: 1 },
                  { key: 'luminasLightbringer', label: "Lumina's Lightbringer (Legendary)", unit: 'DMG', min: 1, max: 400, step: 1 },
                  { key: 'huntersShortbow', label: "Hunter's Shortbow (Common)", unit: 'DMG', min: 1, max: 200, step: 1 },
                  { key: 'starlightLongbow', label: 'Starlight Longbow (Epic)', unit: 'DMG', min: 1, max: 300, step: 1 },
                ]
              )}

              {/* 6. Skill Multipliers & Gadgets */}
              {renderSectionCard(
                'skills',
                'Sát thương Kỹ năng & Vật phẩm Chiến thuật',
                'Hệ số nhân sát thương skill vũ khí, sát thương thiêu đốt, bẫy gấu & bom nổ',
                <Sparkles className="w-4 h-4 text-fuchsia-300" />,
                'bg-fuchsia-500/15 border-fuchsia-500/40',
                [
                  { key: 'dashSlashMult', label: 'Hệ số Dash Slash', unit: '×', min: 0.5, max: 5, step: 0.1 },
                  { key: 'solarWhirlwindMult', label: 'Hệ số Solar Whirlwind', unit: '×', min: 0.5, max: 5, step: 0.1 },
                  { key: 'solarWhirlwindBurnDps', label: 'Thiêu đốt Solar Whirlwind', unit: 'HP/s', min: 0, max: 100, step: 1 },
                  { key: 'radiantWaveMult', label: 'Hệ số Radiant Wave', unit: '×', min: 0.5, max: 5, step: 0.1 },
                  { key: 'starlightVolleyMult', label: 'Hệ số mỗi tên Starlight Volley', unit: '×', min: 0.25, max: 4, step: 0.05 },
                  { key: 'bearTrapDamage', label: 'Sát thương Bẫy Gấu (sập bẫy)', unit: 'DMG', min: 0, max: 200, step: 5 },
                  { key: 'explosivePodDamage', label: 'Sát thương Bình Blight Nổ', unit: 'DMG', min: 0, max: 300, step: 5 },
                ]
              )}

              {/* 7. Enemy & Boss Base Stats */}
              {renderSectionCard(
                'enemies',
                'HP & Sát thương Quái vật / Boss',
                'Chỉ số gốc trước khi nhân hệ số cấp độ & độ khó phòng',
                <Flame className="w-4 h-4 text-orange-300" />,
                'bg-orange-500/15 border-orange-500/40',
                [
                  { key: 'slimeHp', label: 'Shadow Slime — HP gốc', unit: 'HP', min: 10, max: 1000, step: 5 },
                  { key: 'slimeAtk', label: 'Shadow Slime — ATK gốc', unit: 'ATK', min: 1, max: 200, step: 1 },
                  { key: 'wispHp', label: 'Stone Wisp — HP gốc', unit: 'HP', min: 10, max: 1200, step: 5 },
                  { key: 'wispAtk', label: 'Stone Wisp — ATK gốc', unit: 'ATK', min: 1, max: 250, step: 1 },
                  { key: 'wolfHp', label: 'Blight Wolf — HP gốc', unit: 'HP', min: 10, max: 1500, step: 5 },
                  { key: 'wolfAtk', label: 'Blight Wolf — ATK gốc', unit: 'ATK', min: 1, max: 300, step: 1 },
                  { key: 'bossBaseHp', label: 'Boss — HP gốc (1 người)', unit: 'HP', min: 150, max: 15000, step: 50 },
                  { key: 'bossHpPerPlayer', label: 'Boss — HP tăng mỗi người thêm', unit: 'HP', min: 0, max: 5000, step: 25 },
                  { key: 'bossBaseAtk', label: 'Boss — ATK gốc (1 người)', unit: 'ATK', min: 5, max: 400, step: 2 },
                  { key: 'bossAtkPerPlayer', label: 'Boss — ATK tăng mỗi người thêm', unit: 'ATK', min: 0, max: 100, step: 1 },
                ]
              )}

              {/* 8. Day/Night & PvP Fog Timers */}
              {renderSectionCard(
                'worldTimers',
                'Thời gian Ngày / Đêm & Vòng Bo PvP',
                'Chu kỳ chiếu sáng toàn map và tốc độ / sát thương thu vòng bo Đối kháng',
                <Sun className="w-4 h-4 text-yellow-300" />,
                'bg-yellow-500/15 border-yellow-500/40',
                [
                  { key: 'dayDurationSec', label: 'Thời gian Ban Ngày', unit: 'giây', min: 15, max: 900, step: 5 },
                  { key: 'nightDurationSec', label: 'Thời gian Ban Đêm', unit: 'giây', min: 15, max: 600, step: 5 },
                  { key: 'pvpFogInitialWaitSec', label: 'PvP Bo #1 — Chờ trước khi thu', unit: 'giây', min: 5, max: 300, step: 5 },
                  { key: 'pvpFogWaitSec', label: 'PvP Bo #2–3 — Thời gian ổn định', unit: 'giây', min: 5, max: 300, step: 5 },
                  { key: 'pvpFogShrinkSec', label: 'PvP Bo #1–3 — Thời gian thu bo', unit: 'giây', min: 5, max: 300, step: 5 },
                  { key: 'pvpFogLateWaitSec', label: 'PvP Bo cuối — Thời gian ổn định', unit: 'giây', min: 5, max: 300, step: 5 },
                  { key: 'pvpFogLateShrinkSec', label: 'PvP Bo cuối — Thời gian thu bo', unit: 'giây', min: 5, max: 300, step: 5 },
                  {
                    key: 'pvpFogDamageScale',
                    label: 'Hệ số sát thương vòng bo độc',
                    unit: '×',
                    min: 0.2,
                    max: 5,
                    step: 0.1,
                    hint: 'VD: 1.5 = Sương độc đốt mạnh hơn 50%',
                  },
                ]
              )}
            </div>
          </section>
        )}

        {/* ================= TAB 3: 3D SKINS & GLB VERSION MANAGER ================= */}
        {activeTab === 'SKINS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải trình quản lý Skin 3D...
              </div>
            }
          >
            <AdminSkinsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 4: LIVE ROOMS MONITOR ================= */}
        {activeTab === 'ROOMS' && (
          <section className="space-y-3">
            {!overview || overview.rooms.length === 0 ? (
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-sm text-stone-400">
                Hiện không có phòng chơi Multiplayer nào đang hoạt động.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {overview.rooms.map((rm) => (
                  <div
                    key={rm.code}
                    className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3 shadow-lg"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-extrabold text-amber-300">
                          {rm.code}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                            rm.roomMode === 'PVP'
                              ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                              : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          }`}
                        >
                          {rm.roomMode}
                        </span>
                        <span className="text-[11px] text-stone-400">
                          {rm.started ? (rm.matchEnded ? 'Đã kết thúc' : 'Đang đấu') : 'Phòng chờ'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-stone-400">
                        Map {rm.worldHalfSize * 2}m • {rm.difficultyPreset}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {rm.players.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between text-xs bg-stone-950/70 border border-stone-800 rounded-xl px-3 py-1.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-stone-100 truncate">
                              {p.name} {p.isHost ? '★' : ''}
                            </span>
                            <span className="font-mono text-[10px] text-amber-300">LV.{p.level}</span>
                          </div>
                          <div className="flex items-center gap-2 font-mono text-[11px]">
                            <span className={p.alive ? 'text-emerald-300' : 'text-rose-400'}>
                              {p.alive ? `${p.hp}/${p.maxHp} HP` : 'DEAD'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* ================= MODAL: RESET USER PASSWORD ================= */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-stone-900 border border-sky-500/50 shadow-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-sky-300 font-bold text-base">
                <KeyRound className="w-5 h-5" />
                <span>Đặt lại mật khẩu</span>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-300 mb-3">
              Tài khoản: <strong className="text-white">{resetTarget.displayName}</strong>{' '}
              (<span className="font-mono text-amber-300">@{resetTarget.username}</span>). Sau khi đặt lại, người dùng sẽ bị tự động đăng xuất khỏi mọi thiết bị.
            </p>

            <form onSubmit={handleConfirmResetPassword} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1">
                  Mật khẩu mới (6–72 ký tự)
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      minLength={6}
                      maxLength={72}
                      required
                      className="w-full px-3 py-2 pr-9 rounded-xl bg-stone-950 border border-stone-700 focus:border-sky-400 focus:outline-none font-mono text-sm text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white"
                    >
                      {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewPasswordInput(generateStrongPassword())}
                    className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-bold text-amber-200 shrink-0"
                  >
                    Tạo ngẫu nhiên
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionBusyId === resetTarget.profileId}
                  className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-extrabold disabled:opacity-50"
                >
                  Xác nhận đặt lại
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: LOCK USER ACCOUNT ================= */}
      {lockTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-stone-900 border border-rose-500/60 shadow-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-rose-300 font-bold text-base">
                <Lock className="w-5 h-5" />
                <span>Khóa tài khoản người dùng</span>
              </div>
              <button
                type="button"
                onClick={() => setLockTarget(null)}
                className="text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-300 mb-3">
              Khóa tài khoản <strong className="text-white">{lockTarget.displayName}</strong>{' '}
              (<span className="font-mono text-amber-300">{lockTarget.username ? `@${lockTarget.username}` : lockTarget.profileId}</span>). Người chơi sẽ bị đẩy ra khỏi phòng ngay lập tức và không thể đăng nhập lại cho tới khi được mở khóa.
            </p>

            <form onSubmit={handleConfirmLockUser} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1">
                  Lý do khóa (hiển thị cho người chơi)
                </label>
                <input
                  type="text"
                  value={lockReasonInput}
                  onChange={(e) => setLockReasonInput(e.target.value)}
                  maxLength={180}
                  placeholder="VD: Gian lận / Toxic chat / Vi phạm quy định..."
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 focus:border-rose-400 focus:outline-none text-sm text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLockTarget(null)}
                  className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={actionBusyId === lockTarget.profileId}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold disabled:opacity-50"
                >
                  Khóa ngay
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
