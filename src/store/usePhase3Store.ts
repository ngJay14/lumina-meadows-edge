import { create } from 'zustand';
import {
  buildWeaponBrokenToast,
  canAcquireInventoryItem,
  computeMaxInventorySlots,
  countUsedInventorySlots,
  createStaminaState,
  deductDurability,
  DEFAULT_STAMINA_RULES,
  hasDashIframes,
  isLowDurability,
  localizeText,
  reconcileStamina,
  stepStamina,
  tryConsumeInstantStamina,
  type StaminaRule,
  type StaminaSnapshot,
  type StaminaState,
} from '../../shared/index.mjs';
import {
  getManifestCharacters,
  getManifestGlobalBalance,
  getManifestItems,
  subscribeWorldManifest,
  type CharacterDefinition,
} from '../data/worldManifest';
import { repairInventoryItem, useBagUpgradeItem } from '../net/dbClient';
import { multiplayerClient } from '../net/multiplayerClient';
import { gameRefs } from './gameRefs';
import { useGameStore } from './useGameStore';
import type { BagItemStack, DroppedItem, WeaponData } from '../types/game';

export const EMOTE_CATALOG = [
  { key: 'emote_wave', icon: '👋', label: { vi: 'Vẫy tay', en: 'Wave' } },
  { key: 'emote_cheer', icon: '🎉', label: { vi: 'Ăn mừng', en: 'Cheer' } },
  { key: 'emote_bow', icon: '🙇', label: { vi: 'Cúi chào', en: 'Bow' } },
  { key: 'emote_dance', icon: '💃', label: { vi: 'Nhảy múa', en: 'Dance' } },
  { key: 'emote_sit', icon: '🧘', label: { vi: 'Nghỉ ngơi', en: 'Sit' } },
  { key: 'emote_victory', icon: '⚔️', label: { vi: 'Chiến thắng', en: 'Victory' } },
] as const;

export type EmoteKey = (typeof EMOTE_CATALOG)[number]['key'];

export const FALLBACK_STARTER_CHARACTER: CharacterDefinition = {
  id: 'forest_warden',
  name: { vi: 'Hiệp Sĩ Rừng', en: 'Forest Warden' },
  info: { vi: 'Cân bằng • Kiếm & Cung • 16 ô túi', en: 'Balanced • Sword & Bow • 16 Bag Slots' },
  description: {
    vi: 'Chiến binh linh hoạt thông thạo cả kiếm ngắn lẫn cung tên, sở hữu thể lực dẻo dai.',
    en: 'Versatile ranger skilled with both short sword and bow, boasting resilient stamina.',
  },
  lore: {
    vi: 'Người gác đền cuối cùng của Đồng Cỏ Khởi Nguyên.',
    en: "The last sentinel of Meadow's Edge.",
  },
  defaultSkinId: null,
  baseStats: {
    maxHp: 120,
    baseAtk: 14,
    baseDef: 4,
    moveSpeed: 6.4,
    agility: 12,
    critRate: 0.1,
    critMult: 1.5,
    maxStamina: 100,
    staminaRegenPerSec: 22,
    staminaRegenDelayMs: 750,
    exhaustedLockMs: 1400,
    dashIframeMs: 320,
    baseInventorySlots: 16,
  },
  staminaAnimationRules: [...DEFAULT_STAMINA_RULES],
  innateSkillIds: [],
  startingItemIds: ['rusty-short-sword', 'hunters-shortbow'],
  unlockType: 'FREE',
  isActive: true,
};

export function createUnarmedWeapon(unarmedBaseDamage?: number): WeaponData {
  const gb = getManifestGlobalBalance();
  const dmg = Math.max(1, Number(unarmedBaseDamage ?? gb?.unarmedBaseDamage ?? 6));
  return {
    id: 'unarmed_fists',
    instanceId: 'unarmed_fists',
    itemId: 'unarmed_fists',
    name: 'Unarmed Strike',
    type: 'SWORD',
    rarity: 'COMMON',
    damageBonus: dmg,
    attackSpeedMultiplier: 1.15,
    critChanceBonus: 0.02,
    range: 2.0,
    colorHex: '#e2e8f0',
    hasDurability: false,
    maxDurability: 0,
    currentDurability: 0,
    isUnarmed: true,
  };
}

