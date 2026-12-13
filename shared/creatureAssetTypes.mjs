/**
 * Shared Data-Driven Creature (Monster & Boss) Asset Types, Archetypes,
 * Region Spawn Sanitizers & Interactive (?) Field Help Dictionary.
 * Single Source of Truth used by Server, Admin Console, and 3D Game Runtime.
 */

export const MAX_CREATURE_GLB_BYTES = 5 * 1024 * 1024; // 5 MB

export const CREATURE_CATEGORIES = ['MOB', 'BOSS'];

export const CREATURE_TIERS = ['NORMAL', 'ELITE', 'MINIBOSS', 'WORLD_BOSS'];

export const CREATURE_ARCHETYPES = [
  'MELEE_SWARM',
  'MELEE_BRUISER',
  'RANGED_CASTER',
  'ASSASSIN_LUNGER',
  'BOSS_GUARDIAN',
  'BOSS_CASTER',
  'BOSS_SUMMONER',
];

export const CREATURE_ELEMENTS = ['NONE', 'NATURE', 'FROST', 'FIRE', 'BLIGHT', 'ARCANE'];

export const CREATURE_HABITATS = ['LAND', 'WATER', 'AMPHIBIOUS'];

export const CREATURE_HABITAT_META = {
  LAND: {
    id: 'LAND',
    name: { vi: 'Trên Cạn (Không đi trên nước)', en: 'Land Only (Blocked by Water)' },
    shortDesc: {
      vi: 'Chỉ đi trên mặt đất và qua cầu; bị chặn ở mép sông/hồ.',
      en: 'Walks on dry land and bridges; blocked at river and lake shorelines.',
    },
    badgeColor: '#22c55e',
  },
  WATER: {
    id: 'WATER',
    name: { vi: 'Dưới Nước (Sông & Hồ)', en: 'Aquatic (Rivers & Lakes)' },
    shortDesc: {
      vi: 'Bơi trong sông/hồ, có thể bơi dưới gầm cầu và tấn công người chơi đi trên cầu.',
      en: 'Swims inside rivers and lakes, including beneath bridges, and can attack players crossing bridges.',
    },
    badgeColor: '#0ea5e9',
  },
  AMPHIBIOUS: {
    id: 'AMPHIBIOUS',
    name: { vi: 'Lưỡng Cư (Cạn & Nước)', en: 'Amphibious (Land & Water)' },
    shortDesc: {
      vi: 'Đi bộ trên cạn và tự chuyển sang hoạt ảnh bơi (swimClip) khi xuống nước.',
      en: 'Walks on land and automatically transitions to swimClip animation when entering water.',
    },
    badgeColor: '#14b8a6',
  },
};

export const CREATURE_PROJECTILE_KINDS = ['WISP_BOLT', 'BOULDER', 'BLIGHT_ORB', 'MUD_GLOB'];

export const BOSS_SKILL_LIST = [
  'GROUND_SLAM',
  'BOULDER_THROW',
  'RING_OF_BLIGHT',
  'MIRE_SPIT',
  'SUMMON',
];

export const FALLBACK_PROCEDURAL_RIGS = ['AUTO', 'SLIME', 'WOLF', 'WISP', 'BOSS', 'GENERIC'];

export const SPAWN_TIME_OF_DAY_OPTIONS = ['ALL', 'DAY_ONLY', 'NIGHT_ONLY'];

export const WEAPON_RARITY_OPTIONS = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'];

export const CREATURE_CATEGORY_META = {
  MOB: {
    id: 'MOB',
    name: { vi: 'Quái Thường / Tinh Anh', en: 'Monster / Elite' },
    badgeColor: '#10b981',
  },
  BOSS: {
    id: 'BOSS',
    name: { vi: 'Boss / Thủ Lĩnh', en: 'Boss / Sovereign' },
    badgeColor: '#f43f5e',
  },
};

export const CREATURE_TIER_META = {
  NORMAL: { id: 'NORMAL', name: { vi: 'Thường', en: 'Normal' }, badgeColor: '#94a3b8' },
  ELITE: { id: 'ELITE', name: { vi: 'Tinh Anh', en: 'Elite' }, badgeColor: '#f59e0b' },
  MINIBOSS: { id: 'MINIBOSS', name: { vi: 'Tiểu Boss', en: 'Mini-Boss' }, badgeColor: '#a855f7' },
  WORLD_BOSS: { id: 'WORLD_BOSS', name: { vi: 'Boss Thế Giới', en: 'World Boss' }, badgeColor: '#ef4444' },
};

export const CREATURE_ELEMENT_META = {
  NONE: { id: 'NONE', name: { vi: 'Vật lý / Không hệ', en: 'Physical / None' }, color: '#94a3b8' },
  NATURE: { id: 'NATURE', name: { vi: 'Tự Nhiên', en: 'Nature' }, color: '#22c55e' },
  FROST: { id: 'FROST', name: { vi: 'Băng Giá', en: 'Frost' }, color: '#38bdf8' },
  FIRE: { id: 'FIRE', name: { vi: 'Hỏa Diệm', en: 'Fire' }, color: '#f97316' },
  BLIGHT: { id: 'BLIGHT', name: { vi: 'Tàn Độc / Hắc Ám', en: 'Blight' }, color: '#a855f7' },
  ARCANE: { id: 'ARCANE', name: { vi: 'Bí Thuật', en: 'Arcane' }, color: '#ec4899' },
};

export const CREATURE_ARCHETYPE_META = {
  MELEE_SWARM: {
    id: 'MELEE_SWARM',
    category: 'MOB',
    legacyKind: 'SLIME',
    name: { vi: 'Cận chiến Bầy đàn (Slime)', en: 'Melee Swarm (Slime)' },
    shortDesc: {
      vi: 'Quái cận chiến áp sát chậm/vừa, đánh tầm gần, phù hợp đi theo đàn đông.',
      en: 'Close-range melee swarmer with steady pursuit and short melee strikes.',
    },
    badgeColor: '#84cc16',
  },
  MELEE_BRUISER: {
    id: 'MELEE_BRUISER',
    category: 'MOB',
    legacyKind: 'SLIME',
    name: { vi: 'Đấu sĩ Cận chiến (Bruiser)', en: 'Melee Bruiser' },
    shortDesc: {
      vi: 'Quái máu trâu, giáp dày, kháng đẩy lùi cao, gây sát thương nặng ở tầm gần.',
      en: 'High-HP armored melee fighter with strong knockback resistance.',
    },
    badgeColor: '#f59e0b',
  },
  RANGED_CASTER: {
    id: 'RANGED_CASTER',
    category: 'MOB',
    legacyKind: 'WISP',
    name: { vi: 'Pháp sư Tầm xa (Wisp)', en: 'Ranged Caster (Wisp)' },
    shortDesc: {
      vi: 'Giữ khoảng cách và bắn đạn năng lượng về phía người chơi, biết lùi lại khi bị áp sát.',
      en: 'Keeps distance and fires energy bolts, retreating when players close in.',
    },
    badgeColor: '#38bdf8',
  },
  ASSASSIN_LUNGER: {
    id: 'ASSASSIN_LUNGER',
    category: 'MOB',
    legacyKind: 'WOLF',
    name: { vi: 'Sát thủ Lao vồ (Wolf)', en: 'Assassin Lunger (Wolf)' },
    shortDesc: {
      vi: 'Chạy nhanh, thu mình cảnh báo rồi lao vồ tốc độ cao theo đường thẳng.',
      en: 'Fast hunter that telegraphs a crouch and lunges forward at high speed.',
    },
    badgeColor: '#f97316',
  },
  BOSS_GUARDIAN: {
    id: 'BOSS_GUARDIAN',
    category: 'BOSS',
    legacyKind: 'WOLF',
    name: { vi: 'Boss Hộ Vệ (Guardian)', en: 'Boss Guardian' },
    shortDesc: {
      vi: 'Boss đấu trường cận chiến + diện rộng (Đập đất, Ném đá, Vòng Blight, Phun bùn, Triệu hồi).',
      en: 'Arena bruiser boss combining Ground Slam, Boulder Throw, Ring of Blight, Mire Spit, and Summon.',
    },
    badgeColor: '#ef4444',
  },
  BOSS_CASTER: {
    id: 'BOSS_CASTER',
    category: 'BOSS',
    legacyKind: 'WISP',
    name: { vi: 'Boss Pháp Sư (Archmage)', en: 'Boss Archmage' },
    shortDesc: {
      vi: 'Boss thiên về đòn tầm xa, mưa đạn và vùng độc diện rộng.',
      en: 'Ranged spellcaster boss emphasizing projectiles and area-denial hazards.',
    },
    badgeColor: '#a855f7',
  },
  BOSS_SUMMONER: {
    id: 'BOSS_SUMMONER',
    category: 'BOSS',
    legacyKind: 'SLIME',
    name: { vi: 'Boss Triệu Hồi (Overlord)', en: 'Boss Summoner' },
    shortDesc: {
      vi: 'Boss liên tục gọi đệ tử từ Kho Quái và tạo áp lực số đông trong đấu trường.',
      en: 'Overlord boss focusing on summoning minion packs from the Creature Library.',
    },
    badgeColor: '#ec4899',
  },
};

