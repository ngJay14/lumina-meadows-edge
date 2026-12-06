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

export interface CharacterBaseStats {
  maxHp: number;
  baseAtk: number;
  baseDef: number;
  moveSpeed: number;
  agility: number;
  critRate: number;
  critMult: number;
  maxStamina: number;
  staminaRegenPerSec: number;
  staminaRegenDelayMs: number;
  exhaustedLockMs: number;
  dashIframeMs: number;
  baseInventorySlots: number;
}

export interface CharacterStaminaRule {
  actionOrClipKey: string;
  mode: 'INSTANT' | 'PER_SEC';
  cost: number;
  minStaminaRequired: number;
}

export interface CharacterDefinition {
  id: string;
  name: LocalizedText;
  info: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  defaultSkinId: string | null;
  baseStats: CharacterBaseStats;
  staminaAnimationRules: CharacterStaminaRule[];
  innateSkillIds: string[];
  startingItemIds: string[];
  unlockType: 'FREE' | 'STORE' | 'EVENT';
  isActive: boolean;
  updatedAt?: string;
}

export interface CurrencyDefinition {
  id: string;
  slug: string;
  isDefaultPrimary: boolean;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  logoBlobId: number | null;
  logoSha256?: string | null;
  skinId: string | null;
  dropVfxId: string | null;
  maxStack: number;
  updatedAt?: string;
}

export interface ItemDefinition {
  id: string;
  itemType: 'WEAPON' | 'CONSUMABLE' | 'MATERIAL_MANA_STONE' | 'REPAIR_ITEM' | 'BAG_UPGRADE' | 'TRAP' | 'KEY_ITEM';
  weaponClass: 'SWORD' | 'GREATSWORD' | 'BOW' | 'STAFF' | 'SPEAR' | 'DAGGER' | 'SHIELD' | null;
  rarity: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  iconBlobId: number | null;
  iconSha256?: string | null;
  defaultSkinId: string | null;
  stats: Record<string, unknown>;
  attachedSkillIds: string[];
  actionVfxId: string | null;
  hasDurability: boolean;
  maxDurability: number;
  durabilityLossPerUse: number;
  breakVfxId: string | null;
  staminaCostOverride: Record<string, number> | null;
  stackable: boolean;
  maxStack: number;
  droppable: boolean;
  updatedAt?: string;
}

export interface ItemRepairRule {
  id: string;
  repairItemId: string;
  targetScope: 'ALL_DURABLE' | 'ITEM_TYPE' | 'WEAPON_CLASS' | 'SPECIFIC_ITEM';
  targetFilterValue: string | null;
  durabilityRestoreFlat: number;
  durabilityRestorePct: number;
  allowOvercap: boolean;
  usableInInventory: boolean;
  requiresStoreOrNpc: boolean;
  currencyFeeId: string | null;
  currencyFeeAmount: number;
  updatedAt?: string;
}

export interface PolygonPoint2D {
  x: number;
  z: number;
}

export interface WorldMapDefinition {
  id: string;
  slug: string;
  mapType: 'open_world' | 'pvp_arena';
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  shape: 'CIRCLE' | 'ROUNDED_RECT' | 'POLYGON';
  originX: number;
  originZ: number;
  width: number;
  height: number;
  polygon: PolygonPoint2D[];
  blendWidth: number;
  blendNoiseScale: number;
  themeConfig: Record<string, unknown>;
  sortOrder: number;
  updatedAt?: string;
}

export interface WorldZoneDefinition {
  id: string;
  mapId: string;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  shape: 'CIRCLE' | 'RECT' | 'POLYGON';
  centerX: number;
  centerZ: number;
  radius: number;
  polygon: PolygonPoint2D[];
  recommendedLevelMin: number;
  recommendedLevelMax: number;
  fogRevealRadius: number;
  isSafeZone: boolean;
  sortOrder: number;
  updatedAt?: string;
}

