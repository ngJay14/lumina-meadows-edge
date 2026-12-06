import { GameBalanceConfig } from '../data/gameConfig';
import { AssetCatalogItem, AssetKey, AssetOverrideEntry } from '../data/assetCatalog';
import { PersistentPlayerProfile } from './dbClient';

const ADMIN_TOKEN_KEY = 'lumina_admin_token_v1';

export interface AdminSkinVersionMeta {
  versionId: number;
  assetKey: AssetKey;
  versionNum: number;
  label: string;
  filename: string;
  sizeBytes: number;
  sha256: string;
  scale: number;
  offsetY: number;
  rotationY: number;
  isActive: boolean;
  uploadedBy: string;
  createdAt: string;
  url: string;
}

export interface AdminAssetsListResponse {
  ok: boolean;
  dbConnected: boolean;
  catalog: AssetCatalogItem[];
  versionsByAsset: Record<string, AdminSkinVersionMeta[]>;
  activeOverrides: Record<string, AssetOverrideEntry>;
  stats: {
    totalBytes: number;
    activeBytes: number;
    inactiveBytes: number;
    totalVersions: number;
    activeCount: number;
  };
}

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
  activeRelease?: {
    id: number;
    versionNumber: number;
    manifestHash: string;
    publishedBy: string;
    publishedAt: string;
  } | null;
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
  offset?: number;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}): Promise<{
  ok: boolean;
  dbConnected: boolean;
  users: AdminUserRecord[];
  total: number;
  filteredTotal?: number;
  lockedCount: number;
  registeredCount: number;
  guestCount?: number;
  onlineCount?: number;
} | null> {
  try {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.filter) qs.set('filter', params.filter);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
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

export async function adminCleanupGuests(
  olderThanDays = 7
): Promise<{ ok: boolean; deletedCount?: number; olderThanDays?: number; error?: string }> {
  try {
    const res = await fetch('/api/admin/users/cleanup-guests', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ olderThanDays }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Lỗi kết nối server khi dọn tài khoản Guest.' };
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

export async function fetchAdminAssets(): Promise<AdminAssetsListResponse | null> {
  try {
    const res = await fetch('/api/admin/assets', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function uploadAdminAssetSkin(params: {
  assetKey: AssetKey;
  file: File;
  label: string;
  scale: number;
  offsetY: number;
  rotationY: number;
  activate: boolean;
}): Promise<{
  ok: boolean;
  persisted?: boolean;
  version?: AdminSkinVersionMeta;
  activeOverrides?: Record<string, AssetOverrideEntry>;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/assets/${encodeURIComponent(params.assetKey)}/upload`, {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': 'application/octet-stream',
        'X-Skin-Filename': encodeURIComponent(params.file.name || `${params.assetKey}.glb`),
        'X-Skin-Label': encodeURIComponent(params.label || ''),
        'X-Skin-Scale': String(params.scale),
        'X-Skin-Offset-Y': String(params.offsetY),
        'X-Skin-Rotation-Y': String(params.rotationY),
        'X-Skin-Activate': params.activate ? 'true' : 'false',
      }),
      body: params.file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải lên file .glb lúc này.' };
  }
}

export async function activateAdminSkinVersion(versionId: number): Promise<{
  ok: boolean;
  version?: AdminSkinVersionMeta;
  activeOverrides?: Record<string, AssetOverrideEntry>;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/assets/version/${versionId}/activate`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể kích hoạt phiên bản skin.' };
  }
}

export async function updateAdminSkinTransform(
  versionId: number,
  payload: { label?: string; scale: number; offsetY: number; rotationY: number }
): Promise<{
  ok: boolean;
  version?: AdminSkinVersionMeta;
  activeOverrides?: Record<string, AssetOverrideEntry>;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/assets/version/${versionId}/transform`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu thông số hiển thị.' };
  }
}

export async function resetAdminAssetSkin(assetKey: AssetKey): Promise<{
  ok: boolean;
  activeOverrides?: Record<string, AssetOverrideEntry>;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/assets/${encodeURIComponent(assetKey)}/reset`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể khôi phục skin mặc định.' };
  }
}

export async function deleteAdminSkinVersion(versionId: number): Promise<{
  ok: boolean;
  freedBytes?: number;
  wasActive?: boolean;
  activeOverrides?: Record<string, AssetOverrideEntry>;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/assets/version/${versionId}/delete`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa phiên bản skin.' };
  }
}

export async function pruneAdminInactiveSkins(assetKey?: AssetKey): Promise<{
  ok: boolean;
  deletedCount?: number;
  freedBytes?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/assets/prune-inactive', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ assetKey: assetKey ?? null }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể dọn dẹp phiên bản cũ.' };
  }
}

// ==================== Phase 2: Universal 3D Skins Library & VFX Studio ====================

export const SKIN_CATEGORIES = [
  'character',
  'npc',
  'mob',
  'boss',
  'weapon',
  'item',
  'asset',
  'special_asset',
  'vfx',
  'currency',
  'chest',
  'portal',
  'store',
] as const;

export type SkinCategory = (typeof SKIN_CATEGORIES)[number];

export interface LocalizedText {
  vi: string;
  en: string;
}

export interface DetectedAnimationMeta {
  name: string;
  durationSec: number;
  channels: number;
  samplers: number;
}

export interface SkinAnimationBinding {
  clipName: string;
  speed: number;
  loop: boolean;
  hitTriggerMs: number | null;
  vfxId: string | null;
}

export interface BudgetWarningItem {
  code: string;
  severity: 'WARN' | 'HIGH';
  vi: string;
  en: string;
}

export interface MobileBudgetEval {
  level: 'OK' | 'WARN' | 'HIGH';
  budget: {
    warnTriangles: number;
    maxTriangles: number;
    warnBytes: number;
    maxBytes: number;
  };
  warnings: BudgetWarningItem[];
}

export interface ModelSkinRecord {
  id: string;
  category: SkinCategory;
  ownerEntityId: string | null;
  nameI18n: LocalizedText;
  blobId: number | null;
  sha256: string | null;
  byteSize: number;
  mimeType: string;
  url: string | null;
  scale: number;
  offsetY: number;
  rotationY: number;
  triangles: number;
  meshes: number;
  detectedNodes: string[];
  detectedAnimations: DetectedAnimationMeta[];
  animationBindings: Record<string, SkinAnimationBinding>;
  unlockType: 'FREE' | 'STORE' | 'EVENT';
  isDefault: boolean;
  budget: MobileBudgetEval;
  updatedAt: string;
  createdAt: string;
}

export type VfxType = 'GLB_ANIMATED' | 'BILLBOARD' | 'PROCEDURAL_SHADER';
export type VfxAttachSocket = 'GROUND' | 'CENTER' | 'VFX_ORIGIN' | 'RIGHT_HAND' | 'TARGET';

export interface VfxDefinitionRecord {
  id: string;
  nameI18n: LocalizedText;
  descriptionI18n: LocalizedText;
  vfxType: VfxType;
  skinId: string | null;
  skinUrl: string | null;
  shaderConfig: Record<string, unknown>;
  durationMs: number;
  attachSocket: VfxAttachSocket;
  scale: number;
  updatedAt: string;
  createdAt: string;
}

export interface BlobStorageStats {
  totalBlobs: number;
  totalBytes: number;
  glbCount: number;
  iconCount: number;
  lru: {
    entries: number;
    bytes: number;
    maxBytes: number;
  };
}

export async function fetchAdminModelSkins(category?: string): Promise<{
  ok: boolean;
  categories: SkinCategory[];
  skins: ModelSkinRecord[];
  blobStats: BlobStorageStats;
} | null> {
  try {
    const qs = category ? `?category=${encodeURIComponent(category)}` : '';
    const res = await fetch(`/api/admin/skins${qs}`, {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function uploadAdminModelSkin(params: {
  file: File;
  category: SkinCategory;
  nameVi: string;
  nameEn: string;
  ownerEntityId?: string;
  scale: number;
  offsetY: number;
  rotationY: number;
  unlockType: 'FREE' | 'STORE' | 'EVENT';
  isDefault: boolean;
}): Promise<{
  ok: boolean;
  skin?: ModelSkinRecord;
  deduplicated?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/skins/upload', {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': 'model/gltf-binary',
        'X-Skin-Category': params.category,
        'X-Skin-Filename': encodeURIComponent(params.file.name || `${params.category}.glb`),
        'X-Skin-Name-Vi': encodeURIComponent(params.nameVi || params.file.name),
        'X-Skin-Name-En': encodeURIComponent(params.nameEn || params.nameVi || params.file.name),
        'X-Skin-Owner': encodeURIComponent(params.ownerEntityId || ''),
        'X-Skin-Scale': String(params.scale),
        'X-Skin-Offset-Y': String(params.offsetY),
        'X-Skin-Rotation-Y': String(params.rotationY),
        'X-Skin-Unlock-Type': params.unlockType,
        'X-Skin-Default': params.isDefault ? 'true' : 'false',
      }),
      body: params.file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải lên file .glb lúc này.' };
  }
}

export async function updateAdminModelSkin(
  id: string,
  patch: Partial<{
    category: SkinCategory;
    ownerEntityId: string | null;
    nameI18n: LocalizedText;
    scale: number;
    offsetY: number;
    rotationY: number;
    animationBindings: Record<string, SkinAnimationBinding>;
    unlockType: 'FREE' | 'STORE' | 'EVENT';
    isDefault: boolean;
  }>
): Promise<{ ok: boolean; skin?: ModelSkinRecord; error?: string }> {
  try {
    const res = await fetch(`/api/admin/skins/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(patch),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể cập nhật model skin.' };
  }
}

export async function deleteAdminModelSkin(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/skins/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa model skin.' };
  }
}

export async function fetchAdminVfxList(): Promise<{
  ok: boolean;
  vfx: VfxDefinitionRecord[];
} | null> {
  try {
    const res = await fetch('/api/admin/vfx', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function saveAdminVfx(payload: {
  id?: string;
  nameI18n: LocalizedText;
  descriptionI18n: LocalizedText;
  vfxType: VfxType;
  skinId: string | null;
  shaderConfig: Record<string, unknown>;
  durationMs: number;
  attachSocket: VfxAttachSocket;
  scale: number;
}): Promise<{ ok: boolean; vfx?: VfxDefinitionRecord; error?: string }> {
  try {
    const url = payload.id ? `/api/admin/vfx/${encodeURIComponent(payload.id)}` : '/api/admin/vfx';
    const res = await fetch(url, {
      method: payload.id ? 'PUT' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu VFX definition.' };
  }
}

export async function deleteAdminVfx(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/vfx/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa VFX definition.' };
  }
}

export async function pruneAdminOrphanBlobs(options?: {
  dryRun?: boolean;
  minAgeSeconds?: number;
}): Promise<{
  ok: boolean;
  dryRun?: boolean;
  deletedCount?: number;
  freedBytes?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/blobs/prune-orphans', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        dryRun: Boolean(options?.dryRun),
        minAgeSeconds: options?.minAgeSeconds ?? 0,
      }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể chạy Orphan Blob GC.' };
  }
}

// ============================================================================
// PHASE 3: CHARACTERS, CURRENCIES, ITEMS & REPAIR RULES ADMIN CRUD
// ============================================================================

import type {
  AssetDefinition,
  BossDefinition,
  CharacterDefinition,
  ChestDefinition,
  CurrencyDefinition,
  EventDefinition,
  ItemDefinition,
  ItemRepairRule,
  LootTableDefinition,
  MobDefinition,
  NpcDefinition,
  PortalDefinition,
  SkillDefinition,
  StoreDefinition,
  WorldMapDefinition,
  WorldZoneDefinition,
  ZoneAssetSpawnDefinition,
  ZoneBossPlacementDefinition,
  ZoneMobSpawnDefinition,
  ZoneNpcPlacementDefinition,
} from '../data/worldManifest';

export async function fetchAdminCharacters(): Promise<CharacterDefinition[]> {
  try {
    const res = await fetch('/api/admin/characters', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.characters) ? data.characters : [];
  } catch {
    return [];
  }
}

export async function saveAdminCharacter(
  payload: Partial<CharacterDefinition> & { expectedUpdatedAt?: string | null }
): Promise<{ ok: boolean; character?: CharacterDefinition; error?: string; code?: string }> {
  try {
    const res = await fetch('/api/admin/characters', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu nhân vật.' };
  }
}

export async function deleteAdminCharacter(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/characters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa nhân vật.' };
  }
}

export async function fetchAdminCurrencies(): Promise<CurrencyDefinition[]> {
  try {
    const res = await fetch('/api/admin/currencies', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.currencies) ? data.currencies : [];
  } catch {
    return [];
  }
}

export async function saveAdminCurrency(
  payload: Partial<CurrencyDefinition> & { expectedUpdatedAt?: string | null }
): Promise<{ ok: boolean; currency?: CurrencyDefinition; error?: string; code?: string }> {
  try {
    const res = await fetch('/api/admin/currencies', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu tiền tệ.' };
  }
}

export async function deleteAdminCurrency(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/currencies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa tiền tệ.' };
  }
}

export async function fetchAdminItems(): Promise<ItemDefinition[]> {
  try {
    const res = await fetch('/api/admin/items', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

export async function saveAdminItem(
  payload: Partial<ItemDefinition> & { expectedUpdatedAt?: string | null }
): Promise<{ ok: boolean; item?: ItemDefinition; error?: string; code?: string }> {
  try {
    const res = await fetch('/api/admin/items', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu vật phẩm.' };
  }
}

export async function deleteAdminItem(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa vật phẩm.' };
  }
}

export async function fetchAdminRepairRules(): Promise<ItemRepairRule[]> {
  try {
    const res = await fetch('/api/admin/repair-rules', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.repairRules) ? data.repairRules : [];
  } catch {
    return [];
  }
}

export async function saveAdminRepairRule(
  payload: Partial<ItemRepairRule> & { expectedUpdatedAt?: string | null }
): Promise<{ ok: boolean; rule?: ItemRepairRule; error?: string; code?: string }> {
  try {
    const res = await fetch('/api/admin/repair-rules', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu quy tắc sửa chữa.' };
  }
}

export async function deleteAdminRepairRule(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/repair-rules/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa quy tắc sửa chữa.' };
  }
}

// ============================================================================
// PHASE 4A: MAPS, ZONES, ASSET DEFINITIONS & ZONE ASSET SPAWNS ADMIN CRUD
// ============================================================================

export interface AdminMutationResult<T> {
  ok: boolean;
  status?: number;
  code?: string;
  error?: string;
  currentUpdatedAt?: string | null;
  data?: T;
}

export async function fetchAdminMaps(): Promise<WorldMapDefinition[]> {
  try {
    const res = await fetch('/api/admin/maps', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.maps) ? data.maps : [];
  } catch {
    return [];
  }
}

export async function saveAdminMap(
  payload: Partial<WorldMapDefinition> & { expectedUpdatedAt?: string | null },
  isUpdate = false
): Promise<AdminMutationResult<WorldMapDefinition>> {
  try {
    const url =
      isUpdate && payload.id
        ? `/api/admin/maps/${encodeURIComponent(payload.id)}`
        : '/api/admin/maps';
    const res = await fetch(url, {
      method: isUpdate ? 'PATCH' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.map };
  } catch {
    return { ok: false, error: 'Không thể lưu bản đồ.' };
  }
}

export async function deleteAdminMap(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/maps/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa bản đồ.' };
  }
}

export async function fetchAdminZones(mapId?: string): Promise<WorldZoneDefinition[]> {
  try {
    const qs = mapId ? `?mapId=${encodeURIComponent(mapId)}` : '';
    const res = await fetch(`/api/admin/zones${qs}`, { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.zones) ? data.zones : [];
  } catch {
    return [];
  }
}

export async function saveAdminZone(
  payload: Partial<WorldZoneDefinition> & { expectedUpdatedAt?: string | null },
  isUpdate = false
): Promise<AdminMutationResult<WorldZoneDefinition>> {
  try {
    const url =
      isUpdate && payload.id
        ? `/api/admin/zones/${encodeURIComponent(payload.id)}`
        : '/api/admin/zones';
    const res = await fetch(url, {
      method: isUpdate ? 'PATCH' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.zone };
  } catch {
    return { ok: false, error: 'Không thể lưu khu vực (Zone).' };
  }
}

export async function deleteAdminZone(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/zones/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa khu vực (Zone).' };
  }
}

export async function fetchAdminAssetDefinitions(): Promise<AssetDefinition[]> {
  try {
    const res = await fetch('/api/admin/asset-definitions', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.assets) ? data.assets : [];
  } catch {
    return [];
  }
}

export async function saveAdminAssetDefinition(
  payload: Partial<AssetDefinition> & { expectedUpdatedAt?: string | null },
  isUpdate = false
): Promise<AdminMutationResult<AssetDefinition>> {
  try {
    const url =
      isUpdate && payload.id
        ? `/api/admin/asset-definitions/${encodeURIComponent(payload.id)}`
        : '/api/admin/asset-definitions';
    const res = await fetch(url, {
      method: isUpdate ? 'PATCH' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.asset };
  } catch {
    return { ok: false, error: 'Không thể lưu Asset.' };
  }
}

export async function deleteAdminAssetDefinition(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/asset-definitions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Asset.' };
  }
}

export async function fetchAdminZoneSpawns(zoneId?: string): Promise<ZoneAssetSpawnDefinition[]> {
  try {
    const qs = zoneId ? `?zoneId=${encodeURIComponent(zoneId)}` : '';
    const res = await fetch(`/api/admin/zone-spawns${qs}`, {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    const data = await res.json();
    return data.ok && Array.isArray(data.spawns) ? data.spawns : [];
  } catch {
    return [];
  }
}

export async function saveAdminZoneSpawn(
  payload: Partial<ZoneAssetSpawnDefinition> & { expectedUpdatedAt?: string | null },
  isUpdate = false
): Promise<AdminMutationResult<ZoneAssetSpawnDefinition>> {
  try {
    const url =
      isUpdate && payload.id
        ? `/api/admin/zone-spawns/${encodeURIComponent(payload.id)}`
        : '/api/admin/zone-spawns';
    const res = await fetch(url, {
      method: isUpdate ? 'PATCH' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.spawn };
  } catch {
    return { ok: false, error: 'Không thể lưu Zone Asset Spawn.' };
  }
}

export async function deleteAdminZoneSpawn(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/zone-spawns/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Zone Asset Spawn.' };
  }
}

export async function fetchAdminSkills(): Promise<SkillDefinition[]> {
  try {
    const res = await fetch('/api/admin/skills', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    const data = await res.json();
    return data.ok && Array.isArray(data.skills) ? data.skills : [];
  } catch {
    return [];
  }
}

export async function saveAdminSkill(
  payload: Partial<SkillDefinition> & { expectedUpdatedAt?: string | null },
  isUpdate = false
): Promise<AdminMutationResult<SkillDefinition>> {
  try {
    const url =
      isUpdate && payload.id
        ? `/api/admin/skills/${encodeURIComponent(payload.id)}`
        : '/api/admin/skills';
    const res = await fetch(url, {
      method: isUpdate ? 'PUT' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.skill };
  } catch {
    return { ok: false, error: 'Không thể lưu Kỹ năng.' };
  }
}

export async function deleteAdminSkill(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/skills/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Kỹ năng.' };
  }
}

export async function fetchAdminLootTables(): Promise<LootTableDefinition[]> {
  try {
    const res = await fetch('/api/admin/loot-tables', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    const data = await res.json();
    return data.ok && Array.isArray(data.lootTables) ? data.lootTables : [];
  } catch {
    return [];
  }
}

// ============================================================================
// PHASE 6: NPCS, ZONE NPC PLACEMENTS, STORES & DYNAMIC EVENTS ADMIN CRUD
// ============================================================================

export type AdminNpcRecord = NpcDefinition & {
  dialogueTree?: Record<string, unknown>;
};

export async function fetchAdminNpcs(): Promise<AdminNpcRecord[]> {
  try {
    const res = await fetch('/api/admin/npcs', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.npcs) ? data.npcs : [];
  } catch {
    return [];
  }
}

export async function saveAdminNpc(
  payload: Partial<AdminNpcRecord> & { expectedUpdatedAt?: string | null }
): Promise<AdminMutationResult<AdminNpcRecord>> {
  try {
    const res = await fetch('/api/admin/npcs', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.npc };
  } catch {
    return { ok: false, error: 'Không thể lưu NPC.' };
  }
}

export async function deleteAdminNpc(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/npcs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa NPC.' };
  }
}

export async function fetchAdminZoneNpcPlacements(): Promise<ZoneNpcPlacementDefinition[]> {
  try {
    const res = await fetch('/api/admin/zone-npc-placements', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.placements) ? data.placements : [];
  } catch {
    return [];
  }
}

export async function saveAdminZoneNpcPlacement(
  payload: Partial<ZoneNpcPlacementDefinition> & { expectedUpdatedAt?: string | null }
): Promise<AdminMutationResult<ZoneNpcPlacementDefinition>> {
  try {
    const res = await fetch('/api/admin/zone-npc-placements', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.placement };
  } catch {
    return { ok: false, error: 'Không thể lưu vị trí NPC.' };
  }
}

export async function deleteAdminZoneNpcPlacement(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/zone-npc-placements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa vị trí NPC.' };
  }
}

export async function fetchAdminStores(): Promise<StoreDefinition[]> {
  try {
    const res = await fetch('/api/admin/stores', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.stores) ? data.stores : [];
  } catch {
    return [];
  }
}

export async function saveAdminStore(
  payload: Partial<StoreDefinition> & { expectedUpdatedAt?: string | null }
): Promise<AdminMutationResult<StoreDefinition>> {
  try {
    const res = await fetch('/api/admin/stores', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.store };
  } catch {
    return { ok: false, error: 'Không thể lưu Cửa Hàng.' };
  }
}

export async function deleteAdminStore(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/stores/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Cửa Hàng.' };
  }
}

export async function fetchAdminEvents(): Promise<EventDefinition[]> {
  try {
    const res = await fetch('/api/admin/events', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.events) ? data.events : [];
  } catch {
    return [];
  }
}

export async function saveAdminEvent(
  payload: Partial<EventDefinition> & { expectedUpdatedAt?: string | null }
): Promise<AdminMutationResult<EventDefinition>> {
  try {
    const res = await fetch('/api/admin/events', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.event };
  } catch {
    return { ok: false, error: 'Không thể lưu Sự Kiện.' };
  }
}

export async function deleteAdminEvent(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Sự Kiện.' };
  }
}

// ============================================================================
// PHASE 7A: WORLD WIZARD HELPERS (MOBS, BOSSES, CHESTS, PORTALS & VALIDATION)
// ============================================================================

export interface WorldValidationIssue {
  code: string;
  path: string;
  message: string;
  entityType?: 'map' | 'zone' | 'zoneAssetSpawn' | 'zoneMobSpawn' | 'zoneBossPlacement' | 'portal' | 'zoneNpcPlacement' | 'store';
  entityId?: string;
  zoneId?: string;
  mapId?: string;
}

export interface WorldValidationResult {
  valid: boolean;
  errors: WorldValidationIssue[];
  warnings: WorldValidationIssue[];
}

export async function fetchAdminMobs(): Promise<MobDefinition[]> {
  try {
    const res = await fetch('/api/admin/mobs', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.mobs) ? data.mobs : [];
  } catch {
    return [];
  }
}

export async function fetchAdminZoneMobSpawns(): Promise<ZoneMobSpawnDefinition[]> {
  try {
    const res = await fetch('/api/admin/zone-mob-spawns', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.zoneMobSpawns) ? data.zoneMobSpawns : [];
  } catch {
    return [];
  }
}

export async function saveAdminZoneMobSpawn(
  payload: Partial<ZoneMobSpawnDefinition> & { expectedUpdatedAt?: string | null },
  isUpdate = false
): Promise<AdminMutationResult<ZoneMobSpawnDefinition>> {
  try {
    const url =
      isUpdate && payload.id
        ? `/api/admin/zone-mob-spawns/${encodeURIComponent(payload.id)}`
        : '/api/admin/zone-mob-spawns';
    const res = await fetch(url, {
      method: isUpdate ? 'PUT' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.zoneMobSpawn ?? json.item ?? json.data };
  } catch {
    return { ok: false, error: 'Không thể lưu Zone Mob Spawn.' };
  }
}

export async function deleteAdminZoneMobSpawn(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/zone-mob-spawns/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Zone Mob Spawn.' };
  }
}

export async function fetchAdminBosses(): Promise<BossDefinition[]> {
  try {
    const res = await fetch('/api/admin/bosses', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.bosses) ? data.bosses : [];
  } catch {
    return [];
  }
}

export async function fetchAdminZoneBossPlacements(): Promise<ZoneBossPlacementDefinition[]> {
  try {
    const res = await fetch('/api/admin/zone-boss-placements', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.zoneBossPlacements) ? data.zoneBossPlacements : [];
  } catch {
    return [];
  }
}

export async function saveAdminZoneBossPlacement(
  payload: Partial<ZoneBossPlacementDefinition> & { expectedUpdatedAt?: string | null },
  isUpdate = false
): Promise<AdminMutationResult<ZoneBossPlacementDefinition>> {
  try {
    const url =
      isUpdate && payload.id
        ? `/api/admin/zone-boss-placements/${encodeURIComponent(payload.id)}`
        : '/api/admin/zone-boss-placements';
    const res = await fetch(url, {
      method: isUpdate ? 'PUT' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.zoneBossPlacement ?? json.item ?? json.data };
  } catch {
    return { ok: false, error: 'Không thể lưu Đấu Trường Boss.' };
  }
}

export async function deleteAdminZoneBossPlacement(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/zone-boss-placements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Đấu Trường Boss.' };
  }
}

export async function fetchAdminChests(): Promise<ChestDefinition[]> {
  try {
    const res = await fetch('/api/admin/chests', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.chests) ? data.chests : [];
  } catch {
    return [];
  }
}

export async function fetchAdminPortals(): Promise<PortalDefinition[]> {
  try {
    const res = await fetch('/api/admin/portals', { headers: adminHeaders(), cache: 'no-store' });
    const data = await res.json();
    return data.ok && Array.isArray(data.portals) ? data.portals : [];
  } catch {
    return [];
  }
}

export async function saveAdminPortal(
  payload: Partial<PortalDefinition> & { expectedUpdatedAt?: string | null },
  isUpdate = false
): Promise<AdminMutationResult<PortalDefinition>> {
  try {
    const url =
      isUpdate && payload.id
        ? `/api/admin/portals/${encodeURIComponent(payload.id)}`
        : '/api/admin/portals';
    const res = await fetch(url, {
      method: isUpdate ? 'PUT' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    return { ...json, status: res.status, data: json.portal ?? json.item ?? json.data };
  } catch {
    return { ok: false, error: 'Không thể lưu Cổng dịch chuyển.' };
  }
}

export async function deleteAdminPortal(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/admin/portals/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Cổng dịch chuyển.' };
  }
}

export async function validateAdminWorldDraft(
  draftOverrides?: Record<string, unknown>
): Promise<{ ok: boolean; validation?: WorldValidationResult; manifestHash?: string; error?: string }> {
  try {
    const res = await fetch('/api/admin/releases/validate', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ draftOverrides: draftOverrides || {} }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể kiểm tra hợp lệ bản nháp thế giới.' };
  }
}

// ============================================================================
// Phase 7B: Release Engine, Export/Import JSON & Audit Logs APIs
// ============================================================================

export interface AdminReleaseRecord {
  id: number;
  versionNumber: number;
  status: 'PUBLISHED' | 'ARCHIVED' | 'ROLLED_BACK' | string;
  isActive: boolean;
  notes: string;
  manifestHash: string;
  publishedBy: string;
  publishedAt: string;
}

export interface AdminReleasesResponse {
  ok: boolean;
  activeRelease: {
    id: number;
    versionNumber: number;
    manifestHash: string;
    etag?: string;
    publishedBy: string;
    publishedAt: string;
  };
  hasUnpublishedChanges: boolean;
  draftManifestHash: string;
  releases: AdminReleaseRecord[];
}

export async function fetchAdminReleases(limit = 30, offset = 0): Promise<AdminReleasesResponse | null> {
  try {
    const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    const res = await fetch(`/api/admin/releases?${qs.toString()}`, {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as AdminReleasesResponse;
  } catch {
    return null;
  }
}

export async function publishAdminRelease(notes: string): Promise<{
  ok: boolean;
  code?: string;
  error?: string;
  release?: AdminReleaseRecord;
  validation?: WorldValidationResult;
}> {
  try {
    const res = await fetch('/api/admin/releases/publish', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ notes }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xuất bản thế giới (lỗi kết nối).' };
  }
}

export async function rollbackAdminRelease(
  releaseId: number,
  notes = ''
): Promise<{ ok: boolean; error?: string; release?: AdminReleaseRecord }> {
  try {
    const res = await fetch(`/api/admin/releases/${releaseId}/rollback`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ notes }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể Rollback bản phát hành.' };
  }
}

export async function exportAdminDraftJson(mapId?: string | null): Promise<{
  ok: boolean;
  exportData?: Record<string, unknown>;
  error?: string;
}> {
  try {
    const qs = mapId ? `?mapId=${encodeURIComponent(mapId)}` : '';
    const res = await fetch(`/api/admin/draft/export${qs}`, {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xuất JSON bản nháp.' };
  }
}

export async function importAdminDraftJson(payload: unknown): Promise<{
  ok: boolean;
  code?: string;
  scope?: string;
  counts?: Record<string, number>;
  summary?: string;
  validation?: WorldValidationResult;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/draft/import', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể nhập JSON bản nháp.' };
  }
}

export interface AdminAuditLogRecord {
  id: number;
  adminId: string;
  action: 'UPDATE_DRAFT' | 'PUBLISH' | 'ROLLBACK' | 'PRUNE_BLOBS' | 'IMPORT_JSON' | string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export async function fetchAdminAuditLogs(params?: {
  limit?: number;
  offset?: number;
  action?: string;
}): Promise<{ ok: boolean; logs: AdminAuditLogRecord[] }> {
  try {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.offset) qs.set('offset', String(params.offset));
    if (params?.action) qs.set('action', params.action);
    const res = await fetch(`/api/admin/audit-logs?${qs.toString()}`, {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    const data = await res.json();
    return { ok: Boolean(data.ok), logs: Array.isArray(data.logs) ? data.logs : [] };
  } catch {
    return { ok: false, logs: [] };
  }
}
