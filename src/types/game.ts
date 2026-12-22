import type { BossTelegraphPlan } from '../../shared/bossSkillEngine.mjs';

export type DifficultyPreset = 'EASY' | 'NORMAL' | 'HARD' | 'NIGHTMARE' | 'CUSTOM';

export interface DifficultyConfig {
  preset: DifficultyPreset;
  enemyHpMult: number;
  enemyAtkMult: number;
  bossHpMult: number;
  bossAtkMult: number;
  bossSpeedMult: number;
  rewardMult: number;
}

export interface BossArena {
  arenaId: string;
  index: number;
  romanNumeral: string;
  center: [number, number];
  radius: number;
  wallRadius: number;
  isAwakened: boolean;
  isCleared: boolean;
  regionId?: string;
  creatureId?: string;
  customName?: string;
  hpMult?: number;
  atkMult?: number;
  respawnSec?: number;
}

export type Rarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
export type WeaponType =
  | 'SWORD'
  | 'GREATSWORD'
  | 'BOW'
  | 'STAFF'
  | 'SPEAR'
  | 'DAGGER'
  | 'SHIELD'
  | 'CROSSBOW'
  | 'THROWING'
  | 'ORB'
  | 'GRIMOIRE';
export type ItemType = 'WEAPON' | 'POTION' | 'EMBER' | 'MANA_STONE' | 'ITEM' | 'CURRENCY';
export type PlayerState =
  | 'IDLE'
  | 'MOVE'
  | 'ATTACK_MELEE'
  | 'ATTACK_BOW'
  | 'DODGE'
  | 'HURT'
  | 'DOWNED'
  | 'DEAD';

export type TacticalItemKind = 'SMOKE_BOMB' | 'BEAR_TRAP';

export type PerkId =
  | 'MUD_RESIST'
  | 'BUSH_ASSASSIN'
  | 'LIFESTEAL'
  | 'WIND_STEP'
  | 'BOW_MASTER'
  | 'LIGHT_ARMOR';

export type WeaponArtKind =
  | 'DASH_SLASH'
  | 'SOLAR_WHIRLWIND'
  | 'RADIANT_WAVE'
  | 'STARLIGHT_VOLLEY';
export type EnemyState =
  | 'IDLE'
  | 'PATROL'
  | 'CHASE'
  | 'TELEGRAPH'
  | 'ATTACK'
  | 'COOLDOWN'
  | 'HURT'
  | 'DEAD';

export type EnemyKind = 'SLIME' | 'WISP' | 'WOLF';
export type ZoneId = 'START_CLEARING' | 'MEADOW_ROAD' | 'SPIRIT_SHRINE';

export interface WeaponData {
  id: string;
  name: string;
  type: WeaponType;
  rarity: Rarity;
  damageBonus: number;
  attackSpeedMultiplier: number; // 1.0 = bình thường, 1.2 = nhanh hơn 20%
  critChanceBonus: number; // 0.05 = +5% chí mạng
  range: number; // Tầm đánh (m)
  colorHex: string; // Màu sắc hiển thị trên mesh vũ khí & beam rơi đồ
  upgradeLevel?: number; // 0..forge.maxLevel (Cường hóa tại Bàn Rèn Cổ)
  baseDamageBonus?: number; // Lưu damageBonus gốc trước cường hóa
  baseCritChanceBonus?: number; // Lưu critChanceBonus gốc trước cường hóa
  baseMaxDurability?: number; // Lưu maxDurability gốc trước cường hóa
  enhanceBonusAtk?: number; // Tổng ATK cộng thêm từ các lần cường hóa thành công
  enhanceBonusCrit?: number; // Tổng Crit cộng thêm từ cường hóa
  enhanceBonusDurability?: number; // Tổng Độ bền tối đa cộng thêm từ cường hóa
  /** Data-driven item definition link, durability & stamina metadata */
  itemDefId?: string;
  modelUrl?: string;
  iconUrl?: string | null;
  hasDurability?: boolean;
  currentDurability?: number;
  maxDurability?: number;
  durabilityLossPerHit?: number;
  staminaCostSkill?: number;
  isUnarmed?: boolean;
}

export interface DroppedItem {
  id: string;
  position: [number, number, number];
  spawnOrigin?: [number, number, number];
  type: ItemType;
  weapon?: WeaponData; // Nếu type === 'WEAPON'
  amount?: number; // Số lượng (nếu là POTION, EMBER, MANA_STONE, ITEM, CURRENCY)
  itemId?: string; // ID trong Kho Item / Ma Thạch
  modelUrl?: string;
  colorHex?: string;
  createdAt: number;
}

