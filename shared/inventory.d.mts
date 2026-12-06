import type { LocalizedText } from './i18n.mjs';

export const LOW_DURABILITY_THRESHOLD: number;
export const FULL_BAG_TOAST: Readonly<LocalizedText>;

export function buildWeaponBrokenToast(itemNameI18n: LocalizedText | string): LocalizedText;

export function computeMaxInventorySlots(params?: {
  characterBaseSlots?: number | null;
  globalDefaultSlots?: number;
  maxInventorySlotsCap?: number;
  bonusInventorySlots?: number;
}): number;

export function countUsedInventorySlots(
  weapons?: ReadonlyArray<unknown>,
  bagItems?: ReadonlyArray<{ qty?: number }>
): number;

export function canAcquireInventoryItem(params: {
  usedSlots: number;
  maxSlots: number;
  bagItems?: ReadonlyArray<{ itemId: string; qty: number }>;
  itemId: string;
  stackable?: boolean;
  maxStack?: number;
  qty?: number;
}): {
  ok: boolean;
  canMergeIntoExisting: boolean;
  mergeQty: number;
  newSlotsNeeded: number;
  reason: 'INVENTORY_FULL' | null;
  toast: Readonly<LocalizedText> | null;
};

export function isLowDurability(currentDurability: number | undefined, maxDurability: number | undefined): boolean;

export function deductDurability(
  currentDurability: number,
  maxDurability: number,
  lossPerUse?: number
): {
  currentDurability: number;
  maxDurability: number;
  broken: boolean;
  lowDurability: boolean;
};
