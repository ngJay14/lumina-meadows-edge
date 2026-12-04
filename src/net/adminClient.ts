import { GameBalanceConfig } from '../data/gameConfig';
import { PersistentPlayerProfile } from './dbClient';

const ADMIN_TOKEN_KEY = 'lumina_admin_token_v1';

export interface AdminUserRecord extends PersistentPlayerProfile {
  role: 'USER' | 'ADMIN';
  isLocked: boolean;
  lockedReason: string | null;
  lockedAt: string | null;
  forceLogoutAt: string | null;
  createdAt?: string | null;
  activeSessions: number;
  online: boolean;
}

export interface AdminRoomDetail {
  code: string;
  roomMode: string;
  started: boolean;
  matchEnded: boolean;
  worldHalfSize: number;
  difficultyPreset: string;
  playerCount: number;
  players: {
    id: string;
    profileId: string | null;
    name: string;
    level: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    isHost: boolean;
  }[];
}

export interface AdminOverviewResponse {
  ok: boolean;
  activeRooms: number;
  maxRooms: number;
  onlinePlayers: number;
  onlineProfilesCount: number;
  uptimeSec: number;
  memoryMb: number;
  db: {
    connected: boolean;
    database: string;
    poolTotal: number;
    poolIdle: number;
    poolWaiting: number;
    lastError: string | null;
  };
  rooms: AdminRoomDetail[];
}

export function getAdminToken(): string | null {
  try {
    const t = window.localStorage.getItem(ADMIN_TOKEN_KEY);
    return t && t.length >= 32 ? t : null;
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(ADMIN_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function adminHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getAdminToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

export async function adminLogin(
  username: string,
  password: string
): Promise<{ ok: boolean; user?: PersistentPlayerProfile; error?: string }> {
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      token?: string;
      user?: PersistentPlayerProfile;
      error?: string;
    };
    if (data.ok && data.token) {
      setAdminToken(data.token);
    }
    return data;
  } catch {
    return { ok: false, error: 'Không thể kết nối tới server quản trị.' };
  }
}

export async function adminLogout(): Promise<void> {
  const token = getAdminToken();
  setAdminToken(null);
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore
  }
}

export async function fetchAdminMe(): Promise<PersistentPlayerProfile | null> {
  const token = getAdminToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/admin/me', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) setAdminToken(null);
      return null;
    }
    const data = (await res.json()) as { ok: boolean; user?: PersistentPlayerProfile };
    return data.ok && data.user ? data.user : null;
  } catch {
    return null;
  }
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse | null> {
  try {
    const res = await fetch('/api/admin/overview', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as AdminOverviewResponse;
  } catch {
    return null;
  }
}

export async function fetchAdminUsers(params: {
  q?: string;
  filter?: string;
  limit?: number;
}): Promise<{
  ok: boolean;
  dbConnected: boolean;
  users: AdminUserRecord[];
  total: number;
  lockedCount: number;
  registeredCount: number;
} | null> {
  try {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.filter) qs.set('filter', params.filter);
    if (params.limit) qs.set('limit', String(params.limit));
    const res = await fetch(`/api/admin/users?${qs.toString()}`, {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function adminResetPassword(
  profileId: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string; kickedConnections?: number }> {
  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(profileId)}/reset-password`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ newPassword }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Lỗi kết nối server.' };
  }
}

export async function adminForceLogout(
  profileId: string
): Promise<{ ok: boolean; error?: string; revokedSessions?: number; kickedConnections?: number }> {
  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(profileId)}/force-logout`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Lỗi kết nối server.' };
  }
}

export async function adminSetLock(
  profileId: string,
  locked: boolean,
  reason = ''
): Promise<{ ok: boolean; error?: string; kickedConnections?: number }> {
  try {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(profileId)}/lock`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ locked, reason }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Lỗi kết nối server.' };
  }
}

export async function fetchAdminGameConfig(): Promise<{
  ok: boolean;
  config: GameBalanceConfig;
  defaults: GameBalanceConfig;
} | null> {
  try {
    const res = await fetch('/api/admin/game-config', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function saveAdminGameConfig(
  config: GameBalanceConfig
): Promise<{ ok: boolean; persisted?: boolean; config?: GameBalanceConfig; error?: string }> {
  try {
    const res = await fetch('/api/admin/game-config', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ config }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Lỗi kết nối khi lưu cấu hình.' };
  }
}

export async function resetAdminGameConfig(): Promise<{
  ok: boolean;
  config?: GameBalanceConfig;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/game-config/reset', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Lỗi kết nối khi đặt lại mặc định.' };
  }
}