export interface AssetDefinition {
  id: string;
  isSpecial: boolean;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  defaultSkinId: string | null;
  animationMode: 'NONE' | 'SHADER_SWAY' | 'POOLED_TRIGGER';
  colliderType: 'NONE' | 'SOLID_PRIMITIVE' | 'SENSOR_TRIGGER';
  colliderConfig: Record<string, unknown>;
  specialEffects: Array<Record<string, unknown>>;
  idleVfxId: string | null;
  triggerVfxId: string | null;
  harvestLootTableId: string | null;
  updatedAt?: string;
}

export interface ZoneAssetSpawnDefinition {
  id: string;
  zoneId: string;
  assetId: string;
  skinId: string | null;
  placementMode: 'WHOLE_ZONE' | 'POLYGON_REGION';
  regionPolygon: PolygonPoint2D[];
  targetCount: number;
  frequencyWeight: number;
  minSpacingM: number;
  scaleDistribution: Array<{ label: string; scale: number; minScale?: number; maxScale?: number; probability: number }>;
  randomRotationY: boolean;
  updatedAt?: string;
}

export interface SkillDefinition {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  ownerScope: 'UNIVERSAL' | 'CHARACTER' | 'MOB' | 'BOSS' | 'WEAPON' | 'ITEM' | 'ASSET';
  deliveryType:
    | 'MELEE_ARC'
    | 'PROJECTILE'
    | 'AOE_RING'
    | 'AOE_ZONE'
    | 'DASH_STRIKE'
    | 'BEAM'
    | 'SUMMON'
    | 'BUFF_SELF'
    | 'DEBUFF_TARGET';
  cooldownMs: number;
  castTimeMs: number;
  rangeM: number;
  areaRadiusM: number;
  arcDeg: number;
  scaleWithEntity: boolean;
  damageMultiplier: number;
  flatDamage: number;
  statusEffects: Array<Record<string, unknown>>;
  staminaCostFlat: number;
  staminaCostPerSec: number;
  animationSlotKey: string;
  castVfxId: string | null;
  projectileVfxId: string | null;
  impactVfxId: string | null;
  telegraphConfig: Record<string, unknown>;
  updatedAt?: string;
}

export interface LootTableDefinition {
  id: string;
  name: LocalizedText;
  entries: Array<{
    rewardType: 'ITEM' | 'CURRENCY' | 'SKIN';
    refId: string;
    minQty: number;
    maxQty: number;
    dropChance: number;
    minMobLevel?: number;
    maxMobLevel?: number;
  }>;
  updatedAt?: string;
}

export interface ChestDefinition {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  rarity: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
  skinId: string | null;
  idleVfxId: string | null;
  openVfxId: string | null;
  openAnimationClip: string;
  despawnAfterOpenSec: number;
  updatedAt?: string;
}

export interface PortalDefinition {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  skinId: string | null;
  idleVfxId: string | null;
  activateVfxId: string | null;
  teleportMode: 'FIXED_DESTINATION' | 'WAYPOINT_NETWORK';
  destMapId: string | null;
  destX: number;
  destZ: number;
  unlockedByDefault: boolean;
  zoneId: string | null;
  posX: number;
  posZ: number;
  updatedAt?: string;
}

export interface EntitySkillConfigEntry {
  skillId: string;
  overrideDescI18n?: LocalizedText;
  weight?: number;
  damage?: number;
  cooldownOverrideMs?: number;
}

export interface MobDefinition {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  defaultSkinId: string | null;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  moveSpeed: number;
  aggroRadius: number;
  leashRadius: number;
  colliderConfig: Record<string, unknown>;
  defaultBehavior: string;
  availableSkillIds: string[];
  expReward: number;
  updatedAt?: string;
}

export interface ZoneMobSpawnDefinition {
  id: string;
  zoneId: string;
  mobId: string;
  skinId: string | null;
  overrideName: LocalizedText | null;
  overrideDescription: LocalizedText | null;
  overrideLore: LocalizedText | null;
  levelMin: number;
  levelMax: number;
  hp: number | null;
  baseDamage: number | null;
  spawnCount: number;
  respawnSec: number;
  spawnAreaPolygon: PolygonPoint2D[];
  skillsConfig: EntitySkillConfigEntry[];
  rewardMode: 'DIRECT_DROP' | 'CHEST_SPAWN';
  lootTableId: string | null;
  chestId: string | null;
  updatedAt?: string;
}

