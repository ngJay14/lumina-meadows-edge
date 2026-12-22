import type {
  CharacterDefinition,
  CharacterGender,
  CharacterSkinDefinition,
  CharacterSkinModelMeta,
  SkinExchangeLocation,
} from '../../shared/characterTypes.mjs';

export interface PlayerCharacterProfile {
  selectedCharacterId: string;
  selectedSkins: Record<string, string>;
  selectedGenders?: Record<string, CharacterGender>;
  unlockedCharacterIds: string[];
  unlockedSkinIds: string[];
}

function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  try {
    const token = localStorage.getItem('lumina_auth_token_v1') || localStorage.getItem('lumina_auth_token');
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* ignore */
  }
  return headers;
}

function getAdminAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  try {
    const token =
      localStorage.getItem('lumina_admin_token_v1') ||
      localStorage.getItem('lumina_auth_token_v1') ||
      localStorage.getItem('lumina_auth_token');
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* ignore */
  }
  return headers;
}

export async function fetchPublicCharacterCatalog(): Promise<{
  ok: boolean;
  characters?: CharacterDefinition[];
  skins?: CharacterSkinDefinition[];
  version?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/characters/catalog');
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function fetchPlayerCharacterProfile(profileId?: string): Promise<{
  ok: boolean;
  profile?: PlayerCharacterProfile;
  error?: string;
}> {
  try {
    const q = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
    const res = await fetch(`/api/player/character-profile${q}`, { headers: getAuthHeaders() });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function apiSelectCharacter(characterId: string, profileId?: string): Promise<{
  ok: boolean;
  selectedCharacterId?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/player/select-character', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ characterId, profileId }),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function apiSelectSkin(characterId: string, skinId: string, profileId?: string): Promise<{
  ok: boolean;
  characterId?: string;
  skinId?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/player/select-skin', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ characterId, skinId, profileId }),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function apiSelectGender(
  characterId: string,
  gender: CharacterGender,
  profileId?: string
): Promise<{
  ok: boolean;
  characterId?: string;
  gender?: CharacterGender;
  error?: string;
}> {
  try {
    const res = await fetch('/api/player/select-gender', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ characterId, gender, profileId }),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function apiAcquireSkin(params: {
  skinId: string;
  method: 'SHOP' | 'EXCHANGE';
  location: SkinExchangeLocation;
  saveMode?: 'SOLO' | 'COOP';
  profileId?: string;
  clientGold?: number;
  clientItemBag?: Record<string, number>;
}): Promise<{
  ok: boolean;
  skinId?: string;
  characterId?: string;
  remainingGold?: number;
  itemBag?: Record<string, number>;
  error?: string;
}> {
  try {
    const res = await fetch('/api/player/acquire-skin', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

// ---------------- ADMIN ENDPOINTS ----------------

export async function fetchAdminCharacters(): Promise<{
  ok: boolean;
  characters?: CharacterDefinition[];
  skins?: CharacterSkinDefinition[];
  templates?: Record<string, { filename: string; label: { vi: string; en: string }; desc: { vi: string; en: string } }>;
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/characters', { headers: getAdminAuthHeaders() });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function saveAdminCharacter(
  character: CharacterDefinition,
  defaultSkin?: CharacterSkinDefinition | null
): Promise<{
  ok: boolean;
  character?: CharacterDefinition;
  skin?: CharacterSkinDefinition | null;
  characters?: CharacterDefinition[];
  skins?: CharacterSkinDefinition[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/characters', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ character, ...(defaultSkin ? { defaultSkin } : {}) }),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function toggleAdminCharacter(id: string, isEnabled: boolean): Promise<{
  ok: boolean;
  character?: CharacterDefinition;
  characters?: CharacterDefinition[];
  skins?: CharacterSkinDefinition[];
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/characters/${encodeURIComponent(id)}/toggle`, {
      method: 'PATCH',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ isEnabled }),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function deleteAdminCharacter(id: string): Promise<{
  ok: boolean;
  characters?: CharacterDefinition[];
  skins?: CharacterSkinDefinition[];
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/characters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAdminAuthHeaders(),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function saveAdminCharacterSkin(skin: CharacterSkinDefinition): Promise<{
  ok: boolean;
  skin?: CharacterSkinDefinition;
  characters?: CharacterDefinition[];
  skins?: CharacterSkinDefinition[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/character-skins', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ skin }),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function deleteAdminCharacterSkin(id: string): Promise<{
  ok: boolean;
  characters?: CharacterDefinition[];
  skins?: CharacterSkinDefinition[];
  error?: string;
}> {
  try {
    const res = await fetch(`/api/admin/character-skins/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAdminAuthHeaders(),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function uploadAdminCharacterSkinGlb(
  file: File,
  skinId?: string
): Promise<{
  ok: boolean;
  sha256?: string;
  url?: string;
  modelUrl?: string;
  modelMeta?: CharacterSkinModelMeta;
  skin?: CharacterSkinDefinition | null;
  skins?: CharacterSkinDefinition[];
  error?: string;
}> {
  try {
    const buf = await file.arrayBuffer();
    const res = await fetch('/api/admin/character-skins/upload-glb', {
      method: 'POST',
      headers: getAdminAuthHeaders({
        'Content-Type': 'model/gltf-binary',
        'X-Asset-Filename': encodeURIComponent(file.name),
        ...(skinId ? { 'X-Skin-Id': skinId } : {}),
      }),
      body: buf,
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function uploadAdminCharacterSkinIcon(
  file: File,
  skinId?: string
): Promise<{
  ok: boolean;
  sha256?: string;
  url?: string;
  iconUrl?: string;
  skin?: CharacterSkinDefinition | null;
  error?: string;
}> {
  try {
    const buf = await file.arrayBuffer();
    const res = await fetch('/api/admin/character-skins/upload-icon', {
      method: 'POST',
      headers: getAdminAuthHeaders({
        'Content-Type': file.type || 'image/png',
        'X-Asset-Filename': encodeURIComponent(file.name),
        ...(skinId ? { 'X-Skin-Id': skinId } : {}),
      }),
      body: buf,
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}