// Mutable zero-allocation stamina state for 60fps useFrame ticks
export const liveStaminaState: StaminaState = createStaminaState(FALLBACK_STARTER_CHARACTER.baseStats);
let liveStaminaRules: readonly StaminaRule[] = FALLBACK_STARTER_CHARACTER.staminaAnimationRules;
let lastStaminaUiSyncAt = 0;
let lastStaminaNetSyncAt = 0;
let toastSeq = 1;

export interface Phase3Toast {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'error' | 'success';
}

interface Phase3StoreState {
  selectedCharacterId: string;
  activeCharacter: CharacterDefinition;
  stamina: number;
  maxStamina: number;
  staminaExhausted: boolean;
  dashIframeActive: boolean;
  emoteWheelOpen: boolean;
  activeEmote: { key: string; startedAt: number } | null;
  remoteEmotes: Record<string, { key: string; startedAt: number }>;
  maxInventorySlots: number;
  usedInventorySlots: number;
  lowDurabilityWarning: boolean;
  toast: Phase3Toast | null;

  pushToast: (text: string, tone?: Phase3Toast['tone']) => void;
  clearToast: () => void;
  setEmoteWheelOpen: (open: boolean) => void;
  selectCharacter: (characterId: string, opts?: { applyStartingItems?: boolean }) => void;
  triggerInstantStamina: (actionKey: string, weaponOverride?: Record<string, number> | null) => boolean;
  tickStamina: (
    rawDt: number,
    activePerSecAction: string | null,
    isStunned: boolean,
    weaponOverride?: Record<string, number> | null
  ) => { activeActionAllowed: boolean; becameExhausted: boolean; cancelledByStun: boolean };
  reconcileServerStamina: (snapshot: StaminaSnapshot) => void;
  hasActiveDashIframe: (nowMs?: number) => boolean;
  triggerEmote: (emoteKey: string) => void;
  applyRemoteEmote: (playerId: string, emoteKey: string) => void;
  consumeWeaponDurability: (slot: 'MELEE' | 'BOW') => void;
  applyDurabilityDelta: (delta: {
    itemInstanceId: string;
    currentDurability: number;
    maxDurability: number;
    broken: boolean;
    breakVfxId?: string | null;
  }) => void;
  recomputeInventoryMetrics: () => { usedSlots: number; maxSlots: number; lowDurability: boolean };
  canAcquireDroppedItem: (item: DroppedItem) => { ok: boolean; reason: string | null };
  dropWeaponToGround: (weaponId: string) => boolean;
  dropBagItemToGround: (itemId: string, qty: number) => boolean;
  grantPickedUpBagItem: (item: DroppedItem) => void;
  repairDurableWeapon: (targetInstanceId: string, repairItemId: string, atNpcOrStore?: boolean) => Promise<boolean>;
  consumeBagUpgrade: (bagItemId: string) => Promise<boolean>;
}

function getLang(): 'vi' | 'en' {
  return useGameStore.getState().language === 'en' ? 'en' : 'vi';
}

function resolveCharacterById(id: string): CharacterDefinition {
  const list = getManifestCharacters();
  const found = list.find((c) => c.id === id && c.isActive !== false);
  if (found) return found;
  return list.find((c) => c.isActive !== false) ?? FALLBACK_STARTER_CHARACTER;
}