export const BOSS_SKILL_META = {
  GROUND_SLAM: {
    id: 'GROUND_SLAM',
    name: { vi: 'Đập Đất Xung Kích', en: 'Ground Slam' },
    desc: { vi: 'Cảnh báo vòng tròn lớn rồi đập mạnh gây sát thương diện rộng & rung camera.', en: 'Telegraphed AoE slam dealing heavy area damage and camera shake.' },
  },
  BOULDER_THROW: {
    id: 'BOULDER_THROW',
    name: { vi: 'Ném Đá Khổng Lồ', en: 'Boulder Throw' },
    desc: { vi: 'Ném tảng đá/cầu năng lượng tốc độ cao về phía mục tiêu ở xa.', en: 'Hurls a heavy projectile toward distant players.' },
  },
  RING_OF_BLIGHT: {
    id: 'RING_OF_BLIGHT',
    name: { vi: 'Vòng Xoáy Tàn Độc', en: 'Ring of Blight' },
    desc: { vi: 'Bắn tỏa 8–12 cầu năng lượng xoay tròn 360° quanh Boss.', en: 'Radiates 8–12 blight orbs in a 360° spiral around the boss.' },
  },
  MIRE_SPIT: {
    id: 'MIRE_SPIT',
    name: { vi: 'Phun Bùn Độc', en: 'Mire Spit' },
    desc: { vi: 'Phun các cầu bùn theo quỹ đạo parabol tạo vũng làm chậm trên sàn đấu trường.', en: 'Launches parabolic mud globs that leave slowing mire puddles.' },
  },
  SUMMON: {
    id: 'SUMMON',
    name: { vi: 'Triệu Hồi Đệ Tử', en: 'Summon Minions' },
    desc: { vi: 'Gọi thêm quái từ Kho Quái (theo summonCreatureId) vào đấu trường hỗ trợ Boss.', en: 'Summons creatures from the Creature Library to assist the boss.' },
  },
};

export const SPAWN_TIME_OF_DAY_META = {
  ALL: { id: 'ALL', name: { vi: 'Cả Ngày & Đêm', en: 'Day & Night' } },
  DAY_ONLY: { id: 'DAY_ONLY', name: { vi: 'Chỉ Ban Ngày', en: 'Day Only' } },
  NIGHT_ONLY: { id: 'NIGHT_ONLY', name: { vi: 'Chỉ Ban Đêm', en: 'Night Only' } },
};

export function archetypeToLegacyEnemyKind(archetype) {
  const meta = CREATURE_ARCHETYPE_META[archetype];
  return meta ? meta.legacyKind : 'SLIME';
}

/**
 * Detailed Field Help Dictionary for interactive (?) popovers in:
 * - AdminCreatureAssetsTab (Kho Quái & Boss)
 * - AdminWorldMapTab (Phân bổ Quái & Boss theo Khu Vực)
 * EVERY single parameter has shortHint, usage, logicDetail, and concrete example.
 */
