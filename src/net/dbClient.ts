import { isDraftPreviewMode } from '../data/worldManifest';

const PROFILE_ID_STORAGE_KEY = 'lumina_profile_id_v1';
const AUTH_TOKEN_STORAGE_KEY = 'lumina_auth_token_v1';

export interface PersistentPlayerProfile {
  profileId: string;
  username: string | null;
  isRegistered: boolean;
  role?: 'USER' | 'ADMIN';
  isLocked?: boolean;
  lockedReason?: string | null;
  displayName: string;
  cloakColor: string;
  language: string;
  matchesPlayed: number;
  pvpWins: number;
  coopWins: number;
  soloWins: number;
  totalKills: number;
  totalDeaths: number;
  totalAssists: number;
  totalMobKills: number;
  totalDamageDealt: number;
  totalDamageTaken: number;
  totalHealingDone: number;
  highestLevel: number;
  bestScore: number;
  lastLoginAt?: string | null;
  updatedAt?: string;
}

export interface PersistentMatchParticipant {
  profileId: string | null;
  playerName: string;
  cloakColor: string;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  mobKills: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  placement: number | null;
  deathCause: string | null;
  won: boolean;
}

export interface PersistentMatchRecord {
  id: number;
  roomCode: string | null;
  mode: 'SOLO' | 'COOP' | 'PVP' | string;
  difficultyPreset: string;
  playerCount: number;
  winnerName: string | null;
  victory: boolean;
  durationSec: number;
  endedAt: string;
  participants: PersistentMatchParticipant[];
}

export interface ServerHealthSnapshot {
  ok: boolean;
  activeRooms: number;
  maxRooms: number;
  onlinePlayers: number;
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
}

export interface AuthResult {
  ok: boolean;
  token?: string;
  user?: PersistentPlayerProfile;
  code?: string;
  error?: string;
}

let cachedGuestProfileId: string | null = null;
let activeAuthUser: PersistentPlayerProfile | null = null;
const authListeners = new Set<(user: PersistentPlayerProfile | null) => void>();

export function subscribeAuthUser(
  listener: (user: PersistentPlayerProfile | null) => void
): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

function setActiveAuthUser(user: PersistentPlayerProfile | null): void {
  activeAuthUser = user;
  for (const fn of authListeners) {
    fn(user);
  }
}

export function getActiveAuthUser(): PersistentPlayerProfile | null {
  return activeAuthUser;
}

export function clearLocalAuthSession(): void {
  storeAuthToken(null);
  setActiveAuthUser(null);
}

export function getStoredAuthToken(): string | null {
  try {
    const t = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return t && t.length >= 32 ? t : null;
  } catch {
    return null;
  }
}

function storeAuthToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

function buildAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getStoredAuthToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

/**
 * Generates or retrieves the local browser guest profile ID.
 */
export function getGuestProfileId(): string {
  if (cachedGuestProfileId) return cachedGuestProfileId;
  try {
    const existing = window.localStorage.getItem(PROFILE_ID_STORAGE_KEY);
    if (existing && existing.length >= 6) {
      cachedGuestProfileId = existing;
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const next = `w_${rand}`;
    window.localStorage.setItem(PROFILE_ID_STORAGE_KEY, next);
    cachedGuestProfileId = next;
    return next;
  } catch {
    cachedGuestProfileId = `w_${Date.now().toString(36)}`;
    return cachedGuestProfileId;
  }
}

/**
 * Returns the authenticated user's profileId when signed in,
 * or falls back cleanly to the browser's guest profileId.
 */
export function getOrCreateProfileId(): string {
  return activeAuthUser?.profileId ?? getGuestProfileId();
}

export async function registerAccount(payload: {
  username: string;
  password: string;
  displayName: string;
  cloakColor: string;
  language: string;
}): Promise<AuthResult> {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        guestProfileId: getGuestProfileId(),
      }),
    });
    const data = (await res.json()) as AuthResult;
    if (data.ok && data.token && data.user) {
      storeAuthToken(data.token);
      setActiveAuthUser(data.user);
    }
    return data;
  } catch {
    return { ok: false, error: 'Không thể kết nối tới server đăng ký.' };
  }
}

