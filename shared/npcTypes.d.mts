export interface LocalizedText {
  vi: string;
  en: string;
}

export type NpcRole =
  | 'MERCHANT'
  | 'BLACKSMITH'
  | 'CHRONICLER'
  | 'ALCHEMIST'
  | 'SCOUT'
  | 'QUEST_GIVER'
  | 'CUSTOM';

export type NpcServiceKind =
  | 'DIALOGUE_LORE'
  | 'SHOP_BUY'
  | 'TRADE_EXCHANGE'
  | 'SHOP_SELL'
  | 'HEAL_BLESSING'
  | 'FORGE_REPAIR'
  | 'BOUNTY_QUEST'
  | 'WAYPOINT_GUIDE';

export type NpcMovementMode = 'STATIONARY' | 'ROAM_RADIUS' | 'ROAM_REGION' | 'ROAM_WORLD';
export type NpcActiveTime = 'ALWAYS' | 'DAY_ONLY' | 'NIGHT_ONLY';
export type NpcBlessingStat = 'NONE' | 'SPEED' | 'ATK' | 'STAMINA_REGEN';
export type NpcQuestKind = 'KILL_MOB' | 'KILL_BOSS' | 'COLLECT_ITEM' | 'VISIT_REGION';

export interface NpcBarterCost {
  itemId: string;
  qty: number;
}

export interface NpcShopOffer {
  id: string;
  mode: 'BUY' | 'BARTER';
  itemId: string;
  qty: number;
  priceOverride: number | null;
  discountPct: number;
  barterCosts: NpcBarterCost[];
  minLevel: number;
  maxStockPerSession: number;
  enabled: boolean;
}

export interface NpcDialogueOption {
  id: string;
  label: LocalizedText;
  nextNodeId: string | null;
  triggerService: NpcServiceKind | null;
}

export interface NpcDialogueNode {
  id: string;
  speakerMood: 'NEUTRAL' | 'FRIENDLY' | 'MYSTERIOUS' | 'URGENT';
  loreTag: string;
  text: LocalizedText;
  options: NpcDialogueOption[];
}

export interface NpcDialogueTree {
  rootNodeId: string;
  nodes: NpcDialogueNode[];
}

export interface NpcBountyQuest {
  id: string;
  title: LocalizedText;
  description: LocalizedText;
  kind: NpcQuestKind;
  targetId: string;
  targetLabel: LocalizedText;
  targetCount: number;
  rewardCurrency: number;
  rewardExp: number;
  rewardItems: NpcBarterCost[];
  repeatable: boolean;
  enabled: boolean;
}

export interface NpcServicesConfig {
  enabledServices: NpcServiceKind[];
  shopPriceMult: number;
  sellBuybackMult: number;
  manaStoneExchangeBonusPct: number;
  acceptedSellTypes: string[];
  healFee: number;
  healHpPct: number;
  healStaminaPct: number;
  healCooldownSec: number;
  blessingBuff: {
    stat: NpcBlessingStat;
    mult: number;
    durationSec: number;
  };
  repairDiscountPct: number;
  waypointFee: number;
}

export interface NpcInteractionConfig {
  interactRadius: number;
  facePlayer: boolean;
  markerColorHex: string;
  defaultMovementMode: NpcMovementMode;
  defaultRoamRadius: number;
  defaultMoveSpeed: number;
  ambientBarks: LocalizedText[];
}

export interface NpcTransformConfig {
  scale: number;
  offsetY: number;
  rotationYDeg: number;
}

export interface NpcAnimationBindings {
  idle: string;
  walk: string;
  talk: string;
  greet: string;
  trade: string;
  work: string;
}

export interface NpcDefinition {
  id: string;
  slug: string;
  role: NpcRole;
  isEnabled: boolean;
  sortOrder: number;
  name: LocalizedText;
  title: LocalizedText;
  description: LocalizedText;
  lore: LocalizedText;
  tags: string[];
  defaultModelPath: string;
  blobSha256: string | null;
  iconBlobSha256: string | null;
  modelUrl: string;
  iconUrl: string;
  modelMeta: Record<string, unknown>;
  transform: NpcTransformConfig;
  animations: NpcAnimationBindings;
  interaction: NpcInteractionConfig;
  services: NpcServicesConfig;
  shopOffers: NpcShopOffer[];
  dialogue: NpcDialogueTree;
  quests: NpcBountyQuest[];
  isBuiltin: boolean;
}

export interface RegionNpcFixedPoint {
  x: number;
  z: number;
  rotationYDeg: number;
  scale: number;
}

export interface RegionNpcSpawnRule {
  id: string;
  npcId: string;
  enabled: boolean;
  placementMode: 'FIXED_PLACEMENTS' | 'PROCEDURAL';
  fixedPoints: RegionNpcFixedPoint[];
  count: number;
  minSpacing: number;
  movementMode: NpcMovementMode;
  roamRadius: number;
  moveSpeed: number;
  pauseMinSec: number;
  pauseMaxSec: number;
  activeTime: NpcActiveTime;
  avoidWater: boolean;
  preferNearWaypoint: boolean;
}

export const NPC_ROLES: NpcRole[];
export const NPC_ROLE_META: Record<NpcRole, { label: LocalizedText; colorHex: string; badge: string }>;
export const NPC_SERVICE_KINDS: NpcServiceKind[];
export const NPC_SERVICE_META: Record<
  NpcServiceKind,
  { label: LocalizedText; shortLabel: LocalizedText; colorHex: string }
>;
export const NPC_MOVEMENT_MODES: NpcMovementMode[];
export const NPC_MOVEMENT_MODE_META: Record<NpcMovementMode, { label: LocalizedText }>;
export const NPC_ACTIVE_TIMES: NpcActiveTime[];
export const NPC_BLESSING_STATS: NpcBlessingStat[];
export const NPC_QUEST_KINDS: NpcQuestKind[];

export function sanitizeNpcShopOffer(raw: unknown, idx?: number): NpcShopOffer;
export function sanitizeNpcDialogueNode(raw: unknown, idx?: number): NpcDialogueNode;
export function sanitizeNpcDialogue(raw: unknown): NpcDialogueTree;
export function sanitizeNpcQuest(raw: unknown, idx?: number): NpcBountyQuest;
export function sanitizeNpcServices(raw: unknown): NpcServicesConfig;
export function sanitizeNpcInteraction(raw: unknown, role?: NpcRole): NpcInteractionConfig;
export function sanitizeNpcTransform(raw: unknown): NpcTransformConfig;
export function sanitizeNpcAnimations(raw: unknown): NpcAnimationBindings;
export function sanitizeNpcDefinition(raw: unknown): NpcDefinition;
export function sanitizeRegionNpcSpawns(rawSpawns: unknown, fallbackList?: RegionNpcSpawnRule[]): RegionNpcSpawnRule[];
