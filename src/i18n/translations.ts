import { PerkId, Rarity, TacticalItemKind, WeaponArtKind, ZoneId } from '../types/game';
import { KEYBINDS } from '../data/keybinds';

export type Language = 'vi' | 'en';

const STORAGE_KEY = 'lumina_language_v1';
const TUTORIAL_DONE_KEY = 'lumina_tutorial_done_v1';

export function loadSavedLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'vi') return saved;
  } catch {
    // ignore storage errors
  }
  return 'vi';
}

export function saveLanguage(lang: Language): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export function hasCompletedTutorial(): boolean {
  try {
    return window.localStorage.getItem(TUTORIAL_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTutorialCompleted(): void {
  try {
    window.localStorage.setItem(TUTORIAL_DONE_KEY, '1');
  } catch {
    // ignore
  }
}

/** Concise inline bilingual helper */
export function tr(lang: Language, vi: string, en: string): string {
  return lang === 'en' ? en : vi;
}

export const ZONE_LABELS_I18N: Record<
  Language,
  Record<ZoneId, { title: string; subtitle: string }>
> = {
  vi: {
    START_CLEARING: { title: 'BÃI CỎ KHỞI ĐẦU', subtitle: 'Vùng An Toàn' },
    MEADOW_ROAD: { title: 'ĐƯỜNG ĐỒNG CỎ', subtitle: 'Rừng Hoang Thì Thầm' },
    SPIRIT_SHRINE: { title: 'ĐỀN THỜ LINH HỒN', subtitle: 'Thánh Địa Cổ Đại' },
  },
  en: {
    START_CLEARING: { title: 'START CLEARING', subtitle: 'Safe Haven' },
    MEADOW_ROAD: { title: 'MEADOW ROAD', subtitle: 'Whispering Wilds' },
    SPIRIT_SHRINE: { title: 'SPIRIT SHRINE', subtitle: 'Ancient Sanctum' },
  },
};

export const RARITY_LABELS_I18N: Record<Language, Record<Rarity, string>> = {
  vi: {
    COMMON: 'Thường',
    RARE: 'Hiếm',
    EPIC: 'Sử Thi',
    LEGENDARY: 'Huyền Thoại',
  },
  en: {
    COMMON: 'Common',
    RARE: 'Rare',
    EPIC: 'Epic',
    LEGENDARY: 'Legendary',
  },
};

export const TACTICAL_TEXT_I18N: Record<
  Language,
  Record<TacticalItemKind, { name: string; desc: string }>
> = {
  vi: {
    SMOKE_BOMB: {
      name: 'Bom Khói',
      desc: 'Tạo màn khói dày bán kính 3.2m trong 5s, tàng hình như bụi rậm để thoát thân hoặc áp sát.',
    },
    BEAR_TRAP: {
      name: 'Bẫy Gấu',
      desc: 'Đặt bẫy tàng hình với đối thủ. Kích hoạt gây 20 sát thương và Trói chân 2s.',
    },
  },
  en: {
    SMOKE_BOMB: {
      name: 'Smoke Bomb',
      desc: 'Deploys a 3.2m smoke cloud for 5s, granting bush-like stealth to escape or ambush.',
    },
    BEAR_TRAP: {
      name: 'Bear Trap',
      desc: 'Places an invisible snare for rivals. Snaps for 20 damage and Roots for 2s.',
    },
  },
};

export const WEAPON_ART_TEXT_I18N: Record<
  Language,
  Record<WeaponArtKind, { name: string; desc: string }>
> = {
  vi: {
    DASH_SLASH: {
      name: 'Lướt Chém Gió',
      desc: 'Lướt nhanh 5m về hướng trỏ, chém xuyên mục tiêu gây 160% sát thương.',
    },
    SOLAR_WHIRLWIND: {
      name: 'Xoáy Lửa Thái Dương',
      desc: 'Xoay 360° bán kính 3.5m, đẩy lùi và gây Thiêu Đốt 3 giây.',
    },
    RADIANT_WAVE: {
      name: 'Sóng Kiếm Quang Minh',
      desc: 'Phóng luồng sóng ánh sáng dài 11m xuyên vật cản, gây sát thương lớn.',
    },
    STARLIGHT_VOLLEY: {
      name: 'Mưa Tên Ánh Sao',
      desc: 'Bắn đồng loạt 3 mũi tên hình quạt (chỉ tốn 1 mũi tên).',
    },
  },
  en: {
    DASH_SLASH: {
      name: 'Dash Slash',
      desc: 'Dash 5m forward, slicing through enemies for 160% damage.',
    },
    SOLAR_WHIRLWIND: {
      name: 'Solar Whirlwind',
      desc: 'Spin 360° in a 3.5m radius, knocking back and Burning foes for 3s.',
    },
    RADIANT_WAVE: {
      name: 'Radiant Wave',
      desc: 'Unleash an 11m piercing wave of light through obstacles for heavy damage.',
    },
    STARLIGHT_VOLLEY: {
      name: 'Starlight Volley',
      desc: 'Fire a fan of 3 starlight arrows at once (costs only 1 arrow).',
    },
  },
};

export const PERK_TEXT_I18N: Record<
  Language,
  Record<PerkId, { name: string; desc: string; tag: string }>
> = {
  vi: {
    MUD_RESIST: {
      name: 'Kháng Lầy',
      desc: 'Giảm 70% hiệu ứng làm chậm từ vũng lầy & bùn Boss.',
      tag: 'CƠ ĐỘNG',
    },
    BUSH_ASSASSIN: {
      name: 'Sát Thủ Bụi Rậm',
      desc: 'Đòn đánh đầu tiên khi đang ẩn thân chắc chắn Chí mạng (100% Crit).',
      tag: 'ÁM SÁT',
    },
    LIFESTEAL: {
      name: 'Hút Máu',
      desc: 'Hồi máu bằng 8% tổng sát thương cận chiến gây ra.',
      tag: 'SINH TỒN',
    },
    WIND_STEP: {
      name: 'Bước Chân Gió',
      desc: 'Sau khi lộn né [Space], tăng +25% tốc chạy trong 2.0s.',
      tag: 'CƠ ĐỘNG',
    },
    BOW_MASTER: {
      name: 'Bậc Thầy Cung Tên',
      desc: 'Giảm 30% thời gian hồi tên & tăng +15% tốc độ bay mũi tên.',
      tag: 'CUNG THỦ',
    },
    LIGHT_ARMOR: {
      name: 'Giáp Ánh Sáng',
      desc: 'Tăng ngay +15% Máu tối đa (kèm hồi lượng máu tăng) & +3 DEF.',
      tag: 'PHÒNG THỦ',
    },
  },
  en: {
    MUD_RESIST: {
      name: 'Mire Strider',
      desc: 'Reduces movement slow from mud puddles & Boss mire by 70%.',
      tag: 'MOBILITY',
    },
    BUSH_ASSASSIN: {
      name: 'Bush Assassin',
      desc: 'Your first attack from stealth is a guaranteed Critical Hit (100% Crit).',
      tag: 'AMBUSH',
    },
    LIFESTEAL: {
      name: 'Vampiric Edge',
      desc: 'Heal for 8% of total melee damage dealt on hit.',
      tag: 'SUSTAIN',
    },
    WIND_STEP: {
      name: 'Wind Step',
      desc: 'After Dodge Roll [Space], gain +25% move speed for 2.0s.',
      tag: 'MOBILITY',
    },
    BOW_MASTER: {
      name: 'Bow Master',
      desc: '30% faster arrow recharge & +15% faster arrow velocity.',
      tag: 'ARCHERY',
    },
    LIGHT_ARMOR: {
      name: 'Radiant Armor',
      desc: 'Instantly gain +15% Max HP (healing the bonus) & +3 Defense.',
      tag: 'DEFENSE',
    },
  },
};

export interface TutorialStepDef {
  id: string;
  category: 'CONTROLS' | 'COMBAT' | 'WORLD' | 'NIGHT' | 'MODES';
  /** DOM `data-tour` target on PC */
  uiTargetPc?: string;
  /** DOM `data-tour` target on Mobile (falls back to uiTargetPc if omitted) */
  uiTargetMobile?: string;
  /** Optional 3D world position to spotlight on screen & beacon in 3D */
  worldPos?: [number, number, number];
  /** Optional gentle camera focus override while viewing this step */
  cameraFocusPos?: [number, number, number];
  /** Force night preview during this step */
  forceNight?: boolean;
  /** Spotlight shape for UI highlight */
  shape?: 'circle' | 'rect';
  title: Record<Language, string>;
  body: Record<Language, string>;
  tip: Record<Language, string>;
  bodyMobile?: Record<Language, string>;
}

export const TUTORIAL_LANDMARKS = {
  SPAWN: [0, 0.9, 25] as [number, number, number],
  CHEST: [4.8, 0.7, 23.5] as [number, number, number],
  BUSH: [-5.4, 1.1, 21.8] as [number, number, number],
  MUD: [5.4, 0.2, 18.2] as [number, number, number],
  FORGE: [-5.4, 1.1, 15.6] as [number, number, number],
  WIND_SHRINE: [0, 1.8, 13.8] as [number, number, number],
  EXPLOSIVE_POD: [6.4, 0.9, 11.4] as [number, number, number],
  EXPLOSIVE_POD_2: [9.0, 0.9, 10.6] as [number, number, number],
  SLIME: [-4.4, 0.7, 9.6] as [number, number, number],
  WISP: [0.4, 1.1, 6.2] as [number, number, number],
  WOLF: [5.2, 0.7, 5.4] as [number, number, number],
  BOSS: [0, 2.2, -29.5] as [number, number, number],
} as const;

export const TUTORIAL_STEPS: TutorialStepDef[] = [
  {
    id: 'welcome',
    category: 'CONTROLS',
    uiTargetPc: 'player-vitals',
    uiTargetMobile: 'player-vitals',
    shape: 'rect',
    title: {
      vi: 'Chào mừng đến Lumina: Meadow\'s Edge!',
      en: 'Welcome to Lumina: Meadow\'s Edge!',
    },
    body: {
      vi: 'Đây là khu vực mô phỏng an toàn giúp bạn làm quen toàn bộ nút bấm, vũ khí và vật thể trên bản đồ. Thanh trên cùng bên trái hiển thị Máu (HP), Kinh nghiệm (XP), Cấp độ và lượng Tàn Lửa.',
      en: 'This safe simulation teaches all controls, weapons, and map objects. The top-left panel shows your Health (HP), Experience (XP), Level, and Embers.',
    },
    tip: {
      vi: 'Bạn có thể tự do di chuyển và thử bấm nút ngay trong khi đọc hướng dẫn!',
      en: 'You can freely move and test buttons while reading each step!',
    },
  },
  {
    id: 'move',
    category: 'CONTROLS',
    uiTargetPc: 'minimap',
    uiTargetMobile: 'mobile-joystick',
    shape: 'circle',
    title: {
      vi: 'Di chuyển & Bản đồ thu nhỏ',
      en: 'Movement & Minimap',
    },
    body: {
      vi: `Dùng phím ${KEYBINDS.MOVE.label} (hoặc các phím mũi tên) để di chuyển khắp đồng cỏ. Nhấn [${KEYBINDS.WORLD_MAP.label}] để mở Bản đồ Thế giới, và quan sát bản đồ thu nhỏ ở góc trên phải để định vị Bàn Rèn, Cột Gió, Vũng Lầy, Quái và Đền Thủ Lĩnh.`,
      en: `Use ${KEYBINDS.MOVE.label} (or Arrow keys) to explore the meadow. Press [${KEYBINDS.WORLD_MAP.label}] to open the World Map, and watch the top-right minimap to locate Forges, Wind Shrines, Mud Puddles, Mobs, and the Boss Shrine.`,
    },
    bodyMobile: {
      vi: 'Dùng cần Joystick bên trái màn hình để di chuyển mượt 360° theo mọi hướng. Quan sát bản đồ thu nhỏ ở góc trên phải để định vị mục tiêu.',
      en: 'Drag the left virtual Joystick to move smoothly in 360°. Use the top-right minimap to locate landmarks and enemies.',
    },
    tip: {
      vi: 'Hãy thử chạy vài bước xung quanh bãi cỏ ngay bây giờ!',
      en: 'Try walking a few steps around the meadow right now!',
    },
  },
  {
    id: 'melee',
    category: 'COMBAT',
    uiTargetPc: 'skill-melee',
    uiTargetMobile: 'mobile-attack',
    shape: 'circle',
    title: {
      vi: 'Tấn công Cận chiến (Combo 3 nhịp)',
      en: 'Melee Attack (3-Hit Combo)',
    },
    body: {
      vi: 'Nhấn giữ Chuột Trái để hiện tầm chém & hướng đánh, thả ra để chém combo 3 nhịp liên tiếp! Nhịp thứ 3 gây sát thương mạnh hơn và đẩy lùi quái vật.',
      en: 'Hold Left-click to preview swing range & direction, then release to strike a 3-hit melee combo! The 3rd strike deals bonus damage and knockback.',
    },
    bodyMobile: {
      vi: 'Nhấn giữ & kéo nút ĐÁNH để ngắm tầm chém và hướng đánh 360°, thả tay ra để chém combo 3 nhịp (chạm nhanh để tự động khóa mục tiêu gần nhất).',
      en: 'Hold & drag the ATK button to aim swing range & direction in 360°, then release to strike (or quick-tap for smart auto-aim).',
    },
    tip: {
      vi: 'Mỗi vũ khí cận chiến (Kiếm, Đại Kiếm...) có tốc độ đánh và tầm chém riêng!',
      en: 'Each melee weapon (Blade, Claymore, etc.) has its own attack speed and reach!',
    },
  },
  {
    id: 'bow_dodge',
    category: 'COMBAT',
    uiTargetPc: 'skill-bow',
    uiTargetMobile: 'mobile-bow',
    shape: 'circle',
    title: {
      vi: 'Bắn Cung tầm xa & Lộn Né (Lướt nhanh)',
      en: 'Bow Shot & Dodge Roll (Quick Dash)',
    },
    body: {
      vi: `Nhấn giữ Chuột Phải hoặc phím [${KEYBINDS.BOW.label}] để hiện đường đạn & tầm bắn cung, thả ra để bắn! Nhấn [${KEYBINDS.DODGE.label}] để Lộn Né tăng tốc né khỏi vùng đánh!`,
      en: `Hold Right-click or [${KEYBINDS.BOW.label}] to preview arrow trajectory & range, then release to shoot! Press [${KEYBINDS.DODGE.label}] to Dodge Roll out of danger!`,
    },
    bodyMobile: {
      vi: 'Nhấn giữ & kéo nút CUNG để hiện đường tên và ngắm hướng bắn, thả ra để bắn! Nhấn nút NÉ (xanh dương) để lộn né nhanh khỏi vùng đòn đánh.',
      en: 'Hold & drag the BOW button to aim your trajectory line, then release to fire! Tap ROLL (blue) to dash quickly out of attacks.',
    },
    tip: {
      vi: 'Bắn cung rất hiệu quả để kích nổ Bình Độc Bào Tử từ xa an toàn.',
      en: 'Arrows are ideal for triggering Explosive Blight Pods safely from afar.',
    },
  },
  {
    id: 'weapons_arts',
    category: 'COMBAT',
    uiTargetPc: 'skill-art',
    uiTargetMobile: 'mobile-skill',
    shape: 'circle',
    title: {
      vi: `Vũ Khí, Độ Hiếm & Tuyệt Kỹ [${KEYBINDS.WEAPON_ART.label}]`,
      en: `Weapons, Rarity & Weapon Arts [${KEYBINDS.WEAPON_ART.label}]`,
    },
    body: {
      vi: `Vũ khí chia 4 bậc: Thường → Hiếm → Sử Thi → Huyền Thoại. Vũ khí từ bậc Hiếm trở lên mở khóa Tuyệt Kỹ [${KEYBINDS.WEAPON_ART.label}] riêng biệt (Lướt Chém Gió, Xoáy Lửa, Sóng Quang Minh, Mưa Tên). Bấm [${KEYBINDS.INVENTORY.label}] để mở Túi Đồ đổi vũ khí!`,
      en: `Weapons come in 4 tiers: Common → Rare → Epic → Legendary. Rare+ weapons unlock unique Weapon Arts [${KEYBINDS.WEAPON_ART.label}] (Dash Slash, Solar Whirlwind, Radiant Wave, Starlight Volley). Press [${KEYBINDS.INVENTORY.label}] to open your Arsenal!`,
    },
    bodyMobile: {
      vi: 'Vũ khí bậc Hiếm trở lên mở khóa nút Tuyệt Kỹ đặc biệt! Bạn đã được trang bị sẵn vũ khí Hiếm — hãy thử bấm nút Tuyệt Kỹ ngay!',
      en: 'Rare+ weapons unlock the special SKILL button! You already have a Rare weapon equipped — tap SKILL to test it!',
    },
    tip: {
      vi: `Mở Rương khởi đầu [${KEYBINDS.INTERACT.label}] bên phải để nhặt thêm trang bị và bình máu.`,
      en: `Open the Starter Chest [${KEYBINDS.INTERACT.label}] nearby for bonus gear and healing.`,
    },
  },
  {
    id: 'mobs_perks',
    category: 'WORLD',
    worldPos: TUTORIAL_LANDMARKS.SLIME,
    cameraFocusPos: [0.4, 0.8, 7.6],
    title: {
      vi: 'Quái Vật Trên Bản Đồ & Thẻ Kỹ Năng',
      en: 'Map Monsters & Level-Up Perks',
    },
    body: {
      vi: 'Trên bản đồ có 3 loại quái thường: Quái Nhầy Bóng Tối (nhảy vồ), Tinh Linh Đá (bắn cầu phép) và Sói Hắc Ám (áp sát nhanh). Hạ quái nhận Kinh nghiệm, Tàn Lửa và có cơ hội rơi vũ khí hiếm. Tại cấp 3 / 6 / 9 / 12, bạn được chọn 1 trong 3 thẻ Kỹ Năng!',
      en: 'Three mob types roam the wilds: Slime (leaping melee), Wisp (ranged bolts), and Wolf (fast hunter). Slaying mobs yields XP, Embers, and weapon drops. At LV.3 / 6 / 9 / 12, pick 1 of 3 Roguelike Perks!',
    },
    tip: {
      vi: 'Ở chế độ hướng dẫn, bạn có máu rất cao để thoải mái luyện đánh thử!',
      en: 'In Tutorial Mode your HP is boosted so you can practice combat worry-free!',
    },
  },
  {
    id: 'stealth_bush',
    category: 'WORLD',
    worldPos: TUTORIAL_LANDMARKS.BUSH,
    cameraFocusPos: TUTORIAL_LANDMARKS.BUSH,
    title: {
      vi: 'Bụi Rậm Ẩn Thân',
      en: 'Stealth Bush (Invisibility)',
    },
    body: {
      vi: 'Đi vào bên trong vòng tròn xanh của Bụi Rậm để ẩn thân hoàn toàn khỏi quái vật và đối thủ PvP ở xa. Cẩn thận: khi bạn tấn công, trạng thái ẩn thân sẽ bị phá vỡ trong 3 giây!',
      en: 'Step inside a Stealth Bush ring to hide from mobs and distant PvP rivals. Careful: attacking reveals your position for 3 seconds!',
    },
    tip: {
      vi: 'Cực kỳ lợi hại để phục kích đối thủ hoặc chờ hồi máu trong PvP.',
      en: 'Ideal for setting up ambushes or safely recovering HP in PvP.',
    },
  },
  {
    id: 'mud_puddle',
    category: 'WORLD',
    worldPos: TUTORIAL_LANDMARKS.MUD,
    cameraFocusPos: TUTORIAL_LANDMARKS.MUD,
    title: {
      vi: 'Vũng Lầy Đầm Bùn',
      en: 'Swamp Mud Puddle (Slow Zone)',
    },
    body: {
      vi: `Bước vào Vũng Lầy sẽ bị giảm -45% tốc độ di chuyển (biểu tượng bùn hiện trên màn hình). Vũng bùn tím do Thủ Lĩnh phun ra còn gây thêm sát thương độc theo thời gian — hãy Lộn Né [${KEYBINDS.DODGE.label}] để thoát nhanh!`,
      en: `Stepping into Mud Puddles slows movement by -45%. Purple toxic mire spat by the Boss also deals damage over time — Dodge Roll [${KEYBINDS.DODGE.label}] to escape fast!`,
    },
    tip: {
      vi: 'Vũng lầy có nhiều kích cỡ lớn nhỏ khác nhau và hiển thị đốm nâu trên Bản đồ thu nhỏ.',
      en: 'Puddles vary in size and appear as brown patches on your Minimap.',
    },
  },
  {
    id: 'explosive_pod',
    category: 'WORLD',
    worldPos: TUTORIAL_LANDMARKS.EXPLOSIVE_POD,
    cameraFocusPos: [7.4, 0.9, 11.0],
    title: {
      vi: 'Bình Độc Nổ Dây Chuyền',
      en: 'Chain Explosive Blight Pods',
    },
    body: {
      vi: 'Quả cầu tím nứt rực đỏ này sẽ phát nổ sau 0.6s khi trúng đòn kiếm hoặc mũi tên, gây 70 sát thương diện rộng và kích nổ dây chuyền các bình lân cận!',
      en: 'These glowing purple pods detonate 0.6s after being struck by a sword or arrow, dealing 70 AoE damage and chain-detonating nearby pods!',
    },
    tip: {
      vi: 'Hãy dụ quái lại gần rồi bắn cung vào Bình Độc để dọn sạch cả đàn!',
      en: 'Lure enemies close and shoot the pod with your bow for a massive blast!',
    },
  },
  {
    id: 'wind_shrine',
    category: 'WORLD',
    worldPos: TUTORIAL_LANDMARKS.WIND_SHRINE,
    cameraFocusPos: TUTORIAL_LANDMARKS.WIND_SHRINE,
    title: {
      vi: 'Cột Gió Tăng Tốc',
      en: 'Wind Shrine (+35% Speed Boost)',
    },
    body: {
      vi: 'Chạm vào trụ đá phát sáng xanh ngọc có vòng gió xoay quanh đỉnh để nhận ngay +35% tốc độ di chuyển trong 6 giây (hồi chiêu 30s).',
      en: 'Touch the glowing cyan stone pillar with floating rings to gain +35% movement speed for 6 seconds (30s cooldown).',
    },
    tip: {
      vi: 'Dùng Cột Gió để chạy thoát vòng bo sương độc hoặc truy đuổi đối thủ!',
      en: 'Use Wind Shrines to outrun the Toxic Fog or chase down enemies!',
    },
  },
  {
    id: 'forge_tactical',
    category: 'WORLD',
    worldPos: TUTORIAL_LANDMARKS.FORGE,
    cameraFocusPos: TUTORIAL_LANDMARKS.FORGE,
    uiTargetPc: 'skill-forge',
    uiTargetMobile: 'hud-forge',
    shape: 'circle',
    title: {
      vi: 'Bàn Rèn Cổ, Cửa Hàng & Vật Phẩm Chiến Thuật',
      en: 'Forge Altar, Shop & Tactical Gadgets',
    },
    body: {
      vi: `Nhấn [${KEYBINDS.FORGE.label}] bất cứ lúc nào (hoặc [${KEYBINDS.INTERACT.label}] gần Bàn Rèn) để dùng Tàn Lửa cường hóa vũ khí +1 → +3, mua Bình Máu [${KEYBINDS.POTION.label}], Mũi Tên, Đuốc [${KEYBINDS.TORCH.label}] và 2 vật phẩm chiến thuật dùng bằng phím [${KEYBINDS.TACTICAL.label}]: Bom Khói (tàng hình) & Bẫy Gấu (trói chân 2s)!`,
      en: `Press [${KEYBINDS.FORGE.label}] anytime (or [${KEYBINDS.INTERACT.label}] near a Forge Altar) to spend Embers on +1 → +3 weapon upgrades, Potions [${KEYBINDS.POTION.label}], Arrows, Torches [${KEYBINDS.TORCH.label}], and tactical gadgets [${KEYBINDS.TACTICAL.label}]: Smoke Bomb (stealth) & Bear Trap (2s root)!`,
    },
    tip: {
      vi: `Bạn đã được cấp sẵn 150 Tàn Lửa & Bom Khói — hãy thử bấm [${KEYBINDS.FORGE.label}] hoặc [${KEYBINDS.TACTICAL.label}]!`,
      en: `You start with 150 Embers & a Smoke Bomb — try pressing [${KEYBINDS.FORGE.label}] or [${KEYBINDS.TACTICAL.label}]!`,
    },
  },
  {
    id: 'night_torch',
    category: 'NIGHT',
    uiTargetPc: 'skill-torch',
    uiTargetMobile: 'mobile-torch',
    shape: 'circle',
    forceNight: true,
    title: {
      vi: `Ban Đêm Nguy Hiểm & Đuốc Soi Sáng [${KEYBINDS.TORCH.label}]`,
      en: `Nightfall Danger & Lit Torch [${KEYBINDS.TORCH.label}]`,
    },
    body: {
      vi: `Màn đêm buông xuống định kỳ (hoặc ở 2/3 trận PvP): tầm nhìn thu hẹp mạnh và quái thường gây +25% sát thương (có biểu tượng trăng đỏ ☾). Nhấn [${KEYBINDS.TORCH.label}] để thắp Đuốc chiếu sáng rộng suốt 20 giây!`,
      en: `Night falls periodically (and at 2/3 of PvP matches): vision shrinks drastically and mobs deal +25% damage (marked with a red moon ☾). Press [${KEYBINDS.TORCH.label}] to light a Torch for 20s of bright warm light!`,
    },
    bodyMobile: {
      vi: 'Khi đêm xuống, tầm nhìn thu hẹp và quái gây +25% sát thương (biểu tượng ☾). Nhấn nút ĐUỐC (cam) để thắp sáng rộng suốt 20 giây!',
      en: 'At night, vision shrinks and mobs deal +25% damage (☾ icon). Tap the orange TORCH button to light up your path for 20 seconds!',
    },
    tip: {
      vi: 'Trong PvP ban đêm, cầm Đuốc giúp thấy rõ nhưng cũng khiến địch phát hiện bạn từ xa 24m!',
      en: 'In PvP at night, holding a Torch widens your vision—but reveals you up to 24m away!',
    },
  },
  {
    id: 'boss_modes',
    category: 'MODES',
    worldPos: TUTORIAL_LANDMARKS.BOSS,
    cameraFocusPos: [0, 1.5, -24],
    title: {
      vi: 'Thủ Lĩnh Cổ Đại & 3 Chế Độ Chơi Chính',
      en: 'Ancient Boss & 3 Main Game Modes',
    },
    body: {
      vi: 'Tại Đền Thờ phía Bắc là Thần Rừng Cổ Đại (Thủ Lĩnh phun bùn độc, triệu hồi quái, rơi vũ khí Huyền Thoại). Sau khi thoát hướng dẫn, hãy chọn: Chơi Đơn, Hợp Tác (1–5 người có cơ chế cứu đồng đội), hoặc Đối Kháng PvP (2–5 người có Bo Sương Độc & Rương Thiên Thạch)!',
      en: 'North lies the Ancient Forest Guardian (Boss with toxic mire, minions, and Legendary drops). Exit the tutorial to play: Solo, Co-op (1–5 players with teammate Revive), or PvP Battle Royale (2–5 players with shrinking Toxic Fog & Airdrop Chests)!',
    },
    tip: {
      vi: 'Nhấn nút "Hoàn tất & Chọn Chế Độ" bên dưới để bắt đầu hành trình thật sự!',
      en: 'Click "Finish & Choose Mode" below to start your real adventure!',
    },
  },
];

// ============================================================================
// Centralized Localization Helpers for Weapons, Enemies, Bosses & Currencies
// ============================================================================

const WEAPON_NAMES_VI: Record<string, string> = {
  'rusty-short-sword': 'Kiếm Ngắn Cũ',
  'meadow-blade': 'Kiếm Đồng Cỏ',
  'sunfire-claymore': 'Đại Kiếm Thái Dương',
  'luminas-lightbringer': 'Thánh Kiếm Ánh Sáng Lumina',
  'hunters-shortbow': 'Cung Ngắn Thợ Săn',
  'starlight-longbow': 'Trường Cung Ánh Sao',
};

const WEAPON_NAMES_EN: Record<string, string> = {
  'rusty-short-sword': 'Rusty Short Sword',
  'meadow-blade': 'Meadow Blade',
  'sunfire-claymore': 'Sunfire Claymore',
  'luminas-lightbringer': "Lumina's Lightbringer",
  'hunters-shortbow': "Hunter's Shortbow",
  'starlight-longbow': 'Starlight Longbow',
};

export function getLocalizedWeaponBaseName(idOrName: string, lang: Language): string {
  const lower = idOrName.toLowerCase();
  const table = lang === 'en' ? WEAPON_NAMES_EN : WEAPON_NAMES_VI;
  for (const key of Object.keys(table)) {
    if (lower.startsWith(key)) return table[key];
  }
  if (lower.includes('rusty short sword')) return table['rusty-short-sword'];
  if (lower.includes('meadow blade')) return table['meadow-blade'];
  if (lower.includes('sunfire claymore')) return table['sunfire-claymore'];
  if (lower.includes('lightbringer')) return table['luminas-lightbringer'];
  if (lower.includes('shortbow')) return table['hunters-shortbow'];
  if (lower.includes('longbow')) return table['starlight-longbow'];
  return idOrName;
}

export function getLocalizedEnemyName(kindOrName: string, lang: Language): string {
  const lower = kindOrName.toLowerCase();
  if (lower === 'slime' || lower.includes('slime')) {
    return lang === 'en' ? 'Shadow Slime' : 'Slime Bóng Tối';
  }
  if (lower === 'wisp' || lower.includes('wisp')) {
    return lang === 'en' ? 'Stone Wisp' : 'Tinh Linh Đá';
  }
  if (lower === 'wolf' || lower.includes('wolf')) {
    return lang === 'en' ? 'Blight Wolf' : 'Sói Hắc Ám';
  }
  return kindOrName;
}

export function getLocalizedBossName(rawName: string, lang: Language): string {
  if (lang === 'en') return rawName;
  const trimmed = rawName.trim();
  const romanMatch = trimmed.match(/\s+(I|II|III|IV|V|VI)$/);
  const suffix = romanMatch ? ` ${romanMatch[1]}` : '';
  const lower = trimmed.toLowerCase();
  if (lower.includes('ancient forest guardian')) return `Thần Rừng Cổ Đại${suffix}`;
  if (lower.includes('elder root warden')) return `Cổ Thụ Thủ Hộ${suffix}`;
  if (lower.includes('blighted grove titan')) return `Khổng Lồ Rừng Hắc Ám${suffix}`;
  if (lower.includes('mossbound colossus')) return `Cự Nhân Rêu Phong${suffix}`;
  if (lower.includes('shadowheart sovereign')) return `Chúa Tể Hắc Tâm${suffix}`;
  return rawName;
}

export function getCurrencyLabel(lang: Language): string {
  return lang === 'en' ? 'Embers' : 'Tàn Lửa';
}

/**
 * Strictly localizes ANY raw death cause string (Boss name, Boss skill, Mob name,
 * Toxic Fog, Bear Trap, PvP killer, etc.) into pure VI or pure EN with ZERO cross-language leaks.
 */
export function formatDeathCause(rawCause: string | null | undefined, lang: Language): string {
  if (!rawCause || !rawCause.trim()) {
    return lang === 'en' ? 'Monster' : 'Quái vật';
  }
  const src = rawCause.trim();

  // Pattern: "Bị <name> hạ gục" / "Defeated by <name>"
  const viKillerMatch = src.match(/^Bị\s+(.+?)\s+hạ gục$/i);
  if (viKillerMatch) {
    return lang === 'en' ? `Defeated by ${viKillerMatch[1]}` : `Bị ${viKillerMatch[1]} hạ gục`;
  }
  const enKillerMatch = src.match(/^Defeated by\s+(.+)$/i);
  if (enKillerMatch) {
    return lang === 'en' ? `Defeated by ${enKillerMatch[1]}` : `Bị ${enKillerMatch[1]} hạ gục`;
  }

  // Pattern: "Sương Mù Độc (...)" / "Toxic Fog (...)"
  const fogMatch = src.match(/^(?:Sương Mù Độc|Toxic Fog)(?:\s*\((.+)\))?$/i);
  if (fogMatch) {
    const base = lang === 'en' ? 'Toxic Fog' : 'Sương Mù Độc';
    return fogMatch[1] ? `${base} (${fogMatch[1]})` : base;
  }

  // Pattern: "Boss (<inner>)" or "<BossName> (<skill>)"
  const bossParenMatch = src.match(/^(?:Boss|Thủ Lĩnh)\s*\((.+)\)$/i);
  if (bossParenMatch) {
    const inner = bossParenMatch[1].trim();
    const localizedInner = localizeBossOrSkillToken(inner, lang);
    return lang === 'en' ? `Boss (${localizedInner})` : `Thủ Lĩnh (${localizedInner})`;
  }

  const entitySkillMatch = src.match(/^(.+?)\s*\((.+)\)$/);
  if (entitySkillMatch) {
    const left = entitySkillMatch[1].trim();
    const right = entitySkillMatch[2].trim();
    const leftLoc = localizeBossOrSkillToken(left, lang);
    const rightLoc = localizeBossOrSkillToken(right, lang);
    return `${leftLoc} (${rightLoc})`;
  }

  return localizeBossOrSkillToken(src, lang);
}

function localizeBossOrSkillToken(token: string, lang: Language): string {
  const lower = token.toLowerCase();

  // Known Boss names (EN -> VI and VI -> EN)
  if (lower.includes('ancient forest guardian') || lower.includes('thần rừng cổ đại')) {
    return lang === 'en' ? 'Ancient Forest Guardian' : getLocalizedBossName(token, 'vi');
  }
  if (lower.includes('elder root warden') || lower.includes('cổ thụ thủ hộ')) {
    return lang === 'en' ? 'Elder Root Warden' : getLocalizedBossName(token, 'vi');
  }
  if (lower.includes('blighted grove titan') || lower.includes('khổng lồ rừng hắc ám')) {
    return lang === 'en' ? 'Blighted Grove Titan' : getLocalizedBossName(token, 'vi');
  }
  if (lower.includes('mossbound colossus') || lower.includes('cự nhân rêu phong')) {
    return lang === 'en' ? 'Mossbound Colossus' : getLocalizedBossName(token, 'vi');
  }
  if (lower.includes('shadowheart sovereign') || lower.includes('chúa tể hắc tâm')) {
    return lang === 'en' ? 'Shadowheart Sovereign' : getLocalizedBossName(token, 'vi');
  }

  // Known Boss skills & hazards
  if (lower.includes('đập đất') || lower.includes('ground slam')) {
    return lang === 'en' ? 'Ground Slam' : 'Đập Đất';
  }
  if (lower.includes('ném đá') || lower.includes('boulder')) {
    return lang === 'en' ? 'Boulder Throw' : 'Ném Đá Tảng';
  }
  if (lower.includes('phun bùn') || lower.includes('bùn độc') || lower.includes('toxic mire')) {
    return lang === 'en' ? 'Toxic Mire' : 'Phun Bùn Độc';
  }
  if (lower.includes('cầu blight') || lower.includes('blight orb') || lower.includes('cầu hắc ám')) {
    return lang === 'en' ? 'Blight Orb' : 'Cầu Hắc Ám';
  }
  if (lower.includes('bình blight') || lower.includes('bình độc') || lower.includes('blight pod')) {
    return lang === 'en' ? 'Explosive Blight Pod' : 'Bình Độc Nổ';
  }
  if (lower.includes('thiêu đốt') || lower === 'burn') {
    return lang === 'en' ? 'Burn' : 'Thiêu Đốt';
  }
  if (lower.includes('bẫy gấu') || lower.includes('bear trap')) {
    return lang === 'en' ? 'Bear Trap' : 'Bẫy Gấu';
  }
  if (lower.includes('sương mù độc') || lower.includes('toxic fog')) {
    return lang === 'en' ? 'Toxic Fog' : 'Sương Mù Độc';
  }
  if (lower === 'quái vật' || lower === 'monster') {
    return lang === 'en' ? 'Monster' : 'Quái vật';
  }

  // Known Mobs
  if (lower.includes('slime') || lower.includes('quái nhầy')) {
    return lang === 'en' ? 'Shadow Slime' : 'Quái Nhầy Bóng Tối';
  }
  if (lower.includes('wisp') || lower.includes('tinh linh')) {
    return lang === 'en' ? 'Stone Wisp' : 'Tinh Linh Đá';
  }
  if (lower.includes('wolf') || lower.includes('sói')) {
    return lang === 'en' ? 'Blight Wolf' : 'Sói Hắc Ám';
  }

  return token;
}