export async function loginAccount(payload: {
  username: string;
  password: string;
}): Promise<AuthResult> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as AuthResult;
    if (data.ok && data.token && data.user) {
      storeAuthToken(data.token);
      setActiveAuthUser(data.user);
    }
    return data;
  } catch {
    return { ok: false, error: 'Không thể kết nối tới server đăng nhập.' };
  }
}

export async function fetchAuthMe(): Promise<{
  dbConnected: boolean;
  authenticated: boolean;
  user: PersistentPlayerProfile | null;
}> {
  const token = getStoredAuthToken();
  if (!token) {
    setActiveAuthUser(null);
    return { dbConnected: true, authenticated: false, user: null };
  }
  try {
    const res = await fetch('/api/auth/me', {
      cache: 'no-store',
      headers: buildAuthHeaders(),
    });
    if (!res.ok) {
      return { dbConnected: false, authenticated: false, user: null };
    }
    const data = await res.json();
    const user = (data.user as PersistentPlayerProfile) ?? null;
    if (!user && data.dbConnected) {
      // Token expired or revoked -> clear locally
      storeAuthToken(null);
    }
    setActiveAuthUser(user);
    return {
      dbConnected: Boolean(data.dbConnected),
      authenticated: Boolean(user),
      user,
    };
  } catch {
    return { dbConnected: false, authenticated: false, user: null };
  }
}

export async function logoutAccount(): Promise<void> {
  const token = getStoredAuthToken();
  storeAuthToken(null);
  setActiveAuthUser(null);
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore network error on logout
  }
}

export async function fetchServerHealth(): Promise<ServerHealthSnapshot | null> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as ServerHealthSnapshot;
  } catch {
    return null;
  }
}

export async function syncPlayerProfileToDb(payload: {
  displayName: string;
  cloakColor: string;
  language: string;
}): Promise<PersistentPlayerProfile | null> {
  try {
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        profileId: getOrCreateProfileId(),
        ...payload,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const profile = (data.profile as PersistentPlayerProfile) ?? null;
    if (profile && activeAuthUser && profile.profileId === activeAuthUser.profileId) {
      setActiveAuthUser(profile);
    }
    return profile;
  } catch {
    return null;
  }
}

export async function fetchMyProfile(): Promise<{
  dbConnected: boolean;
  profile: PersistentPlayerProfile | null;
}> {
  if (getStoredAuthToken()) {
    const me = await fetchAuthMe();
    if (me.user) {
      return { dbConnected: me.dbConnected, profile: me.user };
    }
  }
  try {
    const res = await fetch(`/api/profile/${encodeURIComponent(getOrCreateProfileId())}`, {
      cache: 'no-store',
    });
    if (!res.ok) return { dbConnected: false, profile: null };
    const data = await res.json();
    return {
      dbConnected: Boolean(data.dbConnected),
      profile: (data.profile as PersistentPlayerProfile) ?? null,
    };
  } catch {
    return { dbConnected: false, profile: null };
  }
}

export async function fetchLeaderboard(
  mode: 'ALL' | 'PVP' | 'COOP' | 'SOLO' = 'ALL',
  limit = 20
): Promise<{ dbConnected: boolean; entries: PersistentPlayerProfile[] }> {
  try {
    const res = await fetch(`/api/leaderboard?mode=${mode}&limit=${limit}`, {
      cache: 'no-store',
    });
    if (!res.ok) return { dbConnected: false, entries: [] };
    const data = await res.json();
    return {
      dbConnected: Boolean(data.dbConnected),
      entries: Array.isArray(data.entries) ? data.entries : [],
    };
  } catch {
    return { dbConnected: false, entries: [] };
  }
}

