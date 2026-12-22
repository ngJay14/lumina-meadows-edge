/**
 * Single Source of Truth for Dynamic In-Game Control Keybinds (Client + Server + Admin Console).
 * Stored inside `game_config.keybinds` in PostgreSQL and synced live via WebSocket GAME_CONFIG_UPDATED.
 */

export const KEYBIND_CATEGORIES = ['MOVEMENT', 'COMBAT', 'SURVIVAL', 'UI'];

export const KEYBIND_CATEGORY_META = {
  MOVEMENT: { vi: 'Di Chuyển & Né', en: 'Movement & Dodge' },
  COMBAT: { vi: 'Chiến Đấu & Kỹ Năng', en: 'Combat & Skills' },
  SURVIVAL: { vi: 'Vật Phẩm & Tương Tác', en: 'Items & Interaction' },
  UI: { vi: 'Giao Diện & Tiện Ích', en: 'UI & Utilities' },
};

export const KEYBIND_ACTION_META = [
  // MOVEMENT
  { id: 'moveUp', category: 'MOVEMENT', label: { vi: 'Đi Lên', en: 'Move Up' }, desc: { vi: 'Di chuyển lên phía trên màn hình', en: 'Move upward' }, defaultPrimary: 'KeyW', defaultSecondary: 'ArrowUp' },
  { id: 'moveDown', category: 'MOVEMENT', label: { vi: 'Đi Xuống', en: 'Move Down' }, desc: { vi: 'Di chuyển xuống phía dưới màn hình', en: 'Move downward' }, defaultPrimary: 'KeyS', defaultSecondary: 'ArrowDown' },
  { id: 'moveLeft', category: 'MOVEMENT', label: { vi: 'Đi Trái', en: 'Move Left' }, desc: { vi: 'Di chuyển sang trái / Chuyển góc nhìn khán giả', en: 'Move left / Prev spectator' }, defaultPrimary: 'KeyA', defaultSecondary: 'ArrowLeft' },
  { id: 'moveRight', category: 'MOVEMENT', label: { vi: 'Đi Phải', en: 'Move Right' }, desc: { vi: 'Di chuyển sang phải / Chuyển góc nhìn khán giả', en: 'Move right / Next spectator' }, defaultPrimary: 'KeyD', defaultSecondary: 'ArrowRight' },
  { id: 'sprint', category: 'MOVEMENT', label: { vi: 'Chạy Nhanh (Sprint)', en: 'Sprint' }, desc: { vi: 'Giữ để chạy nhanh (tốn thể lực)', en: 'Hold to sprint (drains stamina)' }, defaultPrimary: 'ShiftLeft', defaultSecondary: 'ShiftRight' },
  { id: 'dodge', category: 'MOVEMENT', label: { vi: 'Lộn Né (Dodge)', en: 'Dodge Roll' }, desc: { vi: 'Lộn né nhanh theo hướng di chuyển', en: 'Quick dodge roll' }, defaultPrimary: 'Space', defaultSecondary: '' },
  // COMBAT
  { id: 'secondaryAttack', category: 'COMBAT', label: { vi: 'Vũ Khí Phụ (Giữ ngắm)', en: 'Secondary Attack' }, desc: { vi: 'Giữ để ngắm, thả để bắn cung / dùng vũ khí phụ (cùng Chuột Phải)', en: 'Hold to aim secondary weapon (alongside RMB)' }, defaultPrimary: 'KeyE', defaultSecondary: '' },
  { id: 'weaponArt', category: 'COMBAT', label: { vi: 'Tuyệt Kỹ Vũ Khí', en: 'Weapon Art' }, desc: { vi: 'Giữ để ngắm, thả để tung tuyệt kỹ vũ khí Hiếm+', en: 'Hold to aim and cast Rare+ Weapon Art' }, defaultPrimary: 'KeyR', defaultSecondary: '' },
  { id: 'skill1', category: 'COMBAT', label: { vi: 'Kỹ Năng Nhân Vật 1', en: 'Character Skill 1' }, desc: { vi: 'Giữ để ngắm, thả để tung Kỹ năng ô 1', en: 'Hold to aim and cast Skill slot 1' }, defaultPrimary: 'Digit1', defaultSecondary: '' },
  { id: 'skill2', category: 'COMBAT', label: { vi: 'Kỹ Năng Nhân Vật 2', en: 'Character Skill 2' }, desc: { vi: 'Giữ để ngắm, thả để tung Kỹ năng ô 2', en: 'Hold to aim and cast Skill slot 2' }, defaultPrimary: 'Digit2', defaultSecondary: '' },
  { id: 'skill3', category: 'COMBAT', label: { vi: 'Kỹ Năng Nhân Vật 3', en: 'Character Skill 3' }, desc: { vi: 'Giữ để ngắm, thả để tung Kỹ năng ô 3', en: 'Hold to aim and cast Skill slot 3' }, defaultPrimary: 'Digit3', defaultSecondary: '' },
  { id: 'skill4', category: 'COMBAT', label: { vi: 'Kỹ Năng Nhân Vật 4 (Chiêu Cuối)', en: 'Character Skill 4 (Ultimate)' }, desc: { vi: 'Giữ để ngắm, thả để tung Kỹ năng ô 4', en: 'Hold to aim and cast Skill slot 4' }, defaultPrimary: 'Digit4', defaultSecondary: '' },
  // SURVIVAL
  { id: 'healPotion', category: 'SURVIVAL', label: { vi: 'Uống Bình Máu', en: 'Health Potion' }, desc: { vi: 'Hồi ngay 40% HP tối đa', en: 'Instantly restore 40% Max HP' }, defaultPrimary: 'KeyQ', defaultSecondary: '' },
  { id: 'staminaItem', category: 'SURVIVAL', label: { vi: 'Uống Bình Thể Lực', en: 'Stamina Potion' }, desc: { vi: 'Hồi Thể Lực nhanh (dùng được ngay cả khi đang bơi)', en: 'Restore Stamina (usable even while swimming)' }, defaultPrimary: 'KeyC', defaultSecondary: '' },
  { id: 'tacticalItem', category: 'SURVIVAL', label: { vi: 'Vật Phẩm Chiến Thuật', en: 'Tactical Item' }, desc: { vi: 'Ném Bom Khói hoặc đặt Bẫy Gấu', en: 'Throw Smoke Bomb or place Bear Trap' }, defaultPrimary: 'KeyG', defaultSecondary: '' },
  { id: 'torch', category: 'SURVIVAL', label: { vi: 'Thắp Đuốc Soi Đêm', en: 'Light Torch' }, desc: { vi: 'Thắp đuốc mở rộng tầm nhìn ban đêm', en: 'Light a torch for night vision' }, defaultPrimary: 'KeyT', defaultSecondary: '' },
  { id: 'interact', category: 'SURVIVAL', label: { vi: 'Tương Tác / Nhặt Đồ / Cứu', en: 'Interact / Pickup / Revive' }, desc: { vi: 'Nhặt đồ, mở rương, vào cổng dịch chuyển, giữ để cứu đồng đội', en: 'Pick up loot, open chests, use portals, hold to revive' }, defaultPrimary: 'KeyF', defaultSecondary: '' },
  { id: 'dropWeapon', category: 'SURVIVAL', label: { vi: 'Thả Vũ Khí Đang Cầm', en: 'Drop Equipped Weapon' }, desc: { vi: 'Thả vũ khí đang cầm ra đất để chia sẻ hoặc giải phóng ô túi', en: 'Drop equipped weapon on the ground' }, defaultPrimary: 'KeyX', defaultSecondary: '' },
  // UI
  { id: 'inventory', category: 'UI', label: { vi: 'Mở Túi Đồ & Bách Khoa', en: 'Inventory & Codex' }, desc: { vi: 'Mở/đóng cửa sổ Túi đồ và Bách Khoa vật phẩm', en: 'Toggle Inventory & Item Codex' }, defaultPrimary: 'KeyI', defaultSecondary: 'Tab' },
  { id: 'forge', category: 'UI', label: { vi: 'Mở Bàn Rèn / Cửa Hàng', en: 'Forge & Shop' }, desc: { vi: 'Mở giao diện Rèn vũ khí, Đổi Ma Thạch & Cửa Hàng', en: 'Toggle Forge & Shop modal' }, defaultPrimary: 'KeyB', defaultSecondary: '' },
  { id: 'worldMap', category: 'UI', label: { vi: 'Mở Bản Đồ Thế Giới', en: 'World Map' }, desc: { vi: 'Mở/đóng bản đồ toàn cảnh thế giới', en: 'Toggle full World Map' }, defaultPrimary: 'KeyM', defaultSecondary: '' },
  { id: 'quickDrawer', category: 'UI', label: { vi: 'Ngăn Tiện Ích Nhanh', en: 'Quick Utility Drawer' }, desc: { vi: 'Mở/đóng thanh công cụ nhanh', en: 'Toggle Quick Utility Drawer' }, defaultPrimary: 'KeyU', defaultSecondary: '' },
  { id: 'characterLocker', category: 'UI', label: { vi: 'Kho Nhân Vật & Skin', en: 'Character & Skin Locker' }, desc: { vi: 'Mở tủ chọn Nhân Vật, Giới tính & Trang phục', en: 'Toggle Character & Skin Locker' }, defaultPrimary: 'KeyH', defaultSecondary: '' },
  { id: 'muteAudio', category: 'UI', label: { vi: 'Bật / Tắt Âm Thanh', en: 'Mute / Unmute Audio' }, desc: { vi: 'Tắt hoặc bật toàn bộ âm thanh game', en: 'Toggle game audio mute' }, defaultPrimary: 'KeyN', defaultSecondary: '' },
];

