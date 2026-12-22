import { GameBalanceConfig } from '../data/gameConfig';
import { WorldRegionsConfig } from '../../shared/worldRegions.mjs';
import { TerrainMaterialKind } from '../../shared/terrainMaterials.mjs';
import { MapAssetDefinition, MapAssetModelMeta } from '../../shared/mapAssetTypes.mjs';
import { WeatherPresetDefinition } from '../../shared/weatherTypes.mjs';
import { CreatureAssetDefinition } from '../../shared/creatureAssetTypes.mjs';
import type { CurrencyDefinition, ItemAssetDefinition, ItemModelMeta } from '../../shared/itemAssetTypes.mjs';
import type { EmbeddedBossSkill } from '../../shared/bossSkillFromModel.mjs';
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

export async function fetchAdminWorldRegions(): Promise<{
  ok: boolean;
  config: WorldRegionsConfig;
  version: number;
  defaults: WorldRegionsConfig;
} | null> {
  try {
    const res = await fetch('/api/admin/world-regions', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function saveAdminWorldRegions(
  config: WorldRegionsConfig
): Promise<{
  ok: boolean;
  persisted?: boolean;
  config?: WorldRegionsConfig;
  version?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/world-regions', {
      method: 'PUT',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ config }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Lỗi kết nối khi lưu cấu hình bản đồ.' };
  }
}

export async function resetAdminWorldRegions(): Promise<{
  ok: boolean;
  config?: WorldRegionsConfig;
  version?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/world-regions/reset', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Lỗi kết nối khi đặt lại bản đồ mặc định.' };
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

// =============================================================================
// MAP ASSET LIBRARY & .GLTF TEMPLATE API
// =============================================================================

export interface AdminMapAssetStorageStats {
  totalBlobs: number;
  totalBytes: number;
  orphanBlobs: number;
  dbConnected: boolean;
}

export interface AdminGltfTemplatePresetMeta {
  filename: string;
  label: { vi: string; en: string };
  desc: { vi: string; en: string };
}

export interface AdminMapAssetsListResponse {
  ok: boolean;
  assets: MapAssetDefinition[];
  version: number;
  storage: AdminMapAssetStorageStats;
  templates: Record<string, AdminGltfTemplatePresetMeta>;
}

export async function fetchAdminMapAssets(): Promise<AdminMapAssetsListResponse | null> {
  try {
    const res = await fetch('/api/admin/map-assets', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function uploadAdminMapAssetGlb(file: File): Promise<{
  ok: boolean;
  sha256?: string;
  url?: string;
  byteSize?: number;
  filename?: string;
  modelMeta?: MapAssetModelMeta & { detectedBossSkills?: EmbeddedBossSkill[] };
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/map-assets/upload-glb', {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': 'application/octet-stream',
        'X-Asset-Filename': encodeURIComponent(file.name || 'model.glb'),
      }),
      body: file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải file .glb lên máy chủ.' };
  }
}

export async function saveAdminMapAsset(
  asset: Partial<MapAssetDefinition>
): Promise<{
  ok: boolean;
  asset?: MapAssetDefinition;
  assets?: MapAssetDefinition[];
  version?: number;
  error?: string;
}> {
  try {
    const url = asset.id
      ? `/api/admin/map-assets/${encodeURIComponent(asset.id)}`
      : '/api/admin/map-assets';
    const res = await fetch(url, {
      method: asset.id ? 'PUT' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ asset }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu asset vào máy chủ.' };
  }
}

export async function deleteAdminMapAsset(assetId: string): Promise<{
  ok: boolean;
  assets?: MapAssetDefinition[];
  version?: number;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/map-assets/${encodeURIComponent(assetId)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa asset.' };
  }
}

// =============================================================================
// CREATURE (MONSTER & BOSS) ASSET LIBRARY API
// =============================================================================

export interface AdminCreatureAssetsListResponse {
  ok: boolean;
  creatures: CreatureAssetDefinition[];
  version: number;
  storage: AdminMapAssetStorageStats;
  templates: Record<string, AdminGltfTemplatePresetMeta>;
}

export async function fetchAdminCreatureAssets(): Promise<AdminCreatureAssetsListResponse | null> {
  try {
    const res = await fetch('/api/admin/creature-assets', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function uploadAdminCreatureAssetGlb(file: File): Promise<{
  ok: boolean;
  sha256?: string;
  url?: string;
  byteSize?: number;
  filename?: string;
  modelMeta?: MapAssetModelMeta & { detectedBossSkills?: EmbeddedBossSkill[] };
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/creature-assets/upload-glb', {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': 'application/octet-stream',
        'X-Asset-Filename': encodeURIComponent(file.name || 'creature.glb'),
      }),
      body: file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải file .glb Quái/Boss lên máy chủ.' };
  }
}

export async function saveAdminCreatureAsset(
  creature: Partial<CreatureAssetDefinition>
): Promise<{
  ok: boolean;
  creature?: CreatureAssetDefinition;
  creatures?: CreatureAssetDefinition[];
  version?: number;
  error?: string;
}> {
  try {
    const url = creature.id
      ? `/api/admin/creature-assets/${encodeURIComponent(creature.id)}`
      : '/api/admin/creature-assets';
    const res = await fetch(url, {
      method: creature.id ? 'PUT' : 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ creature }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu Quái/Boss vào máy chủ.' };
  }
}

export async function deleteAdminCreatureAsset(creatureId: string): Promise<{
  ok: boolean;
  creatures?: CreatureAssetDefinition[];
  version?: number;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/creature-assets/${encodeURIComponent(creatureId)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa Quái/Boss.' };
  }
}

export interface AdminBlobUsageRef {
  source: 'MAP_ASSET' | 'CREATURE' | 'TERRAIN';
  id: string;
  name: string;
  kind?: string;
}

export interface AdminAssetBlobItem {
  sha256: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  createdAt: string | null;
  isOrphan: boolean;
  usedBy: AdminBlobUsageRef[];
}

export async function fetchAdminBlobStorage(): Promise<{
  ok: boolean;
  blobs: AdminAssetBlobItem[];
  storage: AdminMapAssetStorageStats;
  skinStats?: AdminAssetsListResponse['stats'] | null;
  skinCatalog?: AdminAssetsListResponse['catalog'];
  skinVersionsByAsset?: AdminAssetsListResponse['versionsByAsset'];
  error?: string;
} | null> {
  try {
    const res = await fetch('/api/admin/blobs', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function deleteAdminBlob(sha256: string): Promise<{
  ok: boolean;
  deletedCount?: number;
  freedBytes?: number;
  storage?: AdminMapAssetStorageStats;
  blobs?: AdminAssetBlobItem[];
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/blobs/${encodeURIComponent(sha256)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xoá blob.' };
  }
}

export async function pruneAdminOrphanBlobs(): Promise<{
  ok: boolean;
  deletedCount?: number;
  freedBytes?: number;
  storage?: AdminMapAssetStorageStats;
  blobs?: AdminAssetBlobItem[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/blobs/prune', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể dọn dẹp blob mồ côi.' };
  }
}

export interface AdminTerrainGlbInspectInfo {
  kind: TerrainMaterialKind;
  materialNames: string[];
  nodeNames: string[];
  imageCount: number;
  animationCount: number;
  extras: {
    luminaTerrainMaterial?: Record<string, unknown>;
    luminaWater?: Record<string, unknown>;
    luminaGroundCover?: Record<string, unknown>;
  };
  warnings: string[];
  sizeBytes: number;
}

export async function uploadAdminTerrainMaterialGlb(
  file: File,
  kind: TerrainMaterialKind
): Promise<{
  ok: boolean;
  sha256?: string;
  url?: string;
  byteSize?: number;
  filename?: string;
  terrain?: AdminTerrainGlbInspectInfo;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/terrain-materials/upload-glb', {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': 'application/octet-stream',
        'X-Asset-Filename': encodeURIComponent(file.name || 'terrain.glb'),
        'X-Terrain-Kind': kind,
      }),
      body: file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải file .glb vật liệu địa hình lên máy chủ.' };
  }
}

export async function downloadAdminGltfTemplate(presetKey: string, filename: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/admin/templates/${encodeURIComponent(presetKey)}.gltf`, {
      headers: adminHeaders(),
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `${presetKey}.gltf`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export async function downloadAdminModelFile(
  modelUrl: string,
  filenameBase: string,
  format: 'glb' | 'gltf' = 'glb'
): Promise<boolean> {
  if (!modelUrl || !modelUrl.trim()) return false;
  try {
    const safeName =
      String(filenameBase || modelUrl.split('/').pop() || 'model')
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/\.(glb|gltf)$/i, '')
        .slice(0, 80) || 'model';
    const qs = new URLSearchParams({
      url: modelUrl.trim(),
      format,
      name: safeName,
    });
    const res = await fetch(`/api/admin/model-download?${qs.toString()}`, {
      headers: adminHeaders(),
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `${safeName}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
    return true;
  } catch {
    return false;
  }
}

export async function fetchAdminItemCatalog(): Promise<{
  ok: boolean;
  currencies?: CurrencyDefinition[];
  items?: ItemAssetDefinition[];
  version?: number;
  templates?: Record<string, AdminGltfTemplatePresetMeta>;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/item-assets', { headers: adminHeaders() });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải Kho Vũ Khí & Vật Phẩm.' };
  }
}

