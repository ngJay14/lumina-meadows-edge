import { create } from 'zustand';
import {
  sanitizeCharacterGender,
  type CharacterDefinition,
  type CharacterGender,
  type CharacterSkinDefinition,
  type SkillVfxPreset,
  type SkinExchangeLocation,
} from '../../shared/characterTypes.mjs';
import {
  apiAcquireSkin,
  apiSelectCharacter,
  apiSelectGender,
  apiSelectSkin,
  fetchPlayerCharacterProfile,
  fetchPublicCharacterCatalog,
} from '../net/characterClient';

const STORAGE_CHAR_KEY = 'lumina_selected_char_v1';
const STORAGE_SKINS_KEY = 'lumina_selected_skins_v1';
const STORAGE_GENDERS_KEY = 'lumina_selected_genders_v1';

function readLocalSelection(): {
  charId: string;
  skins: Record<string, string>;
  genders: Record<string, CharacterGender>;
} {
  try {
    const charId = localStorage.getItem(STORAGE_CHAR_KEY) || 'char_swordsman';
    const skins = JSON.parse(localStorage.getItem(STORAGE_SKINS_KEY) || '{}');
    const rawGenders = JSON.parse(localStorage.getItem(STORAGE_GENDERS_KEY) || '{}');
    const genders: Record<string, CharacterGender> = {};
    if (rawGenders && typeof rawGenders === 'object') {
      for (const [k, v] of Object.entries(rawGenders)) {
        genders[k] = sanitizeCharacterGender(v, 'MALE');
      }
    }
    return {
      charId,
      skins: skins && typeof skins === 'object' ? skins : {},
      genders,
    };
  } catch {
    return { charId: 'char_swordsman', skins: {}, genders: {} };
  }
}

function writeLocalSelection(
  charId: string,
  skins: Record<string, string>,
  genders: Record<string, CharacterGender>
) {
  try {
    localStorage.setItem(STORAGE_CHAR_KEY, charId);
    localStorage.setItem(STORAGE_SKINS_KEY, JSON.stringify(skins));
    localStorage.setItem(STORAGE_GENDERS_KEY, JSON.stringify(genders));
  } catch {
    /* ignore */
  }
}

export interface ActiveCharSkillCast {
  slot: number;
  clip: string;
  startedAt: number;
  durationMs: number;
  vfxColorHex: string;
}

export interface ActiveSkillVfxEvent {
  id: string;
  preset: Exclude<SkillVfxPreset, 'AUTO' | 'NONE'>;
  casterX: number;
  casterZ: number;
  casterYaw: number;
  vfxColorHex: string;
  radius: number;
  length: number;
  angleDeg: number;
  offsetZ: number;
  projectileCount: number;
  createdAt: number;
  expiresAt: number;
}

interface CharacterStoreState {
  characters: CharacterDefinition[];
  skins: CharacterSkinDefinition[];
  loaded: boolean;
  lockerOpen: boolean;
  selectedCharacterId: string;
  selectedSkins: Record<string, string>;
  selectedGenders: Record<string, CharacterGender>;
  unlockedCharacterIds: string[];
  unlockedSkinIds: string[];
  /** Epoch ms when each skill slot (0..3) comes off cooldown */
  skillCooldownUntil: [number, number, number, number];
  /** Currently playing character skill animation for local player */
  activeSkillCast: ActiveCharSkillCast | null;
  /** Short-lived concrete 3D character skill VFX in world space */
  worldSkillVfx: ActiveSkillVfxEvent[];
  /** Persistent 3D character skill fields (Heal/Buff/Slow/DoT/Vortex zones) synced with gameRefs */
  skillFieldVersion: number;

