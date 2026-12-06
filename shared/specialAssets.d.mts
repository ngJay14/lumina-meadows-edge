export type SpecialAssetEffectType =
  | 'STEALTH'
  | 'SLOW'
  | 'DAMAGE_HAZARD'
  | 'SPEED_BOOST'
  | 'HEAL_REST'
  | 'BOUNCE_PAD'
  | 'RESOURCE_NODE'
  | 'PUZZLE_TRIGGER'
  | 'PERIODIC_HAZARD';

export const SPECIAL_ASSET_EFFECT_TYPES: readonly SpecialAssetEffectType[];

export interface SpecialAssetEffectConfig {
  effectType: SpecialAssetEffectType;
  radius?: number | null;
  revealOnAttackSec?: number;
  slowMultiplier?: number;
  speedMultiplier?: number;
  damagePerTick?: number;
  damage?: number;
  tickIntervalMs?: number;
  durationMs?: number;
  healPerTick?: number;
  staminaPerTick?: number;
  impulseY?: number;
  impulseForward?: number;
  cooldownMs?: number;
  charges?: number;
  respawnSec?: number;
  puzzleGroup?: string;
  cycleMs?: number;
  activeMs?: number;
  warningMs?: number;
  [key: string]: unknown;
}

export function normalizeSpecialEffect(raw: unknown): SpecialAssetEffectConfig | null;

export function computeScaledSpecialEffectRadius(
  effect: Partial<SpecialAssetEffectConfig>,
  instance: { scale?: number; collider?: Record<string, unknown> | null },
  assetDef?: Record<string, unknown> | null
): number;

export function evaluatePeriodicHazardPhase(
  effect: Partial<SpecialAssetEffectConfig>,
  nowMs: number
): 'IDLE' | 'WARNING' | 'ACTIVE';

export function resolveLootTableEntries(
  lootTable: { id: string; entries?: Array<Record<string, unknown>> } | null | undefined,
  options?: { level?: number; rng?: () => number }
): Array<{ rewardType: string; refId: string; qty: number }>;

export class SpecialAssetRuntime {
  constructor(chunkSize?: number);
  loadInstances(
    spawnedInstances?: Array<Record<string, unknown>>,
    assetDefinitions?: Array<Record<string, unknown>>
  ): void;
  notifyPlayerAttack(playerId: string, nowMs?: number, revealOnAttackSec?: number): number;
  isPlayerStealthRevealed(playerId: string, nowMs?: number): boolean;
  evaluatePlayerAt(
    player: { id: string; x: number; z: number; level?: number },
    nowMs?: number,
    searchRadius?: number
  ): {
    inStealth: boolean;
    inStealthZone: boolean;
    stealthRevealed: boolean;
    stealthRevealSec: number;
    speedMultiplier: number;
    nearbyResourceNode: {
      instanceId: string;
      assetId: string;
      scaledRadius: number;
      remainingCharges: number;
      harvestLootTableId: string | null;
      triggerVfxId: string | null;
    } | null;
    triggeredEvents: Array<Record<string, unknown>>;
  };
  harvestResourceNode(
    player: { id: string; x: number; z: number; level?: number },
    instanceId: string,
    options?: {
      lootTables?: Array<{ id: string; entries?: Array<Record<string, unknown>> }>;
      nowMs?: number;
      rng?: () => number;
    }
  ): Record<string, unknown>;
}
