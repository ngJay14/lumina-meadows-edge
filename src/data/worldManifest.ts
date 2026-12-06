import { localizeText, type LocalizedText } from '../../shared/index.mjs';
import { applyLiveGameConfig, type GameBalanceConfig } from './gameConfig';

const ADMIN_TOKEN_KEY = 'lumina_admin_token_v1';

export interface WorldManifestGlobalBalance {
  balanceConfig: GameBalanceConfig;
  defaultInventorySlots: number;
  maxInventorySlotsCap: number;
  worldDropDespawnSec: number;
  unarmedBaseDamage: number;
  updatedAt?: string;
}

export interface CompiledWorldManifest {
  schemaVersion: number;
  releaseId: number | null;
  versionNumber: number;
  preview: boolean;
  compiledAt: string;
  globalBalance: WorldManifestGlobalBalance;
  assetOverrides: Record<string, unknown>;
  maps: unknown[];
  zones: unknown[];
  skins: unknown[];
  vfx: unknown[];
  characters: unknown[];
  items: unknown[];
  skills: unknown[];
  lootTables: unknown[];
  currencies: unknown[];
  mobs: unknown[];
  bosses: unknown[];
  npcs: unknown[];
  portals: unknown[];
  propSpawns: unknown[];
}

export interface DraftValidationIssue {
  code: string;
  path: string;
  message: string;
}

export interface WorldManifestState {
  loaded: boolean;
  previewMode: boolean;
  previewAuthorized: boolean;
  previewError: LocalizedText | null;
  releaseId: number | null;
  versionNumber: number;
  manifestHash: string | null;
  validationErrors: DraftValidationIssue[];
  manifest: CompiledWorldManifest | null;
}

const DRAFT_AUTH_ERROR: LocalizedText = {
  vi: 'Chế độ thử nghiệm Draft yêu cầu đăng nhập Admin tại /admin trước.',
  en: 'Draft Playtest mode requires an active Admin session at /admin.',
};

const DRAFT_NETWORK_ERROR: LocalizedText = {
  vi: 'Không thể tải bản nháp thế giới từ máy chủ.',
  en: 'Unable to load the Working Draft manifest from the server.',
};

let currentState: WorldManifestState = {
  loaded: false,
  previewMode: isDraftPreviewMode(),
  previewAuthorized: false,
  previewError: null,
  releaseId: null,
  versionNumber: 0,
  manifestHash: null,
  validationErrors: [],
  manifest: null,
};

const listeners = new Set<(state: WorldManifestState) => void>();

function emitState(next: WorldManifestState): void {
  currentState = next;
  for (const fn of listeners) {
    fn(currentState);
  }
}

export function isDraftPreviewMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('preview')?.toLowerCase() === 'draft';
  } catch {
    return false;
  }
}

export function getWorldManifestState(): WorldManifestState {
  return currentState;
}

export function subscribeWorldManifest(
  listener: (state: WorldManifestState) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDraftPreviewBannerLabel(lang: 'vi' | 'en' = 'vi'): string {
  if (currentState.previewError) {
    return localizeText(currentState.previewError, lang);
  }
  const errCount = currentState.validationErrors.length;
  const label: LocalizedText =
    errCount > 0
      ? {
          vi: `SANDBOX THỬ NGHIỆM DRAFT (Không lưu tiến trình) — ${errCount} lỗi kiểm định`,
          en: `DRAFT PLAYTEST SANDBOX (Saves Disabled) — ${errCount} validation error(s)`,
        }
      : {
          vi: 'SANDBOX THỬ NGHIỆM DRAFT (Solo cô lập — Không ghi Save)',
          en: 'DRAFT PLAYTEST SANDBOX (Isolated Solo — Save Writes Disabled)',
        };
  return localizeText(label, lang);
}

function readStoredAdminToken(): string | null {
  try {
    const t = window.localStorage.getItem(ADMIN_TOKEN_KEY);
    return t && t.length >= 32 ? t : null;
  } catch {
    return null;
  }
}

export async function fetchAndApplyWorldManifest(): Promise<WorldManifestState> {
  const preview = isDraftPreviewMode();

  if (preview) {
    const adminToken = readStoredAdminToken();
    if (!adminToken) {
      emitState({
        ...currentState,
        loaded: true,
        previewMode: true,
        previewAuthorized: false,
        previewError: DRAFT_AUTH_ERROR,
      });
      return currentState;
    }

    try {
      const res = await fetch('/api/world/manifest/draft', {
        headers: { Authorization: `Bearer ${adminToken}` },
        cache: 'no-store',
      });
      if (!res.ok) {
        emitState({
          ...currentState,
          loaded: true,
          previewMode: true,
          previewAuthorized: false,
          previewError: res.status === 401 || res.status === 403 ? DRAFT_AUTH_ERROR : DRAFT_NETWORK_ERROR,
        });
        return currentState;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        manifestHash?: string;
        manifest?: CompiledWorldManifest;
        validation?: { valid: boolean; errors: DraftValidationIssue[] };
      };
      if (data.ok && data.manifest) {
        if (data.manifest.globalBalance?.balanceConfig) {
          applyLiveGameConfig(data.manifest.globalBalance.balanceConfig);
        }
        emitState({
          loaded: true,
          previewMode: true,
          previewAuthorized: true,
          previewError: null,
          releaseId: null,
          versionNumber: 0,
          manifestHash: data.manifestHash ?? null,
          validationErrors: data.validation?.errors ?? [],
          manifest: data.manifest,
        });
        return currentState;
      }
    } catch {
      emitState({
        ...currentState,
        loaded: true,
        previewMode: true,
        previewAuthorized: false,
        previewError: DRAFT_NETWORK_ERROR,
      });
      return currentState;
    }
  }

  // Standard runtime: load active compiled immutable manifest (gzip + ETag)
  try {
    const res = await fetch('/api/world/manifest');
    if (!res.ok) return currentState;
    const manifest = (await res.json()) as CompiledWorldManifest;
    if (manifest?.globalBalance?.balanceConfig) {
      applyLiveGameConfig(manifest.globalBalance.balanceConfig);
    }
    emitState({
      loaded: true,
      previewMode: false,
      previewAuthorized: false,
      previewError: null,
      releaseId: manifest.releaseId ?? null,
      versionNumber: Number(manifest.versionNumber || 0),
      manifestHash: res.headers.get('X-World-Manifest-Hash'),
      validationErrors: [],
      manifest,
    });
  } catch {
    // Offline fallback keeps local defaults
  }
  return currentState;
}
