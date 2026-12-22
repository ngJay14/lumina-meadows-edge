import { create } from 'zustand';
import {
  sanitizeNpcDefinition,
  type NpcBountyQuest,
  type NpcDefinition,
  type NpcServiceKind,
} from '../../shared/npcTypes.mjs';
import { onGameplayEvent } from '../systems/gameplayEventBus';

export interface ActiveNpcQuestProgress {
  questId: string;
  npcId: string;
  progress: number;
  targetCount: number;
  completed: boolean;
  acceptedAt: number;
}

export interface NearbyNpcInfo {
  instanceId: string;
  npcId: string;
  name: { vi: string; en: string };
  role: string;
  colorHex: string;
}

interface NpcStoreState {
  npcs: NpcDefinition[];
  byId: Record<string, NpcDefinition>;
  version: number;
  loaded: boolean;
  nearbyNpc: NearbyNpcInfo | null;
  activeModal: { npcId: string; instanceId: string; initialTab?: NpcServiceKind } | null;
  healCooldownByNpcId: Record<string, number>; // npcId -> readyAtMs
  sessionOfferStockUsed: Record<string, number>; // `${npcId}:${offerId}` -> count
  activeQuests: Record<string, ActiveNpcQuestProgress>; // questId -> progress
  completedQuestIds: string[];

  applyNpcList: (list: unknown[], version?: number) => void;
  setNearbyNpc: (info: NearbyNpcInfo | null) => void;
  openNpcModal: (npcId: string, instanceId: string, initialTab?: NpcServiceKind) => void;
  closeNpcModal: () => void;
  recordNpcHealUsed: (npcId: string, cooldownSec: number) => void;
  getNpcHealRemainingSec: (npcId: string) => number;
  recordOfferPurchase: (npcId: string, offerId: string, qty?: number) => void;
  getOfferStockUsed: (npcId: string, offerId: string) => number;
  acceptQuest: (npcId: string, quest: NpcBountyQuest) => void;
  abandonQuest: (questId: string) => void;
  markQuestClaimed: (questId: string, repeatable: boolean) => void;
  resetSessionNpcState: () => void;
}

export const useNpcStore = create<NpcStoreState>((set, get) => ({
  npcs: [],
  byId: {},
  version: 0,
  loaded: false,
  nearbyNpc: null,
  activeModal: null,
  healCooldownByNpcId: {},
  sessionOfferStockUsed: {},
  activeQuests: {},
  completedQuestIds: [],

  applyNpcList: (list, version) => {
    const clean = (Array.isArray(list) ? list : []).map((raw) => sanitizeNpcDefinition(raw));
    const byId: Record<string, NpcDefinition> = {};
    for (const n of clean) byId[n.id] = n;
    set((s) => ({
      npcs: clean,
      byId,
      version: typeof version === 'number' ? version : s.version + 1,
      loaded: true,
    }));
  },

  setNearbyNpc: (info) => {
    const cur = get().nearbyNpc;
    if (cur?.instanceId === info?.instanceId && cur?.npcId === info?.npcId) return;
    set({ nearbyNpc: info });
  },

  openNpcModal: (npcId, instanceId, initialTab) => {
    set({ activeModal: { npcId, instanceId, initialTab } });
  },

  closeNpcModal: () => {
    set({ activeModal: null });
  },

  recordNpcHealUsed: (npcId, cooldownSec) => {
    const cdMs = Math.max(0, Math.round(cooldownSec)) * 1000;
    set((s) => ({
      healCooldownByNpcId: {
        ...s.healCooldownByNpcId,
        [npcId]: Date.now() + cdMs,
      },
    }));
  },

  getNpcHealRemainingSec: (npcId) => {
    const readyAt = get().healCooldownByNpcId[npcId] || 0;
    const rem = Math.ceil((readyAt - Date.now()) / 1000);
    return Math.max(0, rem);
  },

  recordOfferPurchase: (npcId, offerId, qty = 1) => {
    const key = `${npcId}:${offerId}`;
    set((s) => ({
      sessionOfferStockUsed: {
        ...s.sessionOfferStockUsed,
        [key]: (s.sessionOfferStockUsed[key] || 0) + qty,
      },
    }));
  },

  getOfferStockUsed: (npcId, offerId) => {
    return get().sessionOfferStockUsed[`${npcId}:${offerId}`] || 0;
  },

  acceptQuest: (npcId, quest) => {
    set((s) => {
      if (s.activeQuests[quest.id]) return s;
      return {
        activeQuests: {
          ...s.activeQuests,
          [quest.id]: {
            questId: quest.id,
            npcId,
            progress: 0,
            targetCount: Math.max(1, quest.targetCount),
            completed: false,
            acceptedAt: Date.now(),
          },
        },
      };
    });
  },

  abandonQuest: (questId) => {
    set((s) => {
      const next = { ...s.activeQuests };
      delete next[questId];
      return { activeQuests: next };
    });
  },

  markQuestClaimed: (questId, repeatable) => {
    set((s) => {
      const next = { ...s.activeQuests };
      delete next[questId];
      const completed = repeatable
        ? s.completedQuestIds
        : s.completedQuestIds.includes(questId)
          ? s.completedQuestIds
          : [...s.completedQuestIds, questId];
      return { activeQuests: next, completedQuestIds: completed };
    });
  },

  resetSessionNpcState: () => {
    set({
      nearbyNpc: null,
      activeModal: null,
      healCooldownByNpcId: {},
      sessionOfferStockUsed: {},
      activeQuests: {},
      completedQuestIds: [],
    });
  },
}));

