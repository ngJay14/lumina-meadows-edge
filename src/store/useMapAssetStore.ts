import { create } from 'zustand';
import { MapAssetDefinition } from '../../shared/mapAssetTypes.mjs';

interface MapAssetStoreState {
  assets: MapAssetDefinition[];
  byId: Record<string, MapAssetDefinition>;
  version: number;
  loaded: boolean;
  applyAssets: (list: MapAssetDefinition[] | null | undefined, version?: number) => void;
}

export const useMapAssetStore = create<MapAssetStoreState>((set) => ({
  assets: [],
  byId: {},
  version: 0,
  loaded: false,

  applyAssets: (list, version) => {
    const clean = Array.isArray(list) ? list : [];
    const byId: Record<string, MapAssetDefinition> = {};
    for (let i = 0; i < clean.length; i++) {
      const item = clean[i];
      if (item && typeof item.id === 'string') {
        byId[item.id] = item;
      }
    }
    set((s) => ({
      assets: clean,
      byId,
      version: typeof version === 'number' && Number.isFinite(version) ? version : s.version + 1,
      loaded: true,
    }));
  },
}));

export function getLiveMapAssets(): MapAssetDefinition[] {
  return useMapAssetStore.getState().assets;
}

export function getLiveMapAssetById(id: string): MapAssetDefinition | undefined {
  return useMapAssetStore.getState().byId[id];
}

export function applyLiveMapAssets(list: MapAssetDefinition[] | null | undefined, version?: number): void {
  useMapAssetStore.getState().applyAssets(list, version);
}

export async function fetchAndApplyLiveMapAssets(): Promise<MapAssetDefinition[]> {
  try {
    const res = await fetch('/api/map-assets', { cache: 'no-store' });
    if (!res.ok) return getLiveMapAssets();
    const data = (await res.json()) as {
      ok?: boolean;
      assets?: MapAssetDefinition[];
      version?: number;
    };
    if (Array.isArray(data?.assets)) {
      applyLiveMapAssets(data.assets, data.version);
      return data.assets;
    }
  } catch {
    // Offline fallback keeps cached assets
  }
  return getLiveMapAssets();
}