export const KEYBIND_ACTION_IDS = KEYBIND_ACTION_META.map((m) => m.id);

const VALID_CODE_RE = /^[A-Za-z0-9]{1,24}$/;
const DISALLOWED_CODES = new Set(['Escape', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight']);

function cleanCode(raw, fallback) {
  if (raw === '') return '';
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (DISALLOWED_CODES.has(trimmed)) return fallback;
  if (!VALID_CODE_RE.test(trimmed)) return fallback;
  return trimmed;
}

export function buildDefaultKeybindsConfig() {
  const out = {};
  for (let i = 0; i < KEYBIND_ACTION_META.length; i++) {
    const m = KEYBIND_ACTION_META[i];
    out[m.id] = { primary: m.defaultPrimary, secondary: m.defaultSecondary };
  }
  return out;
}

export function sanitizeKeybindsConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (let i = 0; i < KEYBIND_ACTION_META.length; i++) {
    const m = KEYBIND_ACTION_META[i];
    const entry = src[m.id];
    if (entry && typeof entry === 'object') {
      const primary = cleanCode(entry.primary, m.defaultPrimary) || m.defaultPrimary;
      let secondary = cleanCode(entry.secondary, m.defaultSecondary);
      if (secondary === primary) secondary = '';
      out[m.id] = { primary, secondary };
    } else if (typeof entry === 'string') {
      const primary = cleanCode(entry, m.defaultPrimary) || m.defaultPrimary;
      out[m.id] = { primary, secondary: m.defaultSecondary === primary ? '' : m.defaultSecondary };
    } else {
      out[m.id] = { primary: m.defaultPrimary, secondary: m.defaultSecondary };
    }
  }
  return out;
}

export function matchesKeybind(code, actionId, keybinds) {
  if (!code || !keybinds) return false;
  const slot = keybinds[actionId];
  if (!slot) return false;
  return code === slot.primary || (slot.secondary !== '' && code === slot.secondary);
}

const SPECIAL_KEY_LABELS = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  Backspace: 'Bksp',
  ShiftLeft: 'Shift',
  ShiftRight: 'R-Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'R-Ctrl',
  AltLeft: 'Alt',
  AltRight: 'R-Alt',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
};

