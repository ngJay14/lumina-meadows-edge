export type KeybindLanguage = 'vi' | 'en';

/**
 * Single Source of Truth for ALL player keyboard controls across:
 * - Gameplay Hotbar (`HUD.tsx`)
 * - Bottom-right Controls Hints (`HUD.tsx`)
 * - Tutorial Coach (`TutorialOverlay.tsx` & `src/i18n/translations.ts`)
 * - Inventory / Emote / World Map modals (`InventoryModal.tsx`, `Phase3HudWidgets.tsx`)
 * - Runtime input handlers (`Player.tsx`, `HUD.tsx`, `Phase3HudWidgets.tsx`)
 *
 * Never hardcode key labels in UI or tutorial copy — always read from `KEYBINDS`.
 */
export interface KeybindDef {
  id: string;
  /** Primary display label shown on Hotbar badges, Hints, and Tutorial */
  label: string;
  /** Optional alternate key label (e.g. Tab for Inventory, RMB for Bow) */
  altLabel?: string;
  /** KeyboardEvent.code value(s) handled by runtime listeners */
  codes: readonly string[];
  /** Bilingual action name */
  name: { vi: string; en: string };
}

export const KEYBINDS = {
  MOVE: {
    id: 'MOVE',
    label: 'WASD',
    altLabel: '↑↓←→',
    codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
    name: { vi: 'Di chuyển', en: 'Move' },
  },
  MELEE: {
    id: 'MELEE',
    label: 'LMB',
    codes: ['Mouse0'],
    name: { vi: 'Cận chiến', en: 'Melee' },
  },
  BOW: {
    id: 'BOW',
    label: 'E',
    altLabel: 'RMB',
    codes: ['KeyE'],
    name: { vi: 'Cung', en: 'Bow' },
  },
  WEAPON_ART: {
    id: 'WEAPON_ART',
    label: 'R',
    codes: ['KeyR'],
    name: { vi: 'Tuyệt kỹ', en: 'Weapon Art' },
  },
  TACTICAL: {
    id: 'TACTICAL',
    label: 'G',
    codes: ['KeyG'],
    name: { vi: 'Chiến thuật', en: 'Tactical' },
  },
  TORCH: {
    id: 'TORCH',
    label: 'T',
    codes: ['KeyT'],
    name: { vi: 'Đuốc', en: 'Torch' },
  },
  POTION: {
    id: 'POTION',
    label: 'Q',
    altLabel: '1',
    codes: ['KeyQ', 'Digit1'],
    name: { vi: 'Bình máu', en: 'Potion' },
  },
  FORGE: {
    id: 'FORGE',
    label: 'B',
    altLabel: 'F',
    codes: ['KeyB'],
    name: { vi: 'Bàn rèn', en: 'Forge' },
  },
  INVENTORY: {
    id: 'INVENTORY',
    label: 'I',
    altLabel: 'Tab',
    codes: ['KeyI', 'Tab'],
    name: { vi: 'Túi đồ', en: 'Bag' },
  },
  DODGE: {
    id: 'DODGE',
    label: 'Space',
    codes: ['Space'],
    name: { vi: 'Lộn né', en: 'Dodge' },
  },
  INTERACT: {
    id: 'INTERACT',
    label: 'F',
    codes: ['KeyF'],
    name: { vi: 'Nhặt / Mở', en: 'Loot / Open' },
  },
  WORLD_MAP: {
    id: 'WORLD_MAP',
    label: 'M',
    codes: ['KeyM'],
    name: { vi: 'Bản đồ', en: 'World Map' },
  },
  EMOTE: {
    id: 'EMOTE',
    label: 'V',
    codes: ['KeyV'],
    name: { vi: 'Biểu cảm', en: 'Emote' },
  },
  PAUSE: {
    id: 'PAUSE',
    label: 'Esc',
    codes: ['Escape'],
    name: { vi: 'Tạm dừng', en: 'Pause' },
  },
} as const satisfies Record<string, KeybindDef>;

export type KeybindAction = keyof typeof KEYBINDS;

export function getKeybindLabel(action: KeybindAction, opts?: { isPvp?: boolean; withAlt?: boolean }): string {
  if (action === 'FORGE' && opts?.isPvp) {
    return KEYBINDS.INTERACT.label;
  }
  const def = KEYBINDS[action];
  if (opts?.withAlt && 'altLabel' in def && def.altLabel) {
    return `${def.label} / ${def.altLabel}`;
  }
  return def.label;
}

export function getKeybindName(action: KeybindAction, language: KeybindLanguage): string {
  return language === 'en' ? KEYBINDS[action].name.en : KEYBINDS[action].name.vi;
}

export function matchesKeybind(action: KeybindAction, code: string): boolean {
  return (KEYBINDS[action].codes as readonly string[]).includes(code);
}
