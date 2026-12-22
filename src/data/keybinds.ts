// Single Source of Truth for PC/Laptop Keybinds (read by HUD, Utility Drawer, Keybind Sheet & Tutorial)

export interface KeybindEntry {
  id: string;
  keyLabel: string;
  category: 'COMBAT' | 'UTILITY';
  label: { vi: string; en: string };
}

export const KEYBIND_ENTRIES: KeybindEntry[] = [
  // Combat & Movement
  { id: 'move', keyLabel: 'WASD', category: 'COMBAT', label: { vi: 'Di chuyển', en: 'Move' } },
  { id: 'sprint', keyLabel: 'Shift', category: 'COMBAT', label: { vi: 'Chạy nhanh', en: 'Sprint' } },
  { id: 'dodge', keyLabel: 'Space', category: 'COMBAT', label: { vi: 'Né đòn', en: 'Dodge Roll' } },
  { id: 'melee', keyLabel: 'LMB', category: 'COMBAT', label: { vi: 'Đánh vũ khí chính', en: 'Primary Attack' } },
  { id: 'bow', keyLabel: 'RMB / E', category: 'COMBAT', label: { vi: 'Dùng vũ khí phụ', en: 'Secondary Weapon' } },
  { id: 'skills', keyLabel: '1 – 4', category: 'COMBAT', label: { vi: 'Kỹ năng nhân vật', en: 'Character Skills' } },
  { id: 'weaponArt', keyLabel: 'R', category: 'COMBAT', label: { vi: 'Tuyệt kỹ vũ khí', en: 'Weapon Art' } },
  { id: 'potion', keyLabel: 'Q', category: 'COMBAT', label: { vi: 'Uống bình máu', en: 'Health Potion' } },
  { id: 'stamina', keyLabel: 'C', category: 'COMBAT', label: { vi: 'Hồi thể lực', en: 'Stamina Item' } },
  { id: 'tactical', keyLabel: 'G', category: 'COMBAT', label: { vi: 'Dùng đạo cụ', en: 'Tactical Gadget' } },
  { id: 'torch', keyLabel: 'T', category: 'COMBAT', label: { vi: 'Thắp đuốc', en: 'Light Torch' } },
  { id: 'interact', keyLabel: 'F', category: 'COMBAT', label: { vi: 'Nhặt / Mở / Cứu', en: 'Interact / Loot' } },

  // Utility & Menus (consolidated into Quick Utility Drawer)
  { id: 'utility', keyLabel: 'U', category: 'UTILITY', label: { vi: 'Mở Khay Tiện Ích', en: 'Quick Utility Menu' } },
  { id: 'inventory', keyLabel: 'I / Tab', category: 'UTILITY', label: { vi: 'Kho đồ', en: 'Inventory Bag' } },
  { id: 'hero', keyLabel: 'H', category: 'UTILITY', label: { vi: 'Tủ Nhân Vật & Skin', en: 'Hero & Skin Locker' } },
  { id: 'forge', keyLabel: 'B', category: 'UTILITY', label: { vi: 'Cửa hàng & Bàn rèn', en: 'Store & Forge' } },
  { id: 'map', keyLabel: 'M', category: 'UTILITY', label: { vi: 'Bản đồ thế giới', en: 'World Map' } },
  { id: 'mute', keyLabel: 'N', category: 'UTILITY', label: { vi: 'Tắt / Bật âm thanh', en: 'Mute / Unmute Audio' } },
  { id: 'drop', keyLabel: 'X', category: 'UTILITY', label: { vi: 'Vứt vũ khí đang cầm', en: 'Drop Held Weapon' } },
  { id: 'chat', keyLabel: 'Enter', category: 'UTILITY', label: { vi: 'Chat phòng', en: 'Room Chat' } },
  { id: 'help', keyLabel: 'F1', category: 'UTILITY', label: { vi: 'Bảng phím tắt', en: 'Keybinds Cheat-Sheet' } },
  { id: 'pause', keyLabel: 'Esc', category: 'UTILITY', label: { vi: 'Tạm dừng / Đóng', en: 'Pause / Close' } },
];