export interface PlayerStats {
  level: number;
  exp: number;
  expToNextLevel: number;
  maxHp: number;
  currentHp: number;
  baseAttack: number;
  defense: number;
  moveSpeed: number;
  critChance: number; // Mặc định 0.1 (10%)
  critMultiplier: number; // Mặc định 1.5 (150% sát thương)
  embers: number; // Tiền tệ chính (tự động ánh xạ từ embers cũ sang Quang Thạch / Primary Currency)
  stamina: number;
  maxStamina: number;
  isExhausted: boolean;
  potions: number;
  arrows: number;
  maxArrows: number;
  torches: number; // Số cây đuốc tích trữ (tối đa 5)
  maxTorches: number;
  equippedMelee: WeaponData;
  equippedBow: WeaponData;
  inventory: WeaponData[]; // Túi đồ chứa vũ khí nhặt được
  tacticalItems: TacticalItemKind[]; // Tối đa 2 món (Bom Khói / Bẫy Gấu)
  itemBag: Record<string, number>; // Túi chứa Ma Thạch, Bình Thể Lực, Đá Sửa Độ Bền theo itemId
  perks: PerkId[]; // Thẻ nâng cấp Roguelike đã chọn
}

export interface EnemyEntity {
  id: string;
  kind: EnemyKind;
  name: string;
  level: number;
  spawnPos: [number, number, number];
  position: [number, number, number];
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  expReward: number;
  state: EnemyState;
  respawnAt: number | null;
  hurtFlashUntil: number;
  isMinion?: boolean;
  arenaId?: string;
  /** Optional Data-Driven Creature Asset overrides */
  creatureId?: string;
  regionId?: string;
  isElite?: boolean;
  modelUrl?: string;
  scale?: number;
  tintHex?: string;
  hpBarHeightOffset?: number;
  aggroRange?: number;
  attackRange?: number;
  leashRange?: number;
  respawnSec?: number;
  habitat?: 'LAND' | 'WATER' | 'AMPHIBIOUS';
}

export type BossSkill =
  | 'NONE'
  | 'GROUND_SLAM'
  | 'BOULDER_THROW'
  | 'RING_OF_BLIGHT'
  | 'MIRE_SPIT'
  | 'SUMMON';

export interface BossEntity {
  id: string;
  arenaId: string;
  arenaIndex: number;
  arenaCenter: [number, number];
  name: string;
  active: boolean;
  defeated: boolean;
  phase: number;
  phase2Threshold: number;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  expReward: number;
  position: [number, number, number];
  state: EnemyState;
  currentSkill: BossSkill;
  telegraphPos: [number, number, number];
  telegraphTargets?: [number, number, number][];
  telegraphRadius: number;
  telegraphProgress: number; // 0 -> 1
  activeTelegraph?: BossTelegraphPlan | null;
  activeTelegraphStartedAt?: number;
  summonedMinions: boolean;
  hurtFlashUntil: number;
  /** Optional Data-Driven Boss Asset overrides */
  creatureId?: string;
  regionId?: string;
  modelUrl?: string;
  scale?: number;
  tintHex?: string;
  respawnSec?: number;
  title?: string;
}

export interface ProjectileEntity {
  id: string;
  owner: 'PLAYER' | 'ENEMY' | 'BOSS';
  kind:
    | 'ARROW'
    | 'WISP_BOLT'
    | 'BOULDER'
    | 'BLIGHT_ORB'
    | 'MUD_GLOB'
    | 'RADIANT_WAVE'
    | 'STARLIGHT_ARROW'
    | 'SHURIKEN'
    | 'ARCANE_BOLT';
  position: [number, number, number];
  velocity: [number, number, number];
  damage: number;
  isCrit?: boolean;
  radius: number;
  color: string;
  createdAt: number;
  maxLifeMs: number;
  /** Optional parabolic arc metadata (used by Boss MIRE_SPIT MUD_GLOB) */
  arcStart?: [number, number, number];
  arcTarget?: [number, number, number];
  arcDurationMs?: number;
  arcHeight?: number;
  /** Radiant Wave passes through solid obstacles & pierces multiple enemies */
  pierceObstacles?: boolean;
  pierceTargets?: boolean;
  /** Damage multiplier for weapon-art projectiles (e.g. 1.7x Radiant Wave, 0.85x Starlight Volley) */
  damageMultiplier?: number;
  /** When true, projectile still simulates movement/damage/collision but renders zero default 3D mesh or impact ring VFX */
  hideVisual?: boolean;
}

export interface ForgeAltarPlacement {
  id: string;
  x: number;
  z: number;
  rotationY: number;
}

export interface ExplosivePodEntity {
  id: string;
  x: number;
  z: number;
  exploded: boolean;
  detonatingAt: number | null;
}

export interface WindShrineEntity {
  id: string;
  x: number;
  z: number;
  rotationY: number;
  cooldownUntil: number;
}

export interface SmokeCloudEntity {
  id: string;
  x: number;
  z: number;
  radius: number;
  createdAt: number;
  durationMs: number;
}

export interface BearTrapEntity {
  id: string;
  ownerId: string;
  x: number;
  z: number;
  triggered: boolean;
  triggeredAt: number | null;
  inBush: boolean;
  createdAt: number;
}

export interface AirdropChestEntity {
  id: string;
  x: number;
  z: number;
  opened: boolean;
  spawnedAt: number;
}