export interface BossPhaseConfig {
  phase: number;
  hpThresholdPct: number;
  animationClip?: string;
  speedMultiplier?: number;
  damageMultiplier?: number;
  skills?: EntitySkillConfigEntry[];
}

export interface BossDefinition extends MobDefinition {
  phasesConfig: BossPhaseConfig[];
}

export interface ZoneBossPlacementDefinition {
  id: string;
  zoneId: string;
  bossId: string;
  skinId: string | null;
  arenaX: number;
  arenaZ: number;
  arenaRadius: number;
  overrideName: LocalizedText | null;
  overrideDescription: LocalizedText | null;
  overrideLore: LocalizedText | null;
  hp: number | null;
  baseDamage: number | null;
  skillsConfig: EntitySkillConfigEntry[];
  phasesOverride: BossPhaseConfig[];
  bossRespawnSec: number | null;
  rewardMode: 'DIRECT_DROP' | 'CHEST_SPAWN';
  lootTableId: string | null;
  chestId: string | null;
  spawnPortalId: string | null;
  updatedAt?: string;
}

export interface StoreOfferCost {
  costType: 'CURRENCY' | 'ITEM';
  refId: string;
  qty: number;
}

export interface StoreOffer {
  offerId: string;
  outputType: 'ITEM' | 'WEAPON' | 'SKIN' | 'CHARACTER' | 'CURRENCY';
  outputRefId: string;
  outputQty: number;
  costs: StoreOfferCost[];
  stockLimitPerPlayer: number | null;
  requiredEventId: string | null;
}

export interface StoreDefinition {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  skinId: string | null;
  idleVfxId: string | null;
  placementType: 'WORLD_STRUCTURE' | 'NPC_BOUND';
  zoneId: string | null;
  posX: number;
  posZ: number;
  offers: StoreOffer[];
  updatedAt?: string;
}

export interface NpcDefinition {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  skinId: string | null;
  npcRoles: Array<'LORE_GUIDE' | 'MERCHANT' | 'BLACKSMITH_REPAIR' | 'EVENT_GIVER'>;
  storeId: string | null;
  invulnerable: boolean;
  safeAuraRadiusM: number;
  updatedAt?: string;
}

export interface ZoneNpcPlacementDefinition {
  id: string;
  zoneId: string;
  npcId: string;
  movementMode: 'STATIC' | 'ROAM_POLYGON';
  posX: number;
  posZ: number;
  facingY: number;
  roamPolygon: PolygonPoint2D[];
  roamSpeed: number;
  updatedAt?: string;
}

export interface EventObjectiveDefinition {
  objectiveId: string;
  type: 'KILL_MOB' | 'KILL_BOSS' | 'EXPLORE_ZONE' | 'COLLECT_ITEM' | 'UNLOCK_PORTAL' | 'WIN_PVP';
  targetId: string | null;
  targetCount: number;
  label: LocalizedText;
}

export interface EventRewardDefinition {
  rewardType: 'SKIN' | 'CHARACTER' | 'ITEM' | 'WEAPON' | 'CURRENCY';
  refId: string;
  qty: number;
}