export async function saveAdminItemAsset(item: ItemAssetDefinition): Promise<{
  ok: boolean;
  item?: ItemAssetDefinition;
  items?: ItemAssetDefinition[];
  currencies?: CurrencyDefinition[];
  version?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/item-assets', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ item }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu vật phẩm.' };
  }
}

export async function deleteAdminItemAsset(id: string): Promise<{
  ok: boolean;
  items?: ItemAssetDefinition[];
  currencies?: CurrencyDefinition[];
  version?: number;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/item-assets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể xóa vật phẩm.' };
  }
}

export async function saveAdminCurrency(currency: CurrencyDefinition): Promise<{
  ok: boolean;
  currency?: CurrencyDefinition;
  currencies?: CurrencyDefinition[];
  items?: ItemAssetDefinition[];
  version?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/currencies', {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ currency }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể lưu tiền tệ.' };
  }
}

export async function uploadAdminItemGlb(file: File): Promise<{
  ok: boolean;
  sha256?: string;
  url?: string;
  modelMeta?: ItemModelMeta;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/item-assets/upload-glb', {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': 'application/octet-stream',
        'X-Asset-Filename': encodeURIComponent(file.name || 'item.glb'),
      }),
      body: file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải model .glb lên máy chủ.' };
  }
}

