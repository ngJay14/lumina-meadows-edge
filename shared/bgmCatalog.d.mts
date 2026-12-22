export type BgmContext =
  | 'MENU'
  | 'SAFE_ZONE'
  | 'EXPLORE_DAY'
  | 'EXPLORE_NIGHT'
  | 'COMBAT'
  | 'BOSS'
  | 'PVP'
  | 'VICTORY';

export interface BgmLocalizedText {
  vi: string;
  en: string;
}

export interface BgmContextMeta {
  id: BgmContext;
  label: BgmLocalizedText;
  description: BgmLocalizedText;
  icon: string;
  defaultVolume: number;
}

export type BgmTrackSourceType = 'PRESET' | 'BLOB' | 'URL';
export type BgmPlayMode = 'SINGLE' | 'SHUFFLE';

export interface BgmSynthRecipe {
  scale: number[];
  rootHz: number;
  bpm: number;
  bars: number;
  leadWave: 'sine' | 'triangle' | 'saw';
  padWave: 'sine' | 'triangle' | 'saw';
  bassWave: 'sine' | 'triangle' | 'saw';
  percussion: 'NONE' | 'LIGHT' | 'DRUMS' | 'WAR_DRUMS' | 'HEARTBEAT' | 'PULSE';
  windAmt: number;
  arpStyle: 'GENTLE' | 'FLOWING' | 'OSTINATO' | 'STACCATO' | 'CHIMES' | 'DRONE';
  seed: number;
}

export interface BgmPresetDef {
  id: string;
  context: BgmContext;
  title: BgmLocalizedText;
  moodTag: string;
  sourceType: 'PRESET';
  presetKey: string;
  synth: BgmSynthRecipe;
}

export interface BgmTrackEntry {
  id: string;
  title: BgmLocalizedText;
  moodTag: string;
  sourceType: BgmTrackSourceType;
  presetKey: string | null;
  blobSha256: string | null;
  url: string | null;
  enabled: boolean;
}

export interface BgmContextPlaylist {
  enabled: boolean;
  playMode: BgmPlayMode;
  /** Seconds between automatic random track switches when playMode === 'SHUFFLE'. 0 = never auto-switch (only changes on game re-entry). */
  shuffleIntervalSec: number;
  volume: number;
  activeTrackId: string;
  tracks: BgmTrackEntry[];
}

export interface AudioBgmConfig {
  masterBgmVolume: number;
  crossfadeMs: number;
  combatHoldSec: number;
  contexts: Record<BgmContext, BgmContextPlaylist>;
}

export declare const BGM_CONTEXTS: BgmContext[];
export declare const BGM_CONTEXT_META: Record<BgmContext, BgmContextMeta>;
export declare const BUILTIN_BGM_PRESETS: BgmPresetDef[];
export declare const BUILTIN_BGM_PRESET_MAP: Map<string, BgmPresetDef>;
export declare function getBuiltinPresetsForContext(context: BgmContext): BgmPresetDef[];
export declare function buildDefaultAudioBgmConfig(): AudioBgmConfig;
export declare function sanitizeAudioBgmConfig(raw: unknown): AudioBgmConfig;