export function formatKeyCodeLabel(code) {
  if (!code) return '—';
  if (SPECIAL_KEY_LABELS[code]) return SPECIAL_KEY_LABELS[code];
  if (code.startsWith('Key') && code.length === 4) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  return code;
}

export function getKeybindLabel(actionId, keybinds, includeSecondary = false) {
  const slot = keybinds?.[actionId];
  if (!slot) return '—';
  const p = formatKeyCodeLabel(slot.primary);
  if (includeSecondary && slot.secondary) {
    return `${p}/${formatKeyCodeLabel(slot.secondary)}`;
  }
  return p;
}

export function findKeybindConflicts(keybinds) {
  const codeToActions = {};
  for (let i = 0; i < KEYBIND_ACTION_META.length; i++) {
    const id = KEYBIND_ACTION_META[i].id;
    const slot = keybinds?.[id];
    if (!slot) continue;
    for (const code of [slot.primary, slot.secondary]) {
      if (!code) continue;
      if (!codeToActions[code]) codeToActions[code] = [];
      if (!codeToActions[code].includes(id)) codeToActions[code].push(id);
    }
  }
  const conflicts = {};
  for (const [code, actions] of Object.entries(codeToActions)) {
    if (actions.length > 1) {
      conflicts[code] = actions;
    }
  }
  return conflicts;
}