export const CREATURE_FIELD_HELP = {
  // === IDENTITY & CLASSIFICATION ===
  creatureSlug: {
    shortHint: 'Mã định danh duy nhất cho Quái/Boss (chữ thường, số, gạch dưới).',
    usage: 'Dùng làm khóa tham chiếu ổn định khi gắn Quái/Boss vào từng Khu Vực trên Bản Đồ Thế Giới.',
    logicDetail:
      'Chỉ cho phép a-z, 0-9, _ và - (2–48 ký tự). Khi bạn đổi tên hiển thị sau này, các vùng bản đồ đang trỏ tới slug này vẫn hoạt động bình thường không bị gãy liên kết.',
    example: 'frost_slime, shadow_wolf_alpha, volcanic_titan_boss',
  },
  creatureCategory: {
    shortHint: 'Phân loại sinh vật là Quái (MOB) hay Boss Thủ Lĩnh (BOSS).',
    usage: 'Chọn MOB cho quái rải ngoài bản đồ; chọn BOSS cho thủ lĩnh có Đấu Trường riêng và thanh máu Boss lớn.',
    logicDetail:
      'MOB sẽ xuất hiện trong bộ chọn "Thêm Quái từ Kho" của vùng; BOSS sẽ xuất hiện trong bộ chọn "Thêm Boss từ Kho" và kích hoạt hệ thống kỹ năng đa pha (Phase 1 / Phase 2).',
    example: 'Slime / Sói / Ma Trơi → MOB | Cổ Thụ Vương / Rồng Băng → BOSS',
  },
  creatureTier: {
    shortHint: 'Cấp bậc sức mạnh và nhãn hiển thị của sinh vật.',
    usage: 'Phân biệt Quái Thường, Tinh Anh, Tiểu Boss và Boss Thế Giới để dễ lọc trong kho và hiển thị huy hiệu trên thanh máu.',
    logicDetail:
      'Ảnh hưởng tới kiểu khung thanh máu trên đầu quái và huy hiệu hiển thị trong bách khoa/HUD.',
    example: 'NORMAL (Slime thường) | ELITE (Sói Đầu Đàn) | WORLD_BOSS (Cổ Thụ Vương)',
  },
  creatureArchetype: {
    shortHint: 'Kiểu hành vi AI chiến đấu gốc của sinh vật.',
    usage: 'Chọn lối đánh phù hợp với thiết kế quái: Cận chiến, Đấu sĩ trâu, Pháp sư tầm xa, Sát thủ lao vồ, hay Boss Hộ Vệ/Triệu Hồi.',
    logicDetail:
      'Runtime dùng 1 engine AI duy nhất đọc archetype + thông số AI/Kỹ năng (0% hardcode theo tên quái). RANGED_CASTER biết giữ cự ly bắn đạn; ASSASSIN_LUNGER biết thu mình lao vồ.',
    example: 'Sói → ASSASSIN_LUNGER | Ma Trơi → RANGED_CASTER | Boss → BOSS_GUARDIAN',
  },
  creatureElement: {
    shortHint: 'Hệ nguyên tố chủ đạo của Quái/Boss.',
    usage: 'Gắn hệ nguyên tố để đồng bộ màu hiệu ứng, phân loại theo vùng biome (Đồi Tuyết → FROST, Đầm Lầy → BLIGHT).',
    logicDetail:
      'Hiển thị badge nguyên tố trong Admin & HUD và gợi ý màu sắc mặc định cho đạn/hào quang VFX.',
    example: 'Đồi Tuyết → FROST | Rừng Xanh → NATURE | Thung Lũng Nấm → BLIGHT',
  },
  creatureName: {
    shortHint: 'Tên hiển thị song ngữ Việt / Anh của Quái hoặc Boss.',
    usage: 'Hiển thị trên thanh máu trong game, nhật ký hạ gục, và danh sách chọn ở Bản Đồ Thế Giới.',
    logicDetail: 'Tuân thủ chuẩn Strict Bilingual i18n { vi, en }. Không trộn lẫn tiếng Anh vào giao diện tiếng Việt.',
    example: 'VI: "Sói Bóng Đêm" | EN: "Blight Wolf"',
  },
  creatureTitle: {
    shortHint: 'Danh hiệu phụ hiển thị dưới tên Boss (hoặc biệt danh Quái Tinh Anh).',
    usage: 'Tạo cảm giác uy nghi khi người chơi bước vào Đấu Trường Boss.',
    logicDetail: 'Hiển thị dưới thanh máu Boss cỡ lớn trên đầu màn hình; có thể để trống với quái thường.',
    example: 'VI: "Kẻ Canh Giữ Cổ Rừng" | EN: "Warden of the Shattered Canopy"',
  },
  creatureDesc: {
    shortHint: 'Mô tả ngắn về đặc điểm, điểm mạnh và cách đối phó sinh vật.',
    usage: 'Giúp Admin ghi chú thiết kế và hiển thị trong bách khoa quái vật.',
    logicDetail: 'Lưu dạng LocalizedText { vi, en }, tối đa 300 ký tự mỗi ngôn ngữ.',
    example: 'VI: "Tốc độ chạy nhanh, thường gọi cả đàn khi bị tấn công."',
  },
  creatureLore: {
    shortHint: 'Truyền thuyết / cốt truyện nền của Quái hoặc Boss (tùy chọn).',
    usage: 'Làm giàu bối cảnh Chronicles of Lumina cho các Boss hoặc sinh vật đặc biệt.',
    logicDetail: 'Không bắt buộc; lưu song ngữ { vi, en }.',
    example: 'VI: "Sinh ra từ gốc cổ thụ hấp thụ mảnh vỡ Lõi Quang Thạch."',
  },

  // === 3D MODEL & TRANSFORM ===
  creatureScale: {
    shortHint: 'Tỉ lệ phóng to/thu nhỏ gốc của model 3D (1.0 = chuẩn Blender 1 unit = 1m).',
    usage: 'Chỉnh kích thước tổng thể của Quái/Boss so với nhân vật người chơi (cao ~1.7m).',
    logicDetail:
      'Kích thước thực tế trong thế giới = defaultScale × roll(scaleMin..scaleMax) × (1.25 nếu là Tinh Anh).',
    example: 'Slime: 0.9 | Sói: 1.0 | Boss Cổ Thụ: 1.35',
  },
  creatureScaleRange: {
    shortHint: 'Khoảng biến thiên kích thước ngẫu nhiên (Min – Max) giữa các cá thể.',
    usage: 'Giúp đàn quái trông tự nhiên, có con to con nhỏ mà chỉ cần 1 file .glb.',
    logicDetail:
      'Dùng PRNG xác định mulberry32 nên mọi người chơi trong phòng Co-op/PvP đều thấy cùng một kích thước.',
    example: 'Quái thường: 0.9 – 1.15 | Boss: 1.0 – 1.0 (giữ kích thước chuẩn)',
  },
  creatureOffsetY: {
    shortHint: 'Dịch chuyển độ cao theo trục Y (mét) so với mặt đất.',
    usage: 'Dùng để nâng quái bay lơ lửng (như Ma Trơi) hoặc chỉnh chân quái chạm đúng mặt đất.',
    logicDetail: 'Cộng trực tiếp vào tọa độ Y của mesh gốc sau khi đặt trên địa hình.',
    example: 'Quái đi bộ: 0 | Ma Trơi bay: +0.35 | Quái bị nổi chân: -0.1',
  },
  creatureRotationY: {
    shortHint: 'Góc xoay trục đứng mặc định (độ, -180° đến 180°).',
    usage: 'Chỉnh lại hướng mặt trước của model về đúng trục +Z nếu file Blender xuất bị quay ngược lưng.',
    logicDetail: 'Chuyển sang radian và cộng vào góc xoay mesh con, không làm sai hướng di chuyển AI.',
    example: '0° (chuẩn +Z) | 180° (nếu model bị quay ngược mặt)',
  },
  creatureCollider: {
    shortHint: 'Bán kính & chiều cao vùng va chạm/trúng đòn (Hitbox) của Quái/Boss.',
    usage: 'Khớp gần sát thân hình model để mũi tên và nhát chém trúng chính xác, không bị đánh xuyên hoặc trúng hụt.',
    logicDetail:
      'Sử dụng hình trụ đơn giản (Primitive Cylinder) để đảm bảo 60 FPS trên trình duyệt & mobile.',
    example: 'Slime: R=0.65m, H=1.0m | Sói: R=0.85m, H=1.3m | Boss: R=2.1m, H=4.2m',
  },
  hpBarHeightOffset: {
    shortHint: 'Độ cao thanh máu (mét) tính từ chân quái lên phía trên đỉnh đầu.',
    usage: 'Tăng lên nếu thanh máu bị chìm vào đầu quái cao, giảm xuống nếu bay quá xa phía trên.',
    logicDetail: 'Áp dụng trực tiếp vào vị trí Y của nhãn <Html> thanh máu trên đầu quái.',
    example: 'Slime: 1.4m | Sói: 1.8m | Ma Trơi: 2.3m | Quái khổng lồ: 3.5m',
  },
  creatureTintHex: {
    shortHint: 'Màu nhuộm phủ nhẹ lên bề mặt model 3D (để trống = giữ nguyên màu gốc).',
    usage: 'Tạo nhanh nhiều biến thể từ 1 model sẵn có: ví dụ nhuộm xanh băng (#60a5fa) cho Slime Băng, đỏ lửa (#ef4444) cho Sói Lửa.',
    logicDetail:
      'Khi đặt mã màu hợp lệ (#RRGGBB), engine nhân/pha màu vật liệu (material.color) khi clone mesh mà không cần tạo texture mới.',
    example: 'Để trống (giữ nguyên) | #38bdf8 (Băng) | #f97316 (Lửa) | #a855f7 (Tàn Độc)',
  },
  creatureEmissiveHex: {
    shortHint: 'Màu phát sáng nhẹ của lõi/mắt hoặc hào quang cơ thể (để trống = tắt).',
    usage: 'Giúp quái ban đêm hoặc quái hệ Bí Thuật/Lửa nổi bật rõ ràng trong bóng tối.',
    logicDetail: 'Gán nhẹ vào emissive của vật liệu lõi/thân khi render, tự tăng nhẹ khi ban đêm hoặc Boss Phase 2.',
    example: '#9333ea (Tím độc) | #ef4444 (Đỏ cuồng nộ) | #38bdf8 (Xanh băng)',
  },

  // === ANIMATION & VFX ===
  creatureAnimClips: {
    shortHint: 'Gán tên AnimationClip nhúng trong file .glb vào từng trạng thái chiến đấu.',
    usage: 'Sau khi tải .glb lên, chọn tên clip tương ứng cho Đứng yên, Đi bộ, Đuổi theo, Tấn công, Trúng đòn, Chết, Cuồng nộ...',
    logicDetail:
      'Engine dùng THREE.AnimationMixer + crossfade mượt theo crossfadeSec. Nếu để trống hoặc file .glb không có clip, hệ thống tự động chuyển sang hoạt ảnh procedural dự phòng (không bao giờ lỗi).',
    example: 'idleClip: "Idle" | walkClip: "Run" | attackClip: "Bite" | deathClip: "Die"',
  },
  creatureAnimSpeed: {
    shortHint: 'Tốc độ phát animation tổng thể (0.25× – 3.0×).',
    usage: 'Tăng tốc độ clip nếu hoạt ảnh gốc quá chậm so với tốc độ chạy của quái.',
    logicDetail: 'Nhân trực tiếp vào delta thời gian của AnimationMixer.',
    example: '1.0 (chuẩn) | 1.3 (quái nhanh nhẹn) | 0.8 (Boss nặng nề uy nghi)',
  },
  crossfadeSec: {
    shortHint: 'Thời gian chuyển mượt giữa 2 động tác (giây, 0.05s – 0.6s).',
    usage: 'Giá trị nhỏ giúp đòn đánh dứt khoát; giá trị lớn giúp chuyển dáng đi/đứng mượt mà hơn.',
    logicDetail: 'Truyền trực tiếp vào action.crossFadeTo(..., crossfadeSec) của AnimationMixer.',
    example: '0.15s (chuẩn chiến đấu) | 0.25s (Boss chuyển động nặng)',
  },
  hitTriggerMs: {
    shortHint: 'Thời điểm tung sát thương (mili-giây) kể từ lúc bắt đầu hoạt ảnh tấn công.',
    usage: 'Canh khớp đúng khoảnh khắc móng vuốt/vũ khí chạm vào người chơi trong clip attack.',
    logicDetail: 'Sau khi kết thúc pha cảnh báo (telegraphSec), hitbox sát thương kích hoạt đúng mốc hitTriggerMs.',
    example: '220ms (cắn nhanh) | 450ms (đập mạnh) | 600ms (Boss đập đất)',
  },
  fallbackProceduralRig: {
    shortHint: 'Bộ hoạt ảnh tự động dự phòng khi file .glb không nhúng AnimationClip.',
    usage: 'Chọn AUTO để tự nhận diện theo tên node (Wolf_Leg_FL, Wisp_Rocks, Boss_Arm_L...) hoặc chỉ định thủ công.',
    logicDetail:
      'Đảm bảo ngay cả model tĩnh 1 khối tải lên vẫn có hiệu ứng nhún nhảy/bay/vung tay sống động trong game.',
    example: 'AUTO (khuyên dùng) | SLIME (nhún nảy) | WISP (bay xoay) | BOSS (vung tay)',
  },
  creatureAmbientVfx: {
    shortHint: 'Hiệu ứng hạt / vòng sáng 3D tự phát liên tục quanh thân Quái hoặc Boss.',
    usage: 'Tạo dấu ấn nhận diện cho Quái Nguyên Tố, Quái Tinh Anh hoặc Boss (lửa cháy, bào tử độc, cầu ma pháp).',
    logicDetail:
      'Dùng pool hình học dùng chung (0 cấp phát RAM trong useFrame) và tự ẩn khi người chơi đứng xa để giữ 60 FPS.',
    example: 'Boss Đầm Lầy → TOXIC_SPORES | Boss Lửa → FIRE_EMBERS | Pháp Sư → ARCANE_ORBS',
  },
  creatureVfxColors: {
    shortHint: 'Màu nháy khi trúng đòn, màu vòng cảnh báo đỏ và màu hào quang Phase 2.',
    usage: 'Tùy biến màu sắc phản hồi chiến đấu phù hợp với chủ đề từng sinh vật.',
    logicDetail: 'Áp dụng vào vật liệu khi trúng đòn (hurtFlash), vòng telegraph trên mặt đất và hào quang cuồng nộ của Boss.',
    example: 'Cảnh báo: #ef4444 | Trúng đòn: #ffffff | Cuồng nộ Boss: #dc2626',
  },

  // === COMBAT STATS ===
  creatureMaxHp: {
    shortHint: 'Lượng máu gốc (HP) của sinh vật ở Cấp 1 (độ khó Thường).',
    usage: 'Quyết định số nhát đánh cần thiết để hạ gục Quái/Boss trước khi nhân theo cấp độ và khu vực.',
    logicDetail:
      'Máu thực tế = maxHp × (1 + (level - 1) × hpPerLevelPct/100) × region.mobHpMult × difficulty.hpMult × (2.0 nếu Tinh Anh).',
    example: 'Slime: 45 | Ma Trơi: 60 | Sói: 85 | Boss Cổ Thụ: 650',
  },
  creatureAttack: {
    shortHint: 'Sát thương gốc (ATK) mỗi đòn đánh thường ở Cấp 1.',
    usage: 'Cân bằng độ nguy hiểm của quái so với lượng máu người chơi (mặc định ~100 HP ở cấp 1).',
    logicDetail:
      'Sát thương thực tế nhân thêm theo cấp độ (atkPerLevelPct), hệ số vùng (mobAtkMult), độ khó và trừ theo phòng thủ người chơi.',
    example: 'Slime: 10 | Ma Trơi: 14 | Sói: 18 | Boss Cổ Thụ: 26',
  },
  creatureDefense: {
    shortHint: 'Chỉ số phòng thủ gốc (DEF), giảm trực tiếp sát thương nhận vào.',
    usage: 'Tăng cho quái giáp cứng (Bruiser/Boss) để khuyến khích người chơi nâng cấp vũ khí hoặc dùng kỹ năng.',
    logicDetail: 'Sát thương thực nhận = max(1, rawDamage - defense). Tăng thêm +1 mỗi 4 cấp độ.',
    example: 'Slime: 0 | Ma Trơi: 2 | Sói: 3 | Boss: 8',
  },
  creatureMoveSpeed: {
    shortHint: 'Tốc độ di chuyển cơ bản (mét/giây) khi đi tuần hoặc áp sát.',
    usage: 'So sánh với tốc độ chạy người chơi (~6.2 m/s): đặt thấp hơn để người chơi có thể thả diều, hoặc ngang bằng cho quái săn mồi.',
    logicDetail: 'Khi vào trạng thái đuổi theo (CHASE), tốc độ thực tế = moveSpeed × chaseSpeedMult.',
    example: 'Slime: 2.8 m/s | Ma Trơi: 3.2 m/s | Sói: 5.2 m/s | Boss: 3.6 m/s',
  },
  chaseSpeedMult: {
    shortHint: 'Hệ số nhân tốc độ khi phát hiện và đuổi theo người chơi (0.5 – 2.5).',
    usage: 'Đặt > 1.0 để quái đi tuần chậm rãi nhưng bứt tốc mạnh khi thấy mồi.',
    logicDetail: 'Tốc độ đuổi = moveSpeed × chaseSpeedMult (tăng thêm vào ban đêm theo nightStatMult).',
    example: '1.0 (đều) | 1.25 (bứt tốc đuổi) | 1.4 (Sói săn mồi)',
  },
  creatureAttackRange: {
    shortHint: 'Tầm tấn công tối đa (mét) để sinh vật bắt đầu tung đòn.',
    usage: 'Quái cận chiến đặt 1.8–2.8m; Sói lao vồ đặt 3.5–4.5m; Pháp sư tầm xa đặt 8–12m.',
    logicDetail: 'Khi khoảng cách đến mục tiêu <= attackRange và hết cooldown, AI chuyển sang TELEGRAPH → ATTACK.',
    example: 'Slime: 2.2m | Sói: 4.0m | Ma Trơi: 9.0m | Boss: 4.2m',
  },
  attackCooldownSec: {
    shortHint: 'Thời gian nghỉ (giây) giữa 2 lần tung đòn đánh liên tiếp.',
    usage: 'Tạo khoảng hở cho người chơi phản công hoặc hồi thể lực sau khi né đòn.',
    logicDetail: 'Sau khi thực hiện đòn đánh, AI giữ trạng thái COOLDOWN trong attackCooldownSec giây.',
    example: '1.2s (đánh nhanh) | 1.8s (chuẩn) | 2.6s (đòn nặng)',
  },
  telegraphSec: {
    shortHint: 'Thời gian cảnh báo (giây) trước khi đòn đánh gây sát thương.',
    usage: 'Cho người chơi đủ thời gian nhìn vòng đỏ/dáng thu mình để bấm né (Space/Dash).',
    logicDetail: 'Trong lúc telegraphSec, quái phát sáng đỏ cảnh báo hoặc hiển thị vòng AoE trên mặt đất.',
    example: '0.45s (Slime) | 0.65s (Sói thu mình vồ) | 1.15s (Boss đập đất)',
  },
  creatureCrit: {
    shortHint: 'Tỉ lệ chí mạng (0–0.8) và Hệ số sát thương chí mạng (1.2–3.0×).',
    usage: 'Tăng tính bất ngờ cho Sát thủ hoặc Boss; thường để 0.05 (5%) với quái thường.',
    logicDetail: 'Mỗi đòn đánh có xác suất critChance nhân sát thương lên critMultiplier lần.',
    example: 'Quái thường: 5% × 1.5 | Sát thủ/Boss: 15% × 1.75',
  },
  knockbackResist: {
    shortHint: 'Khả năng kháng hiệu ứng đẩy lùi khi bị chém/bắn (0 = bị đẩy 100%, 1 = miễn nhiễm).',
    usage: 'Đặt 0–0.2 cho quái nhỏ; 0.6–0.8 cho Đấu sĩ; 0.9–1.0 cho Boss để không bị đẩy văng khỏi đấu trường.',
    logicDetail: 'Lực đẩy lùi thực nhận = rawKnockback × (1 - knockbackResist).',
    example: 'Slime: 0.0 | Sói: 0.25 | Bruiser: 0.65 | Boss: 0.95',
  },
  hpRegenPerSec: {
    shortHint: 'Lượng máu tự hồi mỗi giây (HP/s) khi quái không giao tranh hoặc đang hồi sức.',
    usage: 'Tạo đặc trưng cho quái hệ Tự Nhiên / Đầm Lầy hoặc ngăn người chơi rỉa máu từ xa không giới hạn.',
    logicDetail: 'Cộng hpRegenPerSec mỗi giây (không vượt maxHp). Khi quái bị kéo quá leashRange sẽ hồi nhanh về đầy máu.',
    example: '0 (không hồi) | 2 HP/s (Slime tái tạo) | 8 HP/s (Boss Hộ Vệ)',
  },
  levelScaling: {
    shortHint: 'Phần trăm tăng thêm HP và ATK cho mỗi cấp độ phía trên Cấp 1.',
    usage: 'Kiểm soát độ dốc sức mạnh khi quái xuất hiện ở vùng cấp cao hoặc khi tổ đội nhiều người cấp cao.',
    logicDetail: 'Mặc định game: HP +14%/cấp, ATK +8%/cấp. Chỉnh thấp hơn nếu muốn quái dễ tiếp cận hơn ở late-game.',
    example: 'HP +14%/lv, ATK +8%/lv (chuẩn cân bằng)',
  },

  // === AI & AGGRO ===
  creatureHabitat: {
    shortHint: 'Môi trường sống và quy tắc di chuyển với mặt nước (Trên Cạn / Dưới Nước / Lưỡng Cư).',
    usage: 'Chọn LAND cho quái trên bờ (chặn không đi trên mặt nước); WATER cho quái bơi dưới sông/hồ (tấn công được lên cầu); AMPHIBIOUS cho quái vừa đi cạn vừa bơi.',
    logicDetail:
      'Engine Shared Core dùng constrainCreatureToHabitat() đồng nhất trên cả Client & Server 20Hz. Quái AMPHIBIOUS khi xuống nước tự chuyển sang clip swimClip.',
    example: 'Slime/Sói → LAND | Hải Xà/Sứa → WATER | Cá Sấu Đầm Lầy → AMPHIBIOUS',
  },
  creatureSwimClip: {
    shortHint: 'Tên AnimationClip nhúng trong .glb dùng khi quái đang bơi dưới nước (bắt buộc khuyến nghị cho Lưỡng Cư / Dưới Nước).',
    usage: 'Chọn tên clip bơi (ví dụ "swim"). Nếu để trống, engine sẽ tự tìm clip chứa từ khóa swim/paddle/float hoặc dùng hoạt ảnh bơi procedural dự phòng.',
    logicDetail:
      'Với quái AMPHIBIOUS, clip này phát tự động mỗi khi vào sông/hồ và crossfade mượt về walk/chase khi lên bờ. Với quái WATER, clip này phát liên tục khi di chuyển trong nước.',
    example: 'swim | Swim_Forward | Paddle',
  },
  creatureAggroRange: {
    shortHint: 'Bán kính phát hiện người chơi (mét) để bắt đầu lao vào tấn công.',
    usage: 'Đặt nhỏ (7–9m) cho quái vùng khởi đầu; rộng hơn (11–15m) cho quái canh gác hoặc Pháp sư.',
    logicDetail: 'Tự động bỏ qua người chơi đang Ẩn Thân trong bụi rậm (trừ khi đứng sát hơn revealDistance). Ban đêm nhân thêm nightAggroMult.',
    example: 'Slime: 8.5m | Sói: 10.0m | Ma Trơi: 11.5m | Boss: 15.0m',
  },
  creatureLeashRange: {
    shortHint: 'Khoảng cách tối đa (mét) tính từ ổ spawn mà quái đuổi theo trước khi quay về.',
    usage: 'Ngăn quái chạy theo người chơi xuyên cả bản đồ sang vùng khác.',
    logicDetail: 'Khi vượt quá leashRange so với spawnPos, quái bỏ mục tiêu, quay về ổ và hồi máu.',
    example: 'Quái thường: 18–24m | Sói săn mồi: 28m | Boss: khóa trong đấu trường',
  },
  patrolRadius: {
    shortHint: 'Bán kính đi tuần tra ngẫu nhiên (mét) quanh điểm spawn khi chưa thấy người chơi.',
    usage: 'Tạo cảm giác sinh vật sống động, không đứng im như tượng. Đặt 0 nếu muốn đứng gác cố định.',
    logicDetail: 'Mỗi vài giây AI chọn 1 điểm ngẫu nhiên trong hình tròn bán kính patrolRadius quanh spawnPos.',
    example: '0m (đứng gác) | 4.5m (Slime) | 7.0m (Sói đi tuần)',
  },
  preferredRange: {
    shortHint: 'Khoảng cách mong muốn (mét) đối với quái tầm xa (0 = áp sát cận chiến).',
    usage: 'Dùng cho Pháp sư / Cung thủ: nếu người chơi tiến gần hơn mức này, quái sẽ chủ động lùi lại giữ khoảng cách.',
    logicDetail: 'Chỉ áp dụng khi preferredRange > 0 (thường dùng với archetype RANGED_CASTER hoặc BOSS_CASTER).',
    example: 'Cận chiến: 0m | Ma Trơi: 6.5m | Boss Pháp Sư: 8.5m',
  },
  callForHelpRadius: {
    shortHint: 'Bán kính gọi đồng đội xung quanh (mét) khi sinh vật bị tấn công (0 = không gọi).',
    usage: 'Tạo hành vi bầy đàn chân thực cho Sói hoặc Slime: đánh 1 con sẽ kéo cả đàn trong bán kính này vào đánh.',
    logicDetail: 'Khi nhận sát thương lần đầu, mọi quái cùng vùng còn sống trong bán kính callForHelpRadius chuyển sang CHASE.',
    example: '0m (đánh đơn lẻ) | 6m (Slime) | 10m (Đàn Sói săn mồi)',
  },
  fleeHpPct: {
    shortHint: 'Ngưỡng % HP để quái hoảng sợ bỏ chạy (0 = chiến đấu tới chết).',
    usage: 'Tạo cá tính cho quái nhút nhát hoặc quái giữ kho báu bỏ chạy khi còn ít máu.',
    logicDetail: 'Khi hp / maxHp <= fleeHpPct, AI chạy ngược hướng người chơi trong thời gian ngắn.',
    example: '0 (không bỏ chạy) | 0.2 (bỏ chạy khi còn dưới 20% HP)',
  },
  nightMultipliers: {
    shortHint: 'Hệ số tăng tầm nhìn (Aggro) và sức mạnh (ATK/Speed) khi trời chuyển sang Ban Đêm.',
    usage: 'Làm ban đêm trở nên kịch tính và nguy hiểm hơn đúng chất sinh tồn thế giới mở.',
    logicDetail: 'Khi isNight === true, tầm phát hiện × nightAggroMult và ATK/tốc độ × nightStatMult.',
    example: 'Aggro 1.25×, Stat 1.15× (chuẩn ban đêm) | 1.0× (không đổi)',
  },

  // === SKILLS & BOSS PHASES ===
  mobProjectile: {
    shortHint: 'Loại đạn, tốc độ bay và màu sắc cho quái có khả năng bắn tầm xa.',
    usage: 'Cấu hình cho Ma Trơi, Pháp Sư hoặc Boss tầm xa.',
    logicDetail: 'Sinh thực thể ProjectileEntity dùng chung của engine (có va chạm tường/đá và đồng bộ mạng).',
    example: 'WISP_BOLT tốc độ 13 m/s màu #38bdf8 | BLIGHT_ORB tốc độ 11 m/s màu #a855f7',
  },
  lungeConfig: {
    shortHint: 'Tốc độ lao vồ (m/s) cho quái kiểu Sát thủ (ASSASSIN_LUNGER).',
    usage: 'Quyết định quãng đường và độ bất ngờ của cú vồ sau khi kết thúc telegraph.',
    logicDetail: 'Trong pha ATTACK, quái lướt thẳng theo hướng đã khóa với vận tốc lungeSpeed.',
    example: '13.5 m/s (Sói chuẩn) | 17 m/s (Báo sát thủ tốc độ cao)',
  },
  bossSkills: {
    shortHint: 'Danh sách các kỹ năng mà Boss có thể luân phiên sử dụng trong trận đấu.',
    usage: 'Tick chọn ít nhất 1 kỹ năng. Boss sẽ xoay vòng các kỹ năng này theo khoảng cách mục tiêu và giai đoạn (Phase).',
    logicDetail: 'Tất cả kỹ năng đều chạy qua 1 Boss SkillExecutor dùng chung, đồng bộ cả Solo lẫn Server 20Hz.',
    example: 'Cổ Thụ Vương: GROUND_SLAM + BOULDER_THROW + RING_OF_BLIGHT + MIRE_SPIT + SUMMON',
  },
  bossPhase2: {
    shortHint: 'Ngưỡng % HP kích hoạt Phase 2 (Cuồng Nộ) cùng hệ số nhân ATK & Tốc độ.',
    usage: 'Khi máu Boss tụt xuống dưới ngưỡng này, Boss chuyển màu đỏ rực, tung chiêu nhanh hơn và mạnh hơn.',
    logicDetail: 'Mặc định 0.50 (50% HP). Đặt 0 nếu Boss chỉ có 1 giai đoạn.',
    example: 'Ngưỡng 0.50 (50% HP) | ATK ×1.25 | Tốc độ ×1.2',
  },
  bossSummon: {
    shortHint: 'Chọn loại Quái từ Kho Quái và số lượng đệ tử mà Boss sẽ triệu hồi.',
    usage: 'Hoàn toàn linh hoạt: Boss Băng triệu hồi Slime Băng, Boss Rừng triệu hồi Sói hoặc Ma Trơi!',
    logicDetail: 'Khi Boss dùng kỹ năng SUMMON, engine sinh summonCount bản sao của summonCreatureId với cờ isMinion=true.',
    example: 'builtin_shadow_slime × 3 con | builtin_blight_wolf × 2 con',
  },
  defaultArenaRadius: {
    shortHint: 'Bán kính mặc định (mét) của Đấu Trường khi đặt Boss này lên bản đồ.',
    usage: 'Boss càng to hoặc có nhiều chiêu diện rộng thì nên đặt bán kính đấu trường lớn hơn.',
    logicDetail: 'Có thể ghi đè riêng cho từng Boss ở tab Bản Đồ Thế Giới.',
    example: '14m (Tiểu Boss) | 16–18m (Boss chuẩn) | 22m (World Boss khổng lồ)',
  },

  // === REWARDS & LOOT ===
  creatureExpReward: {
    shortHint: 'Điểm kinh nghiệm (EXP) gốc nhận được khi hạ gục ở Cấp 1.',
    usage: 'Cân bằng tốc độ lên cấp của người chơi khi farm vùng này.',
    logicDetail: 'EXP thực nhận nhân thêm theo cấp độ quái, hệ số vùng (mobExpMult) và độ khó.',
    example: 'Slime: 25 | Ma Trơi: 40 | Sói: 60 | Boss: 450',
  },
  creatureEmberRange: {
    shortHint: 'Khoảng Vàng / Ember (Tối thiểu – Tối đa) rơi ra trên mặt đất (Shared FFA).',
    usage: 'Khuyến khích người chơi săn quái mạnh và Boss để có tiền rèn/mua trang bị.',
    logicDetail: 'Vật phẩm rơi theo cơ chế Shared Free-For-All (người nhặt đầu tiên nhận thưởng nguyên tử trên server).',
    example: 'Slime: 5–12 | Sói: 15–28 | Boss: 120–200',
  },
  creatureDropChances: {
    shortHint: 'Xác suất rơi Bình Máu (0–1) và Vũ Khí (0–1) kèm độ hiếm tối thiểu.',
    usage: 'Ví dụ 0.25 = 25% cơ hội rơi. Boss nên đặt weaponDropChance = 1.0 và độ hiếm EPIC/LEGENDARY.',
    logicDetail: 'Khi quái chết, server/host roll xác suất rơi loot lên mặt đất tại vị trí hạ gục.',
    example: 'Quái thường: Bình máu 0.2, Vũ khí 0.08 (COMMON) | Boss: 1.0 / 1.0 (EPIC)',
  },
  creatureRespawnSec: {
    shortHint: 'Thời gian hồi sinh mặc định (giây) sau khi sinh vật bị hạ gục.',
    usage: 'Đặt 18–35s cho quái thường; 0s cho Boss hạ 1 lần/phiên, hoặc 180–600s cho World Boss hồi sinh định kỳ.',
    logicDetail: 'Quái chỉ hồi sinh khi hết thời gian VÀ không có người chơi đứng quá gần điểm spawn (<16m) để tránh spawn đè mặt.',
    example: 'Slime: 20s | Sói: 28s | Boss: 0s (1 lần) hoặc 300s (World Boss)',
  },

  // === REGION MOB & BOSS SPAWN CONTROLS (AdminWorldMapTab) ===
  regionMobDensityMult: {
    shortHint: 'Hệ số nhân tổng mật độ quái của toàn Khu Vực (0.0 – 3.0×).',
    usage: 'Chỉnh nhanh toàn bộ độ đông đúc của vùng mà không phải sửa từng loại quái một. Đặt 0 để tắt quái trong vùng.',
    logicDetail: 'Số lượng sinh thực tế của từng rule = round(rule.targetCount × region.mobDensityMult), bị chặn trên bởi maxActiveMobs.',
    example: '0.7 (Vùng khởi đầu thoáng) | 1.0 (Chuẩn) | 1.6 (Vùng nguy hiểm dày đặc)',
  },
  regionMaxActiveMobs: {
    shortHint: 'Giới hạn trần số lượng quái sống đồng thời tối đa trong Khu Vực này.',
    usage: 'Bảo vệ hiệu năng 60 FPS khi bạn tăng mật độ hoặc thêm nhiều loại quái vào cùng một vùng.',
    logicDetail: 'Spawner sẽ phân bổ theo tỉ lệ targetCount nhưng tổng số quái sống trong vùng không bao giờ vượt quá maxActiveMobs.',
    example: '14 (Vùng nhỏ) | 22 (Vùng trung bình) | 35 (Vùng rộng nhiều đàn quái)',
  },
  regionMobRespawnMult: {
    shortHint: 'Hệ số thời gian hồi sinh quái của vùng (nhỏ hơn 1 = hồi sinh nhanh hơn).',
    usage: 'Đặt 0.7 cho bãi farm nhanh; đặt 1.5 cho vùng yên tĩnh ít hồi sinh.',
    logicDetail: 'Thời gian hồi sinh thực tế = creatureRespawnSec × region.mobRespawnMult.',
    example: '0.7 (hồi nhanh 30%) | 1.0 (chuẩn) | 1.5 (hồi chậm)',
  },
  regionMobExpMult: {
    shortHint: 'Hệ số nhân phần thưởng EXP & Ember của toàn bộ quái trong vùng này.',
    usage: 'Tạo các "vùng thưởng nóng" (Hot Zone) có rủi ro cao nhưng farm cấp cực nhanh.',
    logicDetail: 'Nhân trực tiếp vào EXP và Ember của mọi quái sinh ra trong vùng.',
    example: '1.0 (chuẩn) | 1.35 (vùng nguy hiểm) | 1.8 (Thung Lũng Nấm cao cấp)',
  },
  regionNightDensityMult: {
    shortHint: 'Hệ số tăng mật độ quái khi trời tối (1.0 – 2.5×).',
    usage: 'Tạo cảm giác ban đêm nguy hiểm hơn khi quái đêm xuất hiện đông đảo hơn.',
    logicDetail: 'Kết hợp với các rule có timeOfDay = NIGHT_ONLY để bật thêm quái khi đồng hồ chuyển sang đêm.',
    example: '1.0 (như ban ngày) | 1.35 (đêm đông hơn 35%)',
  },
  regionMobRuleTargetCount: {
    shortHint: 'Số lượng mục tiêu (hoặc số ổ quái) của loại quái này trong vùng.',
    usage: 'Nhập 0 để tạm tắt. Kết hợp với Kích thước đàn (Pack Size) để tính tổng số con.',
    logicDetail: 'Spawner rải xác định theo mulberry32(worldSeed, regionId, ruleId) tuân thủ luật tránh sông/hồ/cầu, đường mòn và vùng an toàn.',
    example: 'Slime: 8 con | Sói: 4 ổ × đàn 2–3 con | Ma Trơi: 5 con',
  },
  regionMobPackSize: {
    shortHint: 'Số lượng quái đi chung một đàn/nhóm tại mỗi điểm spawn (Min – Max).',
    usage: 'Đặt 1–1 cho quái đi lẻ; đặt 2–4 cho bầy Sói hoặc đàn Slime để tạo cảm giác tự nhiên.',
    logicDetail: 'Mỗi điểm spawn hợp lệ sẽ sinh ngẫu nhiên xác định từ packSizeMin đến packSizeMax con đứng quây quần trong bán kính 2.5–4.5m.',
    example: '1–1 (đi lẻ) | 2–3 (đàn Sói nhỏ) | 3–5 (bầy Slime)',
  },
  regionMobMinSpacing: {
    shortHint: 'Khoảng cách tối thiểu (mét) giữa 2 ổ quái cùng loại trong vùng.',
    usage: 'Tránh việc quá nhiều ổ quái chồng sát nhau tạo điểm nghẽn khó đi qua.',
    logicDetail: 'Kiểm tra Poisson-Disc trước khi đặt mỗi ổ quái mới.',
    example: '10m (dày) | 16m (vừa phải) | 28m (rải thưa cho quái Tinh Anh)',
  },
  regionMobTimeOfDay: {
    shortHint: 'Khung thời gian trong ngày mà loại quái này hoạt động.',
    usage: 'Tạo hệ sinh thái Ngày/Đêm sống động: Slime xuất hiện ban ngày, Ma Trơi/Sói Bóng Đêm xuất hiện ban đêm.',
    logicDetail: 'ALL = luôn xuất hiện; DAY_ONLY = chỉ hoạt động ban ngày; NIGHT_ONLY = chỉ xuất hiện vào ban đêm.',
    example: 'Slime → ALL | Ma Trơi → NIGHT_ONLY | Ong Rừng → DAY_ONLY',
  },
  regionMobEliteChance: {
    shortHint: 'Xác suất (0.0 – 1.0) mỗi con quái sinh ra sẽ nâng cấp thành biến thể Tinh Anh (Elite).',
    usage: 'Đặt 0.1 (10%) để người chơi thi thoảng gặp quái Tinh Anh to hơn 1.25×, có hào quang vàng và rơi nhiều đồ ngon.',
    logicDetail: 'Quái Elite có kích thước ×1.25, HP ×1.9, ATK ×1.35, EXP & Ember ×2.2 và tỉ lệ rơi vũ khí cao hơn.',
    example: '0 (không có) | 0.12 (12% tỉ lệ Tinh Anh) | 0.35 (vùng Tinh Anh)',
  },
  regionMobLevelOverride: {
    shortHint: 'Ghi đè khoảng cấp độ riêng cho loại quái này (để 0 = dùng cấp độ chung của Vùng).',
    usage: 'Dùng khi bạn muốn đặt 1 loại quái canh gác cấp cao hơn mặt bằng chung của khu vực.',
    logicDetail: 'Nếu > 0 sẽ dùng thay cho region.levelMin / region.levelMax.',
    example: '0–0 (theo vùng) | 8–10 (quái gác đền cấp cao)',
  },
  regionMobPlacementMode: {
    shortHint: 'Chọn rải tự động trong ranh giới vùng hoặc tự chấm tọa độ ổ quái cố định trên bản đồ 2D.',
    usage: 'Dùng Rải Tự Động cho quái hoang dã; dùng Tọa Độ Cố Định cho quái gác cổng, gác rương hoặc ổ quái đặc biệt.',
    logicDetail: 'PROCEDURAL_REGION rải theo seed; FIXED_PLACEMENTS sinh chính xác tại các tọa độ (x, z) bạn click trên bản đồ 2D.',
    example: 'Slime rừng → PROCEDURAL_REGION | Sói gác cầu → FIXED_PLACEMENTS',
  },
  regionBossArenaPos: {
    shortHint: 'Tọa độ tâm Đấu Trường Boss (X, Z) và Bán kính đấu trường (mét).',
    usage: 'Bấm nút "Chấm vị trí Boss trên 2D" rồi click lên bản đồ bên trái để đặt Đấu Trường ở vị trí mong muốn.',
    logicDetail: 'Tự động tạo Đấu Trường Boss (BossArena) với vòng tường năng lượng khi Boss thức tỉnh và hiển thị biểu tượng Đầu Lâu trên Bản đồ thế giới.',
    example: 'X: -205, Z: -215, Bán kính: 16m',
  },
  regionBossMultipliers: {
    shortHint: 'Hệ số nhân HP, ATK và Cấp độ riêng cho Boss đặt tại Khu Vực này.',
    usage: 'Cho phép tái sử dụng cùng 1 Boss từ Kho ở nhiều vùng với độ khó tăng dần.',
    logicDetail: 'Máu Boss = creature.maxHp × bossRule.hpMult × difficulty.bossHpMult. Để cấp độ = 0 để tự tính theo vùng.',
    example: 'Vùng trung cấp: HP 1.0×, ATK 1.0× | Vùng cuối: HP 1.8×, ATK 1.4×',
  },
  regionBossRespawnSec: {
    shortHint: 'Thời gian Boss tái sinh (giây) sau khi bị hạ gục (0 = chỉ hạ 1 lần mỗi phiên).',
    usage: 'Đặt 0 cho Boss cốt truyện/phòng chuẩn; đặt 180–600s để biến thành World Boss hồi sinh định kỳ cho tổ đội săn lặp lại.',
    logicDetail: 'Khi > 0, sau respawnSec giây kể từ lúc Boss bị tiêu diệt, đấu trường mở lại và Boss hồi sinh đầy máu.',
    example: '0s (hạ 1 lần) | 240s (World Boss hồi sinh mỗi 4 phút)',
  },
  regionBossCustomName: {
    shortHint: 'Tên riêng ghi đè cho Boss tại khu vực này (để trống = dùng tên gốc trong Kho).',
    usage: 'Ví dụ dùng chung Boss Cổ Thụ nhưng ở Đồi Tuyết đặt tên "Cổ Thụ Băng Giá", ở Rừng Anh Đào đặt "Vệ Thần Hoa Anh Đào".',
    logicDetail: 'Hiển thị song ngữ { vi, en } trên thanh máu Boss và thông báo thức tỉnh.',
    example: 'VI: "Cổ Thụ Băng Giá" | EN: "Frostspire Guardian"',
  },
};

