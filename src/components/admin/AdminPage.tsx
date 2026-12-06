import { FormEvent, lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  Box,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cpu,
  Database,
  Eye,
  EyeOff,
  Flame,
  Info,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Map as MapIcon,
  RefreshCw,
  Rocket,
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
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  adminCleanupGuests,
  adminForceLogout,
  adminLogin,
  adminLogout,
  adminResetPassword,
  adminSetLock,
  AdminAuditLogRecord,
  AdminOverviewResponse,
  AdminUserRecord,
  fetchAdminAuditLogs,
  fetchAdminGameConfig,
  fetchAdminMe,
  fetchAdminOverview,
  fetchAdminUsers,
  resetAdminGameConfig,
  saveAdminGameConfig,
  WorldValidationIssue,
} from '../../net/adminClient';
import { AdminReleaseBar } from './AdminReleaseBar';
import {
  applyLiveGameConfig,
  cloneDefaultGameConfig,
  DEFAULT_GAME_CONFIG,
  GameBalanceConfig,
} from '../../data/gameConfig';
import { PersistentPlayerProfile } from '../../net/dbClient';

const AdminLibraryVfxTab = lazy(() =>
  import('./AdminLibraryVfxTab').then((m) => ({ default: m.AdminLibraryVfxTab }))
);

const AdminCharactersItemsTab = lazy(() =>
  import('./AdminCharactersItemsTab').then((m) => ({ default: m.AdminCharactersItemsTab }))
);

const AdminWorldAssetsTab = lazy(() =>
  import('./AdminWorldAssetsTab').then((m) => ({ default: m.AdminWorldAssetsTab }))
);

const AdminWorldWizardTab = lazy(() =>
  import('./AdminWorldWizardTab').then((m) => ({ default: m.AdminWorldWizardTab }))
);

const AdminSkillsTab = lazy(() =>
  import('./AdminSkillsTab').then((m) => ({ default: m.AdminSkillsTab }))
);

const AdminEntitiesLootPortalsTab = lazy(() =>
  import('./AdminEntitiesLootPortalsTab').then((m) => ({ default: m.AdminEntitiesLootPortalsTab }))
);

const AdminNpcsStoresEventsTab = lazy(() =>
  import('./AdminNpcsStoresEventsTab').then((m) => ({ default: m.AdminNpcsStoresEventsTab }))
);

type AdminTab = 'USERS' | 'CONFIG' | 'SKINS' | 'CHARACTERS_ITEMS' | 'WORLD_WIZARD' | 'WORLD_ASSETS' | 'SKILLS' | 'ENTITIES_LOOT' | 'NPCS_STORES_EVENTS' | 'ROOMS' | 'AUDIT_LOGS';
type UserFilter = 'ALL' | 'ONLINE' | 'GUEST' | 'REGISTERED' | 'LOCKED' | 'ADMINS';
type UserSortBy = 'default' | 'level' | 'lastLogin' | 'updatedAt' | 'name';

interface ConfigFieldDef<S extends keyof GameBalanceConfig> {
  key: keyof GameBalanceConfig[S];
  label: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  detail: string;
  example: string;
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
  const [openInfoFieldId, setOpenInfoFieldId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);

  // Users tab state
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [userStats, setUserStats] = useState({
    total: 0,
    filteredTotal: 0,
    lockedCount: 0,
    registeredCount: 0,
    guestCount: 0,
    onlineCount: 0,
    dbConnected: true,
  });
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('ALL');
  const [userSortBy, setUserSortBy] = useState<UserSortBy>('default');
  const [userSortDir, setUserSortDir] = useState<'asc' | 'desc'>('desc');
  const [userPage, setUserPage] = useState(0);
  const USER_PAGE_SIZE = 25;
  const [usersLoading, setUsersLoading] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Guest Cleanup Modal state
  const [guestCleanupOpen, setGuestCleanupOpen] = useState(false);
  const [guestCleanupDays, setGuestCleanupDays] = useState<number>(7);
  const [guestCleanupBusy, setGuestCleanupBusy] = useState(false);

  // Release bar & Validation jump state
  const [releaseRefreshSignal, setReleaseRefreshSignal] = useState(0);
  const [wizardFocusIssue, setWizardFocusIssue] = useState<WorldValidationIssue | null>(null);

