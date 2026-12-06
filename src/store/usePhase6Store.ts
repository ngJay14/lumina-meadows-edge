import { create } from 'zustand';
import { localizeText, type LocalizedText } from '../../shared/index.mjs';
import {
  buyStoreOffer,
  claimEventReward,
  fetchEventProgress,
  fetchNpcDialogue,
  type NpcDialoguePayload,
  type PlayerEventProgressRecord,
} from '../net/dbClient';
import { multiplayerClient } from '../net/multiplayerClient';
import { useGameStore } from './useGameStore';
import { usePhase3Store } from './usePhase3Store';
import type { BagItemStack, WeaponData } from '../types/game';

export interface NearbyInteractTarget {
  kind: 'NPC' | 'WORLD_STORE';
  id: string;
  placementId?: string;
  name: LocalizedText;
  storeId?: string | null;
}

export type NpcModalTab = 'DIALOGUE' | 'STORE' | 'REPAIR';

interface Phase6StoreState {
  nearbyTarget: NearbyInteractTarget | null;
  modalOpen: boolean;
  modalTab: NpcModalTab;
  activeNpcPlacementId: string | null;
  activeNpcId: string | null;
  activeStoreId: string | null;
  dialogueLoading: boolean;
  activeDialogue: NpcDialoguePayload | null;
  currentDialogueNodeId: string | null;
  storeBusyOfferId: string | null;
  eventsModalOpen: boolean;
  eventsLoading: boolean;
  eventProgressById: Record<string, PlayerEventProgressRecord>;
  claimingEventId: string | null;

  setNearbyTarget: (target: NearbyInteractTarget | null) => void;
  openNpcInteraction: (placementId: string, npcId: string, storeId?: string | null) => Promise<void>;
  openWorldStore: (storeId: string) => void;
  setModalTab: (tab: NpcModalTab) => void;
  setDialogueNode: (nodeId: string) => void;
  closeNpcOrStoreModal: () => void;
  forceCloseOnPlayerDamage: () => void;
  buyOffer: (storeId: string, offerId: string) => Promise<boolean>;
  setEventsModalOpen: (open: boolean) => void;
  refreshEventProgress: () => Promise<void>;
  claimEvent: (eventId: string) => Promise<boolean>;
}

const dialogueCache = new Map<string, NpcDialoguePayload>();