export async function fetchMatchHistory(
  onlyMine = false,
  limit = 15
): Promise<{ dbConnected: boolean; matches: PersistentMatchRecord[] }> {
  try {
    const query = onlyMine
      ? `/api/matches?profileId=${encodeURIComponent(getOrCreateProfileId())}&limit=${limit}`
      : `/api/matches?limit=${limit}`;
    const res = await fetch(query, { cache: 'no-store' });
    if (!res.ok) return { dbConnected: false, matches: [] };
    const data = await res.json();
    return {
      dbConnected: Boolean(data.dbConnected),
      matches: Array.isArray(data.matches) ? data.matches : [],
    };
  } catch {
    return { dbConnected: false, matches: [] };
  }
}

export interface SavedPlayerProgress {
  profileId: string;
  name: string;
  cloakColor: string;
  playerPos: [number, number, number];
  yaw: number;
  level: number;
  exp: number;
  maxHp: number;
  currentHp: number;
  baseAttack: number;
  defense: number;
  moveSpeed: number;
  critChance: number;
  critMultiplier: number;
  embers: number;
  potions: number;
  arrows: number;
  maxArrows: number;
  torches: number;
  tacticalItems: string[];
  perks: string[];
  equippedMelee: Record<string, unknown>;
  equippedBow: Record<string, unknown>;
  inventory: Record<string, unknown>[];
  bagItems?: Array<{ itemId: string; qty: number; instanceId?: string; currentDurability?: number; maxDurability?: number; skinId?: string | null }>;
  characterId?: string;
  characterBaseSlots?: number;
  bonusInventorySlots?: number;
  currencies?: Record<string, number>;
  isDowned?: boolean;
}

export interface OpenWorldSaveData {
  version: number;
  mode?: 'SOLO' | 'COOP';
  worldSeed: number;
  worldHalfSize?: number;
  bossCount?: number;
  difficultyPreset: string;
  playerPos: [number, number, number];
  yaw?: number;
  level: number;
  exp: number;
  maxHp: number;
  currentHp: number;
  baseAttack: number;
  defense: number;
  moveSpeed: number;
  critChance: number;
  critMultiplier: number;
  embers: number;
  potions: number;
  arrows: number;
  maxArrows: number;
  torches: number;
  tacticalItems: string[];
  perks: string[];
  equippedMelee: Record<string, unknown>;
  equippedBow: Record<string, unknown>;
  inventory: Record<string, unknown>[];
  bagItems?: Array<{ itemId: string; qty: number; instanceId?: string; currentDurability?: number; maxDurability?: number; skinId?: string | null }>;
  characterId?: string;
  characterBaseSlots?: number;
  bonusInventorySlots?: number;
  currencies?: Record<string, number>;
  defeatedBossIds: string[];
  unlockedPortals: string[];
  chestOpened: boolean;
  shrineLit?: boolean;
  isNight?: boolean;
  /** Full roster of every player in a Co-op save */
  players?: SavedPlayerProgress[];
  savedBy?: string;
  savedAt?: string;
}

export interface OpenWorldSaveSlots {
  solo: OpenWorldSaveData | null;
  coop: OpenWorldSaveData | null;
}

export async function fetchPlayerUnlocks(): Promise<
  Array<{ playerId: string; unlockType: string; refId: string; unlockedVia: string; unlockedAt: string }>