export interface EventDefinition {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  isActive: boolean;
  startAt: string | null;
  endAt: string | null;
  objectives: EventObjectiveDefinition[];
  rewards: EventRewardDefinition[];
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
  maps: WorldMapDefinition[];
  zones: WorldZoneDefinition[];
  assetDefinitions?: AssetDefinition[];
  zoneAssetSpawns?: ZoneAssetSpawnDefinition[];
  skins: unknown[];
  vfx: unknown[];
  characters: CharacterDefinition[];
  items: ItemDefinition[];
  repairRules?: ItemRepairRule[];
  skills: SkillDefinition[];
  lootTables: LootTableDefinition[];
  chests?: ChestDefinition[];
  currencies: CurrencyDefinition[];
  mobs: MobDefinition[];
  zoneMobSpawns?: ZoneMobSpawnDefinition[];
  bosses: BossDefinition[];
  zoneBossPlacements?: ZoneBossPlacementDefinition[];
  stores?: StoreDefinition[];
  npcs: NpcDefinition[];
  zoneNpcPlacements?: ZoneNpcPlacementDefinition[];
  events?: EventDefinition[];
  portals: PortalDefinition[];
  propSpawns: ZoneAssetSpawnDefinition[];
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

export function getManifestCharacters(): CharacterDefinition[] {
  return Array.isArray(currentState.manifest?.characters) ? currentState.manifest!.characters : [];
}

export function getManifestItems(): ItemDefinition[] {
  return Array.isArray(currentState.manifest?.items) ? currentState.manifest!.items : [];
}

export function getManifestCurrencies(): CurrencyDefinition[] {
  return Array.isArray(currentState.manifest?.currencies) ? currentState.manifest!.currencies : [];
}

export function getManifestRepairRules(): ItemRepairRule[] {
  return Array.isArray(currentState.manifest?.repairRules) ? currentState.manifest!.repairRules! : [];
}

export function getManifestGlobalBalance(): WorldManifestGlobalBalance | null {
  return currentState.manifest?.globalBalance ?? null;
}

export function getManifestMaps(): WorldMapDefinition[] {
  return Array.isArray(currentState.manifest?.maps) ? currentState.manifest!.maps : [];
}

export function getManifestZones(): WorldZoneDefinition[] {
  return Array.isArray(currentState.manifest?.zones) ? currentState.manifest!.zones : [];
}

export function getManifestStores(): StoreDefinition[] {
  return Array.isArray(currentState.manifest?.stores) ? currentState.manifest!.stores! : [];
}

export function getManifestNpcs(): NpcDefinition[] {
  return Array.isArray(currentState.manifest?.npcs) ? currentState.manifest!.npcs : [];
}

export function getManifestZoneNpcPlacements(): ZoneNpcPlacementDefinition[] {
  return Array.isArray(currentState.manifest?.zoneNpcPlacements)
    ? currentState.manifest!.zoneNpcPlacements!
    : [];
}

export function getManifestEvents(): EventDefinition[] {
  return Array.isArray(currentState.manifest?.events) ? currentState.manifest!.events! : [];
}

export function getManifestAssetDefinitions(): AssetDefinition[] {
  return Array.isArray(currentState.manifest?.assetDefinitions)
    ? currentState.manifest!.assetDefinitions!
    : [];
}

export function getManifestZoneAssetSpawns(): ZoneAssetSpawnDefinition[] {
  if (Array.isArray(currentState.manifest?.zoneAssetSpawns)) {
    return currentState.manifest!.zoneAssetSpawns!;
  }
  return Array.isArray(currentState.manifest?.propSpawns) ? currentState.manifest!.propSpawns : [];
}

export function getManifestSkills(): SkillDefinition[] {
  return Array.isArray(currentState.manifest?.skills) ? currentState.manifest!.skills : [];
}

export function getManifestLootTables(): LootTableDefinition[] {
  return Array.isArray(currentState.manifest?.lootTables) ? currentState.manifest!.lootTables : [];
}

export function getManifestChests(): ChestDefinition[] {
  return Array.isArray(currentState.manifest?.chests) ? currentState.manifest!.chests! : [];
}

export function getManifestPortals(): PortalDefinition[] {
  return Array.isArray(currentState.manifest?.portals) ? currentState.manifest!.portals : [];
}

export function getManifestMobs(): MobDefinition[] {
  return Array.isArray(currentState.manifest?.mobs) ? currentState.manifest!.mobs : [];
}

export function getManifestZoneMobSpawns(): ZoneMobSpawnDefinition[] {
  return Array.isArray(currentState.manifest?.zoneMobSpawns) ? currentState.manifest!.zoneMobSpawns! : [];
}

export function getManifestBosses(): BossDefinition[] {
  return Array.isArray(currentState.manifest?.bosses) ? currentState.manifest!.bosses : [];
}

export function getManifestZoneBossPlacements(): ZoneBossPlacementDefinition[] {
  return Array.isArray(currentState.manifest?.zoneBossPlacements) ? currentState.manifest!.zoneBossPlacements! : [];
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