function clampNum(v, fallback, min, max, decimals = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(min, Math.min(max, n));
  const p = Math.pow(10, decimals);
  return Math.round(clamped * p) / p;
}

function clampInt(v, fallback, min, max) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeOptionalLocalized(raw) {
  if (!raw || typeof raw !== 'object') return { vi: '', en: '' };
  const vi = typeof raw.vi === 'string' ? raw.vi.trim().slice(0, 80) : '';
  const en = typeof raw.en === 'string' ? raw.en.trim().slice(0, 80) : '';
  return { vi, en };
}

/**
 * Generates clean, balanced default mobSpawns for a region that does not yet have explicit mobSpawns.
 * 100% backward-compatible with existing WorldRegionsConfig.
 */
export function buildDefaultMobSpawnsForRegion(region = null) {
  if (region && region.isSafeZone) return [];
  const lvMin = Number(region?.levelMin ?? 1);
  const density = Number(region?.mobDensityMult ?? 1.0);
  const areaFactor =
    region && Number.isFinite(region.width) && Number.isFinite(region.height)
      ? Math.max(0.55, Math.min(1.8, (region.width * region.height) / (260 * 240)))
      : 1.0;

  const slimeCount = clampInt(Math.round((lvMin <= 2 ? 7 : lvMin <= 5 ? 4 : 3) * areaFactor * Math.max(0.5, density)), 4, 1, 24);
  const wispCount = clampInt(Math.round((lvMin <= 2 ? 3 : lvMin <= 5 ? 5 : 6) * areaFactor * Math.max(0.5, density)), 3, 1, 24);
  const wolfCount = clampInt(Math.round((lvMin <= 2 ? 2 : lvMin <= 5 ? 4 : 6) * areaFactor * Math.max(0.5, density)), 2, 1, 24);

  const rules = [
    {
      id: 'mob_rule_slime',
      creatureId: 'builtin_shadow_slime',
      enabled: true,
      placementMode: 'PROCEDURAL_REGION',
      targetCount: slimeCount,
      packSizeMin: 1,
      packSizeMax: lvMin >= 4 ? 2 : 1,
      minSpacing: 14,
      levelMinOverride: 0,
      levelMaxOverride: 0,
      respawnSecOverride: 0,
      timeOfDay: 'ALL',
      eliteChance: lvMin >= 5 ? 0.1 : 0.05,
      scaleMin: 0.9,
      scaleMax: 1.15,
      fixedPoints: [],
    },
    {
      id: 'mob_rule_wisp',
      creatureId: 'builtin_stone_wisp',
      enabled: true,
      placementMode: 'PROCEDURAL_REGION',
      targetCount: wispCount,
      packSizeMin: 1,
      packSizeMax: 1,
      minSpacing: 16,
      levelMinOverride: 0,
      levelMaxOverride: 0,
      respawnSecOverride: 0,
      timeOfDay: 'ALL',
      eliteChance: lvMin >= 4 ? 0.12 : 0.05,
      scaleMin: 0.92,
      scaleMax: 1.12,
      fixedPoints: [],
    },
    {
      id: 'mob_rule_wolf',
      creatureId: 'builtin_blight_wolf',
      enabled: true,
      placementMode: 'PROCEDURAL_REGION',
      targetCount: wolfCount,
      packSizeMin: 1,
      packSizeMax: lvMin >= 4 ? 2 : 1,
      minSpacing: 18,
      levelMinOverride: 0,
      levelMaxOverride: 0,
      respawnSecOverride: 0,
      timeOfDay: 'ALL',
      eliteChance: lvMin >= 5 ? 0.15 : 0.08,
      scaleMin: 0.92,
      scaleMax: 1.15,
      fixedPoints: [],
    },
    {
      id: 'mob_rule_river_serpent',
      creatureId: 'builtin_river_serpent',
      enabled: true,
      placementMode: 'PROCEDURAL_REGION',
      targetCount: clampInt(Math.round(3 * areaFactor * Math.max(0.5, density)), 2, 1, 10),
      packSizeMin: 1,
      packSizeMax: 2,
      minSpacing: 16,
      levelMinOverride: 0,
      levelMaxOverride: 0,
      respawnSecOverride: 0,
      timeOfDay: 'ALL',
      eliteChance: lvMin >= 4 ? 0.1 : 0.05,
      scaleMin: 0.92,
      scaleMax: 1.18,
      fixedPoints: [],
    },
    {
      id: 'mob_rule_tide_jelly',
      creatureId: 'builtin_tide_jelly',
      enabled: true,
      placementMode: 'PROCEDURAL_REGION',
      targetCount: clampInt(Math.round(3 * areaFactor * Math.max(0.5, density)), 2, 1, 10),
      packSizeMin: 1,
      packSizeMax: 2,
      minSpacing: 16,
      levelMinOverride: 0,
      levelMaxOverride: 0,
      respawnSecOverride: 0,
      timeOfDay: 'ALL',
      eliteChance: lvMin >= 4 ? 0.1 : 0.05,
      scaleMin: 0.9,
      scaleMax: 1.16,
      fixedPoints: [],
    },
    {
      id: 'mob_rule_mire_croc',
      creatureId: 'builtin_mire_croc',
      enabled: true,
      placementMode: 'PROCEDURAL_REGION',
      targetCount: clampInt(Math.round(2 * areaFactor * Math.max(0.5, density)), 2, 1, 8),
      packSizeMin: 1,
      packSizeMax: 1,
      minSpacing: 22,
      levelMinOverride: 0,
      levelMaxOverride: 0,
      respawnSecOverride: 0,
      timeOfDay: 'ALL',
      eliteChance: lvMin >= 4 ? 0.12 : 0.06,
      scaleMin: 0.95,
      scaleMax: 1.2,
      fixedPoints: [],
    },
  ];
  return rules;
}

