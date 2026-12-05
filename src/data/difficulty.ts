import { DifficultyConfig, DifficultyPreset } from '../types/game';
import { Language } from '../i18n/translations';
import { getLiveGameConfig } from './gameConfig';

const STORAGE_KEY = 'lumina_difficulty_v1';

export const DIFFICULTY_PRESETS: Record<
  Exclude<DifficultyPreset, 'CUSTOM'>,
  DifficultyConfig
> = {
  EASY: {
    preset: 'EASY',
    enemyHpMult: 0.75,
    enemyAtkMult: 0.75,
    bossHpMult: 0.8,
    bossAtkMult: 0.8,
    bossSpeedMult: 0.9,
    rewardMult: 0.85,
  },
  NORMAL: {
    preset: 'NORMAL',
    enemyHpMult: 1.0,
    enemyAtkMult: 1.0,
    bossHpMult: 1.0,
    bossAtkMult: 1.0,
    bossSpeedMult: 1.0,
    rewardMult: 1.0,
  },
  HARD: {
    preset: 'HARD',
    enemyHpMult: 1.35,
    enemyAtkMult: 1.3,
    bossHpMult: 1.5,
    bossAtkMult: 1.35,
    bossSpeedMult: 1.15,
    rewardMult: 1.3,
  },
  NIGHTMARE: {
    preset: 'NIGHTMARE',
    enemyHpMult: 1.8,
    enemyAtkMult: 1.65,
    bossHpMult: 2.2,
    bossAtkMult: 1.7,
    bossSpeedMult: 1.25,
    rewardMult: 1.75,
  },
};

export const DIFFICULTY_META: Record<
  DifficultyPreset,
  {
    label: Record<Language, string>;
    badgeCls: string;
    activeCls: string;
  }
> = {
  EASY: {
    label: { vi: 'Dễ', en: 'Easy' },
    badgeCls: 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200',
    activeCls: 'bg-emerald-800/90 border-emerald-400 text-emerald-50',
  },
  NORMAL: {
    label: { vi: 'Thường', en: 'Normal' },
    badgeCls: 'bg-sky-500/20 border-sky-400/55 text-sky-200',
    activeCls: 'bg-sky-800/90 border-sky-400 text-sky-50',
  },
  HARD: {
    label: { vi: 'Khó', en: 'Hard' },
    badgeCls: 'bg-orange-500/20 border-orange-400/60 text-orange-200',
    activeCls: 'bg-orange-800/90 border-orange-400 text-orange-50',
  },
  NIGHTMARE: {
    label: { vi: 'Ác Mộng', en: 'Nightmare' },
    badgeCls: 'bg-rose-600/25 border-rose-400/70 text-rose-200',
    activeCls: 'bg-rose-900/95 border-rose-400 text-rose-50',
  },
  CUSTOM: {
    label: { vi: 'Tùy chỉnh', en: 'Custom' },
    badgeCls: 'bg-purple-500/25 border-purple-400/65 text-purple-200',
    activeCls: 'bg-purple-800/90 border-purple-400 text-purple-50',
  },
};

export function clampMult(v: number, min = 0.5, max = 3.0): number {
  const n = Number.isFinite(v) ? v : 1.0;
  return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
}

export function computeCustomRewardMult(cfg: {
  enemyHpMult: number;
  enemyAtkMult: number;
  bossHpMult: number;
  bossAtkMult: number;
  bossSpeedMult: number;
}): number {
  const avg =
    (cfg.enemyHpMult +
      cfg.enemyAtkMult +
      cfg.bossHpMult +
      cfg.bossAtkMult +
      cfg.bossSpeedMult) /
    5;
  return clampMult(avg, 0.6, 2.5);
}

