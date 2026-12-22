import { FormEvent, lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  Eye,
  EyeOff,
  Flame,
  Info,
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
  getAdminToken,
  resetAdminGameConfig,
  saveAdminGameConfig,
} from '../../net/adminClient';
import { useCreatureAssetStore } from '../../store/useCreatureAssetStore';
import {
  applyLiveGameConfig,
  cloneDefaultGameConfig,
  DEFAULT_GAME_CONFIG,
  GameBalanceConfig,
  sanitizeGameConfig,
} from '../../data/gameConfig';
import { PersistentPlayerProfile } from '../../net/dbClient';
import { AdminNumericInput } from './AdminNumericInput';
import { FieldHelpLabel } from './FieldHelpLabel';
import { AdminJsonToolkit } from './AdminJsonToolkit';
import { AdminBgmTab } from './AdminBgmTab';
import { AdminGameModesTab } from './AdminGameModesTab';
import { AdminKeybindsTab } from './AdminKeybindsTab';

const AdminSkinsTab = lazy(() =>
  import('./AdminSkinsTab').then((m) => ({ default: m.AdminSkinsTab }))
);
const AdminWorldMapTab = lazy(() =>
  import('./AdminWorldMapTab').then((m) => ({ default: m.AdminWorldMapTab }))
);
const AdminMapAssetsTab = lazy(() =>
  import('./AdminMapAssetsTab').then((m) => ({ default: m.AdminMapAssetsTab }))
);
const AdminWeatherTab = lazy(() =>
  import('./AdminWeatherTab').then((m) => ({ default: m.AdminWeatherTab }))
);
const AdminCreatureAssetsTab = lazy(() =>
  import('./AdminCreatureAssetsTab').then((m) => ({ default: m.AdminCreatureAssetsTab }))
);
const AdminSkillsTab = lazy(() =>
  import('./AdminSkillsTab').then((m) => ({ default: m.AdminSkillsTab }))
);
const AdminNpcsTab = lazy(() =>
  import('./AdminNpcsTab').then((m) => ({ default: m.AdminNpcsTab }))
);
const AdminTerrainMaterialsTab = lazy(() =>
  import('./AdminTerrainMaterialsTab').then((m) => ({ default: m.AdminTerrainMaterialsTab }))
);
const AdminBlobStorageTab = lazy(() =>
  import('./AdminBlobStorageTab').then((m) => ({ default: m.AdminBlobStorageTab }))
);
const AdminItemsTab = lazy(() =>
  import('./AdminItemsTab').then((m) => ({ default: m.AdminItemsTab }))
);
const AdminEconomyTab = lazy(() =>
  import('./AdminEconomyTab').then((m) => ({ default: m.AdminEconomyTab }))
);
const AdminCharactersTab = lazy(() =>
  import('./AdminCharactersTab').then((m) => ({ default: m.AdminCharactersTab }))
);

type AdminTab =
  | 'USERS'
  | 'GAME_MODES'
  | 'BGM'
  | 'KEYBINDS'
  | 'CONFIG'
  | 'WORLD_MAP'
  | 'TERRAIN_MATERIALS'
  | 'MAP_ASSETS'
  | 'WEATHER'
  | 'CREATURE_ASSETS'
  | 'BOSS_SKILLS'
  | 'NPCS'
  | 'CHARACTERS'
  | 'ITEMS'
  | 'ECONOMY'
  | 'SKINS'
  | 'STORAGE'
  | 'ROOMS';
type AdminDomainGroup = 'OPS' | 'SYSTEM' | 'HEROES' | 'WORLD' | 'BESTIARY' | 'ECONOMY_ITEMS';
type UserFilter = 'ALL' | 'REGISTERED' | 'LOCKED' | 'ADMINS';
type ConfigGroupFilter = 'WORLD' | 'PLAYER' | 'COMBAT' | 'BOSS_TIMERS' | 'ALL';
type NumericConfigSection = Exclude<keyof GameBalanceConfig, 'gameModes' | 'audio' | 'keybinds'>;

const ADMIN_DOMAIN_GROUPS: Array<{
  id: AdminDomainGroup;
  label: string;
  tabs: Array<{ id: AdminTab; label: string; deprecated?: boolean }>;
}> = [
  {
    id: 'OPS',
    label: 'Vận Hành',
    tabs: [
      { id: 'USERS', label: 'Người Dùng' },
      { id: 'ROOMS', label: 'Phòng Trực Tiếp' },
      { id: 'STORAGE', label: 'Kho Lưu Trữ' },
      { id: 'SKINS', label: 'Legacy 3D Skins', deprecated: true },
    ],
  },
  {
    id: 'SYSTEM',
    label: 'Hệ Thống & Âm Thanh',
    tabs: [
      { id: 'GAME_MODES', label: 'Chế Độ Chơi' },
      { id: 'BGM', label: 'Nhạc Nền (BGM)' },
      { id: 'KEYBINDS', label: 'Phím Điều Khiển' },
      { id: 'CONFIG', label: 'Thông Số Game' },
    ],
  },
  {
    id: 'HEROES',
    label: 'Nhân Vật',
    tabs: [{ id: 'CHARACTERS', label: 'Nhân Vật, Skill & Skin' }],
  },
  {
    id: 'WORLD',
    label: 'Thế Giới',
    tabs: [
      { id: 'WORLD_MAP', label: 'Bản Đồ & Vùng' },
      { id: 'TERRAIN_MATERIALS', label: 'Vật Liệu Địa Hình' },
      { id: 'MAP_ASSETS', label: 'Kho Asset Bản Đồ' },
      { id: 'WEATHER', label: 'Thời Tiết & Hiệu Ứng' },
    ],
  },
  {
    id: 'BESTIARY',
    label: 'Quái & Kỹ Năng',
    tabs: [
      { id: 'CREATURE_ASSETS', label: 'Kho Quái & Boss' },
      { id: 'BOSS_SKILLS', label: 'Kho Kỹ Năng Boss' },
      { id: 'NPCS', label: 'Kho NPC & Giao Dịch' },
    ],
  },
  {
    id: 'ECONOMY_ITEMS',
    label: 'Vật Phẩm & Kinh Tế',
    tabs: [
      { id: 'ITEMS', label: 'Vũ Khí & Vật Phẩm' },
      { id: 'ECONOMY', label: 'Tiền Tệ & Ma Thạch' },
    ],
  },
];

