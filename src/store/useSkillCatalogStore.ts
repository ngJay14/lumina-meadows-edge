import { create } from 'zustand';
import {
  BossSkillDefinition,
  BUILTIN_SKILL_DEFINITIONS,
} from '../../shared/bossSkillTypes.mjs';

interface SkillCatalogStoreState {
  skills: BossSkillDefinition[];
  byId: Record<string, BossSkillDefinition>;
  version: number;
  loaded: boolean;
  applySkills: (list: BossSkillDefinition[] | null | undefined, version?: number) => void;
}

function indexSkills(list: BossSkillDefinition[]): Record<string, BossSkillDefinition> {
  const byId: Record<string, BossSkillDefinition> = {};
  for (let i = 0; i < BUILTIN_SKILL_DEFINITIONS.length; i++) {
    const b = BUILTIN_SKILL_DEFINITIONS[i];
    byId[b.id] = b;
  }
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item && typeof item.id === 'string') {
      byId[item.id] = item;
    }
  }
  return byId;
}

export const useSkillCatalogStore = create<SkillCatalogStoreState>((set) => ({
  skills: [...BUILTIN_SKILL_DEFINITIONS],
  byId: indexSkills(BUILTIN_SKILL_DEFINITIONS),
  version: 0,
  loaded: false,

  applySkills: (list, version) => {
    const clean = Array.isArray(list) && list.length > 0 ? list : [...BUILTIN_SKILL_DEFINITIONS];
    set((s) => ({
      skills: clean,
      byId: indexSkills(clean),
      version: typeof version === 'number' && Number.isFinite(version) ? version : s.version + 1,
      loaded: true,
    }));
  },
}));

export function getLiveSkills(): BossSkillDefinition[] {
  return useSkillCatalogStore.getState().skills;
}

export function getLiveSkillById(id?: string | null): BossSkillDefinition | undefined {
  if (!id) return undefined;
  return useSkillCatalogStore.getState().byId[id];
}

export function applyLiveSkills(
  list: BossSkillDefinition[] | null | undefined,
  version?: number
): void {
  useSkillCatalogStore.getState().applySkills(list, version);
}

export async function fetchAndApplyLiveSkills(): Promise<BossSkillDefinition[]> {
  try {
    const res = await fetch('/api/skills', { cache: 'no-store' });
    if (!res.ok) return getLiveSkills();
    const data = (await res.json()) as {
      ok?: boolean;
      skills?: BossSkillDefinition[];
      version?: number;
    };
    if (Array.isArray(data?.skills)) {
      applyLiveSkills(data.skills, data.version);
      return data.skills;
    }
  } catch {
    // Offline fallback keeps built-in & cached skills
  }
  return getLiveSkills();
}