export function sanitizeDifficultyConfig(raw: unknown): DifficultyConfig {
  if (!raw || typeof raw !== 'object') return { ...DIFFICULTY_PRESETS.NORMAL };
  const obj = raw as Partial<DifficultyConfig>;
  const preset = obj.preset;
  if (preset && preset !== 'CUSTOM' && preset in DIFFICULTY_PRESETS) {
    return { ...DIFFICULTY_PRESETS[preset] };
  }
  const enemyHpMult = clampMult(Number(obj.enemyHpMult ?? 1));
  const enemyAtkMult = clampMult(Number(obj.enemyAtkMult ?? 1));
  const bossHpMult = clampMult(Number(obj.bossHpMult ?? 1));
  const bossAtkMult = clampMult(Number(obj.bossAtkMult ?? 1));
  const bossSpeedMult = clampMult(Number(obj.bossSpeedMult ?? 1));
  const rewardMult =
    typeof obj.rewardMult === 'number' && Number.isFinite(obj.rewardMult)
      ? clampMult(obj.rewardMult, 0.5, 3.0)
      : computeCustomRewardMult({
          enemyHpMult,
          enemyAtkMult,
          bossHpMult,
          bossAtkMult,
          bossSpeedMult,
        });
  return {
    preset: 'CUSTOM',
    enemyHpMult,
    enemyAtkMult,
    bossHpMult,
    bossAtkMult,
    bossSpeedMult,
    rewardMult,
  };
}

export function loadSavedDifficulty(): DifficultyConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return sanitizeDifficultyConfig(JSON.parse(raw));
    }
  } catch {
    // ignore storage errors
  }
  return { ...DIFFICULTY_PRESETS.NORMAL };
}

export function saveDifficulty(cfg: DifficultyConfig): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export interface ScaledBossStats {
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  maxHp: number;
  attack: number;
  defense: number;
  expReward: number;
  phase2Threshold: number;
  minionCount: number;
}

/**
 * Computes upgraded Boss stats from partySize & DifficultyConfig:
 * - Solo (1p): baseHp = 900, baseAtk = 32, baseDef = 8
 * - Co-op / PvP (>= 2p):
 *     baseHp  = 900 + (partySize - 1) * 350   (2p: 1250 | 3p: 1600 | 4p: 1950 | 5p: 2300)
 *     baseAtk = 32 + (partySize - 1) * 4      (2p: 36   | 3p: 40   | 4p: 44   | 5p: 48)
 *     baseDef = 8 + floor(partySize / 2) * 2  (1p: 8    | 2-3p: 10 | 4-5p: 12)
 * - Phase 2 triggers early at <= 60% HP on HARD / NIGHTMARE or partySize >= 3 (else 50%).
 * - Phase 2 Shadow Slime summons scale: min(5, 1 + partySize).
 */
export function computeScaledBossStats(
  partySize: number,
  difficulty: DifficultyConfig
): ScaledBossStats {
  const eCfg = getLiveGameConfig().enemies;
  const n = Math.max(1, Math.min(5, Math.round(partySize || 1)));
  const baseHp = n === 1 ? eCfg.bossBaseHp : eCfg.bossBaseHp + (n - 1) * eCfg.bossHpPerPlayer;
  const baseAtk = n === 1 ? eCfg.bossBaseAtk : eCfg.bossBaseAtk + (n - 1) * eCfg.bossAtkPerPlayer;
  const baseDef = n === 1 ? 8 : 8 + Math.floor(n / 2) * 2;

  const maxHp = Math.max(200, Math.round(baseHp * difficulty.bossHpMult));
  const attack = Math.max(8, Math.round(baseAtk * difficulty.bossAtkMult));
  const defense = baseDef;
  const expReward = Math.max(100, Math.round(350 * difficulty.rewardMult));
  const isHardPlus =
    difficulty.preset === 'HARD' ||
    difficulty.preset === 'NIGHTMARE' ||
    (difficulty.preset === 'CUSTOM' && (difficulty.bossHpMult >= 1.4 || difficulty.bossAtkMult >= 1.3));
  const phase2Threshold = isHardPlus || n >= 3 ? 0.6 : 0.5;
  const minionCount = Math.min(5, 1 + n);

  return {
    baseHp,
    baseAtk,
    baseDef,
    maxHp,
    attack,
    defense,
    expReward,
    phase2Threshold,
    minionCount,
  };
}

export function getBossArenaCountForMode(
  mode: 'SOLO' | 'COOP' | 'PVP',
  playerCount: number,
  tutorialMode = false
): number {
  if (tutorialMode) return 1;
  const mapCfg = getLiveGameConfig().map;
  if (mode === 'SOLO') {
    return Math.max(1, Math.min(5, Math.round(mapCfg.soloBossCount || 5)));
  }
  if (mode === 'COOP') {
    return Math.max(1, Math.min(5, Math.round(mapCfg.coopBossCount || 5)));
  }
  const n = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  if (n <= 2) return 1;
  if (n <= 4) return 2;
  return 3;
}