> {
  if (!getStoredAuthToken()) return [];
  try {
    const res = await fetch('/api/player/unlocks', {
      headers: buildAuthHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; unlocks?: Array<{ playerId: string; unlockType: string; refId: string; unlockedVia: string; unlockedAt: string }> };
    return data.ok && Array.isArray(data.unlocks) ? data.unlocks : [];
  } catch {
    return [];
  }
}

export async function repairInventoryItem(params: {
  mode: 'SOLO' | 'COOP';
  targetInstanceId: string;
  repairItemId: string;
  atNpcOrStore?: boolean;
}): Promise<{
  ok: boolean;
  code?: string;
  error?: string;
  targetInstanceId?: string;
  currentDurability?: number;
  maxDurability?: number;
  remainingRepairQty?: number;
  currencies?: Record<string, number>;
}> {
  if (!getStoredAuthToken()) {
    return { ok: false, code: 'UNAUTHENTICATED', error: 'Chưa đăng nhập.' };
  }
  try {
    const res = await fetch('/api/inventory/repair', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return (await res.json()) as {
      ok: boolean;
      code?: string;
      error?: string;
      targetInstanceId?: string;
      currentDurability?: number;
      maxDurability?: number;
      remainingRepairQty?: number;
      currencies?: Record<string, number>;
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function useBagUpgradeItem(params: {
  mode: 'SOLO' | 'COOP';
  bagItemId: string;
}): Promise<{
  ok: boolean;
  code?: string;
  error?: string;
  bonusInventorySlots?: number;
  maxSlots?: number;
  remainingQty?: number;
}> {
  if (!getStoredAuthToken()) {
    return { ok: false, code: 'UNAUTHENTICATED', error: 'Chưa đăng nhập.' };
  }
  try {
    const res = await fetch('/api/inventory/use-bag-upgrade', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return (await res.json()) as {
      ok: boolean;
      code?: string;
      error?: string;
      bonusInventorySlots?: number;
      maxSlots?: number;
      remainingQty?: number;
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export interface NpcDialogueChoice {
  id: string;
  label: { vi: string; en: string };
  nextNodeId?: string;
  action?: 'OPEN_STORE' | 'OPEN_REPAIR' | 'OPEN_EVENTS' | 'CLOSE';
}

export interface NpcDialogueNode {
  speaker: { vi: string; en: string };
  text: { vi: string; en: string };
  choices: NpcDialogueChoice[];
}

export interface NpcDialoguePayload {
  ok: boolean;
  npcId?: string;
  name?: { vi: string; en: string };
  npcRoles?: string[];
  storeId?: string | null;
  dialogueTree?: {
    startNodeId?: string;
    nodes?: Record<string, NpcDialogueNode>;
  };
  error?: string;
}

export async function fetchNpcDialogue(npcId: string): Promise<NpcDialoguePayload> {
  try {
    const res = await fetch(`/api/world/npc/${encodeURIComponent(npcId)}/dialogue`);
    return (await res.json()) as NpcDialoguePayload;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export interface StoreBuyResponse {
  ok: boolean;
  code?: string;
  error?: string;
  toast?: { vi: string; en: string };
  storeId?: string;
  offerId?: string;
  purchasedCount?: number;
  grantedUnlock?: { unlockType: string; refId: string } | null;
  currencies?: Record<string, number>;
  bagItems?: Array<{ itemId: string; qty: number; instanceId?: string }>;
  inventory?: unknown[];
  usedSlots?: number;
  maxSlots?: number;
}

export async function buyStoreOffer(params: {
  storeId: string;
  offerId: string;
  mode: 'SOLO' | 'COOP';
}): Promise<StoreBuyResponse> {
  if (!getStoredAuthToken()) {
    return { ok: false, code: 'UNAUTHENTICATED', error: 'Chưa đăng nhập.' };
  }
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(params.storeId)}/buy`, {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ offerId: params.offerId, mode: params.mode }),
    });
    return (await res.json()) as StoreBuyResponse;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export interface PlayerEventProgressRecord {
  playerId: string;
  eventId: string;
  progress: Record<string, number>;
  claimedAt: string | null;
  updatedAt?: string;
}

export async function fetchEventProgress(): Promise<{
  ok: boolean;
  progress?: PlayerEventProgressRecord[];
  error?: string;
}> {
  if (!getStoredAuthToken()) return { ok: false, progress: [] };
  try {
    const res = await fetch('/api/events/progress', {
      headers: buildAuthHeaders(),
      cache: 'no-store',
    });
    return (await res.json()) as { ok: boolean; progress?: PlayerEventProgressRecord[]; error?: string };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function reportEventProgress(params: {
  objectiveType: 'KILL_MOB' | 'KILL_BOSS' | 'EXPLORE_ZONE' | 'COLLECT_ITEM' | 'UNLOCK_PORTAL' | 'WIN_PVP';
  targetId?: string | null;
  delta?: number;
}): Promise<{ ok: boolean; updated?: PlayerEventProgressRecord[]; error?: string }> {
  if (!getStoredAuthToken()) return { ok: false };
  try {
    const res = await fetch('/api/events/progress', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return (await res.json()) as { ok: boolean; updated?: PlayerEventProgressRecord[]; error?: string };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function claimEventReward(params: {
  eventId: string;
  mode: 'SOLO' | 'COOP';
}): Promise<{
  ok: boolean;
  code?: string;
  error?: string;
  toast?: { vi: string; en: string };
  eventId?: string;
  claimedAt?: string;
  currencies?: Record<string, number>;
  bagItems?: Array<{ itemId: string; qty: number; instanceId?: string }>;
  inventory?: unknown[];
  usedSlots?: number;
  maxSlots?: number;
}> {
  if (!getStoredAuthToken()) {
    return { ok: false, code: 'UNAUTHENTICATED', error: 'Chưa đăng nhập.' };
  }
  try {
    const res = await fetch(`/api/events/${encodeURIComponent(params.eventId)}/claim`, {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mode: params.mode }),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function fetchOpenWorldSaves(): Promise<OpenWorldSaveSlots> {
  if (!getStoredAuthToken()) return { solo: null, coop: null };
  try {
    const res = await fetch('/api/progress', {
      headers: buildAuthHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return { solo: null, coop: null };
    const data = (await res.json()) as {
      ok?: boolean;
      saves?: OpenWorldSaveSlots;
      save?: OpenWorldSaveData | null;
    };
    if (!data.ok) return { solo: null, coop: null };
    if (data.saves) {
      return {
        solo: data.saves.solo ?? null,
        coop: data.saves.coop ?? null,
      };
    }
    return { solo: data.save ?? null, coop: null };
  } catch {
    return { solo: null, coop: null };
  }
}

export async function fetchOpenWorldSave(
  mode: 'SOLO' | 'COOP' = 'SOLO'
): Promise<OpenWorldSaveData | null> {
  const slots = await fetchOpenWorldSaves();
  return mode === 'COOP' ? slots.coop : slots.solo;
}

export async function saveOpenWorldProgress(
  save: OpenWorldSaveData,
  mode: 'SOLO' | 'COOP' = 'SOLO'
): Promise<{ ok: boolean; savedAt?: string; error?: string }> {
  if (isDraftPreviewMode()) {
    return { ok: false, error: 'Chế độ Draft Playtest không ghi dữ liệu save.' };
  }
  if (!getStoredAuthToken()) {
    return { ok: false, error: 'Chưa đăng nhập tài khoản.' };
  }
  try {
    const res = await fetch('/api/progress', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mode, save: { ...save, mode } }),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'Không thể kết nối server để lưu tiến trình.' };
  }
}

export async function clearOpenWorldSave(mode: 'SOLO' | 'COOP' = 'SOLO'): Promise<boolean> {
  if (isDraftPreviewMode()) return false;
  if (!getStoredAuthToken()) return false;
  try {
    const res = await fetch('/api/progress/reset', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ mode }),
    });
    const data = await res.json();
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

export async function recordSoloMatchResult(payload: {
  playerName: string;
  cloakColor: string;
  difficultyPreset: string;
  victory: boolean;
  durationSec: number;
  level: number;
  deaths: number;
  mobKills: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  deathCause: string | null;
}): Promise<void> {
  try {
    await fetch('/api/matches/solo', {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        profileId: getOrCreateProfileId(),
        ...payload,
      }),
    });
  } catch {
    // non-fatal when offline
  }
}