// Wire Gameplay Event Bus -> Quest Progress Tracker (runs once on module load)
function advanceQuestsMatching(
  predicate: (quest: NpcBountyQuest) => boolean,
  delta = 1
): void {
  const st = useNpcStore.getState();
  const entries = Object.values(st.activeQuests);
  if (entries.length === 0) return;

  let changed = false;
  const nextQuests = { ...st.activeQuests };

  for (const prog of entries) {
    if (prog.completed) continue;
    const npc = st.byId[prog.npcId];
    const quest = npc?.quests?.find((q) => q.id === prog.questId);
    if (!quest || !predicate(quest)) continue;

    const nextCount = Math.min(prog.targetCount, prog.progress + delta);
    if (nextCount !== prog.progress) {
      nextQuests[prog.questId] = {
        ...prog,
        progress: nextCount,
        completed: nextCount >= prog.targetCount,
      };
      changed = true;
    }
  }

  if (changed) {
    useNpcStore.setState({ activeQuests: nextQuests });
  }
}

onGameplayEvent('MOB_KILLED', (ev) => {
  advanceQuestsMatching(
    (q) =>
      q.kind === 'KILL_MOB' &&
      (q.targetId === 'ANY' ||
        q.targetId === ev.creatureAssetId ||
        q.targetId === ev.kind)
  );
});

onGameplayEvent('BOSS_DEFEATED', (ev) => {
  advanceQuestsMatching(
    (q) =>
      q.kind === 'KILL_BOSS' &&
      (q.targetId === 'ANY' ||
        q.targetId === ev.bossId ||
        q.targetId === ev.creatureAssetId)
  );
});

onGameplayEvent('ITEM_COLLECTED', (ev) => {
  advanceQuestsMatching(
    (q) =>
      q.kind === 'COLLECT_ITEM' &&
      (q.targetId === 'ANY' || q.targetId === ev.itemId),
    Math.max(1, ev.qty || 1)
  );
});

onGameplayEvent('REGION_ENTERED', (ev) => {
  advanceQuestsMatching(
    (q) => q.kind === 'VISIT_REGION' && q.targetId === ev.regionId,
    1
  );
});

export async function fetchAndApplyLiveNpcs(): Promise<NpcDefinition[]> {
  try {
    const res = await fetch('/api/npcs');
    if (!res.ok) return useNpcStore.getState().npcs;
    const data = await res.json();
    if (data?.ok && Array.isArray(data.npcs)) {
      useNpcStore.getState().applyNpcList(data.npcs, data.version);
      return useNpcStore.getState().npcs;
    }
  } catch (err) {
    console.warn('[useNpcStore] fetchAndApplyLiveNpcs failed:', err);
  }
  return useNpcStore.getState().npcs;
}
