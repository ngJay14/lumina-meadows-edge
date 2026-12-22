import { create } from 'zustand';
import {
  resolveRegionWeatherState,
  sanitizeWeatherPreset,
  WeatherPhase,
  WeatherPresetDefinition,
} from '../../shared/weatherTypes.mjs';
import { sampleLiveBiomeAt } from '../data/worldRegionsStore';

interface WeatherStoreState {
  presets: WeatherPresetDefinition[];
  presetsById: Record<string, WeatherPresetDefinition>;
  version: number;
  loaded: boolean;
  /** Currently active weather preset ID at the local player's position (for HUD display) */
  activeWeatherId: string;
  activeRegionId: string;
  weatherPhase: WeatherPhase;
  phaseRemainingSec: number;
  transitionFactor: number;
  nextWeatherId: string;
  setPresets: (list: WeatherPresetDefinition[], version?: number) => void;
  setActiveWeatherForHud: (
    weatherId: string,
    regionId: string,
    phase?: WeatherPhase,
    phaseRemainingSec?: number,
    transitionFactor?: number,
    nextWeatherId?: string
  ) => void;
}

const FALLBACK_CLEAR = sanitizeWeatherPreset({
  id: 'weather_clear',
  slug: 'weather_clear',
  name: { vi: 'Quang Đãng', en: 'Clear Sky' },
  description: { vi: 'Trời trong nắng nhẹ.', en: 'Clear sunlit skies.' },
  category: 'CLEAR',
  iconKey: 'clear',
  particles: { enabled: false, countHigh: 0, countBalanced: 0, countEco: 0 },
  footprints: { enabled: false },
  isBuiltin: true,
});

function buildMap(list: WeatherPresetDefinition[]): Record<string, WeatherPresetDefinition> {
  const m: Record<string, WeatherPresetDefinition> = {};
  for (const p of list) {
    m[p.id] = p;
  }
  if (!m.weather_clear) {
    m.weather_clear = FALLBACK_CLEAR;
  }
  return m;
}

export const useWeatherStore = create<WeatherStoreState>((set) => ({
  presets: [FALLBACK_CLEAR],
  presetsById: { weather_clear: FALLBACK_CLEAR },
  version: 1,
  loaded: false,
  activeWeatherId: 'weather_clear',
  activeRegionId: 'the_greenwood',
  weatherPhase: 'FIXED',
  phaseRemainingSec: 0,
  transitionFactor: 1.0,
  nextWeatherId: 'weather_clear',
  setPresets: (list, version) =>
    set((s) => ({
      presets: list.length > 0 ? list : [FALLBACK_CLEAR],
      presetsById: buildMap(list),
      version: typeof version === 'number' ? version : s.version + 1,
      loaded: true,
    })),
  setActiveWeatherForHud: (
    weatherId,
    regionId,
    phase = 'FIXED',
    phaseRemainingSec = 0,
    transitionFactor = 1.0,
    nextWeatherId = weatherId
  ) =>
    set((s) => {
      const remRounded = Math.max(0, Math.round(phaseRemainingSec));
      const tfRounded = Math.round(transitionFactor * 20) / 20;
      if (
        s.activeWeatherId === weatherId &&
        s.activeRegionId === regionId &&
        s.weatherPhase === phase &&
        s.phaseRemainingSec === remRounded &&
        s.transitionFactor === tfRounded &&
        s.nextWeatherId === nextWeatherId
      ) {
        return s;
      }
      return {
        activeWeatherId: weatherId,
        activeRegionId: regionId,
        weatherPhase: phase,
        phaseRemainingSec: remRounded,
        transitionFactor: tfRounded,
        nextWeatherId,
      };
    }),
}));

export function getLiveWeatherPresetById(id: string | null | undefined): WeatherPresetDefinition {
  const map = useWeatherStore.getState().presetsById;
  if (id && map[id]) return map[id];
  return map.weather_clear || FALLBACK_CLEAR;
}

export function resolveActiveWeatherAtPosition(
  x: number,
  z: number,
  worldSeed: number,
  elapsedSec: number
): {
  preset: WeatherPresetDefinition;
  regionId: string;
  intensityMult: number;
  phase: WeatherPhase;
  phaseRemainingSec: number;
  transitionFactor: number;
  nextWeatherId: string;
} {
  const b = sampleLiveBiomeAt(x, z);
  const region = b.primaryRegion;
  const resolved = resolveRegionWeatherState(region, worldSeed, elapsedSec);
  const preset = getLiveWeatherPresetById(resolved.weatherId);
  const intensityMult = (region?.weather?.intensityMult ?? 1.0) * resolved.transitionFactor;
  return {
    preset,
    regionId: region?.id || 'the_greenwood',
    intensityMult,
    phase: resolved.phase,
    phaseRemainingSec: resolved.phaseRemainingSec,
    transitionFactor: resolved.transitionFactor,
    nextWeatherId: resolved.nextWeatherId,
  };
}

export async function fetchAndApplyLiveWeatherPresets(): Promise<WeatherPresetDefinition[]> {
  try {
    const res = await fetch('/api/weather-presets', { cache: 'no-store' });
    if (!res.ok) return useWeatherStore.getState().presets;
    const data = (await res.json()) as {
      ok?: boolean;
      presets?: WeatherPresetDefinition[];
      version?: number;
    };
    if (data?.ok && Array.isArray(data.presets)) {
      useWeatherStore.getState().setPresets(data.presets, data.version);
      return data.presets;
    }
  } catch {
    // Offline fallback keeps default clear weather
  }
  return useWeatherStore.getState().presets;
}