function getDomainForTab(tab: AdminTab): AdminDomainGroup {
  return ADMIN_DOMAIN_GROUPS.find((g) => g.tabs.some((t) => t.id === tab))?.id ?? 'OPS';
}

const CONFIG_SECTION_GROUP: Record<NumericConfigSection, Exclude<ConfigGroupFilter, 'ALL'>> = {
  map: 'WORLD',
  mobs: 'WORLD',
  player: 'PLAYER',
  cooldowns: 'PLAYER',
  stamina: 'PLAYER',
  inventory: 'PLAYER',
  weapons: 'COMBAT',
  skills: 'COMBAT',
  durability: 'COMBAT',
  forge: 'COMBAT',
  weaponSell: 'COMBAT',
  enemies: 'BOSS_TIMERS',
  worldTimers: 'BOSS_TIMERS',
};

interface ConfigFieldDef<S extends NumericConfigSection> {
  key: keyof GameBalanceConfig[S];
  label: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  usage?: string;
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
  const [expandedConfigSections, setExpandedConfigSections] = useState<Record<string, boolean>>({
    map: true,
    mobs: true,
    player: true,
    weapons: true,
    enemies: true,
  });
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
  const [configGroup, setConfigGroup] = useState<ConfigGroupFilter>('WORLD');
  const [configSearch, setConfigSearch] = useState('');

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
      applyLiveGameConfig(res.config, { broadcast: true });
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
      applyLiveGameConfig(res.config, { broadcast: true });
      pushToast('ok', 'Đã khôi phục toàn bộ thông số game về mặc định!');
    } else {
      pushToast('err', res.error || 'Khôi phục mặc định thất bại.');
    }
  };

  const renderSectionCard = <S extends NumericConfigSection>(
    section: S,
    title: string,
    subtitle: string,
    icon: React.ReactNode,
    accentCls: string,
    fields: ConfigFieldDef<S>[]
  ) => {
    const q = configSearch.trim().toLowerCase();
    if (!q && configGroup !== 'ALL' && CONFIG_SECTION_GROUP[section] !== configGroup) {
      return null;
    }
    const visibleFields = q
      ? fields.filter(
          (f) =>
            f.label.toLowerCase().includes(q) ||
            String(f.key).toLowerCase().includes(q) ||
            f.detail.toLowerCase().includes(q)
        )
      : fields;
    if (visibleFields.length === 0) return null;

    const curSec = config[section] as Record<string, number>;
    const defSec = defaults[section] as Record<string, number>;
    const secModified = fields.some((f) => curSec[f.key as string] !== defSec[f.key as string]);
    const isExpanded = Boolean(q) || expandedConfigSections[section] !== false;
    const isLegacyFallback = section === 'weapons' || section === 'enemies';

    return (
      <div className="rounded-2xl bg-[#16100c]/95 border border-[#6e5034]/65 p-3.5 sm:p-4 shadow-xl flex flex-col gap-2.5">
        <div
          onClick={() =>
            setExpandedConfigSections((prev) => ({
              ...prev,
              [section]: !(prev[section] !== false),
            }))
          }
          className="flex items-start justify-between gap-2 pb-2 border-b border-[#5b4129]/60 cursor-pointer select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isExpanded ? (
              <ChevronDown className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
            )}
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${accentCls}`}>
              {icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="font-display font-bold text-sm text-amber-100 truncate">
                  {title}
                </h3>
                <span className="px-1.5 py-0.2 rounded bg-[#261a11] border border-[#6e5034]/60 text-[10px] font-mono text-amber-300">
                  {visibleFields.length}
                </span>
                {isLegacyFallback && (
                  <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-700 text-[9px] font-semibold text-stone-400">
                    Fallback mặc định
                  </span>
                )}
              </div>
              {!isExpanded && <p className="text-[11px] text-stone-400 truncate">{subtitle}</p>}
            </div>
          </div>
          {secModified && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                resetConfigSection(section);
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-[11px] text-stone-300 font-semibold transition"
            >
              <RotateCcw className="w-3 h-3" />
              Mặc định
            </button>
          )}
        </div>

        {isExpanded && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {visibleFields.map((f) => {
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
                        <span className="font-bold text-emerald-300">Cách dùng: </span>
                        {f.usage ||
                          `Nhập giá trị trong khoảng ${f.min} – ${f.max}${f.unit ? ` ${f.unit}` : ''} (bước ${f.step}), sau đó bấm "Lưu & Đồng bộ Live" để áp dụng ngay.`}
                      </p>
                      <button
                        type="button"
                        onClick={() => setOpenInfoFieldId(null)}
                        className="text-sky-300/70 hover:text-white shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="leading-relaxed">
                      <span className="font-bold text-sky-300">Mô tả chi tiết: </span>
                      {f.detail}
                    </p>
                    <p className="leading-relaxed text-amber-200/90 bg-stone-950/55 rounded-md px-2 py-1 border border-sky-500/25">
                      <span className="font-bold text-amber-300">Ví dụ: </span>
                      {f.example}
                    </p>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <AdminNumericInput
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    allowDecimal={f.step < 1}
                    value={val}
                    onChange={(next) => updateConfigField(section, f.key, String(next))}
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
        )}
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
      {/* Top Sticky Compact Admin Header */}
      <header className="sticky top-0 z-30 bg-stone-950/95 backdrop-blur-md border-b border-stone-800">
        <div className="max-w-[1680px] mx-auto px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500/30 to-orange-900/50 border border-amber-400/70 flex items-center justify-center shadow shrink-0">
              <Shield className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0 flex items-center gap-2 flex-wrap">
              <h1 className="font-display font-extrabold text-sm sm:text-base text-amber-200 tracking-wide truncate">
                LUMINA ADMIN
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-bold text-amber-300">
                {adminUser.username}
              </span>
            </div>
          </div>

          {/* Compact Live Telemetry Pills (replaces tall 5-card KPI row) */}
          <div className="hidden xl:flex items-center gap-1.5 text-[11px] font-mono">
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-stone-900/90 border border-stone-800 text-stone-300" title="Người chơi đang Online (WS)">
              <Activity className="w-3 h-3 text-emerald-400" />
              Online: <strong className="text-emerald-300">{overview?.onlinePlayers ?? 0}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-stone-900/90 border border-stone-800 text-stone-300" title={`Uptime: ${formatUptime(overview?.uptimeSec ?? 0)}`}>
              <Server className="w-3 h-3 text-sky-400" />
              Phòng: <strong className="text-sky-300">{overview?.activeRooms ?? 0}</strong>/{overview?.maxRooms ?? 300}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-stone-900/90 border border-stone-800 text-stone-300">
              <Users className="w-3 h-3 text-amber-400" />
              TK: <strong className="text-amber-200">{userStats.total}</strong>
              {userStats.lockedCount > 0 && (
                <span className="text-rose-300 flex items-center gap-0.5">
                  (<Ban className="w-2.5 h-2.5" />{userStats.lockedCount})
                </span>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-stone-900/90 border border-stone-800 text-stone-300">
              <Database className={`w-3 h-3 ${overview?.db?.connected ? 'text-emerald-400' : 'text-rose-400'}`} />
              <strong className={overview?.db?.connected ? 'text-emerald-300' : 'text-rose-300'}>
                {overview?.db?.connected ? 'DB OK' : 'OFFLINE'}
              </strong>
              <span className="text-stone-500">•</span>
              <Cpu className="w-3 h-3 text-stone-400" />
              <span>{overview?.memoryMb ?? 0}MB</span>
            </span>
            {modifiedFromDefaultsCount > 0 && (
              <span className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-200">
                {modifiedFromDefaultsCount} tùy chỉnh
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void loadOverview();
                void loadUsers();
                void loadGameConfig();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-amber-500/40 text-xs font-semibold text-amber-200 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Về Game</span>
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-xs font-bold text-rose-200 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Đăng xuất</span>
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

      <main className="max-w-[1680px] mx-auto px-3 sm:px-5 py-2.5 space-y-3 pb-6">
        {/* Modern Game-Styled 6-Domain Navigation + Sub-Tab Bar */}
        {(() => {
          const activeDomain = getDomainForTab(activeTab);
          const activeGroupObj = ADMIN_DOMAIN_GROUPS.find((g) => g.id === activeDomain) || ADMIN_DOMAIN_GROUPS[0];
          return (
            <nav className="rounded-2xl bg-[#16100c]/95 border border-[#7c5a3a]/70 p-2 shadow-xl space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {ADMIN_DOMAIN_GROUPS.map((grp) => {
                  const isGrpActive = grp.id === activeDomain;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => setActiveTab(grp.tabs[0].id)}
                      className={`px-3 py-1.5 rounded-xl font-display text-xs font-extrabold tracking-wide border transition shrink-0 ${
                        isGrpActive
                          ? 'bg-gradient-to-r from-amber-600/35 to-orange-600/25 border-amber-400 text-amber-100 shadow-md'
                          : 'bg-[#0f0b08] border-[#5b4129]/60 text-stone-400 hover:text-amber-200 hover:border-amber-500/40'
                      }`}
                    >
                      {grp.label}
                    </button>
                  );
                })}
              </div>

              {activeGroupObj.tabs.length > 1 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-[#5b4129]/45">
                  {activeGroupObj.tabs.map((t) => {
                    const isSubActive = activeTab === t.id;
                    const countSuffix =
                      t.id === 'USERS'
                        ? ` (${userStats.total})`
                        : t.id === 'ROOMS'
                          ? ` (${overview?.activeRooms ?? 0})`
                          : '';
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTab(t.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold border transition ${
                          isSubActive
                            ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                            : 'bg-[#0f0b08]/80 border-stone-800 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        <span>
                          {t.label}
                          {countSuffix}
                        </span>
                        {t.id === 'CONFIG' && hasUnsavedConfigChanges && (
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                        )}
                        {t.deprecated && (
                          <span className="px-1 py-0.2 rounded bg-stone-800 text-[9px] text-stone-400">
                            Cũ
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </nav>
          );
        })()}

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
          <section className="space-y-3">
            {/* Sticky Action & Category Filter Bar */}
            <div className="sticky top-[52px] z-20 rounded-2xl bg-stone-900/95 backdrop-blur-md border border-amber-500/35 p-3 shadow-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-amber-100">
                    Thông số Cân bằng Game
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

                <div className="flex items-center gap-2 flex-wrap">
                  <AdminJsonToolkit<GameBalanceConfig>
                    sectionName="Thông Số Game"
                    filePrefix="game_balance_config"
                    sampleData={DEFAULT_GAME_CONFIG}
                    currentData={config}
                    compact
                    guideText="Có thể import toàn bộ bộ thông số GameBalanceConfig hoặc chỉ một số nhánh (map, mobs, player, combat, forge...)."
                    validate={(parsed) => {
                      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                        return { ok: false, error: 'File JSON phải là một object chứa các nhánh cấu hình.' };
                      }
                      const merged = sanitizeGameConfig({
                        ...config,
                        ...(parsed as Record<string, unknown>),
                      });
                      const keys = Object.keys(parsed as Record<string, unknown>);
                      return {
                        ok: true,
                        data: merged,
                        summary: `Hợp lệ — sẽ áp dụng ${keys.length} nhánh (${keys.slice(0, 5).join(', ')}${keys.length > 5 ? '...' : ''})`,
                      };
                    }}
                    onApply={(merged) => {
                      setConfig(merged);
                      pushToast('ok', 'Đã nạp bộ thông số JSON vào form! Nhấn "Lưu & Áp dụng Live" để phát sóng.');
                    }}
                  />
                  <button
                    type="button"
                    disabled={configSaving || configLoading}
                    onClick={() => void handleResetAllConfig()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-bold text-stone-200 transition disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Khôi phục
                  </button>
                  <button
                    type="button"
                    disabled={configSaving || configLoading}
                    onClick={() => void handleSaveConfig()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-stone-950 text-xs font-extrabold shadow-lg transition disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {configSaving ? 'Đang lưu...' : 'Lưu & Áp dụng Live'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-800/80">
                <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap">
                  {(
                    [
                      ['WORLD', 'Bản đồ & Quái'],
                      ['PLAYER', 'Nhân vật & Hồi chiêu'],
                      ['COMBAT', 'Vũ khí & Kỹ năng'],
                      ['BOSS_TIMERS', 'Boss & Chu kỳ PvP'],
                      ['ALL', 'Tất cả (12)'],
                    ] as [ConfigGroupFilter, string][]
                  ).map(([grp, lbl]) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setConfigGroup(grp)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                        configGroup === grp && !configSearch.trim()
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={configSearch}
                    onChange={(e) => setConfigSearch(e.target.value)}
                    placeholder="Tìm nhanh thông số..."
                    className="w-full pl-8 pr-3 py-1 rounded-lg bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none text-xs text-stone-100"
                  />
                </div>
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

              {/* 9. Stamina & Sprint */}
              {renderSectionCard(
                'stamina',
                'Thể Lực (Stamina) & Chạy Nhanh (Sprint)',
                'Cấu hình giới hạn thể lực, tốc độ hồi, mức tiêu hao khi chạy [Shift], né [Space] và dùng skill [R]',
                <Activity className="w-4 h-4 text-cyan-300" />,
                'bg-cyan-500/15 border-cyan-500/40',
                [
                  {
                    key: 'maxStamina',
                    label: 'Thể lực tối đa (Cấp 1)',
                    unit: 'STA',
                    min: 30,
                    max: 500,
                    step: 10,
                    detail: 'Tổng lượng thể lực cơ bản ở cấp 1.',
                    example: 'Mặc định 100 STA.',
                  },
                  {
                    key: 'maxStaminaPerLevel',
                    label: 'Thể lực tối đa tăng mỗi cấp',
                    unit: 'STA/Lv',
                    min: 0,
                    max: 50,
                    step: 2,
                    detail: 'Mỗi lần lên cấp, tổng thể lực tối đa sẽ tăng thêm lượng này và hồi đầy.',
                    example: 'Mặc định +10 STA/cấp (Lv.5 = 140 STA).',
                  },
                  {
                    key: 'regenPerSec',
                    label: 'Tốc độ hồi thể lực / giây',
                    unit: '/s',
                    min: 2,
                    max: 120,
                    step: 2,
                    detail: 'Lượng thể lực hồi mỗi giây khi không chạy/né/dùng skill.',
                    example: 'Mặc định 22/s (~4.5s hồi đầy từ 0).',
                  },
                  {
                    key: 'regenDelayMs',
                    label: 'Độ trễ bắt đầu hồi thể lực',
                    unit: 'ms',
                    min: 0,
                    max: 5000,
                    step: 100,
                    detail: 'Khoảng nghỉ sau khi tiêu thể lực trước khi bắt đầu hồi.',
                    example: 'Mặc định 900 ms.',
                  },
                  {
                    key: 'exhaustedLockMs',
                    label: 'Thời gian khóa Kiệt Sức (Exhausted)',
                    unit: 'ms',
                    min: 200,
                    max: 6000,
                    step: 100,
                    detail: 'Khi cạn về 0, nhân vật bị khóa chạy/né trong khoảng thời gian này.',
                    example: 'Mặc định 1600 ms.',
                  },
                  {
                    key: 'sprintSpeedMult',
                    label: 'Hệ số tốc độ khi Chạy nhanh [Shift]',
                    unit: '×',
                    min: 1.05,
                    max: 2.2,
                    step: 0.05,
                    detail: 'Nhân vào tốc độ di chuyển khi giữ Shift / nút Chạy.',
                    example: 'Mặc định 1.45×.',
                  },
                  {
                    key: 'sprintCostPerSec',
                    label: 'Tiêu hao thể lực khi Chạy / giây',
                    unit: '/s',
                    min: 1,
                    max: 80,
                    step: 1,
                    detail: 'Thể lực tiêu tốn mỗi giây khi chạy nước rút.',
                    example: 'Mặc định 20/s.',
                  },
                  {
                    key: 'dodgeCost',
                    label: 'Tiêu hao thể lực khi Né [Space]',
                    unit: 'STA',
                    min: 0,
                    max: 100,
                    step: 1,
                    detail: 'Thể lực trừ tức thì mỗi lần lộn né.',
                    example: 'Mặc định 25 STA.',
                  },
                  {
                    key: 'skillCostDefault',
                    label: 'Tiêu hao thể lực mặc định khi dùng Skill [R]',
                    unit: 'STA',
                    min: 0,
                    max: 100,
                    step: 1,
                    detail: 'Áp dụng nếu vũ khí không cấu hình riêng.',
                    example: 'Mặc định 30 STA.',
                  },
                  {
                    key: 'shallowSwimCostPerSec',
                    label: 'Tiêu hao thể lực khi Bơi Nước Nông / giây',
                    unit: '/s',
                    min: 0.5,
                    max: 60,
                    step: 0.5,
                    detail: 'Thể lực bị trừ mỗi giây khi di chuyển bơi trong vùng nước nông (SHALLOW_WATER).',
                    example: 'Mặc định 7/s.',
                  },
                  {
                    key: 'deepSwimCostPerSec',
                    label: 'Tiêu hao thể lực khi Bơi Nước Sâu / giây',
                    unit: '/s',
                    min: 1,
                    max: 80,
                    step: 0.5,
                    detail: 'Thể lực bị trừ mỗi giây khi bơi trong sông/hồ sâu (DEEP_WATER) — cao hơn nước nông.',
                    example: 'Mặc định 15/s.',
                  },
                  {
                    key: 'swimIdleDrainRatio',
                    label: 'Tỷ lệ hao thể lực khi Đứng Nổi tại chỗ dưới nước',
                    unit: '×',
                    min: 0,
                    max: 1.0,
                    step: 0.05,
                    detail: 'Nhân với mức tiêu hao của vùng nước khi đứng yên dưới nước. Đặt 0 để đứng yên không bị giảm thể lực (chỉ trừ khi bơi di chuyển).',
                    example: 'Mặc định 0× (đứng yên không giảm).',
                  },
                  {
                    key: 'drownDamagePerSec',
                    label: 'Sát thương Chìm (Đuối nước) khi hết Thể lực / giây',
                    unit: 'HP/s',
                    min: 2,
                    max: 100,
                    step: 1,
                    detail: 'Lượng máu mất mỗi giây khi cạn về 0 Thể lực dưới sông cho tới khi lên bờ, uống Bình Thể Lực hoặc hết máu.',
                    example: 'Mặc định 14 HP/s.',
                  },
                  {
                    key: 'swimSpeedMult',
                    label: 'Hệ số tốc độ khi Bơi bình thường',
                    unit: '×',
                    min: 0.2,
                    max: 1.2,
                    step: 0.02,
                    detail: 'Tỷ lệ tốc độ di chuyển khi còn thể lực dưới sông sâu.',
                    example: 'Mặc định 0.58×.',
                  },
                  {
                    key: 'drownSpeedMult',
                    label: 'Hệ số tốc độ khi Đang Chìm (Hết thể lực)',
                    unit: '×',
                    min: 0.1,
                    max: 0.8,
                    step: 0.02,
                    detail: 'Tốc độ di chuyển rất chậm khi nhân vật đang chìm cố ngoi vào bờ.',
                    example: 'Mặc định 0.26×.',
                  },
                ]
              )}

              {/* 10. Weapon Durability & Unarmed Fallback */}
              {renderSectionCard(
                'durability',
                'Độ Bền Vũ Khí & Đánh Tay Không (Unarmed Fallback)',
                'Cấu hình độ bền hao mòn khi đánh trúng và chỉ số đánh Tay Không để không bị kẹt khi vỡ vũ khí',
                <Shield className="w-4 h-4 text-emerald-300" />,
                'bg-emerald-500/15 border-emerald-500/40',
                [
                  {
                    key: 'defaultLossPerHit',
                    label: 'Độ bền trừ mặc định mỗi đòn trúng',
                    unit: 'DUR',
                    min: 0,
                    max: 25,
                    step: 1,
                    detail: 'Số điểm độ bền giảm khi gây sát thương (đặt 0 để tắt hao mòn).',
                    example: 'Mặc định 1 điểm/đòn.',
                  },
                  {
                    key: 'lowDurabilityWarnPct',
                    label: 'Ngưỡng cảnh báo Độ Bền thấp',
                    unit: '%',
                    min: 5,
                    max: 60,
                    step: 5,
                    detail: 'Hiện thông báo nhắc sửa vũ khí khi độ bền tụt dưới ngưỡng này.',
                    example: 'Mặc định 25%.',
                  },
                  {
                    key: 'unarmedBaseDamage',
                    label: 'Sát thương đánh Tay Không (khi vỡ hết vũ khí)',
                    unit: 'ATK',
                    min: 1,
                    max: 80,
                    step: 1,
                    detail: 'Sát thương thấp cộng thêm khi đánh tay không để người chơi vẫn có thể farm mua lại vũ khí.',
                    example: 'Mặc định 5 ATK.',
                  },
                  {
                    key: 'unarmedAttackRange',
                    label: 'Tầm đánh Tay Không',
                    unit: 'm',
                    min: 1,
                    max: 3.5,
                    step: 0.1,
                    detail: 'Tầm vung tay khi không cầm vũ khí.',
                    example: 'Mặc định 1.75 m.',
                  },
                  {
                    key: 'unarmedAttackSpeedMult',
                    label: 'Tốc độ đánh Tay Không',
                    unit: '×',
                    min: 0.5,
                    max: 2,
                    step: 0.05,
                    detail: 'Hệ số tốc độ đấm tay không.',
                    example: 'Mặc định 1.05×.',
                  },
                ]
              )}

              {/* 11. Dynamic Inventory Slots */}
              {renderSectionCard(
                'inventory',
                'Túi Đồ & Số Lượng Slot Theo Cấp (Inventory Slots)',
                'Cấu hình số ô túi đồ khởi đầu, số ô cộng thêm khi lên cấp và trần tối đa',
                <Sparkles className="w-4 h-4 text-amber-300" />,
                'bg-amber-500/15 border-amber-500/40',
                [
                  {
                    key: 'baseSlots',
                    label: 'Số ô túi đồ khởi đầu (Cấp 1)',
                    unit: 'ô',
                    min: 4,
                    max: 40,
                    step: 1,
                    detail: 'Số slot túi đồ khi người chơi ở cấp 1. Khi đầy sẽ chặn nhặt/mua vật phẩm mới.',
                    example: 'Mặc định 8 ô.',
                  },
                  {
                    key: 'slotsPerLevel',
                    label: 'Số ô túi đồ tăng thêm mỗi cấp',
                    unit: 'ô/Lv',
                    min: 0,
                    max: 5,
                    step: 1,
                    detail: 'Số slot túi đồ tự động mở rộng mỗi khi người chơi lên cấp.',
                    example: 'Mặc định +1 ô/cấp.',
                  },
                  {
                    key: 'maxSlotsCap',
                    label: 'Giới hạn trần số ô túi đồ',
                    unit: 'ô',
                    min: 6,
                    max: 60,
                    step: 2,
                    detail: 'Số ô túi đồ tối đa không thể vượt quá dù lên cấp cao.',
                    example: 'Mặc định 24 ô.',
                  },
                  {
                    key: 'dropDespawnSec',
                    label: 'Thời gian tồn tại vật phẩm rớt trên map',
                    unit: 'giây',
                    min: 0,
                    max: 3600,
                    step: 5,
                    usage:
                      'Nhập số giây tối đa vật phẩm rớt nằm trên mặt đất (0 = không bao giờ tự biến mất). Bấm Lưu để áp dụng Live cho cả Solo và Co-op/PvP.',
                    detail:
                      'Áp dụng cho mọi vật phẩm rớt trên map (Ma Thạch, Vũ Khí, Bình Máu, Tiền Tệ từ quái/rương hoặc do người chơi thả ra). Vật phẩm sẽ nhấp nháy cảnh báo ở những giây cuối và tự biến mất khi quá thời gian này.',
                    example:
                      'Đặt 120 giây (mặc định) = 2 phút. Đặt 30 giây để dọn map nhanh trong PvP; đặt 0 để vật phẩm tồn tại vĩnh viễn.',
                  },
                ]
              )}

              {/* 12. Weapon Enhancement (Forge) */}
              {renderSectionCard(
                'forge',
                'Cường Hóa Vũ Khí (Ancient Forge Enhancement)',
                'Cấu hình cấp cường hóa tối đa, chi phí Quang Thạch & Đá Cường Hóa, chỉ số cộng mỗi cấp và tỉ lệ thành công',
                <Flame className="w-4 h-4 text-orange-300" />,
                'bg-orange-500/15 border-orange-500/40',
                [
                  {
                    key: 'maxLevel',
                    label: 'Cấp cường hóa tối đa',
                    unit: '+Lv',
                    min: 1,
                    max: 10,
                    step: 1,
                    detail: 'Cấp cường hóa cao nhất cho mọi vũ khí tại Bàn Rèn.',
                    example: 'Mặc định +5 (tối đa +10).',
                  },
                  {
                    key: 'baseCost',
                    label: 'Chi phí Quang Thạch gốc (+0 → +1)',
                    unit: '✦',
                    min: 5,
                    max: 500,
                    step: 5,
                    detail: 'Chi phí cơ bản cho vũ khí Thường; vũ khí Hiếm/Sử Thi/Huyền Thoại nhân thêm 1.25×/1.5×/2.0×.',
                    example: 'Mặc định 30 Quang Thạch.',
                  },
                  {
                    key: 'costMultiplier',
                    label: 'Hệ số tăng giá Quang Thạch mỗi cấp',
                    unit: '×',
                    min: 1.0,
                    max: 3.0,
                    step: 0.05,
                    detail: 'Chi phí cấp n = baseCost × (multiplier ^ n) × hệ số độ hiếm.',
                    example: 'Mặc định 1.65×.',
                  },
                  {
                    key: 'stoneBaseCost',
                    label: 'Số Đá Cường Hóa gốc (+0 → +1)',
                    unit: 'viên',
                    min: 0,
                    max: 20,
                    step: 1,
                    detail: 'Số viên Đá Cường Hóa cần cho lần cường hóa đầu tiên (đặt 0 nếu không yêu cầu đá).',
                    example: 'Mặc định 1 viên.',
                  },
                  {
                    key: 'stoneCostStep',
                    label: 'Đá Cường Hóa tăng thêm mỗi cấp',
                    unit: 'viên/Lv',
                    min: 0,
                    max: 10,
                    step: 1,
                    detail: 'Số viên đá cộng thêm ở mỗi cấp tiếp theo (cả thành công & thất bại đều tiêu tốn).',
                    example: 'Mặc định +1 viên/cấp (+1: 1, +2: 2, ..., +5: 5).',
                  },
                  {
                    key: 'damagePctPerLevel',
                    label: '% Sát thương gốc cộng mỗi cấp',
                    unit: 'ratio',
                    min: 0,
                    max: 0.5,
                    step: 0.05,
                    detail: 'Tỉ lệ % cộng theo ATK gốc của vũ khí (nhân thêm với hệ số của Đá Cường Hóa).',
                    example: 'Mặc định 0.15 (+15% ATK gốc/cấp).',
                  },
                  {
                    key: 'flatDamagePerLevel',
                    label: 'Sát thương phẳng cộng mỗi cấp',
                    unit: 'ATK',
                    min: 0,
                    max: 30,
                    step: 1,
                    detail: 'Điểm ATK cộng thẳng mỗi cấp cường hóa (nhân thêm với hệ số của Đá).',
                    example: 'Mặc định +2 ATK/cấp.',
                  },
                  {
                    key: 'critBonusPerLevel',
                    label: 'Tỉ lệ Chí Mạng cộng mỗi cấp',
                    unit: 'ratio',
                    min: 0,
                    max: 0.15,
                    step: 0.01,
                    detail: 'Điểm tỉ lệ chí mạng cộng thêm mỗi cấp cường hóa.',
                    example: 'Mặc định 0.02 (+2% Crit/cấp).',
                  },
                  {
                    key: 'durabilityBonusPerLevel',
                    label: 'Độ bền tối đa cộng mỗi cấp',
                    unit: 'DUR',
                    min: 0,
                    max: 100,
                    step: 5,
                    detail: 'Tăng độ bền tối đa và cộng thêm trực tiếp vào độ bền hiện tại khi cường hóa thành công.',
                    example: 'Mặc định +10 DUR/cấp.',
                  },
                  {
                    key: 'safeLevel',
                    label: 'Mốc cấp an toàn (100% thành công)',
                    unit: '+Lv',
                    min: 0,
                    max: 10,
                    step: 1,
                    detail: 'Các lần cường hóa đạt cấp <= mốc này luôn thành công 100%.',
                    example: 'Mặc định +3 (+1, +2, +3 luôn 100%).',
                  },
                  {
                    key: 'successRateDecayPerLevel',
                    label: 'Tỉ lệ giảm mỗi cấp vượt mốc an toàn',
                    unit: 'ratio',
                    min: 0,
                    max: 0.4,
                    step: 0.05,
                    detail: 'Mỗi cấp vượt safeLevel giảm tỉ lệ thành công chừng này (cộng bù bởi Đá Cường Hóa).',
                    example: 'Mặc định 0.15 (+4: 85%, +5: 70%). Đặt 0 = luôn 100%.',
                  },
                ]
              )}
              {(configGroup === 'ALL' || configGroup === 'COMBAT') && (
                <div className="rounded-xl bg-stone-950/75 border border-orange-500/35 px-4 py-3 flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <FieldHelpLabel
                      label="Rớt 1 cấp khi cường hóa thất bại (trên mốc an toàn)"
                      helpKey="configForgeDowngradeOnFail"
                      showInlineHint
                    />
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(config.forge.downgradeOnFail)}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        forge: { ...prev.forge, downgradeOnFail: e.target.checked },
                      }))
                    }
                    className="w-4 h-4 mt-1 accent-orange-500 cursor-pointer shrink-0"
                  />
                </div>
              )}

              {/* 13. Weapon Sell Pricing by Durability (Dynamic Shop Economy) */}
              {(configGroup === 'ALL' || configGroup === 'COMBAT') && (
                <div className="rounded-xl bg-stone-950/75 border border-emerald-500/35 px-4 py-3 flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-emerald-200">
                      Cho phép bán vũ khí trong kho đồ tại Cửa Hàng (tính giá theo độ bền)
                    </div>
                    <p className="text-[11px] text-stone-400 mt-0.5">
                      Tắt công tắc này nếu muốn tạm khóa tab Bán Vũ Khí tại mọi Cửa Hàng trong game.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.weaponSell.enabled !== false}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        weaponSell: { ...prev.weaponSell, enabled: e.target.checked },
                      }))
                    }
                    className="w-4 h-4 mt-1 accent-emerald-500 cursor-pointer shrink-0"
                  />
                </div>
              )}
              {renderSectionCard(
                'weaponSell',
                'Bán Vũ Khí Tại Cửa Hàng Theo Độ Bền (Weapon Sell Economy)',
                'Cấu hình tỉ lệ thu mua, sàn giá khi vũ khí sắp vỡ, độ cong giảm giá theo độ bền & thưởng cường hóa',
                <Sparkles className="w-4 h-4 text-emerald-300" />,
                'bg-emerald-500/15 border-emerald-500/40',
                [
                  {
                    key: 'baseSellRatio',
                    label: 'Tỉ lệ giá bán cơ bản (so với giá mua khi bền 100%)',
                    unit: '×',
                    min: 0.05,
                    max: 1.0,
                    step: 0.05,
                    detail: 'Áp dụng khi vũ khí không có sellPrice riêng: Giá gốc bán = Giá mua × Tỉ lệ này.',
                    example: 'Mặc định 0.50 (bán lại 50% giá mua).',
                  },
                  {
                    key: 'minDurabilityPriceRatio',
                    label: 'Tỉ lệ giá sàn khi độ bền gần 0%',
                    unit: '×',
                    min: 0.0,
                    max: 0.9,
                    step: 0.05,
                    detail: 'Vũ khí hỏng gần cạn vẫn thu lại tối thiểu bao nhiêu % giá bán gốc.',
                    example: 'Mặc định 0.10 (10% giá bán gốc).',
                  },
                  {
                    key: 'durabilityExponent',
                    label: 'Độ cong giảm giá theo độ bền (Exponent)',
                    unit: '^',
                    min: 0.3,
                    max: 3.0,
                    step: 0.1,
                    detail: '1.0 = giảm tuyến tính; >1.0 = vũ khí mòn càng mạnh giá rớt càng nhanh; <1.0 = giảm nhẹ hơn.',
                    example: 'Mặc định 1.0 (bền 50% ≈ 55% giá bán).',
                  },
                  {
                    key: 'upgradeBonusPerLevelPct',
                    label: 'Thưởng thêm giá bán mỗi cấp cường hóa (+1..+N)',
                    unit: '×/Lv',
                    min: 0.0,
                    max: 1.0,
                    step: 0.05,
                    detail: 'Mỗi cấp cường hóa cộng thêm bao nhiêu % vào giá thu mua.',
                    example: 'Mặc định 0.15 (+15% mỗi cấp cường hóa).',
                  },
                  {
                    key: 'fallbackCommonPrice',
                    label: 'Giá gốc mặc định vũ khí Thường (Common)',
                    unit: '✦',
                    min: 1,
                    max: 10000,
                    step: 5,
                    detail: 'Dùng khi vũ khí Common không có buyPrice/sellPrice trong catalog.',
                    example: 'Mặc định 30.',
                  },
                  {
                    key: 'fallbackRarePrice',
                    label: 'Giá gốc mặc định vũ khí Hiếm (Rare)',
                    unit: '✦',
                    min: 1,
                    max: 20000,
                    step: 10,
                    detail: 'Dùng khi vũ khí Rare không có buyPrice/sellPrice trong catalog.',
                    example: 'Mặc định 80.',
                  },
                  {
                    key: 'fallbackEpicPrice',
                    label: 'Giá gốc mặc định vũ khí Sử Thi (Epic)',
                    unit: '✦',
                    min: 1,
                    max: 50000,
                    step: 20,
                    detail: 'Dùng khi vũ khí Epic không có buyPrice/sellPrice trong catalog.',
                    example: 'Mặc định 200.',
                  },
                  {
                    key: 'fallbackLegendaryPrice',
                    label: 'Giá gốc mặc định vũ khí Huyền Thoại (Legendary)',
                    unit: '✦',
                    min: 1,
                    max: 100000,
                    step: 50,
                    detail: 'Dùng khi vũ khí Legendary không có buyPrice/sellPrice trong catalog.',
                    example: 'Mặc định 500.',
                  },
                ]
              )}
              {(configGroup === 'ALL' || configGroup === 'COMBAT') && (
                <div className="rounded-xl bg-stone-950/75 border border-emerald-500/25 px-4 py-2.5 text-[11px] text-stone-300 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-300">
                    Xem nhanh giá bán mẫu (vũ khí giá mua 100 ✦, +0):
                  </span>
                  <div className="flex items-center gap-3 font-mono text-xs">
                    {[1.0, 0.5, 0.1].map((r) => {
                      const base = Math.max(1, Math.round(100 * config.weaponSell.baseSellRatio));
                      const factor =
                        config.weaponSell.minDurabilityPriceRatio +
                        (1 - config.weaponSell.minDurabilityPriceRatio) *
                          Math.pow(r, config.weaponSell.durabilityExponent);
                      const val = Math.max(1, Math.round(base * factor));
                      return (
                        <span key={r} className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-amber-200">
                          Bền {Math.round(r * 100)}% → <b>{val} ✦</b>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ================= TAB 2B: DYNAMIC WORLD MAP & REGIONS EDITOR ================= */}
        {activeTab === 'WORLD_MAP' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải trình thiết kế Bản Đồ Đa Vùng...
              </div>
            }
          >
            <AdminWorldMapTab onToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 2b-bis: TERRAIN MATERIALS LIBRARY ================= */}
        {activeTab === 'TERRAIN_MATERIALS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-emerald-200 font-semibold">
                Đang tải Kho Vật Liệu Địa Hình...
              </div>
            }
          >
            <AdminTerrainMaterialsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 2c: MAP ASSET LIBRARY ================= */}
        {activeTab === 'MAP_ASSETS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải Kho Asset Bản Đồ...
              </div>
            }
          >
            <AdminMapAssetsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 2d: WEATHER & 3D FOOTPRINTS ================= */}
        {activeTab === 'WEATHER' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-sky-200 font-semibold">
                Đang tải Kho Thời Tiết & Hiệu Ứng 3D...
              </div>
            }
          >
            <AdminWeatherTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB: DYNAMIC KEYBINDS ================= */}
        {activeTab === 'KEYBINDS' && (
          <AdminKeybindsTab
            keybinds={config.keybinds}
            saving={configSaving}
            onChange={(nextKb) => setConfig((prev) => ({ ...prev, keybinds: nextKb }))}
            onSave={async (nextKb) => {
              const nextCfg = { ...config, keybinds: nextKb };
              setConfig(nextCfg);
              setConfigSaving(true);
              const res = await saveAdminGameConfig(nextCfg);
              setConfigSaving(false);
              if (res.ok && res.config) {
                setConfig(res.config);
                setSavedConfig(res.config);
                applyLiveGameConfig(res.config, { broadcast: true });
                pushToast('ok', 'Đã lưu & áp dụng cấu hình Phím Điều Khiển live cho toàn bộ người chơi!');
              } else {
                pushToast('err', res.error || 'Không thể lưu cấu hình phím điều khiển.');
              }
            }}
          />
        )}

        {/* ================= TAB: GAME MODE FEATURE TOGGLES ================= */}
        {activeTab === 'GAME_MODES' && (
          <AdminGameModesTab
            gameModes={config.gameModes}
            saving={configSaving}
            onChange={(nextModes) => setConfig((prev) => ({ ...prev, gameModes: nextModes }))}
            onSave={async (nextModes) => {
              const nextCfg = { ...config, gameModes: nextModes };
              setConfig(nextCfg);
              setConfigSaving(true);
              const res = await saveAdminGameConfig(nextCfg);
              setConfigSaving(false);
              if (res.ok && res.config) {
                setConfig(res.config);
                setSavedConfig(res.config);
                applyLiveGameConfig(res.config);
                pushToast('ok', 'Đã lưu & phát sóng trạng thái chế độ chơi tới toàn bộ người chơi!');
              } else {
                pushToast('err', res.error || 'Không thể lưu cấu hình chế độ chơi.');
              }
            }}
          />
        )}

        {/* ================= TAB: BGM AUDIO MANAGER ================= */}
        {activeTab === 'BGM' && (
          <AdminBgmTab
            audioConfig={config.audio}
            saving={configSaving}
            onChange={(nextAudio) => setConfig((prev) => ({ ...prev, audio: nextAudio }))}
            onSave={async (nextAudio) => {
              const nextCfg = { ...config, audio: nextAudio };
              setConfig(nextCfg);
              setConfigSaving(true);
              const res = await saveAdminGameConfig(nextCfg);
              setConfigSaving(false);
              if (res.ok && res.config) {
                setConfig(res.config);
                setSavedConfig(res.config);
                applyLiveGameConfig(res.config);
                pushToast('ok', 'Đã lưu & đồng bộ cấu hình Nhạc Nền (BGM) live!');
              } else {
                pushToast('err', res.error || 'Không thể lưu cấu hình nhạc nền.');
              }
            }}
          />
        )}

        {activeTab === 'NPCS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải Kho NPC & Giao Dịch...
              </div>
            }
          >
            <AdminNpcsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 2d: CREATURE & BOSS ASSET LIBRARY ================= */}
        {activeTab === 'CREATURE_ASSETS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-rose-200 font-semibold">
                Đang tải Kho Quái &amp; Boss...
              </div>
            }
          >
            <AdminCreatureAssetsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 2e: DYNAMIC BOSS SKILL LIBRARY ================= */}
        {activeTab === 'BOSS_SKILLS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải Kho Kỹ Năng Boss &amp; Demo 3D...
              </div>
            }
          >
            <AdminSkillsTab
              token={getAdminToken() || ''}
              creatures={useCreatureAssetStore.getState().creatures}
            />
          </Suspense>
        )}

        {/* ================= TAB 2f: WEAPONS & ITEMS LIBRARY ================= */}
        {activeTab === 'ITEMS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-emerald-200 font-semibold">
                Đang tải Kho Vũ Khí &amp; Vật Phẩm...
              </div>
            }
          >
            <AdminItemsTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 2g: CURRENCY & MANA STONES STUDIO ================= */}
        {activeTab === 'ECONOMY' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-purple-200 font-semibold">
                Đang tải Quản lý Tiền Tệ &amp; Ma Thạch...
              </div>
            }
          >
            <AdminEconomyTab pushToast={pushToast} />
          </Suspense>
        )}

        {/* ================= TAB 2h: CHARACTERS, 4-SKILL KITS & SKIN WARDROBE ================= */}
        {activeTab === 'CHARACTERS' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-amber-200 font-semibold">
                Đang tải Kho Nhân Vật &amp; Skin...
              </div>
            }
          >
            <AdminCharactersTab pushToast={pushToast} />
          </Suspense>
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

        {/* ================= TAB 3b: BLOB STORAGE & ORPHAN REVIEW ================= */}
        {activeTab === 'STORAGE' && (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-sky-200 font-semibold">
                Đang tải Kho Lưu Trữ...
              </div>
            }
          >
            <AdminBlobStorageTab pushToast={pushToast} />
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