function buildStarterWeaponsForCharacter(charDef: CharacterDefinition): {
  melee: WeaponData;
  bow: WeaponData;
  weapons: WeaponData[];
} {
  const items = getManifestItems();
  const weapons: WeaponData[] = [];
  for (const itemId of charDef.startingItemIds || []) {
    const def = items.find((i) => i.id === itemId && i.itemType === 'WEAPON');
    if (!def) continue;
    const isBow = def.weaponClass === 'BOW';
    const w: WeaponData = {
      id: `${def.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      instanceId: `${def.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      itemId: def.id,
      name: def.name.en || def.id,
      type: isBow ? 'BOW' : def.weaponClass === 'GREATSWORD' ? 'GREATSWORD' : 'SWORD',
      rarity: def.rarity,
      damageBonus: Number(def.stats?.damage ?? (isBow ? 14 : 12)),
      attackSpeedMultiplier: Number(def.stats?.attackSpeed ?? 1.0),
      critChanceBonus: Number(def.stats?.critBonus ?? 0.05),
      range: Number(def.stats?.range ?? (isBow ? 16 : 2.5)),
      colorHex: String(def.stats?.colorHex ?? (isBow ? '#b45309' : '#94a3b8')),
      hasDurability: def.hasDurability,
      maxDurability: def.hasDurability ? def.maxDurability : 0,
      currentDurability: def.hasDurability ? def.maxDurability : 0,
      durabilityLossPerUse: def.durabilityLossPerUse,
      breakVfxId: def.breakVfxId,
      skinId: def.defaultSkinId,
      staminaCostOverride: def.staminaCostOverride,
    };
    weapons.push(w);
  }
  const melee = weapons.find((w) => w.type !== 'BOW') ?? useGameStore.getState().player.equippedMelee;
  const bow = weapons.find((w) => w.type === 'BOW') ?? useGameStore.getState().player.equippedBow;
  return { melee, bow, weapons };
}

export const usePhase3Store = create<Phase3StoreState>((set, get) => ({
  selectedCharacterId: FALLBACK_STARTER_CHARACTER.id,
  activeCharacter: FALLBACK_STARTER_CHARACTER,
  stamina: liveStaminaState.current,
  maxStamina: liveStaminaState.max,
  staminaExhausted: false,
  dashIframeActive: false,
  emoteWheelOpen: false,
  activeEmote: null,
  remoteEmotes: {},
  maxInventorySlots: 16,
  usedInventorySlots: 2,
  lowDurabilityWarning: false,
  toast: null,

  pushToast: (text, tone = 'info') => {
    const id = ++toastSeq;
    set({ toast: { id, text, tone } });
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (get().toast?.id === id) set({ toast: null });
      }, 3600);
    }
  },

  clearToast: () => set({ toast: null }),

  setEmoteWheelOpen: (open) => set({ emoteWheelOpen: open }),

  selectCharacter: (characterId, opts = {}) => {
    const charDef = resolveCharacterById(characterId);
    const nextStamina = createStaminaState(charDef.baseStats);
    Object.assign(liveStaminaState, nextStamina);
    liveStaminaRules =
      Array.isArray(charDef.staminaAnimationRules) && charDef.staminaAnimationRules.length > 0
        ? charDef.staminaAnimationRules
        : DEFAULT_STAMINA_RULES;

    const gs = useGameStore.getState();
    const hpRatio = gs.player.maxHp > 0 ? Math.min(1, gs.player.currentHp / gs.player.maxHp) : 1;
    const nextMaxHp = Math.max(20, charDef.baseStats.maxHp);
    const nextHp = Math.max(1, Math.round(nextMaxHp * hpRatio));

    let nextInventory = gs.player.inventory;
    let nextMelee = gs.player.equippedMelee;
    let nextBow = gs.player.equippedBow;
    if (opts.applyStartingItems) {
      const built = buildStarterWeaponsForCharacter(charDef);
      if (built.weapons.length > 0) {
        nextInventory = built.weapons;
        nextMelee = built.melee;
        nextBow = built.bow;
      }
    }

    useGameStore.setState((s) => ({
      player: {
        ...s.player,
        characterId: charDef.id,
        defaultSkinId: charDef.defaultSkinId,
        baseInventorySlots: charDef.baseStats.baseInventorySlots,
        maxHp: nextMaxHp,
        currentHp: nextHp,
        baseAttack: charDef.baseStats.baseAtk,
        defense: charDef.baseStats.baseDef,
        moveSpeed: charDef.baseStats.moveSpeed,
        critChance: charDef.baseStats.critRate,
        critMultiplier: charDef.baseStats.critMult,
        equippedMelee: nextMelee,
        equippedBow: nextBow,
        inventory: nextInventory,
      },
    }));

    set({
      selectedCharacterId: charDef.id,
      activeCharacter: charDef,
      stamina: liveStaminaState.current,
      maxStamina: liveStaminaState.max,
      staminaExhausted: false,
    });
    get().recomputeInventoryMetrics();

    if (gs.mode !== 'SOLO' && gs.connectionStatus === 'CONNECTED') {
      multiplayerClient.sendGameEvent('CHARACTER_SELECT', {
        characterId: charDef.id,
        defaultSkinId: charDef.defaultSkinId,
        baseStats: charDef.baseStats,
        staminaAnimationRules: charDef.staminaAnimationRules,
        durableItems: nextInventory
          .filter((w) => w.hasDurability || (w.maxDurability ?? 0) > 0)
          .map((w) => ({
            instanceId: w.instanceId || w.id,
            itemId: w.itemId || w.id,
            currentDurability: w.currentDurability ?? w.maxDurability ?? 100,
            maxDurability: w.maxDurability ?? 100,
            durabilityLossPerUse: w.durabilityLossPerUse ?? 1,
            breakVfxId: w.breakVfxId ?? 'vfx_weapon_break',
          })),
      });
    }
  },

  triggerInstantStamina: (actionKey, weaponOverride = null) => {
    const now = performance.now();
    const res = tryConsumeInstantStamina(
      liveStaminaState,
      liveStaminaRules,
      actionKey,
      now,
      weaponOverride
    );
    set({
      stamina: liveStaminaState.current,
      maxStamina: liveStaminaState.max,
      staminaExhausted: liveStaminaState.isExhausted,
      dashIframeActive: hasDashIframes(liveStaminaState, now),
    });

    const gs = useGameStore.getState();
    if (res.ok && gs.mode !== 'SOLO' && gs.connectionStatus === 'CONNECTED') {
      multiplayerClient.sendGameEvent('STAMINA_ACTION', {
        action: actionKey,
        mode: 'INSTANT',
        clientCurrent: liveStaminaState.current,
        clientExhausted: liveStaminaState.isExhausted,
        weaponCostOverride: weaponOverride,
      });
    }
    return res.ok;
  },

  tickStamina: (rawDt, activePerSecAction, isStunned, weaponOverride = null) => {
    const now = performance.now();
    const stepRes = stepStamina(liveStaminaState, {
      rawDt,
      activePerSecAction,
      rules: liveStaminaRules,
      nowMs: now,
      isStunnedOrKnockedBack: isStunned,
      weaponCostOverride: weaponOverride,
    });

    // Throttled React HUD mirror (~20Hz) to avoid React re-render overhead
    if (now - lastStaminaUiSyncAt >= 50 || stepRes.becameExhausted || stepRes.cancelledByStun) {
      lastStaminaUiSyncAt = now;
      const curState = get();
      const nextIframe = hasDashIframes(liveStaminaState, now);
      if (
        Math.abs(curState.stamina - liveStaminaState.current) >= 0.4 ||
        curState.staminaExhausted !== liveStaminaState.isExhausted ||
        curState.dashIframeActive !== nextIframe
      ) {
        set({
          stamina: liveStaminaState.current,
          maxStamina: liveStaminaState.max,
          staminaExhausted: liveStaminaState.isExhausted,
          dashIframeActive: nextIframe,
        });
      }
    }

    // Periodic server sync in Co-op/PvP when actively draining or stunned
    const gs = useGameStore.getState();
    if (
      gs.mode !== 'SOLO' &&
      gs.connectionStatus === 'CONNECTED' &&
      (stepRes.cancelledByStun || (now - lastStaminaNetSyncAt >= 200 && (activePerSecAction || stepRes.becameExhausted)))
    ) {
      lastStaminaNetSyncAt = now;
      multiplayerClient.sendGameEvent('STAMINA_ACTION', {
        action: activePerSecAction,
        mode: 'PER_SEC',
        active: Boolean(activePerSecAction && stepRes.activeActionAllowed),
        isStunned,
        clientCurrent: liveStaminaState.current,
        clientExhausted: liveStaminaState.isExhausted,
      });
    }

    return {
      activeActionAllowed: stepRes.activeActionAllowed,
      becameExhausted: stepRes.becameExhausted,
      cancelledByStun: stepRes.cancelledByStun,
    };
  },

  reconcileServerStamina: (snapshot) => {
    const now = performance.now();
    const res = reconcileStamina(liveStaminaState, snapshot, now);
    if (res.reconciled) {
      set({
        stamina: liveStaminaState.current,
        maxStamina: liveStaminaState.max,
        staminaExhausted: liveStaminaState.isExhausted,
      });
    }
  },

  hasActiveDashIframe: (nowMs = performance.now()) => hasDashIframes(liveStaminaState, nowMs),

  triggerEmote: (emoteKey) => {
    const now = Date.now();
    set({ activeEmote: { key: emoteKey, startedAt: now }, emoteWheelOpen: false });
    const gs = useGameStore.getState();
    if (gs.mode !== 'SOLO' && gs.connectionStatus === 'CONNECTED') {
      multiplayerClient.sendGameEvent('EMOTE', { emoteKey });
    }
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (get().activeEmote?.startedAt === now) {
          set({ activeEmote: null });
        }
      }, 2800);
    }
  },

  applyRemoteEmote: (playerId, emoteKey) => {
    const now = Date.now();
    set((s) => ({
      remoteEmotes: {
        ...s.remoteEmotes,
        [playerId]: { key: emoteKey, startedAt: now },
      },
    }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        const cur = get().remoteEmotes[playerId];
        if (cur && cur.startedAt === now) {
          set((s) => {
            const next = { ...s.remoteEmotes };
            delete next[playerId];
            return { remoteEmotes: next };
          });
        }
      }, 2800);
    }
  },

  consumeWeaponDurability: (slot) => {
    const gs = useGameStore.getState();
    const weapon = slot === 'BOW' ? gs.player.equippedBow : gs.player.equippedMelee;
    if (!weapon || weapon.isUnarmed) return;
    const maxDur = Number(weapon.maxDurability || 0);
    if (!weapon.hasDurability && maxDur <= 0) return;

    const instanceId = weapon.instanceId || weapon.id;
    const curDur = Number(weapon.currentDurability ?? maxDur);
    const loss = Number(weapon.durabilityLossPerUse ?? 1);

    if (gs.mode !== 'SOLO' && gs.connectionStatus === 'CONNECTED') {
      multiplayerClient.sendGameEvent('USE_WEAPON_DURABILITY', {
        itemInstanceId: instanceId,
        itemId: weapon.itemId || weapon.id,
        currentDurability: curDur,
        maxDurability: maxDur,
        lossPerUse: loss,
        breakVfxId: weapon.breakVfxId || 'vfx_weapon_break',
      });
      return;
    }

    const res = deductDurability(curDur, maxDur, loss);
    get().applyDurabilityDelta({
      itemInstanceId: instanceId,
      currentDurability: res.currentDurability,
      maxDurability: res.maxDurability,
      broken: res.broken,
      breakVfxId: res.broken ? weapon.breakVfxId || 'vfx_weapon_break' : null,
    });
  },

  applyDurabilityDelta: (delta) => {
    const gs = useGameStore.getState();
    const idMatch = (w: WeaponData | undefined) =>
      Boolean(w && (w.instanceId === delta.itemInstanceId || w.id === delta.itemInstanceId));

    const brokenWeapon =
      (idMatch(gs.player.equippedMelee) && gs.player.equippedMelee) ||
      (idMatch(gs.player.equippedBow) && gs.player.equippedBow) ||
      gs.player.inventory.find((w) => idMatch(w));

    if (delta.broken) {
      const remainingInv = gs.player.inventory.filter((w) => !idMatch(w));
      const unarmed = createUnarmedWeapon();
      const nextMelee = idMatch(gs.player.equippedMelee)
        ? remainingInv.find((w) => w.type !== 'BOW') ?? unarmed
        : gs.player.equippedMelee;
      const nextBow = idMatch(gs.player.equippedBow)
        ? remainingInv.find((w) => w.type === 'BOW') ?? unarmed
        : gs.player.equippedBow;

      useGameStore.setState((s) => ({
        player: {
          ...s.player,
          inventory: remainingInv,
          equippedMelee: nextMelee,
          equippedBow: nextBow,
        },
      }));

      // Trigger break VFX ring at player position
      const p = gameRefs.playerPosition;
      gs.addRingVfx({ position: [p.x, 0.9, p.z], maxRadius: 2.2, color: '#f97316', durationMs: 650 });

      // Bilingual break toast
      const itemDef = getManifestItems().find((i) => i.id === (brokenWeapon?.itemId || brokenWeapon?.id));
      const toastMsg = buildWeaponBrokenToast(itemDef?.name ?? brokenWeapon?.name ?? 'Weapon');
      get().pushToast(localizeText(toastMsg, getLang()), 'error');
    } else {
      const patch = (w: WeaponData) =>
        idMatch(w)
          ? { ...w, currentDurability: delta.currentDurability, maxDurability: delta.maxDurability }
          : w;
      useGameStore.setState((s) => ({
        player: {
          ...s.player,
          inventory: s.player.inventory.map(patch),
          equippedMelee: patch(s.player.equippedMelee),
          equippedBow: patch(s.player.equippedBow),
        },
      }));
    }

    get().recomputeInventoryMetrics();
  },

  recomputeInventoryMetrics: () => {
    const gs = useGameStore.getState();
    const gb = getManifestGlobalBalance();
    const charDef = get().activeCharacter;
    const maxSlots = computeMaxInventorySlots({
      characterBaseSlots: gs.player.baseInventorySlots ?? charDef.baseStats.baseInventorySlots,
      globalDefaultSlots: gb?.defaultInventorySlots ?? 16,
      maxInventorySlotsCap: gb?.maxInventorySlotsCap ?? 64,
      bonusInventorySlots: gs.player.bonusInventorySlots ?? 0,
    });
    const realWeapons = gs.player.inventory.filter((w) => !w.isUnarmed);
    const bagItems = gs.player.bagItems ?? [];
    const usedSlots = countUsedInventorySlots(realWeapons, bagItems);

    const lowDurability =
      isLowDurability(gs.player.equippedMelee?.currentDurability, gs.player.equippedMelee?.maxDurability) ||
      isLowDurability(gs.player.equippedBow?.currentDurability, gs.player.equippedBow?.maxDurability);

    set({ maxInventorySlots: maxSlots, usedInventorySlots: usedSlots, lowDurabilityWarning: lowDurability });
    return { usedSlots, maxSlots, lowDurability };
  },

  canAcquireDroppedItem: (item) => {
    if (item.type === 'EMBER' || item.type === 'POTION') {
      return { ok: true, reason: null };
    }
    const { usedSlots, maxSlots } = get().recomputeInventoryMetrics();
    const gs = useGameStore.getState();
    const bagItems = gs.player.bagItems ?? [];

    if (item.type === 'WEAPON' && item.weapon) {
      const check = canAcquireInventoryItem({
        usedSlots,
        maxSlots,
        bagItems,
        itemId: item.weapon.itemId || item.weapon.id,
        stackable: false,
        maxStack: 1,
        qty: 1,
      });
      if (!check.ok && check.toast) {
        get().pushToast(localizeText(check.toast, getLang()), 'warn');
      }
      return { ok: check.ok, reason: check.reason };
    }

    const itemDef = getManifestItems().find((i) => i.id === item.itemId);
    const stackable = itemDef ? itemDef.stackable : true;
    const maxStack = itemDef ? itemDef.maxStack : 99;
    const check = canAcquireInventoryItem({
      usedSlots,
      maxSlots,
      bagItems,
      itemId: String(item.itemId || item.id),
      stackable,
      maxStack,
      qty: Number(item.qty ?? item.amount ?? 1),
    });
    if (!check.ok && check.toast) {
      get().pushToast(localizeText(check.toast, getLang()), 'warn');
    }
    return { ok: check.ok, reason: check.reason };
  },

  dropWeaponToGround: (weaponId) => {
    const gs = useGameStore.getState();
    const target = gs.player.inventory.find((w) => w.id === weaponId || w.instanceId === weaponId);
    if (!target || target.isUnarmed) return false;

    const remaining = gs.player.inventory.filter((w) => w.id !== target.id);
    const unarmed = createUnarmedWeapon();
    const nextMelee =
      gs.player.equippedMelee.id === target.id
        ? remaining.find((w) => w.type !== 'BOW') ?? unarmed
        : gs.player.equippedMelee;
    const nextBow =
      gs.player.equippedBow.id === target.id
        ? remaining.find((w) => w.type === 'BOW') ?? unarmed
        : gs.player.equippedBow;

    useGameStore.setState((s) => ({
      player: {
        ...s.player,
        inventory: remaining,
        equippedMelee: nextMelee,
        equippedBow: nextBow,
      },
    }));

    const p = gameRefs.playerPosition;
    const gb = getManifestGlobalBalance();
    const despawnSec = gb?.worldDropDespawnSec ?? 180;

    if (gs.mode !== 'SOLO' && gs.connectionStatus === 'CONNECTED') {
      multiplayerClient.sendGameEvent('DROP_ITEM', {
        type: 'WEAPON',
        itemId: target.itemId || target.id,
        itemType: 'WEAPON',
        skinId: target.skinId || null,
        qty: 1,
        currentDurability: target.currentDurability ?? null,
        maxDurability: target.maxDurability ?? null,
        weapon: target,
        x: p.x,
        z: p.z,
      });
    } else {
      const now = Date.now();
      const angle = Math.random() * Math.PI * 2;
      const drop: DroppedItem = {
        id: `drop-${now}-${Math.random().toString(36).slice(2, 6)}`,
        position: [p.x + Math.cos(angle) * 1.4, 0, p.z + Math.sin(angle) * 1.4],
        spawnOrigin: [p.x, 0.8, p.z],
        type: 'WEAPON',
        itemId: target.itemId || target.id,
        itemType: 'WEAPON',
        skinId: target.skinId || null,
        qty: 1,
        currentDurability: target.currentDurability ?? null,
        maxDurability: target.maxDurability ?? null,
        weapon: { ...target },
        createdAt: now,
        despawnAt: now + despawnSec * 1000,
      };
      useGameStore.setState((s) => ({ droppedItems: [...s.droppedItems, drop] }));
    }

    get().recomputeInventoryMetrics();
    return true;
  },

  dropBagItemToGround: (itemId, qty) => {
    const gs = useGameStore.getState();
    const bagItems = [...(gs.player.bagItems ?? [])];
    const idx = bagItems.findIndex((b) => b.itemId === itemId && b.qty > 0);
    if (idx < 0) return false;
    const dropQty = Math.max(1, Math.min(bagItems[idx].qty, Math.round(qty)));
    const entry = bagItems[idx];

    if (entry.qty - dropQty <= 0) {
      bagItems.splice(idx, 1);
    } else {
      bagItems[idx] = { ...entry, qty: entry.qty - dropQty };
    }

    useGameStore.setState((s) => ({
      player: { ...s.player, bagItems },
    }));

    const itemDef = getManifestItems().find((i) => i.id === itemId);
    const p = gameRefs.playerPosition;
    const gb = getManifestGlobalBalance();
    const despawnSec = gb?.worldDropDespawnSec ?? 180;

    if (gs.mode !== 'SOLO' && gs.connectionStatus === 'CONNECTED') {
      multiplayerClient.sendGameEvent('DROP_ITEM', {
        type: 'ITEM',
        itemId,
        itemType: itemDef?.itemType || 'MATERIAL_MANA_STONE',
        skinId: entry.skinId || itemDef?.defaultSkinId || null,
        qty: dropQty,
        currentDurability: entry.currentDurability ?? null,
        maxDurability: entry.maxDurability ?? null,
        x: p.x,
        z: p.z,
      });
    } else {
      const now = Date.now();
      const angle = Math.random() * Math.PI * 2;
      const drop: DroppedItem = {
        id: `drop-${now}-${Math.random().toString(36).slice(2, 6)}`,
        position: [p.x + Math.cos(angle) * 1.4, 0, p.z + Math.sin(angle) * 1.4],
        spawnOrigin: [p.x, 0.8, p.z],
        type: 'ITEM',
        itemId,
        itemType: itemDef?.itemType || 'MATERIAL_MANA_STONE',
        skinId: entry.skinId || itemDef?.defaultSkinId || null,
        qty: dropQty,
        amount: dropQty,
        currentDurability: entry.currentDurability ?? null,
        maxDurability: entry.maxDurability ?? null,
        createdAt: now,
        despawnAt: now + despawnSec * 1000,
      };
      useGameStore.setState((s) => ({ droppedItems: [...s.droppedItems, drop] }));
    }

    get().recomputeInventoryMetrics();
    return true;
  },

  grantPickedUpBagItem: (item) => {
    const itemId = String(item.itemId || item.id);
    const addQty = Math.max(1, Math.round(Number(item.qty ?? item.amount ?? 1)));
    const itemDef = getManifestItems().find((i) => i.id === itemId);
    const stackable = itemDef ? itemDef.stackable : true;
    const maxStack = itemDef ? itemDef.maxStack : 99;

    const gs = useGameStore.getState();
    const nextBag: BagItemStack[] = [...(gs.player.bagItems ?? [])];
    let remaining = addQty;

    if (stackable) {
      for (let i = 0; i < nextBag.length && remaining > 0; i++) {
        if (nextBag[i].itemId === itemId && nextBag[i].qty < maxStack) {
          const space = maxStack - nextBag[i].qty;
          const add = Math.min(space, remaining);
          nextBag[i] = { ...nextBag[i], qty: nextBag[i].qty + add };
          remaining -= add;
        }
      }
    }
    while (remaining > 0) {
      const chunk = stackable ? Math.min(maxStack, remaining) : 1;
      nextBag.push({
        itemId,
        qty: chunk,
        skinId: item.skinId ?? itemDef?.defaultSkinId ?? null,
        currentDurability: item.currentDurability ?? undefined,
        maxDurability: item.maxDurability ?? undefined,
      });
      remaining -= chunk;
    }

    useGameStore.setState((s) => ({
      player: { ...s.player, bagItems: nextBag },
    }));
    get().recomputeInventoryMetrics();
  },

  repairDurableWeapon: async (targetInstanceId, repairItemId, atNpcOrStore = false) => {
    const gs = useGameStore.getState();
    const mode = gs.mode === 'COOP' ? 'COOP' : 'SOLO';
    const res = await repairInventoryItem({
      mode,
      targetInstanceId,
      repairItemId,
      atNpcOrStore,
    });
    if (!res.ok) {
      get().pushToast(res.error || (getLang() === 'vi' ? 'Không thể sửa chữa.' : 'Repair failed.'), 'error');
      return false;
    }

    // Apply server-confirmed durability & remaining repair qty
    useGameStore.setState((s) => {
      const patchWeapon = (w: WeaponData) =>
        w.instanceId === targetInstanceId || w.id === targetInstanceId
          ? {
              ...w,
              currentDurability: res.currentDurability ?? w.currentDurability,
              maxDurability: res.maxDurability ?? w.maxDurability,
            }
          : w;
      const nextBag = (s.player.bagItems ?? [])
        .map((b) =>
          b.itemId === repairItemId ? { ...b, qty: res.remainingRepairQty ?? Math.max(0, b.qty - 1) } : b
        )
        .filter((b) => b.qty > 0);
      return {
        player: {
          ...s.player,
          inventory: s.player.inventory.map(patchWeapon),
          equippedMelee: patchWeapon(s.player.equippedMelee),
          equippedBow: patchWeapon(s.player.equippedBow),
          bagItems: nextBag,
          currencies: res.currencies ?? s.player.currencies,
        },
      };
    });

    get().recomputeInventoryMetrics();
    get().pushToast(
      getLang() === 'vi'
        ? `Đã sửa chữa độ bền (${res.currentDurability}/${res.maxDurability}).`
        : `Repaired durability (${res.currentDurability}/${res.maxDurability}).`,
      'success'
    );
    return true;
  },

  consumeBagUpgrade: async (bagItemId) => {
    const gs = useGameStore.getState();
    const mode = gs.mode === 'COOP' ? 'COOP' : 'SOLO';
    const res = await useBagUpgradeItem({ mode, bagItemId });
    if (!res.ok) {
      get().pushToast(res.error || (getLang() === 'vi' ? 'Không thể mở rộng túi.' : 'Bag upgrade failed.'), 'error');
      return false;
    }

    useGameStore.setState((s) => ({
      player: {
        ...s.player,
        bonusInventorySlots: res.bonusInventorySlots ?? s.player.bonusInventorySlots,
        bagItems: (s.player.bagItems ?? [])
          .map((b) => (b.itemId === bagItemId ? { ...b, qty: res.remainingQty ?? Math.max(0, b.qty - 1) } : b))
          .filter((b) => b.qty > 0),
      },
    }));
    get().recomputeInventoryMetrics();
    get().pushToast(
      getLang() === 'vi'
        ? `Mở rộng túi đồ thành công! Tối đa ${res.maxSlots} ô.`
        : `Inventory expanded! Max capacity is now ${res.maxSlots} slots.`,
      'success'
    );
    return true;
  },
}));

// Keep activeCharacter & dynamic slot limits automatically synced when manifest loads/updates
if (typeof window !== 'undefined') {
  (window as unknown as { __LUMINA_PHASE3__?: ReturnType<typeof usePhase3Store.getState> }).__LUMINA_PHASE3__ =
    usePhase3Store.getState();
}

subscribeWorldManifest(() => {
  const st = usePhase3Store.getState();
  const resolved = resolveCharacterById(st.selectedCharacterId);
  if (resolved) {
    liveStaminaRules =
      Array.isArray(resolved.staminaAnimationRules) && resolved.staminaAnimationRules.length > 0
        ? resolved.staminaAnimationRules
        : DEFAULT_STAMINA_RULES;
    usePhase3Store.setState({ activeCharacter: resolved });
    st.recomputeInventoryMetrics();
  }
});