export async function uploadAdminItemIcon(file: File): Promise<{
  ok: boolean;
  sha256?: string;
  url?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/item-assets/upload-icon', {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': file.type || 'image/png',
        'X-Asset-Filename': encodeURIComponent(file.name || 'icon.png'),
      }),
      body: file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải ảnh icon 2D lên máy chủ.' };
  }
}

export async function adminUploadAudioBlob(file: File): Promise<{
  ok: boolean;
  sha256?: string;
  url?: string;
  byteSize?: number;
  mimeType?: string;
  filename?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/audio/upload', {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': file.type || 'audio/mpeg',
        'X-Asset-Filename': encodeURIComponent(file.name || 'bgm.mp3'),
      }),
      body: file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải file audio lên máy chủ.' };
  }
}

// ---------------------------------------------------------------------------
// Admin Data-Driven Weather Presets & 3D Weather GLB Uploads
// ---------------------------------------------------------------------------
export async function fetchAdminWeatherPresets(): Promise<{
  ok: boolean;
  presets?: WeatherPresetDefinition[];
  version?: number;
  error?: string;
} | null> {
  try {
    const res = await fetch('/api/admin/weather-presets', {
      headers: adminHeaders(),
      cache: 'no-store',
    });
    return await res.json();
  } catch {
    return null;
  }
}

export async function saveAdminWeatherPreset(
  preset: Partial<WeatherPresetDefinition>,
  isNew = false
): Promise<{
  ok: boolean;
  preset?: WeatherPresetDefinition;
  presets?: WeatherPresetDefinition[];
  version?: number;
  error?: string;
} | null> {
  try {
    const url =
      isNew || !preset.id
        ? '/api/admin/weather-presets'
        : `/api/admin/weather-presets/${encodeURIComponent(preset.id)}`;
    const res = await fetch(url, {
      method: isNew || !preset.id ? 'POST' : 'PUT',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(preset),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ để lưu thời tiết.' };
  }
}

export async function deleteAdminWeatherPreset(weatherId: string): Promise<{
  ok: boolean;
  presets?: WeatherPresetDefinition[];
  version?: number;
  error?: string;
} | null> {
  try {
    const res = await fetch(`/api/admin/weather-presets/${encodeURIComponent(weatherId)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ.' };
  }
}

export async function resetAdminWeatherPresets(): Promise<{
  ok: boolean;
  presets?: WeatherPresetDefinition[];
  version?: number;
  error?: string;
} | null> {
  try {
    const res = await fetch('/api/admin/weather-presets/reset', {
      method: 'POST',
      headers: adminHeaders(),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ.' };
  }
}

export async function uploadAdminWeatherModel(
  weatherId: string,
  slot: 'particle' | 'footprint',
  file: File
): Promise<{
  ok: boolean;
  preset?: WeatherPresetDefinition;
  presets?: WeatherPresetDefinition[];
  version?: number;
  sha256?: string;
  modelUrl?: string;
  error?: string;
} | null> {
  try {
    const res = await fetch(`/api/admin/weather-presets/${encodeURIComponent(weatherId)}/upload-model`, {
      method: 'POST',
      headers: adminHeaders({
        'Content-Type': 'application/octet-stream',
        'X-Weather-Slot': slot,
        'X-Filename': encodeURIComponent(file.name || `${weatherId}_${slot}.glb`),
      }),
      body: file,
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể tải file .glb thời tiết lên máy chủ.' };
  }
}