export const usePhase6Store = create<Phase6StoreState>((set, get) => ({
  nearbyTarget: null,
  modalOpen: false,
  modalTab: 'DIALOGUE',
  activeNpcPlacementId: null,
  activeNpcId: null,
  activeStoreId: null,
  dialogueLoading: false,
  activeDialogue: null,
  currentDialogueNodeId: null,
  storeBusyOfferId: null,
  eventsModalOpen: false,
  eventsLoading: false,
  eventProgressById: {},
  claimingEventId: null,

  setNearbyTarget: (target) => {
    const prev = get().nearbyTarget;
    if (
      prev?.kind === target?.kind &&
      prev?.id === target?.id &&
      prev?.placementId === target?.placementId
    ) {
      return;
    }
    set({ nearbyTarget: target });
  },

  openNpcInteraction: async (placementId, npcId, storeId = null) => {
    const gs = useGameStore.getState();
    if (gs.mode !== 'SOLO') {
      multiplayerClient.sendGameEvent('NPC_INTERACT_START', { placementId, npcId });
    }

    const cached = dialogueCache.get(npcId);
    if (cached) {
      set({
        modalOpen: true,
        modalTab: 'DIALOGUE',
        activeNpcPlacementId: placementId,
        activeNpcId: npcId,
        activeStoreId: storeId ?? cached.storeId ?? null,
        dialogueLoading: false,
        activeDialogue: cached,
        currentDialogueNodeId: cached.dialogueTree?.startNodeId ?? null,
      });
      return;
    }

    set({
      modalOpen: true,
      modalTab: 'DIALOGUE',
      activeNpcPlacementId: placementId,
      activeNpcId: npcId,
      activeStoreId: storeId,
      dialogueLoading: true,
      activeDialogue: null,
      currentDialogueNodeId: null,
    });

    const data = await fetchNpcDialogue(npcId);
    if (data.ok) {
      dialogueCache.set(npcId, data);
      // Only update if user didn't already close or get hit
      if (get().modalOpen && get().activeNpcId === npcId) {
        set({
          dialogueLoading: false,
          activeDialogue: data,
          activeStoreId: storeId ?? data.storeId ?? null,
          currentDialogueNodeId: data.dialogueTree?.startNodeId ?? null,
        });
      }
    } else if (get().modalOpen && get().activeNpcId === npcId) {
      set({ dialogueLoading: false });
    }
  },

  openWorldStore: (storeId) => {
    set({
      modalOpen: true,
      modalTab: 'STORE',
      activeNpcPlacementId: null,
      activeNpcId: null,
      activeStoreId: storeId,
      dialogueLoading: false,
      activeDialogue: null,
      currentDialogueNodeId: null,
    });
  },

  setModalTab: (tab) => set({ modalTab: tab }),
  setDialogueNode: (nodeId) => set({ currentDialogueNodeId: nodeId }),

  closeNpcOrStoreModal: () => {
    const { activeNpcPlacementId, modalOpen } = get();
    if (!modalOpen) return;
    const gs = useGameStore.getState();
    if (gs.mode !== 'SOLO' && activeNpcPlacementId) {
      multiplayerClient.sendGameEvent('NPC_INTERACT_END', { placementId: activeNpcPlacementId });
    }
    set({
      modalOpen: false,
      activeNpcPlacementId: null,
      activeNpcId: null,
      activeStoreId: null,
      dialogueLoading: false,
    });
  },

  forceCloseOnPlayerDamage: () => {
    if (!get().modalOpen) return;
    get().closeNpcOrStoreModal();
    const lang = useGameStore.getState().language === 'en' ? 'en' : 'vi';
    usePhase3Store
      .getState()
      .pushToast(
        lang === 'vi'
          ? 'Đã tự đóng hội thoại/cửa hàng vì bạn vừa chịu sát thương!'
          : 'Dialogue/Store auto-closed because you took damage!',
        'warn'
      );
  },

  buyOffer: async (storeId, offerId) => {
    const gs = useGameStore.getState();
    const lang = gs.language === 'en' ? 'en' : 'vi';
    const mode = gs.mode === 'COOP' ? 'COOP' : 'SOLO';
    set({ storeBusyOfferId: offerId });
    try {
      const res = await buyStoreOffer({ storeId, offerId, mode });
      if (!res.ok) {
        const msg = res.toast
          ? localizeText(res.toast, lang)
          : res.error || (lang === 'vi' ? 'Giao dịch thất bại.' : 'Transaction failed.');
        usePhase3Store.getState().pushToast(msg, 'error');
        return false;
      }

      // Sync updated currencies, bagItems, inventory to local game store
      useGameStore.setState((state) => ({
        player: {
          ...state.player,
          embers:
            res.currencies?.lumina_shard !== undefined
              ? Number(res.currencies.lumina_shard)
              : state.player.embers,
          currencies: res.currencies ? { ...state.player.currencies, ...res.currencies } : state.player.currencies,
          bagItems: Array.isArray(res.bagItems) ? (res.bagItems as BagItemStack[]) : state.player.bagItems,
          inventory: Array.isArray(res.inventory) ? (res.inventory as WeaponData[]) : state.player.inventory,
        },
      }));
      usePhase3Store.getState().recomputeInventoryMetrics();
      usePhase3Store
        .getState()
        .pushToast(
          lang === 'vi' ? 'Giao dịch thành công!' : 'Purchase completed!',
          'success'
        );
      return true;
    } finally {
      set({ storeBusyOfferId: null });
    }
  },

  setEventsModalOpen: (open) => {
    set({ eventsModalOpen: open });
    if (open) {
      void get().refreshEventProgress();
    }
  },

  refreshEventProgress: async () => {
    set({ eventsLoading: true });
    try {
      const res = await fetchEventProgress();
      if (res.ok && Array.isArray(res.progress)) {
        const map: Record<string, PlayerEventProgressRecord> = {};
        for (const row of res.progress) {
          map[row.eventId] = row;
        }
        set({ eventProgressById: map });
      }
    } finally {
      set({ eventsLoading: false });
    }
  },

  claimEvent: async (eventId) => {
    const gs = useGameStore.getState();
    const lang = gs.language === 'en' ? 'en' : 'vi';
    const mode = gs.mode === 'COOP' ? 'COOP' : 'SOLO';
    set({ claimingEventId: eventId });
    try {
      const res = await claimEventReward({ eventId, mode });
      if (!res.ok) {
        const msg = res.toast
          ? localizeText(res.toast, lang)
          : res.error || (lang === 'vi' ? 'Không thể nhận thưởng.' : 'Unable to claim reward.');
        usePhase3Store.getState().pushToast(msg, 'error');
        return false;
      }

      useGameStore.setState((state) => ({
        player: {
          ...state.player,
          embers:
            res.currencies?.lumina_shard !== undefined
              ? Number(res.currencies.lumina_shard)
              : state.player.embers,
          currencies: res.currencies ? { ...state.player.currencies, ...res.currencies } : state.player.currencies,
          bagItems: Array.isArray(res.bagItems) ? (res.bagItems as BagItemStack[]) : state.player.bagItems,
          inventory: Array.isArray(res.inventory) ? (res.inventory as WeaponData[]) : state.player.inventory,
        },
      }));
      usePhase3Store.getState().recomputeInventoryMetrics();
      await get().refreshEventProgress();
      usePhase3Store
        .getState()
        .pushToast(
          lang === 'vi' ? 'Đã nhận thưởng sự kiện!' : 'Event reward claimed!',
          'success'
        );
      return true;
    } finally {
      set({ claimingEventId: null });
    }
  },
}));