export type MeshVfxKind =
  | 'FORGE_UPGRADE'
  | 'DASH_SLASH'
  | 'SOLAR_WHIRLWIND'
  | 'BLIGHT_EXPLOSION';

export interface MeshVfxEntity {
  id: string;
  kind: MeshVfxKind;
  position: [number, number, number];
  yaw: number;
  scale?: number;
  durationMs: number;
  createdAt: number;
}

export interface MudPuddle {
  id: string;
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  radius: number;
}

export interface BossMudPuddle {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  radius: number;
  createdAt: number;
  durationMs: number;
}

export interface FloatingDamage {
  id: string;
  text: string;
  position: [number, number, number];
  color: string;
  isCrit?: boolean;
  isLevelUp?: boolean;
  isHeal?: boolean;
  createdAt: number;
}

export interface SlashVfx {
  id: string;
  position: [number, number, number];
  yaw: number;
  range: number;
  color: string;
  comboStep: number;
  createdAt: number;
}

export interface RingVfx {
  id: string;
  position: [number, number, number];
  maxRadius: number;
  color: string;
  durationMs: number;
  createdAt: number;
}

export type GameMode = 'SOLO' | 'COOP' | 'PVP';
export type RoomMode = 'COOP' | 'PVP';
export type ConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR';
export type SpectatorCameraMode = 'ISOMETRIC' | 'POV';

export interface PlayerMatchStats {
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  deaths: number;
  deathCause: string | null;
}

export interface PlayerKdaEntry {
  id: string;
  name: string;
  cloakColor: string;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  mobKills: number;
  alive: boolean;
  placement: number | null; // 1 = winner, 2..5 = elimination order
  damageDealt?: number;
  damageTaken?: number;
  healingDone?: number;
  deathCause?: string | null;
  shortId?: number;
}

export interface ToxicFogState {
  active: boolean;
  centerX: number;
  centerZ: number;
  radius: number;
  nextRadius: number;
  phase: number;
  shrinking: boolean;
  elapsedSec: number;
  damagePerSec: number;
}

export interface KillFeedItem {
  id: string;
  text: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  cloakColor: string;
  text: string;
  createdAt: number;
}

export interface RoomPlayerMeta {
  id: string;
  name: string;
  cloakColor: string;
  level: number;
  hp: number;
  maxHp: number;
  isHost: boolean;
  alive?: boolean;
  kills?: number;
  deaths?: number;
  assists?: number;
  mobKills?: number;
  placement?: number | null;
  damageDealt?: number;
  damageTaken?: number;
  healingDone?: number;
  deathCause?: string | null;
  shortId?: number;
}

export interface PublicRoomInfo {
  code: string;
  hostName: string;
  roomMode: RoomMode;
  playerCount: number;
  maxPlayers: number;
  started: boolean;
  difficultyPreset?: DifficultyPreset;
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  roomMode: RoomMode;
  mapSeed: number;
  worldHalfSize?: number;
  started: boolean;
  maxPlayers: number;
  players: RoomPlayerMeta[];
  spawns?: Record<string, [number, number, number]>;
  fogCenter?: [number, number];
  difficultyConfig?: DifficultyConfig;
}

export interface EnemyNetSnapshot {
  id: string;
  kind: EnemyKind;
  name?: string;
  level?: number;
  spawnPos?: [number, number, number];
  position: [number, number, number];
  yaw: number;
  hp: number;
  maxHp: number;
  state: EnemyState;
  isHurt?: boolean;
  hurtFlashUntil?: number;
  isMinion?: boolean;
  arenaId?: string;
}

export interface BossNetSnapshot {
  id: string;
  arenaId: string;
  arenaIndex: number;
  arenaCenter: [number, number];
  name: string;
  active: boolean;
  defeated: boolean;
  phase: number;
  hp: number;
  maxHp: number;
  position: [number, number, number];
  yaw: number;
  state: EnemyState;
  currentSkill: BossSkill;
  telegraphPos: [number, number, number];
  telegraphTargets?: [number, number, number][];
  telegraphRadius: number;
  isHurt?: boolean;
  hurtFlashUntil?: number;
}

export interface DayNightNetState {
  isNight: boolean;
  nightFactor: number;
  remainingSec: number;
  isPermanentDay?: boolean;
}

export interface WorldNetSnapshot {
  enemies: EnemyNetSnapshot[];
  boss?: BossNetSnapshot;
  bosses?: BossNetSnapshot[];
  bossArenas?: BossArena[];
  difficultyConfig?: DifficultyConfig;
  shrineLit: boolean;
  chestOpened: boolean;
  droppedItems?: DroppedItem[];
  fog?: ToxicFogState;
  dayNight?: DayNightNetState;
  explosivePods?: ExplosivePodEntity[];
  windShrines?: WindShrineEntity[];
  smokeClouds?: SmokeCloudEntity[];
  bearTraps?: BearTrapEntity[];
  airdropChests?: AirdropChestEntity[];
}