  // Audit Logs tab state
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState<string>('');
  const [auditPage, setAuditPage] = useState(0);
  const AUDIT_PAGE_SIZE = 30;
  const [auditLoading, setAuditLoading] = useState(false);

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
    const data = await fetchAdminUsers({
      q: userSearch.trim(),
      filter: userFilter,
      limit: USER_PAGE_SIZE,
      offset: userPage * USER_PAGE_SIZE,
      sortBy: userSortBy,
      sortDir: userSortDir,
    });
    setUsersLoading(false);
    if (data?.ok) {
      setUsers(data.users);
      setUserStats({
        total: data.total,
        filteredTotal: data.filteredTotal ?? data.total,
        lockedCount: data.lockedCount,
        registeredCount: data.registeredCount,
        guestCount: data.guestCount ?? Math.max(0, data.total - data.registeredCount),
        onlineCount: data.onlineCount ?? 0,
        dbConnected: data.dbConnected,
      });
    }
  }, [userSearch, userFilter, userPage, userSortBy, userSortDir]);

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    const res = await fetchAdminAuditLogs({
      limit: AUDIT_PAGE_SIZE,
      offset: auditPage * AUDIT_PAGE_SIZE,
      action: auditActionFilter || undefined,
    });
    setAuditLoading(false);
    if (res.ok) {
      setAuditLogs(res.logs);
    }
  }, [auditActionFilter, auditPage]);

  const handleConfirmGuestCleanup = async () => {
    setGuestCleanupBusy(true);
    const res = await adminCleanupGuests(guestCleanupDays);
    setGuestCleanupBusy(false);
    if (res.ok) {
      pushToast(
        'ok',
        `Đã dọn sạch ${res.deletedCount ?? 0} tài khoản Guest (offline > ${res.olderThanDays ?? guestCleanupDays} ngày).`
      );
      setGuestCleanupOpen(false);
      setUserPage(0);
      void loadUsers();
      void loadOverview();
      void loadAuditLogs();
    } else {
      pushToast('err', res.error || 'Dọn tài khoản Guest thất bại.');
    }
  };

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
    void loadAuditLogs();
  }, [adminUser, loadOverview, loadUsers, loadGameConfig, loadAuditLogs]);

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
            const fieldId = `${section}.${k}`;
            const val = curSec[k];
            const defVal = defSec[k];
            const isChanged = val !== defVal;
            const isInfoOpen = openInfoFieldId === fieldId;
            return (
              <div
                key={k}
                className={`flex flex-col gap-1.5 p-2.5 rounded-xl border transition ${
                  isChanged
                    ? 'bg-amber-950/25 border-amber-500/55'
                    : 'bg-stone-950/65 border-stone-800/90'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-semibold text-stone-100 leading-snug">
                      {f.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenInfoFieldId((prev) => (prev === fieldId ? null : fieldId))
                      }
                      title="Xem giải thích chi tiết & ví dụ"
                      aria-label={`Chi tiết thông số ${f.label}`}
                      className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 border transition ${
                        isInfoOpen
                          ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                          : 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-400 hover:text-sky-300'
                      }`}
                    >
                      <Info className="w-2.5 h-2.5" />
                    </button>
                  </div>
                  <span className="text-[10px] font-mono text-stone-400 shrink-0">
                    Mặc định: {defVal}
                    {f.unit ? ` ${f.unit}` : ''}
                  </span>
                </div>

                {isInfoOpen && (
                  <div className="rounded-lg bg-sky-950/55 border border-sky-400/45 p-2.5 text-[11px] space-y-1.5 text-sky-100/90">
                    <div className="flex items-start justify-between gap-2">
                      <p className="leading-relaxed">
                        <span className="font-bold text-sky-300">Tác dụng: </span>
                        {f.detail}
                      </p>
                      <button
                        type="button"
                        onClick={() => setOpenInfoFieldId(null)}
                        className="text-sky-300/70 hover:text-white shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="leading-relaxed text-amber-200/90 bg-stone-950/55 rounded-md px-2 py-1 border border-sky-500/25">
                      <span className="font-bold text-amber-300">Ví dụ: </span>
                      {f.example}
                    </p>
                  </div>
                )}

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
                    <span className="text-xs font-mono text-stone-400 shrink-0 min-w-[32px]">
                      {f.unit}
                    </span>
                  )}
                </div>
              </div>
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
                void loadAuditLogs();
                setReleaseRefreshSignal((n) => n + 1);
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

      {/* Persistent Phase 7B Release Bar (Draft / Playtest / Publish / Rollback / Export-Import JSON) */}
      <AdminReleaseBar
        pushToast={pushToast}
        refreshSignal={releaseRefreshSignal}
        onDraftChanged={() => {
          void loadOverview();
          void loadAuditLogs();
          setReleaseRefreshSignal((n) => n + 1);
        }}
        onJumpToValidationIssue={(issue) => {
          setActiveTab('WORLD_WIZARD');
          setWizardFocusIssue({ ...issue });
        }}
      />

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
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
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

          <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5">
            <div className="flex items-center justify-between text-stone-400 text-[11px] font-semibold">
              <span>PostgreSQL &amp; RAM</span>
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

          <div className="rounded-2xl bg-stone-900/85 border border-amber-500/30 p-3.5">
            <div className="flex items-center justify-between text-stone-400 text-[11px] font-semibold">
              <span>Active Release</span>
              <Rocket className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-1 text-2xl font-mono font-extrabold text-amber-200">
              v{overview?.activeRelease?.versionNumber ?? 0}
            </div>
            <div className="text-[10px] text-stone-500 mt-0.5 font-mono truncate">
              #{overview?.activeRelease?.manifestHash?.slice(0, 10) || 'bootstrap'}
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
            Thư viện 3D & VFX Studio
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('CHARACTERS_ITEMS')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'CHARACTERS_ITEMS'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Shield className="w-4 h-4" />
            Nhân vật, Vật phẩm & Độ bền
          </button>

          <button
            type="button"
            data-testid="admin-tab-world-wizard"
            onClick={() => setActiveTab('WORLD_WIZARD')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'WORLD_WIZARD'
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-emerald-300 hover:text-emerald-100'
            }`}
          >
            <MapIcon className="w-4 h-4" />
            Bản đồ 2D Wizard (Canvas)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('WORLD_ASSETS')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'WORLD_ASSETS'
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            Bản đồ, Zones & Assets
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('SKILLS')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'SKILLS'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Kỹ năng (Skills)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ENTITIES_LOOT')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'ENTITIES_LOOT'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            Quái, Boss, Loot & Cổng
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('NPCS_STORES_EVENTS')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'NPCS_STORES_EVENTS'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <Users className="w-4 h-4" />
            NPC, Cửa Hàng & Sự Kiện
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

          <button
            type="button"
            data-testid="admin-tab-audit-logs"
            onClick={() => {
              setActiveTab('AUDIT_LOGS');
              void loadAuditLogs();
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
              activeTab === 'AUDIT_LOGS'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-lg'
                : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            Audit Logs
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
                    ['ONLINE', `Online (${userStats.onlineCount})`],
                    ['GUEST', `Guest (${userStats.guestCount})`],
                    ['REGISTERED', 'Đã đăng ký'],
                    ['LOCKED', 'Đang bị khóa'],
                    ['ADMINS', 'Admin'],
                  ] as [UserFilter, string][]
                ).map(([f, label]) => (
                  <button
                    key={f}
                    type="button"
                    data-testid={`user-filter-${f.toLowerCase()}`}
                    onClick={() => {
                      setUserFilter(f);
                      setUserPage(0);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      userFilter === f
                        ? f === 'ONLINE'
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <select
                  value={userSortBy}
                  onChange={(e) => {
                    setUserSortBy(e.target.value as UserSortBy);
                    setUserPage(0);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-200"
                >
                  <option value="default">Sắp xếp: Mặc định</option>
                  <option value="level">Sắp xếp: Cấp độ</option>
                  <option value="lastLogin">Sắp xếp: Đăng nhập cuối</option>
                  <option value="updatedAt">Sắp xếp: Cập nhật</option>
                  <option value="name">Sắp xếp: Tên</option>
                </select>
                <button
                  type="button"
                  onClick={() => setUserSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                  className="px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-700 text-xs font-mono text-stone-300 hover:text-white"
                  title="Đổi chiều sắp xếp"
                >
                  {userSortDir === 'desc' ? '↓' : '↑'}
                </button>
                <button
                  type="button"
                  data-testid="guest-cleanup-btn"
                  onClick={() => setGuestCleanupOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-xs font-bold text-rose-200 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Dọn Guest
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUserPage(0);
                    void loadUsers();
                  }}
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
              {/* Pagination Footer */}
              <div className="px-4 py-2.5 bg-stone-950/70 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400">
                <span>
                  Hiển thị <strong className="text-stone-200">{users.length}</strong> /{' '}
                  <strong className="text-stone-200">{userStats.filteredTotal}</strong> tài khoản khớp bộ lọc
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={userPage === 0}
                    onClick={() => setUserPage((p) => Math.max(0, p - 1))}
                    className="px-3 py-1 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 disabled:opacity-40"
                  >
                    Trước
                  </button>
                  <span className="font-mono text-amber-200">
                    Trang {userPage + 1} / {Math.max(1, Math.ceil(userStats.filteredTotal / USER_PAGE_SIZE))}
                  </span>
                  <button
                    type="button"
                    disabled={(userPage + 1) * USER_PAGE_SIZE >= userStats.filteredTotal}
                    onClick={() => setUserPage((p) => p + 1)}
                    className="px-3 py-1 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 disabled:opacity-40"
                  >
                    Sau
                  </button>
                </div>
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
              {/* 1. Map Width & Boss Count */}
              {renderSectionCard(
                'map',
                'Độ rộng Bản đồ & Số lượng Boss',
                `Solo: ${config.map.soloHalfSize * 2}×${config.map.soloHalfSize * 2}m (${config.map.soloBossCount} Boss) • Co-op 1p→5p: ${config.map.coopBaseHalfSize * 2}m→${(config.map.coopBaseHalfSize + config.map.coopHalfSizePerPlayer * 4) * 2}m (${config.map.coopBossCount} Boss)`,
                <MapIcon className="w-4 h-4 text-emerald-300" />,
                'bg-emerald-500/15 border-emerald-500/40',
                [
                  {
                    key: 'soloHalfSize',
                    label: 'Bán kính bản đồ Chơi Đơn (Solo)',
                    unit: 'm',
                    min: 48,
                    max: 180,
                    step: 4,
                    detail:
                      'Quy định một nửa chiều rộng bản đồ Thế Giới Mở ở chế độ Chơi Đơn (Solo). Chiều dài mỗi cạnh = Bán kính × 2. Áp dụng ngay cho trận Solo tiếp theo.',
                    example:
                      'Mặc định 108m → bản đồ Solo rộng 216×216m. Giảm xuống 72m → bản đồ gọn 144×144m để chạy nhanh tới các phòng Boss hơn.',
                  },
                  {
                    key: 'soloBossCount',
                    label: 'Số lượng Boss chế độ Chơi Đơn (Solo)',
                    unit: 'Boss',
                    min: 1,
                    max: 5,
                    step: 1,
                    detail:
                      'Tổng số Đền Thờ Boss & Boss canh giữ sẽ xuất hiện trên bản đồ ở chế độ Solo (từ 1 đến 5 Boss). Hạ gục hết toàn bộ Boss để chiến thắng.',
                    example:
                      'Đặt 3 Boss → bản đồ Solo chỉ sinh 3 phòng Boss (Bắc, Tây Nam, Đông Nam). Đặt 5 Boss → đầy đủ 5 Thánh Địa Thế Giới Mở.',
                  },
                  {
                    key: 'coopBaseHalfSize',
                    label: 'Bán kính bản đồ nền Hợp Tác (Co-op 1p)',
                    unit: 'm',
                    min: 48,
                    max: 180,
                    step: 4,
                    detail:
                      'Bán kính bản đồ Thế Giới Mở khởi điểm của chế độ Co-op (tính cho 1 người). Chiều rộng bản đồ = Bán kính × 2.',
                    example:
                      'Đặt 108m → phòng Co-op 1 người rộng 216×216m. Nếu đặt 80m → bản đồ Co-op nhỏ gọn 160×160m.',
                  },
                  {
                    key: 'coopHalfSizePerPlayer',
                    label: 'Độ mở rộng Co-op thêm mỗi đồng đội',
                    unit: 'm',
                    min: 0,
                    max: 24,
                    step: 2,
                    detail:
                      'Mỗi khi phòng Co-op có thêm đồng đội (từ người thứ 2 đến người thứ 5), bán kính bản đồ sẽ tự động cộng thêm số mét này.',
                    example:
                      'Nền 108m + 8m/người → phòng Co-op 5 người có bán kính 108 + 8×4 = 140m (280×280m). Đặt 0m để cố định kích thước map.',
                  },
                  {
                    key: 'coopBossCount',
                    label: 'Số lượng Boss chế độ Hợp Tác (Co-op)',
                    unit: 'Boss',
                    min: 1,
                    max: 5,
                    step: 1,
                    detail:
                      'Tổng số Đền Thờ Boss & Boss canh giữ trong mỗi trận Co-op (từ 1 đến 5 Boss). Server và Client tự đồng bộ đúng số Boss này khi bắt đầu trận.',
                    example:
                      'Đặt 2 Boss → trận Co-op nhanh gọn chỉ cần diệt 2 Boss. Đặt 5 Boss → hành trình Thế Giới Mở dài đầy đủ 5 Boss.',
                  },
                  {
                    key: 'baseHalfSize',
                    label: 'Bán kính bản đồ nền Đối Kháng (PvP 1p)',
                    unit: 'm',
                    min: 32,
                    max: 96,
                    step: 2,
                    detail:
                      'Quy định một nửa chiều rộng đấu trường ở chế độ Đối Kháng (PvP). Chiều dài mỗi cạnh = Bán kính × 2.',
                    example:
                      'Đặt 48m → đấu trường PvP 1 người rộng 96×96m. Tăng lên 60m → đấu trường rộng 120×120m.',
                  },
                  {
                    key: 'halfSizePerPlayer',
                    label: 'Độ mở rộng PvP thêm mỗi người chơi',
                    unit: 'm',
                    min: 0,
                    max: 20,
                    step: 1,
                    detail:
                      'Số mét bán kính cộng thêm cho mỗi người chơi trong phòng PvP (từ người thứ 2 đến người thứ 5).',
                    example:
                      'Nền 48m + 8m/người → phòng PvP 5 người có bán kính 48 + 8×4 = 80m (160×160m).',
                  },
                ]
              )}

              {/* 2. Mob Counts */}
              {renderSectionCard(
                'mobs',
                'Mật độ Quái vật trong Bản đồ',
                'Kiểm soát số lượng quái thường xuất hiện ở từng chế độ chơi',
                <Skull className="w-4 h-4 text-rose-300" />,
                'bg-rose-500/15 border-rose-500/40',
                [
                  {
                    key: 'soloCount',
                    label: 'Số lượng quái chế độ Chơi Đơn (Solo)',
                    unit: 'con',
                    min: 0,
                    max: 80,
                    step: 1,
                    detail:
                      'Tổng số quái hoang dã (Slime, Tinh Linh Đá, Sói) sinh ra làm mốc nền cho bản đồ Solo. Tăng lên giúp farm EXP nhanh hơn nhưng dễ bị vây.',
                    example:
                      'Đặt 22 con → map có mật độ cân bằng. Đặt 40 con → quái dày đặc hơn gần gấp đôi để thử thách cao.',
                  },
                  {
                    key: 'coopBaseCount',
                    label: 'Số quái nền chế độ Hợp Tác (Co-op)',
                    unit: 'con',
                    min: 0,
                    max: 80,
                    step: 1,
                    detail:
                      'Số lượng quái khởi điểm khi phòng Co-op có 1 người chơi (chưa cộng thêm phần của đồng đội).',
                    example:
                      'Đặt 22 con và cộng thêm 7 con/người → phòng 3 người Co-op sẽ có mốc nền 22 + 7×2 = 36 con.',
                  },
                  {
                    key: 'coopPerPlayer',
                    label: 'Quái Co-op tăng thêm mỗi đồng đội',
                    unit: 'con',
                    min: 0,
                    max: 20,
                    step: 1,
                    detail:
                      'Số quái bổ sung thêm vào bản đồ cho mỗi thành viên tham gia phòng Co-op để đủ quái chia EXP & trang bị.',
                    example:
                      'Đặt 7 con → mỗi khi có thêm 1 người bạn vào phòng, bản đồ tự động thêm 7 quái mới.',
                  },
                  {
                    key: 'pvpBaseCount',
                    label: 'Số quái nền chế độ Đối Kháng (PvP)',
                    unit: 'con',
                    min: 0,
                    max: 80,
                    step: 1,
                    detail:
                      'Số lượng quái khởi điểm trong đấu trường PvP dùng để người chơi farm cấp độ & Tàn Lửa đầu trận.',
                    example:
                      'Giảm từ 20 xuống 10 con nếu muốn người chơi PvP giao tranh trực diện sớm hơn thay vì farm quái.',
                  },
                  {
                    key: 'pvpPerPlayer',
                    label: 'Quái PvP tăng thêm mỗi đấu thủ',
                    unit: 'con',
                    min: 0,
                    max: 20,
                    step: 1,
                    detail:
                      'Số lượng quái cộng thêm cho mỗi người chơi bổ sung trong trận PvP (2–5 người).',
                    example:
                      'Quái nền 20 + cộng thêm 6/người → trận PvP 5 người sẽ có 20 + 6×4 = 44 quái ở đầu trận.',
                  },
                  {
                    key: 'pvpFogZeroMobRadius',
                    label: 'Bán kính bo tự xóa sạch quái (PvP)',
                    unit: 'm',
                    min: 0,
                    max: 60,
                    step: 1,
                    detail:
                      'Khi vòng bo Sương Độc PvP thu hẹp nhỏ hơn hoặc bằng bán kính này, toàn bộ quái thường tự biến mất để cuối trận chỉ còn đấu tay đôi giữa người chơi.',
                    example:
                      'Đặt 24m → ngay khi vòng an toàn thu về ≤ 24m, không còn quái cản đường combat cuối.',
                  },
                ]
              )}

              {/* 3. Player Base Stats */}
              {renderSectionCard(
                'player',
                'Chỉ số Khởi điểm của Người chơi (Cấp 1)',
                'Máu, sức đánh, giáp, tốc chạy & chí mạng gốc khi vừa bắt đầu trận mới',
                <Shield className="w-4 h-4 text-sky-300" />,
                'bg-sky-500/15 border-sky-500/40',
                [
                  {
                    key: 'baseMaxHp',
                    label: 'Máu tối đa khởi điểm (Cấp 1)',
                    unit: 'HP',
                    min: 30,
                    max: 1000,
                    step: 5,
                    detail:
                      'Lượng sinh lực ban đầu của nhân vật ở Level 1. Mỗi khi lên 1 cấp, nhân vật sẽ được cộng thêm +20 HP tối đa.',
                    example:
                      'Đặt 100 HP (mặc định) → dễ bị hạ nếu dính combo Boss. Tăng lên 150 HP → người mới dễ sống sót hơn 50%.',
                  },
                  {
                    key: 'baseAttack',
                    label: 'Sức tấn công gốc (ATK)',
                    unit: 'ATK',
                    min: 1,
                    max: 200,
                    step: 1,
                    detail:
                      'Sát thương cơ bản của nhân vật ở Level 1 trước khi cộng thêm sát thương của vũ khí đang cầm và nâng cấp Bàn Rèn.',
                    example:
                      'ATK gốc 15 + Kiếm Ngắn Cũ (+5) = 20 sát thương mỗi nhát chém thường ở cấp 1.',
                  },
                  {
                    key: 'baseDefense',
                    label: 'Giáp phòng thủ gốc (DEF)',
                    unit: 'DEF',
                    min: 0,
                    max: 100,
                    step: 1,
                    detail:
                      'Giảm trực tiếp sát thương vật lý nhận vào từ đòn đánh của quái, Boss hoặc đối thủ PvP.',
                    example:
                      'Đặt DEF = 5 thay vì 2 → mỗi đòn quái đánh 15 sát thương sẽ chỉ còn khoảng 10 sát thương.',
                  },
                  {
                    key: 'baseMoveSpeed',
                    label: 'Tốc độ chạy cơ bản',
                    unit: 'm/s',
                    min: 3,
                    max: 14,
                    step: 0.2,
                    detail:
                      'Tốc độ di chuyển bình thường của nhân vật trên bản đồ (chưa tính hiệu ứng chậm của vũng bùn hoặc tăng tốc từ Đền Gió).',
                    example:
                      'Mặc định 6.2 m/s → chạy qua 100m mất ~16 giây. Tăng lên 7.5 m/s → nhịp game và khám phá Thế Giới Mở nhanh hơn rõ rệt.',
                  },
                  {
                    key: 'baseCritChance',
                    label: 'Tỷ lệ đánh Chí mạng gốc',
                    unit: '0–1',
                    min: 0,
                    max: 1,
                    step: 0.05,
                    detail:
                      'Xác suất mỗi đòn đánh thường hoặc bắn cung nổ Chí mạng (nhập dạng số thập phân từ 0 đến 1, sau đó cộng thêm tỷ lệ chí mạng của vũ khí).',
                    example:
                      'Nhập 0.1 = 10% tỷ lệ chí mạng; nhập 0.25 = 25% (trung bình 4 đòn có 1 đòn chí mạng).',
                  },
                  {
                    key: 'baseCritMultiplier',
                    label: 'Hệ số nhân sát thương Chí mạng',
                    unit: '×',
                    min: 1,
                    max: 4,
                    step: 0.1,
                    detail:
                      'Số lần nhân sát thương khi đòn đánh kích hoạt Chí mạng (hoặc khi tung đòn ám sát từ bụi rậm).',
                    example:
                      'Đặt 1.5× → đòn đánh 20 sát thương khi chí mạng sẽ gây 30 sát thương. Đặt 2.0× → gây 40 sát thương.',
                  },
                ]
              )}

              {/* 4. Cooldowns */}
              {renderSectionCard(
                'cooldowns',
                'Thời gian Hồi chiêu (Cooldowns)',
                'Thời gian chờ giữa các lần Lộn né & dùng Tuyệt kỹ vũ khí (1000 ms = 1 giây)',
                <Clock className="w-4 h-4 text-purple-300" />,
                'bg-purple-500/15 border-purple-500/40',
                [
                  {
                    key: 'dodgeBaseMs',
                    label: 'Hồi chiêu Lộn né [Space]',
                    unit: 'ms',
                    min: 300,
                    max: 10000,
                    step: 100,
                    detail:
                      'Khoảng thời gian chờ sau khi lộn né trước khi có thể né tiếp (đơn vị mili-giây; 1000 ms = 1 giây).',
                    example:
                      `Hiện tại: ${config.cooldowns.dodgeBaseMs} ms (= ${(config.cooldowns.dodgeBaseMs / 1000).toFixed(2)} giây). Giảm xuống 1200 ms giúp né đòn Boss dồn dập dễ hơn.`,
                  },
                  {
                    key: 'multiplayerScaleStep',
                    label: 'Hệ số tăng hồi chiêu theo số người',
                    unit: 'hệ số',
                    min: 0,
                    max: 0.6,
                    step: 0.02,
                    detail:
                      'Trong Co-op/PvP, mỗi thành viên thêm vào phòng có thể tăng nhẹ thời gian hồi chiêu để giữ cân bằng tổ đội. Đặt 0 nếu muốn hồi chiêu y hệt Solo.',
                    example:
                      `Đặt ${config.cooldowns.multiplayerScaleStep} = +${Math.round(config.cooldowns.multiplayerScaleStep * 100)}% thời gian chờ cho mỗi người thêm (VD: 0.10 ở phòng 3 người tăng +20% hồi chiêu).`,
                  },
                  {
                    key: 'dashSlashMs',
                    label: 'Hồi chiêu Lướt Chém Gió (Kiếm Đồng Cỏ)',
                    unit: 'ms',
                    min: 1000,
                    max: 60000,
                    step: 500,
                    detail:
                      'Thời gian hồi kỹ năng [R] Lướt Chém Gió khi trang bị Kiếm Đồng Cỏ (Hiếm).',
                    example:
                      `Hiện tại: ${(config.cooldowns.dashSlashMs / 1000).toFixed(1)} giây. Đặt 4000 ms → mỗi 4 giây có thể lướt chém 1 lần.`,
                  },
                  {
                    key: 'solarWhirlwindMs',
                    label: 'Hồi chiêu Xoáy Lửa Thái Dương (Đại Kiếm)',
                    unit: 'ms',
                    min: 1000,
                    max: 60000,
                    step: 500,
                    detail:
                      'Thời gian hồi kỹ năng [R] xoay 360° thiêu đốt diện rộng của Đại Kiếm Thái Dương (Sử Thi).',
                    example:
                      `Hiện tại: ${(config.cooldowns.solarWhirlwindMs / 1000).toFixed(1)} giây. Đặt 8000 ms → dùng được mỗi 8 giây.`,
                  },
                  {
                    key: 'radiantWaveMs',
                    label: 'Hồi chiêu Sóng Kiếm Quang Minh (Thánh Kiếm)',
                    unit: 'ms',
                    min: 1000,
                    max: 60000,
                    step: 500,
                    detail:
                      'Thời gian hồi kỹ năng [R] phóng sóng kiếm xuyên vật cản của Thánh Kiếm Ánh Sáng Lumina (Huyền Thoại).',
                    example:
                      `Hiện tại: ${(config.cooldowns.radiantWaveMs / 1000).toFixed(1)} giây. Tăng lên 10000 ms nếu muốn kiềm bớt sức mạnh vũ khí Huyền Thoại.`,
                  },
                  {
                    key: 'starlightVolleyMs',
                    label: 'Hồi chiêu Mưa Tên Ánh Sao (Trường Cung)',
                    unit: 'ms',
                    min: 1000,
                    max: 60000,
                    step: 500,
                    detail:
                      'Thời gian hồi kỹ năng [R] bắn quạt 3 mũi tên cùng lúc của Trường Cung Ánh Sao (Sử Thi).',
                    example:
                      `Hiện tại: ${(config.cooldowns.starlightVolleyMs / 1000).toFixed(1)} giây. Đặt 5000 ms → bắn mưa tên mỗi 5 giây.`,
                  },
                ]
              )}

              {/* 5. Weapon Damage Bonus */}
              {renderSectionCard(
                'weapons',
                'Sát thương cộng thêm của từng Vũ khí',
                'Cộng trực tiếp vào ATK nhân vật (chưa tính +5 sát thương mỗi cấp cường hóa +1→+3)',
                <Sword className="w-4 h-4 text-amber-300" />,
                'bg-amber-500/15 border-amber-500/40',
                [
                  {
                    key: 'rustyShortSword',
                    label: 'Kiếm Ngắn Cũ (Thường — Cận chiến khởi đầu)',
                    unit: 'DMG',
                    min: 1,
                    max: 200,
                    step: 1,
                    detail:
                      'Lượng sát thương cộng thêm của thanh kiếm khởi đầu mà mọi người chơi có sẵn ngay khi vào trận.',
                    example:
                      'Đặt 5 DMG → với ATK gốc 15, nhân vật đánh 20 sát thương. Cường hóa +3 tại Bàn Rèn sẽ thành 5 + 15 = +20 DMG.',
                  },
                  {
                    key: 'meadowBlade',
                    label: 'Kiếm Đồng Cỏ (Hiếm — Có skill Lướt Chém)',
                    unit: 'DMG',
                    min: 1,
                    max: 250,
                    step: 1,
                    detail:
                      'Sát thương cộng thêm của thanh kiếm bậc Hiếm rơi từ quái thường, tốc độ đánh nhanh +10%.',
                    example:
                      'Đặt 12 DMG → mạnh hơn Kiếm Ngắn Cũ +7 sát thương mỗi đòn và thêm 5% chí mạng.',
                  },
                  {
                    key: 'sunfireClaymore',
                    label: 'Đại Kiếm Thái Dương (Sử Thi — Đánh rộng)',
                    unit: 'DMG',
                    min: 1,
                    max: 300,
                    step: 1,
                    detail:
                      'Sát thương cộng thêm của Đại Kiếm tầm đánh xa 2.8m nhưng tốc độ vung chậm hơn 15%.',
                    example:
                      'Đặt 24 DMG → đòn đánh rất nặng tay, kết hợp Xoáy Lửa dọn đàn quái cực nhanh.',
                  },
                  {
                    key: 'luminasLightbringer',
                    label: 'Thánh Kiếm Lumina (Huyền Thoại — Rơi từ Boss)',
                    unit: 'DMG',
                    min: 1,
                    max: 400,
                    step: 1,
                    detail:
                      'Vũ khí cận chiến mạnh nhất game, chỉ rơi ra khi hạ Boss hoặc mở Rương Thiên Thạch.',
                    example:
                      'Đặt 38 DMG (tốc đánh +20%, chí mạng +20%) → tăng đột biến sức mạnh cho người chơi hạ được Boss đầu tiên.',
                  },
                  {
                    key: 'huntersShortbow',
                    label: 'Cung Ngắn Thợ Săn (Thường — Tầm xa khởi đầu)',
                    unit: 'DMG',
                    min: 1,
                    max: 200,
                    step: 1,
                    detail:
                      'Sát thương cộng thêm của cây cung mặc định khi bắn tên tầm xa (Chuột phải / phím E).',
                    example:
                      'Đặt 6 DMG → với ATK gốc 15, mỗi mũi tên gây 21 sát thương ở tầm 14m.',
                  },
                  {
                    key: 'starlightLongbow',
                    label: 'Trường Cung Ánh Sao (Sử Thi — Tầm xa 18m)',
                    unit: 'DMG',
                    min: 1,
                    max: 300,
                    step: 1,
                    detail:
                      'Cây cung bậc Sử Thi bắn xa 18m, tốc độ bắn nhanh +15% và sở hữu tuyệt kỹ Mưa Tên 3 tia.',
                    example:
                      'Đặt 20 DMG → kết hợp Mưa Tên Ánh Sao có thể bắn 3 mũi tên dồn sát thương cực lớn.',
                  },
                ]
              )}

              {/* 6. Skill Multipliers & Gadgets */}
              {renderSectionCard(
                'skills',
                'Sát thương Tuyệt kỹ & Vật phẩm Chiến thuật',
                'Hệ số nhân sát thương chiêu [R] và sát thương cố định của Bẫy Gấu / Bình Nổ',
                <Sparkles className="w-4 h-4 text-fuchsia-300" />,
                'bg-fuchsia-500/15 border-fuchsia-500/40',
                [
                  {
                    key: 'dashSlashMult',
                    label: 'Hệ số sát thương Lướt Chém Gió',
                    unit: '×',
                    min: 0.5,
                    max: 5,
                    step: 0.1,
                    detail:
                      'Nhân vào sát thương tổng của nhân vật khi tung tuyệt kỹ Lướt Chém Gió (Kiếm Đồng Cỏ).',
                    example:
                      'Đặt 1.6× → nếu đòn chém thường gây 30 sát thương thì Lướt Chém sẽ gây 30 × 1.6 = 48 sát thương.',
                  },
                  {
                    key: 'solarWhirlwindMult',
                    label: 'Hệ số sát thương Xoáy Lửa Thái Dương',
                    unit: '×',
                    min: 0.5,
                    max: 5,
                    step: 0.1,
                    detail:
                      'Nhân vào sát thương tổng cho cú xoay 360° diện rộng của Đại Kiếm Thái Dương (chưa tính sát thương thiêu đốt).',
                    example:
                      'Đặt 1.8× → đánh trúng mọi kẻ địch trong bán kính 3.5m với 180% sát thương.',
                  },
                  {
                    key: 'solarWhirlwindBurnDps',
                    label: 'Sát thương Thiêu Đốt mỗi giây (Xoáy Lửa)',
                    unit: 'HP/s',
                    min: 0,
                    max: 100,
                    step: 1,
                    detail:
                      'Lượng máu trừ thêm mỗi giây trong suốt 3 giây đối với kẻ địch bị trúng Xoáy Lửa Thái Dương.',
                    example:
                      'Đặt 6 HP/s → kẻ địch mất thêm 6 × 3 = 18 HP trong 3 giây sau khi trúng chiêu.',
                  },
                  {
                    key: 'radiantWaveMult',
                    label: 'Hệ số sát thương Sóng Kiếm Quang Minh',
                    unit: '×',
                    min: 0.5,
                    max: 5,
                    step: 0.1,
                    detail:
                      'Nhân sát thương cho luồng sóng ánh sáng dài 11m xuyên vật cản của Thánh Kiếm Lumina.',
                    example:
                      'Đặt 2.0× → sóng kiếm gây gấp đôi sát thương một đòn đánh thường.',
                  },
                  {
                    key: 'starlightVolleyMult',
                    label: 'Hệ số sát thương mỗi tia Mưa Tên Ánh Sao',
                    unit: '×',
                    min: 0.25,
                    max: 4,
                    step: 0.05,
                    detail:
                      'Hệ số nhân sát thương cho TỪNG mũi tên trong chùm 3 mũi tên của Trường Cung Ánh Sao.',
                    example:
                      'Đặt 0.85× → nếu cả 3 mũi tên cùng trúng Boss ở cự ly gần sẽ gây tổng cộng 3 × 0.85 = 255% sát thương!',
                  },
                  {
                    key: 'bearTrapDamage',
                    label: 'Sát thương khi đạp trúng Bẫy Gấu',
                    unit: 'DMG',
                    min: 0,
                    max: 200,
                    step: 5,
                    detail:
                      'Sát thương cố định gây ra ngay lập tức khi quái hoặc đối thủ PvP giẫm phải Bẫy Gấu (kèm hiệu ứng trói chân 2 giây).',
                    example:
                      'Đặt 20 DMG (mặc định). Tăng lên 45 DMG giúp lối chơi đặt bẫy phục kích trong bụi rậm nguy hiểm hơn.',
                  },
                  {
                    key: 'explosivePodDamage',
                    label: 'Sát thương vụ nổ Bình Blight trên map',
                    unit: 'DMG',
                    min: 0,
                    max: 300,
                    step: 5,
                    detail:
                      'Sát thương diện rộng khi người chơi chém hoặc bắn kích nổ Quả/Bình Blight đặt rải rác trên bản đồ.',
                    example:
                      'Đặt 55 DMG → dụ đàn quái hoặc đối thủ lại gần rồi bắn nổ để dọn sạch nhanh.',
                  },
                ]
              )}

              {/* 7. Enemy & Boss Base Stats */}
              {renderSectionCard(
                'enemies',
                'Máu & Sức đánh của Quái vật và Boss',
                'Chỉ số gốc ở cấp 1 trước khi nhân hệ số cấp độ & mức độ khó (Dễ / Thường / Khó)',
                <Flame className="w-4 h-4 text-orange-300" />,
                'bg-orange-500/15 border-orange-500/40',
                [
                  {
                    key: 'slimeHp',
                    label: 'Slime Bóng Tối — Máu gốc',
                    unit: 'HP',
                    min: 10,
                    max: 1000,
                    step: 5,
                    detail: 'Máu gốc của quái Slime cận chiến tốc độ chậm ở cấp 1.',
                    example:
                      'Đặt 45 HP → người chơi cấp 1 (ATK 20) cần 3 nhát chém để hạ 1 Slime.',
                  },
                  {
                    key: 'slimeAtk',
                    label: 'Slime Bóng Tối — Sát thương gốc',
                    unit: 'ATK',
                    min: 1,
                    max: 200,
                    step: 1,
                    detail: 'Sát thương gốc mỗi cú húc của Slime (ban đêm tự cộng thêm +25%).',
                    example: 'Đặt 10 ATK → sau khi trừ 2 giáp gốc, Slime đánh mất ~8 máu mỗi đòn.',
                  },
                  {
                    key: 'wispHp',
                    label: 'Tinh Linh Đá — Máu gốc',
                    unit: 'HP',
                    min: 10,
                    max: 1200,
                    step: 5,
                    detail: 'Máu gốc của quái Tinh Linh Đá đánh tầm xa bắn đạn năng lượng.',
                    example: 'Đặt 60 HP → trâu hơn Slime khoảng 30%, cần ~3–4 đòn để hạ.',
                  },
                  {
                    key: 'wispAtk',
                    label: 'Tinh Linh Đá — Sát thương gốc',
                    unit: 'ATK',
                    min: 1,
                    max: 250,
                    step: 1,
                    detail: 'Sát thương mỗi viên đạn năng lượng xanh mà Tinh Linh Đá bắn ra.',
                    example: 'Đặt 14 ATK → khá rát nếu đứng im, khuyến khích người chơi lộn né.',
                  },
                  {
                    key: 'wolfHp',
                    label: 'Sói Hắc Ám — Máu gốc',
                    unit: 'HP',
                    min: 10,
                    max: 1500,
                    step: 5,
                    detail: 'Máu gốc của quái Sói tốc độ cao chuyên áp sát cắn liên tục.',
                    example: 'Đặt 75 HP → quái thường mạnh nhất, thường gặp ở sâu trong bản đồ.',
                  },
                  {
                    key: 'wolfAtk',
                    label: 'Sói Hắc Ám — Sát thương gốc',
                    unit: 'ATK',
                    min: 1,
                    max: 300,
                    step: 1,
                    detail: 'Sát thương gốc mỗi cú cắn lao tới của Sói Hắc Ám.',
                    example: 'Đặt 18 ATK → ban đêm sẽ tăng thành ~22 ATK, rất nguy hiểm nếu bị 2 con vây.',
                  },
                  {
                    key: 'bossBaseHp',
                    label: 'Boss — Máu gốc (1 người chơi)',
                    unit: 'HP',
                    min: 150,
                    max: 15000,
                    step: 50,
                    detail:
                      'Lượng máu chuẩn của Boss phòng I khi chơi 1 mình ở độ khó Thường (các phòng Boss II → V trong Thế Giới Mở sẽ tự nhân mạnh dần tới 1.8×).',
                    example:
                      'Đặt 600 HP → Boss I có 600 HP, Boss V cuối bản đồ sẽ có 600 × 1.8 = 1080 HP.',
                  },
                  {
                    key: 'bossHpPerPlayer',
                    label: 'Boss — Máu cộng thêm mỗi đồng đội',
                    unit: 'HP',
                    min: 0,
                    max: 5000,
                    step: 25,
                    detail:
                      'Lượng máu cộng dồn vào Boss cho mỗi thành viên bổ sung trong phòng Co-op để Boss không bị hạ quá nhanh.',
                    example:
                      'Máu gốc 600 + cộng thêm 250/người → phòng 4 người Co-op gặp Boss I có 600 + 250×3 = 1350 HP.',
                  },
                  {
                    key: 'bossBaseAtk',
                    label: 'Boss — Sát thương gốc (1 người)',
                    unit: 'ATK',
                    min: 5,
                    max: 400,
                    step: 2,
                    detail:
                      'Sát thương gốc của các kỹ năng Boss (Dậm Đất, Ném Đá, Vòng Hắc Ám, Phun Bùn).',
                    example:
                      'Đặt 24 ATK → cú Dậm Đất trúng trực diện ở cấp thấp sẽ lấy khoảng 1/4 cây máu người chơi.',
                  },
                  {
                    key: 'bossAtkPerPlayer',
                    label: 'Boss — Sát thương tăng thêm mỗi đồng đội',
                    unit: 'ATK',
                    min: 0,
                    max: 100,
                    step: 1,
                    detail:
                      'Tăng thêm sức đánh cho Boss khi có nhiều người cùng đánh trong phòng Co-op.',
                    example:
                      'Đặt 4 ATK → phòng 3 người sẽ tăng sát thương Boss thêm +8 ATK so với chơi đơn.',
                  },
                ]
              )}

              {/* 8. Day/Night & PvP Fog Timers */}
              {renderSectionCard(
                'worldTimers',
                'Chu kỳ Ngày / Đêm & Vòng Bo Độc PvP',
                'Thời lượng ban ngày, ban đêm kinh dị và tốc độ thu / sát thương vòng bo Đối kháng',
                <Sun className="w-4 h-4 text-yellow-300" />,
                'bg-yellow-500/15 border-yellow-500/40',
                [
                  {
                    key: 'dayDurationSec',
                    label: 'Thời lượng Ban Ngày',
                    unit: 'giây',
                    min: 15,
                    max: 900,
                    step: 5,
                    detail:
                      'Số giây trời sáng hoàn toàn trước khi màn đêm buông xuống (tầm nhìn rộng, nhạc đồng cỏ vui tươi).',
                    example:
                      'Đặt 180 giây = 3 phút Ban Ngày. Nếu muốn test Ban Đêm nhanh, đặt tạm 30 giây.',
                  },
                  {
                    key: 'nightDurationSec',
                    label: 'Thời lượng Ban Đêm',
                    unit: 'giây',
                    min: 15,
                    max: 600,
                    step: 5,
                    detail:
                      'Số giây kéo dài Ban Đêm: tầm nhìn thu hẹp, phát nhạc nền ghê rợn, quái mạnh hơn +25% và cần thắp Đuốc [T] để soi đường.',
                    example:
                      'Đặt 90 giây = 1 phút 30 giây Ban Đêm mỗi chu kỳ trước khi bình minh trở lại.',
                  },
                  {
                    key: 'pvpFogInitialWaitSec',
                    label: 'PvP Bo #1 — Thời gian chờ trước khi thu',
                    unit: 'giây',
                    min: 5,
                    max: 300,
                    step: 5,
                    detail:
                      'Thời gian an toàn đầu trận PvP để mọi người farm quái & nhặt trang bị trước khi vòng bo Sương Độc đầu tiên bắt đầu thu hẹp.',
                    example:
                      'Đặt 45 giây → người chơi có 45 giây đầu trận thoải mái farm rồi mới phải chạy bo.',
                  },
                  {
                    key: 'pvpFogWaitSec',
                    label: 'PvP Bo #2–3 — Thời gian nghỉ giữa các bo',
                    unit: 'giây',
                    min: 5,
                    max: 300,
                    step: 5,
                    detail:
                      'Khoảng thời gian vòng bo dừng lại ổn định giữa Bo 2 và Bo 3 để người chơi hồi máu hoặc phục kích.',
                    example: 'Đặt 35 giây → sau mỗi đợt thu bo, vòng an toàn đứng yên 35 giây.',
                  },
                  {
                    key: 'pvpFogShrinkSec',
                    label: 'PvP Bo #1–3 — Thời gian thu hẹp bo',
                    unit: 'giây',
                    min: 5,
                    max: 300,
                    step: 5,
                    detail:
                      'Tổng số giây vòng bo Sương Độc di chuyển từ bán kính cũ vào bán kính mới ở 3 vòng đầu (càng nhỏ bo chạy càng nhanh).',
                    example:
                      'Đặt 40 giây → bo thu từ từ dễ chạy. Đặt 15 giây → bo khép cực gấp, ép combat nhanh.',
                  },
                  {
                    key: 'pvpFogLateWaitSec',
                    label: 'PvP Bo cuối — Thời gian nghỉ trước bo chốt',
                    unit: 'giây',
                    min: 5,
                    max: 300,
                    step: 5,
                    detail:
                      'Thời gian dừng ngắn của các vòng bo cuối cùng trước khi khép hẳn về tâm bản đồ.',
                    example: 'Đặt 20 giây → giữ nhịp căng thẳng cho những người sống sót cuối cùng.',
                  },
                  {
                    key: 'pvpFogLateShrinkSec',
                    label: 'PvP Bo cuối — Thời gian thu hẹp chốt',
                    unit: 'giây',
                    min: 5,
                    max: 300,
                    step: 5,
                    detail:
                      'Thời gian vòng bo cuối khép hoàn toàn về trung tâm đấu trường.',
                    example: 'Đặt 25 giây → ép toàn bộ đấu thủ còn lại giao tranh quyết định.',
                  },
                  {
                    key: 'pvpFogDamageScale',
                    label: 'Hệ số sát thương Sương Độc ngoài bo',
                    unit: '×',
                    min: 0.2,
                    max: 5,
                    step: 0.1,
                    detail:
                      'Nhân vào sát thương rút máu mỗi giây khi người chơi đứng ngoài vùng an toàn PvP quá 2 giây.',
                    example:
                      'Đặt 1.0× = mặc định (5→18 HP/s tùy vòng bo). Đặt 1.5× → Sương Độc đốt đau hơn 50%, không thể núp ngoài bo.',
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
                Đang tải Thư viện 3D & VFX Studio...
              </div>
            }
          >
            <AdminLibraryVfxTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 3B: CHARACTERS, CURRENCIES, ITEMS & REPAIR RULES ================= */}
        {activeTab === 'CHARACTERS_ITEMS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải Quản lý Nhân vật, Vật phẩm & Độ bền...
              </div>
            }
          >
            <AdminCharactersItemsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 3B5: WORLD & MAP 2D CANVAS WIZARD (PHASE 7A) ================= */}
        {activeTab === 'WORLD_WIZARD' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-emerald-200 font-semibold">
                Đang tải World & Map 2D Canvas Wizard...
              </div>
            }
          >
            <AdminWorldWizardTab
              pushToast={pushToast}
              onDraftMutated={() => {
                setReleaseRefreshSignal((n) => n + 1);
                void loadAuditLogs();
              }}
              externalFocusIssue={wizardFocusIssue}
            />
          </Suspense>
        )}

        {/* ================= TAB 3C: WORLD MAPS, ZONES & ASSETS (PHASE 4A) ================= */}
        {activeTab === 'WORLD_ASSETS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-emerald-200 font-semibold">
                Đang tải Quản lý Bản đồ, Zones & Assets...
              </div>
            }
          >
            <AdminWorldAssetsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 3D: DATA-DRIVEN SKILLS (PHASE 5A) ================= */}
        {activeTab === 'SKILLS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải Quản lý Kỹ năng (SkillExecutor)...
              </div>
            }
          >
            <AdminSkillsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 3E: MOBS, BOSSES, CHESTS, LOOT & PORTALS (PHASE 5B) ================= */}
        {activeTab === 'ENTITIES_LOOT' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải Quản lý Quái, Boss, Rương, Loot & Cổng...
              </div>
            }
          >
            <AdminEntitiesLootPortalsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 3F: NPCS, STORES & DYNAMIC EVENTS (PHASE 6) ================= */}
        {activeTab === 'NPCS_STORES_EVENTS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải Quản lý NPC, Cửa Hàng & Sự Kiện...
              </div>
            }
          >
            <AdminNpcsStoresEventsTab pushToast={pushToast} />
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

        {/* ================= TAB 5: ADMIN AUDIT LOGS ================= */}
        {activeTab === 'AUDIT_LOGS' && (
          <section className="space-y-4" data-testid="admin-audit-logs-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-900/80 border border-stone-800 rounded-2xl p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  ['', 'Tất cả hành động'],
                  ['UPDATE_DRAFT', 'UPDATE_DRAFT'],
                  ['PUBLISH', 'PUBLISH'],
                  ['ROLLBACK', 'ROLLBACK'],
                  ['IMPORT_JSON', 'IMPORT_JSON'],
                  ['PRUNE_BLOBS', 'PRUNE_BLOBS'],
                ].map(([act, label]) => (
                  <button
                    key={act || 'ALL'}
                    type="button"
                    onClick={() => {
                      setAuditActionFilter(act);
                      setAuditPage(0);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      auditActionFilter === act
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void loadAuditLogs()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-300 ${auditLoading ? 'animate-spin' : ''}`} />
                Tải lại
              </button>
            </div>

            <div className="rounded-2xl bg-stone-900/85 border border-stone-800 overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[780px]">
                  <thead>
                    <tr className="bg-stone-950/90 border-b border-stone-800 text-[11px] uppercase tracking-wider text-stone-400">
                      <th className="py-3 px-4">Thời gian</th>
                      <th className="py-3 px-3">Admin</th>
                      <th className="py-3 px-3">Hành động</th>
                      <th className="py-3 px-3">Đối tượng</th>
                      <th className="py-3 px-4">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-800/80 text-xs">
                    {auditLoading && auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-stone-400">
                          Đang tải nhật ký kiểm toán...
                        </td>
                      </tr>
                    ) : auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-stone-500">
                          Chưa có bản ghi Audit Log nào khớp bộ lọc.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-stone-800/30">
                          <td className="py-2.5 px-4 font-mono text-[11px] text-stone-400 whitespace-nowrap">
                            {formatDateTime(log.createdAt)}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-amber-200">{log.adminId}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold border ${
                                log.action === 'PUBLISH'
                                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                                  : log.action === 'ROLLBACK'
                                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                                    : log.action === 'IMPORT_JSON'
                                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                                      : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                              }`}
                            >
                              {log.action}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-stone-300">
                            {log.entityType}
                            {log.entityId ? `:${log.entityId}` : ''}
                          </td>
                          <td className="py-2.5 px-4 text-stone-200">{log.summary}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2.5 bg-stone-950/70 border-t border-stone-800 flex items-center justify-between text-xs text-stone-400">
                <span>Trang {auditPage + 1}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={auditPage === 0}
                    onClick={() => setAuditPage((p) => Math.max(0, p - 1))}
                    className="px-3 py-1 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 disabled:opacity-40"
                  >
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={auditLogs.length < AUDIT_PAGE_SIZE}
                    onClick={() => setAuditPage((p) => p + 1)}
                    className="px-3 py-1 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 disabled:opacity-40"
                  >
                    Sau
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* ================= MODAL: GUEST CLEANUP ================= */}
      {guestCleanupOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-stone-900 border border-rose-500/50 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-300 font-bold text-base">
                <Trash2 className="w-5 h-5" />
                <span>Dọn tài khoản Guest (Guest Cleanup)</span>
              </div>
              <button
                type="button"
                onClick={() => setGuestCleanupOpen(false)}
                className="text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-stone-300 leading-relaxed">
              Thao tác này chỉ xóa các tài khoản Khách (chưa đăng ký username, không phải Admin và hiện{' '}
              <strong>không Online</strong>). Hiện có <strong className="text-amber-300">{userStats.guestCount}</strong>{' '}
              tài khoản Guest trong hệ thống.
            </p>
            <label className="block space-y-1.5 text-xs">
              <span className="text-stone-300 font-semibold">Ngưỡng thời gian không hoạt động:</span>
              <select
                value={guestCleanupDays}
                onChange={(e) => setGuestCleanupDays(Number(e.target.value))}
                className="w-full rounded-xl bg-stone-950 border border-stone-700 px-3 py-2 text-stone-100"
              >
                <option value={0}>Tất cả Guest đang Offline (0 ngày)</option>
                <option value={7}>Không hoạt động hơn 7 ngày</option>
                <option value={30}>Không hoạt động hơn 30 ngày</option>
                <option value={90}>Không hoạt động hơn 90 ngày</option>
              </select>
            </label>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
              <button
                type="button"
                onClick={() => setGuestCleanupOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={guestCleanupBusy}
                onClick={() => void handleConfirmGuestCleanup()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {guestCleanupBusy ? 'Đang dọn...' : 'Xác nhận Dọn Guest'}
              </button>
            </div>
          </div>
        </div>
      )}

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
