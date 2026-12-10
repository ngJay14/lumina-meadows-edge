import { create } from 'zustand';
import { CreatureAssetDefinition } from '../../shared/creatureAssetTypes.mjs';

interface CreatureAssetStoreState {
  creatures: CreatureAssetDefinition[];
  byId: Record<string, CreatureAssetDefinition>;
  version: number;
  loaded: boolean;
  applyCreatures: (list: CreatureAssetDefinition[] | null | undefined, version?: number) => void;
}

export const useCreatureAssetStore = create<CreatureAssetStoreState>((set) => ({
  creatures: [],
  byId: {},
  version: 0,
  loaded: false,

  applyCreatures: (list, version) => {
    const clean = Array.isArray(list) ? list : [];
    const byId: Record<string, CreatureAssetDefinition> = {};
    for (let i = 0; i < clean.length; i++) {
      const item = clean[i];
      if (item && typeof item.id === 'string') {
        byId[item.id] = item;
      }
    }
    set((s) => ({
      creatures: clean,
      byId,
      version: typeof version === 'number' && Number.isFinite(version) ? version : s.version + 1,
      loaded: true,
    }));
  },
}));

export function getLiveCreatureAssets(): CreatureAssetDefinition[] {
  return useCreatureAssetStore.getState().creatures;
}

export function getLiveCreatureAssetById(id?: string | null): CreatureAssetDefinition | undefined {
  if (!id) return undefined;
  return useCreatureAssetStore.getState().byId[id];
}

export function applyLiveCreatureAssets(
  list: CreatureAssetDefinition[] | null | undefined,
  version?: number
): void {
  useCreatureAssetStore.getState().applyCreatures(list, version);
}

export async function fetchAndApplyLiveCreatureAssets(): Promise<CreatureAssetDefinition[]> {
  try {
    const res = await fetch('/api/creature-assets', { cache: 'no-store' });
    if (!res.ok) return getLiveCreatureAssets();
    const data = (await res.json()) as {
      ok?: boolean;
      creatures?: CreatureAssetDefinition[];
      version?: number;
    };
    if (Array.isArray(data?.creatures)) {
      applyLiveCreatureAssets(data.creatures, data.version);
      return data.creatures;
    }
  } catch {
    // Offline fallback keeps cached creatures
  }
  return getLiveCreatureAssets();
}