/**
 * Converts legacy region.hasBossArena + region.bossName into a concrete RegionBossSpawnRule[].
 */
export function buildDefaultBossSpawnsForRegion(region = null) {
  if (!region || !region.hasBossArena) return [];
  const rawName = typeof region.bossName === 'string' && region.bossName.trim() ? region.bossName.trim() : '';
  return [
    {
      id: `boss_rule_${region.id || 'arena'}`,
      creatureId: 'builtin_forest_guardian',
      enabled: true,
      arenaX: clampNum(region.centerX ?? 0, 0, -680, 680, 1),
      arenaZ: clampNum(region.centerZ ?? 0, 0, -680, 680, 1),
      arenaRadius: 16,
      customNameOverride: rawName ? { vi: rawName, en: rawName } : { vi: '', en: '' },
      levelOverride: 0,
      hpMult: clampNum(region.mobHpMult ?? 1.0, 1.0, 0.2, 10.0, 2),
      atkMult: clampNum(region.mobAtkMult ?? 1.0, 1.0, 0.2, 10.0, 2),
      respawnSec: 0,
      timeOfDay: 'ALL',
    },
  ];
}

export function sanitizeRegionMobSpawns(rawSpawns, region = null) {
  if (!Array.isArray(rawSpawns)) {
    return buildDefaultMobSpawnsForRegion(region);
  }
  const seen = new Set();
  const out = [];
  for (let i = 0; i < rawSpawns.length && out.length < 32; i++) {
    const r = rawSpawns[i];
    if (!r || typeof r !== 'object') continue;
    const creatureId =
      typeof r.creatureId === 'string' && /^[a-z0-9_-]{2,64}$/.test(r.creatureId.trim().toLowerCase())
        ? r.creatureId.trim().toLowerCase()
        : '';
    if (!creatureId) continue;

    let id =
      typeof r.id === 'string' && /^[a-z0-9_-]{2,64}$/.test(r.id.trim().toLowerCase())
        ? r.id.trim().toLowerCase()
        : `mob_rule_${creatureId}_${i + 1}`;
    while (seen.has(id)) {
      id = `${id}_${i + 1}`;
    }
    seen.add(id);

    const placementMode =
      r.placementMode === 'FIXED_PLACEMENTS' ? 'FIXED_PLACEMENTS' : 'PROCEDURAL_REGION';
    const packSizeMin = clampInt(r.packSizeMin, 1, 1, 6);
    const packSizeMax = clampInt(r.packSizeMax, packSizeMin, packSizeMin, 8);
    const scaleMin = clampNum(r.scaleMin, 0.9, 0.25, 4.0, 2);
    const scaleMax = clampNum(r.scaleMax, Math.max(scaleMin, 1.15), scaleMin, 4.0, 2);
    const levelMinOverride = clampInt(r.levelMinOverride, 0, 0, 100);
    const levelMaxOverride =
      levelMinOverride > 0
        ? clampInt(r.levelMaxOverride, levelMinOverride, levelMinOverride, 100)
        : clampInt(r.levelMaxOverride, 0, 0, 100);
    const timeOfDay = SPAWN_TIME_OF_DAY_OPTIONS.includes(r.timeOfDay) ? r.timeOfDay : 'ALL';

    const rawPoints = Array.isArray(r.fixedPoints) ? r.fixedPoints : [];
    const fixedPoints = rawPoints
      .filter(
        (pt) =>
          pt &&
          typeof pt === 'object' &&
          Number.isFinite(Number(pt.x)) &&
          Number.isFinite(Number(pt.z))
      )
      .slice(0, 48)
      .map((pt) => ({
        x: clampNum(pt.x, 0, -700, 700, 1),
        z: clampNum(pt.z, 0, -700, 700, 1),
        rotationYDeg: clampNum(pt.rotationYDeg, 0, -180, 180, 1),
        scale: clampNum(pt.scale, 1.0, 0.25, 4.0, 2),
      }));

    out.push({
      id,
      creatureId,
      enabled: r.enabled !== false,
      placementMode,
      targetCount: clampInt(
        r.targetCount,
        placementMode === 'FIXED_PLACEMENTS' ? fixedPoints.length : 5,
        0,
        80
      ),
      packSizeMin,
      packSizeMax,
      minSpacing: clampNum(r.minSpacing, 14, 3, 120, 1),
      levelMinOverride,
      levelMaxOverride,
      respawnSecOverride: clampInt(r.respawnSecOverride, 0, 0, 3600),
      timeOfDay,
      eliteChance: clampNum(r.eliteChance, 0.08, 0, 1, 2),
      scaleMin,
      scaleMax,
      fixedPoints,
    });
  }
  return out;
}

