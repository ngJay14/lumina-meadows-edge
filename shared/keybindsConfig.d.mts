export type KeybindCategory = 'MOVEMENT' | 'COMBAT' | 'SURVIVAL' | 'UI';

export type KeybindActionId =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'sprint'
  | 'dodge'
  | 'secondaryAttack'
  | 'weaponArt'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'skill4'
  | 'healPotion'
  | 'staminaItem'
  | 'tacticalItem'
  | 'torch'
  | 'interact'
  | 'dropWeapon'
  | 'inventory'
  | 'forge'
  | 'worldMap'
  | 'quickDrawer'
  | 'characterLocker'
  | 'muteAudio';

export interface KeybindBinding {
  primary: string;
  secondary: string;
}

export type KeybindsConfig = Record<KeybindActionId, KeybindBinding>;

export interface KeybindActionMeta {
  id: KeybindActionId;
  category: KeybindCategory;
  label: { vi: string; en: string };
  desc: { vi: string; en: string };
  defaultPrimary: string;
  defaultSecondary: string;
}

export declare const KEYBIND_CATEGORIES: KeybindCategory[];
export declare const KEYBIND_CATEGORY_META: Record<KeybindCategory, { vi: string; en: string }>;
export declare const KEYBIND_ACTION_META: KeybindActionMeta[];
export declare const KEYBIND_ACTION_IDS: KeybindActionId[];

export declare function buildDefaultKeybindsConfig(): KeybindsConfig;
export declare function sanitizeKeybindsConfig(raw: unknown): KeybindsConfig;
export declare function matchesKeybind(
  code: string,
  actionId: KeybindActionId,
  keybinds: KeybindsConfig | null | undefined
): boolean;
export declare function formatKeyCodeLabel(code: string): string;
export declare function getKeybindLabel(
  actionId: KeybindActionId,
  keybinds: KeybindsConfig | null | undefined,
  includeSecondary?: boolean
): string;
export declare function findKeybindConflicts(
  keybinds: KeybindsConfig | null | undefined
): Record<string, KeybindActionId[]>;