  setLockerOpen: (open: boolean) => void;
  loadCatalogAndProfile: (profileId?: string) => Promise<void>;
  applyLiveCatalog: (characters: CharacterDefinition[], skins: CharacterSkinDefinition[]) => void;
  selectCharacter: (characterId: string, profileId?: string) => Promise<{ ok: boolean; error?: string }>;
  selectSkin: (characterId: string, skinId: string, profileId?: string) => Promise<{ ok: boolean; error?: string }>;
  selectGender: (
    characterId: string,
    gender: CharacterGender,
    profileId?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  acquireSkin: (params: {
    skinId: string;
    method: 'SHOP' | 'EXCHANGE';
    location: SkinExchangeLocation;
    saveMode?: 'SOLO' | 'COOP';
    profileId?: string;
    clientGold?: number;
    clientItemBag?: Record<string, number>;
  }) => Promise<{ ok: boolean; remainingGold?: number; itemBag?: Record<string, number>; error?: string }>;
  setSkillCooldown: (slotIndex: number, untilMs: number) => void;
  resetSkillCooldowns: () => void;
  setActiveSkillCast: (cast: ActiveCharSkillCast | null) => void;
  pushWorldSkillVfx: (vfx: ActiveSkillVfxEvent) => void;
  pruneWorldSkillVfx: (nowMs: number) => void;
  bumpSkillFieldVersion: () => void;
}

const initialLocal = readLocalSelection();

export const useCharacterStore = create<CharacterStoreState>((set, get) => ({
  characters: [],
  skins: [],
  loaded: false,
  lockerOpen: false,
  selectedCharacterId: initialLocal.charId,
  selectedSkins: initialLocal.skins,
  selectedGenders: {
    char_swordsman: 'MALE',
    char_rogue: 'MALE',
    char_mage: 'MALE',
    char_ranger: 'FEMALE',
    ...initialLocal.genders,
  },
  unlockedCharacterIds: ['char_swordsman', 'char_rogue', 'char_mage', 'char_ranger'],
  unlockedSkinIds: ['skin_swordsman_default', 'skin_rogue_default', 'skin_mage_default', 'skin_ranger_default'],
  skillCooldownUntil: [0, 0, 0, 0],
  activeSkillCast: null,
  worldSkillVfx: [],
  skillFieldVersion: 0,

  setLockerOpen: (open) => set({ lockerOpen: open }),

  loadCatalogAndProfile: async (profileId) => {
    const [catRes, profRes] = await Promise.all([
      fetchPublicCharacterCatalog(),
      fetchPlayerCharacterProfile(profileId),
    ]);

    const nextChars = catRes.ok && Array.isArray(catRes.characters) ? catRes.characters : get().characters;
    const nextSkins = catRes.ok && Array.isArray(catRes.skins) ? catRes.skins : get().skins;

    let selectedCharacterId = profRes.ok && profRes.profile?.selectedCharacterId
      ? profRes.profile.selectedCharacterId
      : get().selectedCharacterId;

    // If current selected character is disabled or missing, fall back to first enabled character
    if (nextChars.length > 0 && !nextChars.some((c) => c.id === selectedCharacterId && c.isEnabled)) {
      selectedCharacterId = nextChars.find((c) => c.isEnabled)?.id || nextChars[0].id;
    }

    const unlockedSkinIds = profRes.ok && profRes.profile?.unlockedSkinIds
      ? profRes.profile.unlockedSkinIds
      : nextSkins.filter((s) => s.isDefault || s.acquisition?.mode === 'FREE').map((s) => s.id);
    const unlockedSkinSet = new Set(unlockedSkinIds);

    // Strictly enforce per-user skin ownership: never keep a skin from localStorage that this user does not own!
    const rawSelectedSkins = {
      ...get().selectedSkins,
      ...(profRes.ok && profRes.profile?.selectedSkins ? profRes.profile.selectedSkins : {}),
    };
    const selectedSkins: Record<string, string> = {};
    for (const ch of nextChars) {
      const candidateId = rawSelectedSkins[ch.id];
      const candidateSkin = nextSkins.find((s) => s.id === candidateId && s.characterId === ch.id);
      const isOwnedCandidate =
        candidateSkin &&
        (candidateSkin.isDefault ||
          candidateSkin.acquisition?.mode === 'FREE' ||
          unlockedSkinSet.has(candidateSkin.id));
      if (isOwnedCandidate && candidateSkin) {
        selectedSkins[ch.id] = candidateSkin.id;
      } else {
        const defSkin =
          nextSkins.find((s) => s.id === ch.defaultSkinId && s.characterId === ch.id) ||
          nextSkins.find((s) => s.characterId === ch.id && s.isDefault) ||
          nextSkins.find((s) => s.characterId === ch.id && unlockedSkinSet.has(s.id));
        if (defSkin) selectedSkins[ch.id] = defSkin.id;
      }
    }

    const unlockedCharacterIds = profRes.ok && profRes.profile?.unlockedCharacterIds
      ? profRes.profile.unlockedCharacterIds
      : nextChars.filter((c) => c.unlockConfig?.mode === 'FREE').map((c) => c.id);

    const rawGenders = {
      ...get().selectedGenders,
      ...(profRes.ok && profRes.profile?.selectedGenders ? profRes.profile.selectedGenders : {}),
    };
    const selectedGenders: Record<string, CharacterGender> = {};
    for (const ch of nextChars) {
      selectedGenders[ch.id] = sanitizeCharacterGender(
        rawGenders[ch.id],
        ch.defaultGender || (ch.archetype === 'RANGER' ? 'FEMALE' : 'MALE')
      );
    }

    writeLocalSelection(selectedCharacterId, selectedSkins, selectedGenders);

    set({
      characters: nextChars,
      skins: nextSkins,
      loaded: true,
      selectedCharacterId,
      selectedSkins,
      selectedGenders,
      unlockedCharacterIds,
      unlockedSkinIds,
    });

    // Always reconcile player equipped weapons immediately once the catalog & active character are loaded
    const activeChar = nextChars.find((c) => c.id === selectedCharacterId) || nextChars[0] || null;
    if (activeChar) {
      void import('./useGameStore').then(({ useGameStore }) => {
        useGameStore.getState().reconcileWeaponsForCharacter(activeChar);
      });
    }
  },

  applyLiveCatalog: (characters, skins) => {
    const enabledChars = characters.filter((c) => c.isEnabled);
    const enabledSkins = skins.filter((s) => s.isEnabled);
    let selId = get().selectedCharacterId;
    if (enabledChars.length > 0 && !enabledChars.some((c) => c.id === selId)) {
      selId = enabledChars[0].id;
    }
    const nextGenders: Record<string, CharacterGender> = { ...get().selectedGenders };
    for (const ch of enabledChars) {
      if (!nextGenders[ch.id]) {
        nextGenders[ch.id] = sanitizeCharacterGender(
          ch.defaultGender,
          ch.archetype === 'RANGER' ? 'FEMALE' : 'MALE'
        );
      }
    }
    set({
      characters: enabledChars,
      skins: enabledSkins,
      selectedCharacterId: selId,
      selectedGenders: nextGenders,
      loaded: true,
    });
    const activeChar = enabledChars.find((c) => c.id === selId) || enabledChars[0] || null;
    if (activeChar) {
      void import('./useGameStore').then(({ useGameStore }) => {
        useGameStore.getState().reconcileWeaponsForCharacter(activeChar);
      });
    }
  },

  selectCharacter: async (characterId, profileId) => {
    const ch = get().characters.find((c) => c.id === characterId);
    if (!ch || !ch.isEnabled) {
      return { ok: false, error: 'Nhân vật này hiện không khả dụng.' };
    }
    const res = await apiSelectCharacter(characterId, profileId);
    if (!res.ok) return res;
    const nextSkins = { ...get().selectedSkins };
    if (!nextSkins[characterId] && ch.defaultSkinId) {
      nextSkins[characterId] = ch.defaultSkinId;
    }
    const nextGenders = { ...get().selectedGenders };
    if (!nextGenders[characterId]) {
      nextGenders[characterId] = sanitizeCharacterGender(
        ch.defaultGender,
        ch.archetype === 'RANGER' ? 'FEMALE' : 'MALE'
      );
    }
    writeLocalSelection(characterId, nextSkins, nextGenders);
    set({ selectedCharacterId: characterId, selectedSkins: nextSkins, selectedGenders: nextGenders });
    // Reconcile player equipped Primary/Secondary weapons to match the newly selected character's weaponConfig
    void import('./useGameStore').then(({ useGameStore }) => {
      useGameStore.getState().reconcileWeaponsForCharacter(ch);
    });
    return { ok: true };
  },

  selectSkin: async (characterId, skinId, profileId) => {
    const st = get();
    const targetSkin = st.skins.find((s) => s.id === skinId && s.characterId === characterId);
    if (!targetSkin || !targetSkin.isEnabled) {
      return { ok: false, error: 'Skin này hiện không khả dụng.' };
    }
    const owned =
      targetSkin.isDefault ||
      targetSkin.acquisition?.mode === 'FREE' ||
      st.unlockedSkinIds.includes(targetSkin.id);
    if (!owned) {
      return { ok: false, error: 'Skin này đang bị khóa — bạn cần mua hoặc trao đổi để mở khóa.' };
    }
    const res = await apiSelectSkin(characterId, skinId, profileId);
    if (!res.ok) return res;
    const nextSkins = { ...get().selectedSkins, [characterId]: skinId };
    writeLocalSelection(get().selectedCharacterId, nextSkins, get().selectedGenders);
    set({ selectedSkins: nextSkins });
    return { ok: true };
  },

  selectGender: async (characterId, gender, profileId) => {
    const cleanGender = sanitizeCharacterGender(gender, 'MALE');
    const nextGenders = { ...get().selectedGenders, [characterId]: cleanGender };
    writeLocalSelection(get().selectedCharacterId, get().selectedSkins, nextGenders);
    set({ selectedGenders: nextGenders });
    const res = await apiSelectGender(characterId, cleanGender, profileId);
    return res.ok ? { ok: true } : res;
  },

  acquireSkin: async (params) => {
    const res = await apiAcquireSkin(params);
    if (!res.ok) return res;
    const nextUnlocked = [...new Set([...get().unlockedSkinIds, params.skinId])];
    set({ unlockedSkinIds: nextUnlocked });
    return res;
  },

  setSkillCooldown: (slotIndex, untilMs) => {
    const arr = [...get().skillCooldownUntil] as [number, number, number, number];
    if (slotIndex >= 0 && slotIndex < 4) {
      arr[slotIndex] = untilMs;
      set({ skillCooldownUntil: arr });
    }
  },

  resetSkillCooldowns: () => set({ skillCooldownUntil: [0, 0, 0, 0], activeSkillCast: null }),
  bumpSkillFieldVersion: () => set((s) => ({ skillFieldVersion: s.skillFieldVersion + 1 })),

  setActiveSkillCast: (cast) => set({ activeSkillCast: cast }),

  pushWorldSkillVfx: (vfx) =>
    set((s) => ({ worldSkillVfx: [...s.worldSkillVfx.slice(-8), vfx] })),

  pruneWorldSkillVfx: (nowMs) =>
    set((s) => {
      if (s.worldSkillVfx.length === 0) return s;
      const kept = s.worldSkillVfx.filter((f) => f.expiresAt > nowMs);
      return kept.length === s.worldSkillVfx.length ? s : { worldSkillVfx: kept };
    }),
}));

export function getActiveCharacterDef(state = useCharacterStore.getState()): CharacterDefinition | null {
  return (
    state.characters.find((c) => c.id === state.selectedCharacterId) ||
    state.characters[0] ||
    null
  );
}

export function getActiveSkinDef(
  characterId?: string,
  state = useCharacterStore.getState()
): CharacterSkinDefinition | null {
  const chId = characterId || state.selectedCharacterId;
  const skinId = state.selectedSkins[chId];
  return (
    state.skins.find((s) => s.id === skinId) ||
    state.skins.find((s) => s.characterId === chId && s.isDefault) ||
    state.skins.find((s) => s.characterId === chId) ||
    null
  );
}

export function getActiveGender(
  characterId?: string,
  state = useCharacterStore.getState()
): CharacterGender {
  const chId = characterId || state.selectedCharacterId;
  const stored = state.selectedGenders[chId];
  if (stored === 'MALE' || stored === 'FEMALE') return stored;
  const ch = state.characters.find((c) => c.id === chId);
  return sanitizeCharacterGender(ch?.defaultGender, ch?.archetype === 'RANGER' ? 'FEMALE' : 'MALE');
}