export function sanitizeRegionBossSpawns(rawSpawns, region = null) {
  if (!Array.isArray(rawSpawns)) {
    return buildDefaultBossSpawnsForRegion(region);
  }
  const seen = new Set();
  const out = [];
  for (let i = 0; i < rawSpawns.length && out.length < 8; i++) {
    const r = rawSpawns[i];
    if (!r || typeof r !== 'object') continue;
    const creatureId =
      typeof r.creatureId === 'string' && /^[a-z0-9_-]{2,64}$/.test(r.creatureId.trim().toLowerCase())
        ? r.creatureId.trim().toLowerCase()
        : '';
    if (!creatureId) continue;

    let id =
      typeof r.id === 'string' && /^[a-z0-9_-]{2,64}$/.test(r.id.trim().toLowerCase())
        ? r.id.trim().toLowerCase()
        : `boss_rule_${creatureId}_${i + 1}`;
    while (seen.has(id)) {
      id = `${id}_${i + 1}`;
    }
    seen.add(id);

    const timeOfDay = SPAWN_TIME_OF_DAY_OPTIONS.includes(r.timeOfDay) ? r.timeOfDay : 'ALL';
    out.push({
      id,
      creatureId,
      enabled: r.enabled !== false,
      arenaX: clampNum(r.arenaX, region?.centerX ?? 0, -680, 680, 1),
      arenaZ: clampNum(r.arenaZ, region?.centerZ ?? 0, -680, 680, 1),
      arenaRadius: clampNum(r.arenaRadius, 16, 10, 34, 1),
      customNameOverride: sanitizeOptionalLocalized(r.customNameOverride),
      levelOverride: clampInt(r.levelOverride, 0, 0, 100),
      hpMult: clampNum(r.hpMult, 1.0, 0.2, 10.0, 2),
      atkMult: clampNum(r.atkMult, 1.0, 0.2, 10.0, 2),
      respawnSec: clampInt(r.respawnSec, 0, 0, 7200),
      timeOfDay,
    });
  }
  return out;
}
