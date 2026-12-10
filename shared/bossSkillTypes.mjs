/**
 * Shared Data-Driven Boss Skill Definitions, Delivery Primitives,
 * Multi-Phase Loadout Sanitizers & Interactive (?) Field Help Dictionary.
 * Single Source of Truth used by Server, Admin Console, and 3D Game Runtime.
 */

import { CREATURE_ELEMENTS, CREATURE_PROJECTILE_KINDS } from './creatureAssetTypes.mjs';

export const SKILL_OWNER_SCOPES = ['BOSS', 'MOB', 'UNIVERSAL'];

export const SKILL_DELIVERY_TYPES = [
  'AOE_CIRCLE',
  'PROJECTILE_FAN',
  'PROJECTILE_RING',
  'PARABOLIC_HAZARD',
  'CONE_CLEAVE',
  'DASH_CHARGE',
  'SUMMON_MINIONS',
];

export const SKILL_AIM_MODES = ['TARGET_POS', 'LEAD_VELOCITY', 'SELF', 'RANDOM_ARENA'];

export const SKILL_TELEGRAPH_SHAPES = [
  'CIRCLE',
  'MULTI_CIRCLE',
  'CONE',
  'LINE',
  'RING_SELF',
  'NONE',
];

export const SKILL_HAZARD_KINDS = ['NONE', 'SLOW_MUD', 'POISON', 'BURN'];

export const SKILL_ANIM_SLOTS = ['attack', 'skill1', 'skill2', 'roar', 'dash'];

export const SKILL_SOUND_KEYS = ['BOSS_SLAM', 'SWING_HEAVY', 'CAST_ARCANE', 'ROAR'];

export const SKILL_DELIVERY_META = {
  AOE_CIRCLE: {
    id: 'AOE_CIRCLE',
    defaultShape: 'CIRCLE',
    name: { vi: 'Nổ Vòng Tròn (AoE)', en: 'AoE Circle Impact' },
    shortDesc: {
      vi: 'Cảnh báo 1 hoặc nhiều vòng tròn rồi phát nổ gây sát thương diện rộng & rung camera.',
      en: 'Telegraphs one or more ground circles then detonates for heavy area damage.',
    },
    badgeColor: '#ef4444',
  },
  PROJECTILE_FAN: {
    id: 'PROJECTILE_FAN',
    defaultShape: 'NONE',
    name: { vi: 'Bắn Đạn Hình Quạt', en: 'Projectile Fan' },
    shortDesc: {
      vi: 'Phóng 1 hoặc nhiều đạn thẳng theo góc quạt về phía mục tiêu.',
      en: 'Launches one or multiple linear projectiles in a fan toward the target.',
    },
    badgeColor: '#f59e0b',
  },
  PROJECTILE_RING: {
    id: 'PROJECTILE_RING',
    defaultShape: 'RING_SELF',
    name: { vi: 'Vòng Đạn Tỏa 360°', en: '360° Projectile Ring' },
    shortDesc: {
      vi: 'Tụ lực rồi bắn tỏa vòng tròn cầu năng lượng 360° quanh thân Boss.',
      en: 'Channels then radiates a 360° ring of projectiles outward from the boss.',
    },
    badgeColor: '#ec4899',
  },
  PARABOLIC_HAZARD: {
    id: 'PARABOLIC_HAZARD',
    defaultShape: 'MULTI_CIRCLE',
    name: { vi: 'Phun Parabol & Vũng Độc', en: 'Parabolic Hazard Lob' },
    shortDesc: {
      vi: 'Ném vật thể theo quỹ đạo parabol, đáp xuống gây sát thương và để lại vũng làm chậm/đốt/độc.',
      en: 'Lobs parabolic projectiles that leave slowing, poison, or burning ground puddles.',
    },
    badgeColor: '#a855f7',
  },
  CONE_CLEAVE: {
    id: 'CONE_CLEAVE',
    defaultShape: 'CONE',
    name: { vi: 'Quét Hình Quạt (Cleave)', en: 'Cone Cleave' },
    shortDesc: {
      vi: 'Cảnh báo vùng hình quạt trước mặt Boss rồi vung tay/thổi hơi thở quét sát thương diện rộng.',
      en: 'Telegraphs a frontal cone then sweeps for heavy cleave damage and knockback.',
    },
    badgeColor: '#38bdf8',
  },
  DASH_CHARGE: {
    id: 'DASH_CHARGE',
    defaultShape: 'LINE',
    name: { vi: 'Lao Húc Đường Thẳng', en: 'Line Dash Charge' },
    shortDesc: {
      vi: 'Kẻ đường cảnh báo thẳng rồi Boss lao húc tốc độ cao xuyên qua, gây sát thương & hất văng.',
      en: 'Telegraphs a straight lane then charges through it at high speed.',
    },
    badgeColor: '#f97316',
  },
  SUMMON_MINIONS: {
    id: 'SUMMON_MINIONS',
    defaultShape: 'RING_SELF',
    name: { vi: 'Triệu Hồi Đệ Tử', en: 'Summon Minions' },
    shortDesc: {
      vi: 'Tụ lực triệu hồi thêm quái từ Kho Quái xung quanh Boss vào đấu trường.',
      en: 'Summons creature reinforcements from the Creature Library around the boss.',
    },
    badgeColor: '#10b981',
  },
};

export const SKILL_AIM_MODE_META = {
  TARGET_POS: {
    id: 'TARGET_POS',
    name: { vi: 'Tại vị trí mục tiêu', en: 'At Target Position' },
  },
  LEAD_VELOCITY: {
    id: 'LEAD_VELOCITY',
    name: { vi: 'Đón đầu hướng chạy', en: 'Lead Target Velocity' },
  },
  SELF: {
    id: 'SELF',
    name: { vi: 'Quanh thân Boss', en: 'Around Boss Self' },
  },
  RANDOM_ARENA: {
    id: 'RANDOM_ARENA',
    name: { vi: 'Ngẫu nhiên trong đấu trường', en: 'Random in Arena' },
  },
};

export const SKILL_TELEGRAPH_SHAPE_META = {
  CIRCLE: { id: 'CIRCLE', name: { vi: 'Vòng tròn đơn (CIRCLE)', en: 'Single Circle' } },
  MULTI_CIRCLE: { id: 'MULTI_CIRCLE', name: { vi: 'Nhiều vòng tròn (MULTI_CIRCLE)', en: 'Multiple Circles' } },
  CONE: { id: 'CONE', name: { vi: 'Hình quạt trước mặt (CONE)', en: 'Frontal Cone' } },
  LINE: { id: 'LINE', name: { vi: 'Vệt đường thẳng (LINE)', en: 'Charge Line' } },
  RING_SELF: { id: 'RING_SELF', name: { vi: 'Vòng tụ lực quanh Boss (RING_SELF)', en: 'Self Channel Ring' } },
  NONE: { id: 'NONE', name: { vi: 'Không vẽ sàn (NONE)', en: 'No Ground Telegraph' } },
};

export const SKILL_HAZARD_META = {
  NONE: { id: 'NONE', name: { vi: 'Không để lại vũng', en: 'No Ground Hazard' }, color: '#94a3b8' },
  SLOW_MUD: { id: 'SLOW_MUD', name: { vi: 'Bùn Độc (Làm chậm)', en: 'Slowing Mire' }, color: '#7e22ce' },
  POISON: { id: 'POISON', name: { vi: 'Vũng Độc (Rút máu + Chậm)', en: 'Poison Pool' }, color: '#22c55e' },
  BURN: { id: 'BURN', name: { vi: 'Dung Nham (Đốt cháy)', en: 'Lava Burn' }, color: '#f97316' },
};

export const SKILL_ANIM_SLOT_META = {
  attack: { id: 'attack', name: { vi: 'Đòn đánh chính (attack)', en: 'Primary Attack' } },
  skill1: { id: 'skill1', name: { vi: 'Đập đất / Kỹ năng 1 (skill1)', en: 'Ground Slam / Skill 1' } },
  skill2: { id: 'skill2', name: { vi: 'Vung quét / Kỹ năng 2 (skill2)', en: 'Wide Sweep / Skill 2' } },
  roar: { id: 'roar', name: { vi: 'Gầm / Triệu hồi (roar)', en: 'Roar / Channel' } },
  dash: { id: 'dash', name: { vi: 'Lao vồ / Húc (dash)', en: 'Dash / Charge' } },
};

export const SKILL_SOUND_META = {
  BOSS_SLAM: { id: 'BOSS_SLAM', name: { vi: 'Đập đất nặng (BOSS_SLAM)', en: 'Heavy Slam' } },
  SWING_HEAVY: { id: 'SWING_HEAVY', name: { vi: 'Vung / Ném mạnh (SWING_HEAVY)', en: 'Heavy Swing / Throw' } },
  CAST_ARCANE: { id: 'CAST_ARCANE', name: { vi: 'Niệm phép / Phun (CAST_ARCANE)', en: 'Arcane Cast' } },
  ROAR: { id: 'ROAR', name: { vi: 'Tiếng gầm Boss (ROAR)', en: 'Boss Roar' } },
};

export const LEGACY_SKILL_ID_MAP = {
  GROUND_SLAM: 'builtin_ground_slam',
  BOULDER_THROW: 'builtin_boulder_throw',
  RING_OF_BLIGHT: 'builtin_ring_of_blight',
  MIRE_SPIT: 'builtin_mire_spit',
  SUMMON: 'builtin_summon',
};

/**
 * 5 Built-in Boss Skills matching original Lumina combat mechanics,
 * now 100% data-driven and usable as templates for custom skills.
 */
export const BUILTIN_SKILL_DEFINITIONS = [
  {
    id: 'builtin_ground_slam',
    slug: 'ground_slam',
    ownerScope: 'BOSS',
    deliveryType: 'AOE_CIRCLE',
    element: 'NATURE',
    name: { vi: 'Đập Đất Xung Kích', en: 'Ground Slam' },
    description: {
      vi: 'Cảnh báo vòng tròn lớn rồi giáng mạnh xuống mặt đất gây sát thương diện rộng & rung camera.',
      en: 'Telegraphs a large ground circle then slams down for heavy AoE damage and camera shake.',
    },
    isBuiltin: true,
    targeting: {
      minRange: 0,
      maxRange: 8.5,
      aimMode: 'TARGET_POS',
      targetCount: 1,
      spreadRadius: 0,
    },
    timing: {
      telegraphSec: 0.85,
      cooldownSec: 4.5,
      recoverySec: 0.95,
    },
    telegraph: {
      shape: 'CIRCLE',
      radius: 3.6,
      width: 2.0,
      angleDeg: 90,
      colorHex: '#ef4444',
      cameraShake: 0.55,
    },
    payload: {
      damageMult: 1.15,
      knockback: 1.6,
      projectileKind: 'BOULDER',
      projectileCount: 1,
      fanAngleDeg: 0,
      projectileSpeed: 12,
      projectileRadius: 0.6,
      projectileColor: '#ef4444',
      arcHeight: 3.0,
      arcDurationMs: 600,
      hazardKind: 'NONE',
      hazardRadius: 1.5,
      hazardDurationMs: 5000,
      hazardSlowFactor: 0.55,
      hazardDps: 0,
      dashDistance: 8,
      dashSpeed: 16,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 2,
      summonRadius: 4.8,
    },
    presentation: {
      defaultAnimSlot: 'skill1',
      vfxRingMaxRadius: 4.5,
      vfxColorHex: '#ff595e',
      soundKey: 'BOSS_SLAM',
    },
    phase2Override: {
      radius: 4.3,
      damageMult: 1.32,
      cooldownMult: 0.85,
    },
  },
  {
    id: 'builtin_boulder_throw',
    slug: 'boulder_throw',
    ownerScope: 'BOSS',
    deliveryType: 'PROJECTILE_FAN',
    element: 'NONE',
    name: { vi: 'Ném Đá Khổng Lồ', en: 'Boulder Throw' },
    description: {
      vi: 'Ném loạt tảng đá tốc độ cao theo hình quạt về phía mục tiêu ở tầm trung và xa.',
      en: 'Hurls heavy boulders in a fan toward distant targets.',
    },
    isBuiltin: true,
    targeting: {
      minRange: 3.2,
      maxRange: 18,
      aimMode: 'TARGET_POS',
      targetCount: 1,
      spreadRadius: 0,
    },
    timing: {
      telegraphSec: 0.58,
      cooldownSec: 4.0,
      recoverySec: 0.85,
    },
    telegraph: {
      shape: 'NONE',
      radius: 2.5,
      width: 1.8,
      angleDeg: 40,
      colorHex: '#f59e0b',
      cameraShake: 0.2,
    },
    payload: {
      damageMult: 1.0,
      knockback: 1.2,
      projectileKind: 'BOULDER',
      projectileCount: 3,
      fanAngleDeg: 40,
      projectileSpeed: 12.2,
      projectileRadius: 0.72,
      projectileColor: '#8d7b68',
      arcHeight: 2.5,
      arcDurationMs: 600,
      hazardKind: 'NONE',
      hazardRadius: 1.4,
      hazardDurationMs: 4000,
      hazardSlowFactor: 0.6,
      hazardDps: 0,
      dashDistance: 8,
      dashSpeed: 16,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 2,
      summonRadius: 4.8,
    },
    presentation: {
      defaultAnimSlot: 'attack',
      vfxRingMaxRadius: 2.6,
      vfxColorHex: '#f59e0b',
      soundKey: 'SWING_HEAVY',
    },
    phase2Override: {
      projectileCount: 5,
      damageMult: 1.15,
      cooldownMult: 0.85,
    },
  },
  {
    id: 'builtin_ring_of_blight',
    slug: 'ring_of_blight',
    ownerScope: 'BOSS',
    deliveryType: 'PROJECTILE_RING',
    element: 'BLIGHT',
    name: { vi: 'Vòng Xoáy Tàn Độc', en: 'Ring of Blight' },
    description: {
      vi: 'Tụ năng lượng rồi bắn tỏa 8–12 cầu tàn độc 360° quanh thân Boss.',
      en: 'Channels dark energy and radiates 8–12 blight orbs 360° around the boss.',
    },
    isBuiltin: true,
    targeting: {
      minRange: 0,
      maxRange: 16,
      aimMode: 'SELF',
      targetCount: 1,
      spreadRadius: 0,
    },
    timing: {
      telegraphSec: 0.68,
      cooldownSec: 6.5,
      recoverySec: 0.95,
    },
    telegraph: {
      shape: 'RING_SELF',
      radius: 4.2,
      width: 1.5,
      angleDeg: 360,
      colorHex: '#ff2e63',
      cameraShake: 0.3,
    },
    payload: {
      damageMult: 0.85,
      knockback: 0.9,
      projectileKind: 'BLIGHT_ORB',
      projectileCount: 8,
      fanAngleDeg: 360,
      projectileSpeed: 10.0,
      projectileRadius: 0.5,
      projectileColor: '#ff2e63',
      arcHeight: 2.5,
      arcDurationMs: 600,
      hazardKind: 'NONE',
      hazardRadius: 1.4,
      hazardDurationMs: 4000,
      hazardSlowFactor: 0.6,
      hazardDps: 0,
      dashDistance: 8,
      dashSpeed: 16,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 2,
      summonRadius: 4.8,
    },
    presentation: {
      defaultAnimSlot: 'skill2',
      vfxRingMaxRadius: 5.5,
      vfxColorHex: '#ff2e63',
      soundKey: 'CAST_ARCANE',
    },
    phase2Override: {
      projectileCount: 12,
      damageMult: 0.95,
      cooldownMult: 0.82,
    },
  },
  {
    id: 'builtin_mire_spit',
    slug: 'mire_spit',
    ownerScope: 'BOSS',
    deliveryType: 'PARABOLIC_HAZARD',
    element: 'BLIGHT',
    name: { vi: 'Phun Bùn Độc', en: 'Mire Spit' },
    description: {
      vi: 'Phun các cầu bùn theo quỹ đạo parabol đón đầu mục tiêu, tạo vũng làm chậm trên sàn đấu trường.',
      en: 'Lobs parabolic mud globs ahead of targets, leaving slowing mire puddles.',
    },
    isBuiltin: true,
    targeting: {
      minRange: 4.5,
      maxRange: 14.5,
      aimMode: 'LEAD_VELOCITY',
      targetCount: 1,
      spreadRadius: 2.8,
    },
    timing: {
      telegraphSec: 0.65,
      cooldownSec: 10.5,
      recoverySec: 0.9,
    },
    telegraph: {
      shape: 'MULTI_CIRCLE',
      radius: 1.5,
      width: 1.5,
      angleDeg: 60,
      colorHex: '#a855f7',
      cameraShake: 0.15,
    },
    payload: {
      damageMult: 0.65,
      knockback: 0.4,
      projectileKind: 'MUD_GLOB',
      projectileCount: 1,
      fanAngleDeg: 0,
      projectileSpeed: 10,
      projectileRadius: 0.48,
      projectileColor: '#7e22ce',
      arcHeight: 3.4,
      arcDurationMs: 620,
      hazardKind: 'SLOW_MUD',
      hazardRadius: 1.4,
      hazardDurationMs: 5800,
      hazardSlowFactor: 0.55,
      hazardDps: 0,
      dashDistance: 8,
      dashSpeed: 16,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 2,
      summonRadius: 4.8,
    },
    presentation: {
      defaultAnimSlot: 'skill2',
      vfxRingMaxRadius: 2.2,
      vfxColorHex: '#a855f7',
      soundKey: 'CAST_ARCANE',
    },
    phase2Override: {
      targetCount: 3,
      damageMult: 0.78,
      cooldownMult: 0.85,
    },
  },
  {
    id: 'builtin_summon',
    slug: 'summon_minions',
    ownerScope: 'BOSS',
    deliveryType: 'SUMMON_MINIONS',
    element: 'ARCANE',
    name: { vi: 'Triệu Hồi Đệ Tử', en: 'Summon Minions' },
    description: {
      vi: 'Gầm vang gọi thêm quái từ Kho Quái xung quanh Boss vào đấu trường hỗ trợ chiến đấu.',
      en: 'Roars to summon creature reinforcements from the Creature Library around the boss.',
    },
    isBuiltin: true,
    targeting: {
      minRange: 0,
      maxRange: 20,
      aimMode: 'SELF',
      targetCount: 1,
      spreadRadius: 0,
    },
    timing: {
      telegraphSec: 0.95,
      cooldownSec: 18.0,
      recoverySec: 1.1,
    },
    telegraph: {
      shape: 'RING_SELF',
      radius: 4.8,
      width: 1.5,
      angleDeg: 360,
      colorHex: '#10b981',
      cameraShake: 0.4,
    },
    payload: {
      damageMult: 0,
      knockback: 0,
      projectileKind: 'WISP_BOLT',
      projectileCount: 1,
      fanAngleDeg: 0,
      projectileSpeed: 10,
      projectileRadius: 0.5,
      projectileColor: '#10b981',
      arcHeight: 2.5,
      arcDurationMs: 600,
      hazardKind: 'NONE',
      hazardRadius: 1.4,
      hazardDurationMs: 4000,
      hazardSlowFactor: 0.6,
      hazardDps: 0,
      dashDistance: 8,
      dashSpeed: 16,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 3,
      summonRadius: 5.0,
    },
    presentation: {
      defaultAnimSlot: 'roar',
      vfxRingMaxRadius: 5.4,
      vfxColorHex: '#10b981',
      soundKey: 'ROAR',
    },
    phase2Override: {
      cooldownMult: 0.85,
    },
  },
];

/**
 * Comprehensive Interactive (?) Field Help Dictionary for 100% of Boss Skill
 * parameters, Boss Loadout slots, and Multi-Phase rules.
 * Every single parameter has: shortHint, usage, logicDetail, and example.
 */
export const SKILL_FIELD_HELP = {
  // === IDENTITY & DELIVERY ===
  skillSlug: {
    shortHint: 'Mã định danh duy nhất cho kỹ năng (a-z, 0-9, gạch dưới).',
    usage: 'Dùng làm khóa ổn định khi gắn kỹ năng vào nhiều Boss khác nhau mà không bị gãy liên kết nếu đổi tên hiển thị.',
    logicDetail: 'Chỉ chấp nhận ký tự thường a-z, số 0-9, _ và - (2–48 ký tự). Tự động chuẩn hóa khi lưu vào PostgreSQL.',
    example: 'frost_breath_cone, meteor_rain, titan_charge, shadow_nova',
  },
  skillName: {
    shortHint: 'Tên hiển thị song ngữ Việt / Anh của kỹ năng.',
    usage: 'Hiển thị trong Kho Kỹ Năng, danh sách chọn chiêu của Boss và nhật ký sát thương khi người chơi trúng chiêu.',
    logicDetail: 'Lưu dạng LocalizedText { vi, en } theo chuẩn song ngữ bắt buộc của Lumina.',
    example: 'VI: "Hơi Thở Băng Giá" | EN: "Glacial Breath"',
  },
  skillDesc: {
    shortHint: 'Mô tả ngắn về cơ chế & cách né tránh kỹ năng.',
    usage: 'Giúp Admin ghi chú thiết kế rõ ràng khi tái sử dụng kỹ năng cho nhiều Boss khác nhau.',
    logicDetail: 'Lưu dạng { vi, en }, tối đa 300 ký tự mỗi ngôn ngữ.',
    example: 'VI: "Quét hơi thở băng hình quạt 90° trước mặt, đẩy lùi người chơi đứng gần."',
  },
  skillDeliveryType: {
    shortHint: 'Khối hành vi cốt lõi quyết định cách engine thực thi kỹ năng.',
    usage: 'Chọn 1 trong 7 cơ chế nguyên thủy: Nổ vòng tròn, Bắn quạt, Vòng 360°, Parabol + Vũng độc, Quét quạt, Lao húc, hoặc Triệu hồi.',
    logicDetail: 'Cả Client Solo và Server 20Hz đều chạy chung shared/bossSkillEngine.mjs dựa trên deliveryType này (0% hardcode theo tên chiêu).',
    example: 'AOE_CIRCLE (Đập đất) | CONE_CLEAVE (Hơi thở rồng) | DASH_CHARGE (Lao húc)',
  },
  skillElement: {
    shortHint: 'Hệ nguyên tố của kỹ năng để phân loại và đồng bộ thẩm mỹ VFX.',
    usage: 'Gắn hệ nguyên tố khớp với Boss (Lửa, Băng, Tàn Độc, Tự Nhiên, Bí Thuật) để dễ lọc trong Kho Kỹ Năng.',
    logicDetail: 'Hiển thị huy hiệu màu trong Admin Console và gợi ý màu sắc cảnh báo mặc định.',
    example: 'Boss Rồng Băng → FROST | Boss Cổ Thụ → NATURE / BLIGHT',
  },

  // === TARGETING & TIMING ===
  skillMinRange: {
    shortHint: 'Khoảng cách tối thiểu (mét) từ Boss tới người chơi để được chọn chiêu này.',
    usage: 'Đặt 0m cho chiêu cận chiến/toàn đấu trường; đặt 3–5m cho chiêu tầm xa để Boss không bắn đạn khi người chơi đang đứng sát mặt.',
    logicDetail: 'SkillExecutor chỉ đưa kỹ năng vào tập ứng viên khi minRange <= khoảng cách thực tế <= maxRange.',
    example: 'Đập đất: 0m | Ném đá: 3.5m | Phun bùn: 4.5m | Lao húc: 4.0m',
  },
  skillMaxRange: {
    shortHint: 'Khoảng cách tối đa (mét) để Boss quyết định tung chiêu này.',
    usage: 'Đặt ngắn (5–8m) cho chiêu cận chiến/quét quạt; đặt xa (14–20m) cho đạn tầm xa, lao húc hoặc triệu hồi.',
    logicDetail: 'Nếu người chơi đứng ngoài maxRange, Boss sẽ ưu tiên di chuyển áp sát hoặc dùng chiêu tầm xa khác.',
    example: 'Quét quạt: 6.5m | Đập đất: 8.5m | Ném đá: 18m | Triệu hồi: 20m',
  },
  skillAimMode: {
    shortHint: 'Cách tính tọa độ tâm điểm của kỹ năng khi bắt đầu cảnh báo.',
    usage: 'Chọn TARGET_POS (chân người chơi), LEAD_VELOCITY (đón đầu hướng chạy), SELF (tại tâm Boss), hoặc RANDOM_ARENA (nổ ngẫu nhiên trong sân).',
    logicDetail: 'LEAD_VELOCITY cộng thêm vận tốc hiện tại của mục tiêu × 0.42s rồi tự động kẹp (clamp) gọn bên trong bán kính đấu trường.',
    example: 'Đập đất → TARGET_POS | Phun bùn → LEAD_VELOCITY | Vòng 360° → SELF | Mưa thiên thạch → RANDOM_ARENA',
  },
  skillTargetCount: {
    shortHint: 'Số lượng tâm điểm cảnh báo / số lần nổ tạo ra trong 1 lần tung chiêu.',
    usage: 'Dùng cho AOE_CIRCLE (mưa thiên thạch nhiều vòng) hoặc PARABOLIC_HAZARD (phun nhiều vũng bùn cùng lúc).',
    logicDetail: 'Nếu > 1, điểm đầu nhắm vào mục tiêu (hoặc ngẫu nhiên), các điểm tiếp theo tỏa đều xung quanh theo spreadRadius.',
    example: 'Đập đất đơn: 1 | Phun bùn P2: 3 | Mưa thiên thạch: 4–5',
  },
  skillSpreadRadius: {
    shortHint: 'Bán kính tản ra (mét) giữa các điểm nổ khi Số tâm điểm > 1.',
    usage: 'Tăng lên để các vòng nổ phủ rộng khắp sàn đấu trường; giảm xuống để dồn sát thương tập trung quanh mục tiêu.',
    logicDetail: 'Với AIM_MODE = RANDOM_ARENA, các điểm được rải ngẫu nhiên trong phạm vi đấu trường với khoảng cách tối thiểu theo spreadRadius.',
    example: 'Phun bùn 3 vũng: 2.8m | Mưa thiên thạch: 5.0m',
  },
  skillTelegraphSec: {
    shortHint: 'Thời gian cảnh báo (giây) từ lúc hiện hình cảnh báo đến khi chiêu phát nổ.',
    usage: 'Cho người chơi đủ thời gian nhìn hình cảnh báo và lướt né (Dash). Chiêu càng mạnh càng nên để telegraph lâu hơn.',
    logicDetail: 'Trong suốt telegraphSec, thanh fill cảnh báo phóng dần từ 0% → 100% và Boss phát animation tung chiêu; chạm 100% mới gây sát thương.',
    example: 'Bắn đạn nhanh: 0.55s | Đập đất nặng: 0.85–1.1s | Lao húc: 0.9s',
  },
  skillCooldownSec: {
    shortHint: 'Thời gian hồi chiêu riêng (giây) trước khi Boss có thể dùng lại chính chiêu này.',
    usage: 'Chống việc Boss spam liên tục 1 chiêu mạnh (như Triệu hồi hoặc Phun bùn).',
    logicDetail: 'Tính độc lập theo từng slot kỹ năng của Boss. Khi sang Phase 2+, nhân thêm với phase2Override.cooldownMult (nếu có).',
    example: 'Đòn cơ bản: 3.5–4.5s | Chiêu diện rộng: 6–8s | Triệu hồi: 16–20s',
  },
  skillRecoverySec: {
    shortHint: 'Khoảng nghỉ (giây) sau khi tung chiêu xong trước khi Boss tiếp tục đuổi theo.',
    usage: 'Tạo "cửa sổ phản công" (punish window) để người chơi áp sát đánh Boss sau khi né thành công chiêu lớn.',
    logicDetail: 'Boss chuyển sang trạng thái COOLDOWN trong recoverySec (chia cho speedMult của Phase) rồi mới quay lại CHASE.',
    example: 'Chiêu nhanh: 0.7s | Chiêu nặng/Lao húc: 1.1–1.4s',
  },

  // === TELEGRAPH ===
  skillTelegraphShape: {
    shortHint: 'Hình dạng vùng cảnh báo 3D vẽ trên sàn đấu trường.',
    usage: 'Chọn CIRCLE (1 vòng), MULTI_CIRCLE (nhiều vòng), CONE (hình quạt), LINE (vệt lao), RING_SELF (vòng quanh Boss), hoặc NONE.',
    logicDetail: 'BossTelegraphRenderer tự động dựng mesh 3D và hiệu ứng nạp đầy (fill progress) theo hình dạng này ở cả Solo, Co-op và 3D Demo.',
    example: 'AOE_CIRCLE → CIRCLE | CONE_CLEAVE → CONE | DASH_CHARGE → LINE',
  },
  skillTelegraphRadius: {
    shortHint: 'Bán kính vòng nổ hoặc tầm dài hình quạt (mét).',
    usage: 'Quyết định đồng thời kích thước hình cảnh báo trên sàn và phạm vi trúng sát thương thật của chiêu.',
    logicDetail: 'Khớp 1:1 giữa hình vẽ cảnh báo và phép kiểm tra trúng đòn (hitbox) nên người chơi né ra ngoài viền là chắc chắn an toàn.',
    example: 'Vũng bùn: 1.5m | Đập đất: 3.6m | Quét quạt rồng: 6.0m',
  },
  skillTelegraphWidth: {
    shortHint: 'Chiều rộng vệt cảnh báo (mét) dành cho chiêu Lao Húc (DASH_CHARGE / LINE).',
    usage: 'Đặt bằng hoặc lớn hơn nhẹ so với chiều ngang thân hình Boss để vùng va chạm trực quan.',
    logicDetail: 'Kiểm tra va chạm đoạn thẳng (capsule/OBB) dọc đường lao với bán kính ngang = width / 2.',
    example: 'Boss cỡ vừa: 2.2m | Boss khổng lồ: 3.2m',
  },
  skillTelegraphAngle: {
    shortHint: 'Góc mở hình quạt (độ, 20° – 180°) dành cho chiêu Quét Hình Quạt (CONE_CLEAVE).',
    usage: 'Góc nhỏ (45°–60°) cho đòn chém tập trung; góc rộng (100°–140°) cho hơi thở rồng hoặc quét đuôi.',
    logicDetail: 'Người chơi nằm trong bán kính radius và góc lệch hướng mặt Boss <= angleDeg / 2 sẽ nhận sát thương.',
    example: 'Chém bổ: 55° | Quét tay: 100° | Hơi thở rồng: 120°',
  },
  skillTelegraphColor: {
    shortHint: 'Mã màu HEX của vùng cảnh báo trên sàn đấu trường.',
    usage: 'Dùng màu đồng bộ với nguyên tố để người chơi nhận diện loại nguy hiểm ngay lập tức.',
    logicDetail: 'Áp dụng cho cả viền ngoài (đậm 90%) và lớp nạp bên trong (mờ 35%) ở cả game thật và 3D Demo.',
    example: '#ef4444 (Đỏ vật lý/Lửa) | #38bdf8 (Xanh băng) | #a855f7 (Tím độc) | #10b981 (Xanh triệu hồi)',
  },
  skillCameraShake: {
    shortHint: 'Cường độ rung camera (0 – 1) khi kỹ năng phát nổ.',
    usage: 'Tạo cảm giác uy lực cho các đòn đập đất, lao húc hoặc tiếng gầm; đặt 0 nếu không muốn rung.',
    logicDetail: 'Chỉ kích hoạt rung cho người chơi đang đứng trong đấu trường của Boss đó.',
    example: '0 (không rung) | 0.25 (nhẹ) | 0.55 (đập đất nặng) | 0.8 (chấn động cực đại)',
  },

  // === PAYLOAD ===
  skillDamageMult: {
    shortHint: 'Hệ số nhân sát thương tính theo chỉ số ATK hiện tại của Boss.',
    usage: 'Giúp 1 kỹ năng tự động scale sức mạnh hợp lý khi gắn cho Boss cấp thấp (ATK 20) lẫn Boss cuối (ATK 80).',
    logicDetail: 'Sát thương thực = round(boss.attack × phase.atkMult × damageMult). Đặt 0 cho chiêu thuần triệu hồi/hỗ trợ.',
    example: 'Đạn nhỏ: 0.7× | Đòn chuẩn: 1.0× | Đập đất nặng: 1.25× | Tuyệt chiêu: 1.6×',
  },
  skillKnockback: {
    shortHint: 'Lực đẩy lùi người chơi (mét) khi trúng chiêu.',
    usage: 'Tăng cảm giác nặng đòn cho Đập đất, Quét quạt hoặc Lao húc.',
    logicDetail: 'Đẩy mục tiêu lùi ra xa khỏi tâm chiêu (hoặc vuông góc với vệt lao), không xuyên tường đấu trường.',
    example: '0 (đạn nhẹ) | 1.5m (đập đất) | 2.8m (húc văng)',
  },
  skillProjectileKind: {
    shortHint: 'Hình dáng 3D của viên đạn bắn ra.',
    usage: 'Chọn giữa Tảng đá (BOULDER), Cầu tàn độc (BLIGHT_ORB), Tia Ma Trơi (WISP_BOLT), hoặc Cầu bùn (MUD_GLOB).',
    logicDetail: 'ProjectileManager dùng hình dáng tương ứng kèm màu sắc projectileColor và bán kính projectileRadius.',
    example: 'Ném đá → BOULDER | Vòng 360° → BLIGHT_ORB | Phun bùn → MUD_GLOB',
  },
  skillProjectileCount: {
    shortHint: 'Số lượng viên đạn bắn ra trong mỗi lượt thi triển.',
    usage: 'Với PROJECTILE_FAN: 1 = bắn đơn, 3–5 = bắn quạt. Với PROJECTILE_RING: 8–16 = vòng đạn 360°.',
    logicDetail: 'Các viên đạn tự động chia đều góc dựa trên fanAngleDeg (hoặc 360° cho PROJECTILE_RING).',
    example: 'Bắn đơn: 1 | Ném đá quạt: 3 | Vòng xoáy 360°: 8–12',
  },
  skillFanAngleDeg: {
    shortHint: 'Tổng góc quạt (độ) trải đều các viên đạn của PROJECTILE_FAN.',
    usage: 'Góc càng rộng thì đạn càng tỏa rộng, dễ phủ kín sân nhưng khoảng trống giữa 2 viên đạn lớn hơn.',
    logicDetail: 'Chỉ áp dụng khi projectileCount > 1. Góc từng viên = -fanAngleDeg/2 đến +fanAngleDeg/2.',
    example: '3 viên hẹp: 30° | 3 viên chuẩn: 40° | 5 viên rộng: 70°',
  },
  skillProjectileSpeed: {
    shortHint: 'Tốc độ bay của viên đạn (mét/giây).',
    usage: 'Đạn chậm (8–10 m/s) tạo màn đạn kiểu bullet-hell dễ né; đạn nhanh (14–18 m/s) đòi hỏi phản xạ dash nhanh.',
    logicDetail: 'Tốc độ thực tế sẽ nhân nhẹ theo phase.speedMult khi Boss vào Phase cao hơn.',
    example: 'Cầu độc 360°: 9.5 m/s | Tảng đá: 12.5 m/s | Tia băng bắn tỉa: 16 m/s',
  },
  skillProjectileRadius: {
    shortHint: 'Bán kính hình cầu 3D và vùng va chạm của viên đạn (mét).',
    usage: 'Chỉnh to cho tảng đá khổng lồ, nhỏ gọn cho tia năng lượng dày đặc.',
    logicDetail: 'Vừa quyết định kích thước hiển thị 3D vừa là bán kính kiểm tra va chạm với người chơi.',
    example: 'Cầu nhỏ: 0.42m | Cầu độc: 0.52m | Tảng đá lớn: 0.75m',
  },
  skillProjectileColor: {
    shortHint: 'Màu sắc phát sáng của viên đạn 3D.',
    usage: 'Tạo bản sắc thị giác rõ ràng cho từng chiêu (xanh băng, cam lửa, tím độc, xám đá).',
    logicDetail: 'Truyền trực tiếp vào ProjectileManager (cả trong game lẫn 3D Demo).',
    example: '#8d7b68 (Đá) | #ff2e63 (Đỏ hồng độc) | #38bdf8 (Băng) | #f97316 (Lửa)',
  },
  skillArcHeight: {
    shortHint: 'Độ cao đỉnh quỹ đạo parabol (mét) của chiêu PARABOLIC_HAZARD.',
    usage: 'Độ cao càng lớn thì quả cầu bay càng vồng lên cao, tạo cảm giác ném pháo kích rõ rệt.',
    logicDetail: 'Đường bay tính theo công thức y(t) = lerp(startY, endY, t) + 4 × arcHeight × t × (1 - t).',
    example: 'Phun tầm thấp: 2.2m | Phun bùn chuẩn: 3.4m | Pháo kích thiên thạch: 6.0m',
  },
  skillArcDurationMs: {
    shortHint: 'Thời gian quả cầu bay trên không (mili-giây) trước khi chạm đất.',
    usage: 'Cho người chơi thêm chút thời gian nhìn bóng đạn rơi xuống để né khỏi vùng đáp.',
    logicDetail: 'Sau đúng arcDurationMs, quả cầu nổ gây sát thương và tạo vũng Hazard (nếu có).',
    example: '600ms (nhanh) | 800ms (vừa) | 1100ms (pháo kích rơi chậm)',
  },
  skillHazardKind: {
    shortHint: 'Loại vùng nguy hiểm để lại trên mặt sàn sau khi chiêu đáp xuống.',
    usage: 'Chọn SLOW_MUD (làm chậm), POISON (độc rút máu + làm chậm), BURN (dung nham đốt máu), hoặc NONE.',
    logicDetail: 'Server phát sự kiện SPAWN_BOSS_MUD / hazard tương ứng để đồng bộ vùng sàn giữa tất cả người chơi.',
    example: 'Phun bùn → SLOW_MUD | Mưa dung nham → BURN | Đầm lầy độc → POISON',
  },
  skillHazardRadius: {
    shortHint: 'Bán kính vũng nguy hiểm trên sàn (mét).',
    usage: 'Nên đặt tương đương với Bán kính Telegraph để người chơi ước lượng vùng nguy hiểm chính xác.',
    logicDetail: 'Người chơi bước vào trong bán kính này sẽ chịu hiệu ứng làm chậm hoặc sát thương theo giây.',
    example: '1.4m (vũng nhỏ) | 2.2m (vũng lớn) | 3.0m (vùng dung nham rộng)',
  },
  skillHazardDurationMs: {
    shortHint: 'Thời gian tồn tại của vũng nguy hiểm trên sàn (mili-giây).',
    usage: 'Đặt 4000–7000ms để ép góc di chuyển của người chơi mà không làm kín hết sân.',
    logicDetail: 'Tự động biến mất sạch sẽ sau hazardDurationMs.',
    example: '5000ms (5 giây) | 7500ms (7.5 giây)',
  },
  skillHazardSlowFactor: {
    shortHint: 'Hệ số tốc độ còn lại khi đứng trong vũng (0.2 – 1.0).',
    usage: 'Đặt 0.55 nghĩa là người chơi bị chậm đi 45%; đặt 1.0 nếu chỉ muốn đốt máu không làm chậm.',
    logicDetail: 'Nhân trực tiếp vào tốc độ di chuyển khi người chơi đứng trong vùng hazard.',
    example: '0.55 (bùn lầy) | 0.75 (sương băng nhẹ) | 1.0 (chỉ đốt cháy)',
  },
  skillHazardDps: {
    shortHint: 'Sát thương mỗi giây (DPS) khi người chơi đứng trên vũng độc/dung nham.',
    usage: 'Đặt 0 cho bùn chỉ làm chậm; đặt 6–15 cho vũng độc hoặc dung nham.',
    logicDetail: 'Gây sát thương định kỳ mỗi 0.5s khi mục tiêu còn đứng trong bán kính hazardRadius.',
    example: '0 (bùn thường) | 8 (độc nhẹ) | 16 (dung nham nóng)',
  },
  skillDashDistance: {
    shortHint: 'Quãng đường Boss lao húc (mét) của chiêu DASH_CHARGE.',
    usage: 'Chỉnh chiều dài cú lao phù hợp với kích thước Đấu Trường (thường 6–12m).',
    logicDetail: 'Điểm dừng cuối tự động kẹp (clamp) trong mép tường đấu trường để Boss không bao giờ lao ra ngoài.',
    example: '7m (húc ngắn) | 10m (lao xuyên sân)',
  },
  skillDashSpeed: {
    shortHint: 'Tốc độ di chuyển khi Boss lao húc (mét/giây).',
    usage: 'Càng cao thì cú lao càng dứt khoát và khó né hơn nếu không phản ứng kịp trong lúc cảnh báo.',
    logicDetail: 'Thời gian thực hiện cú lao = dashDistance / dashSpeed. Mọi người chơi trên đường đi chỉ trúng tối đa 1 lần/cú lao.',
    example: '14 m/s (Boss nặng) | 20 m/s (Boss sát thủ/sói khổng lồ)',
  },
  skillSummonCreatureId: {
    shortHint: 'Loại quái được triệu hồi từ Kho Quái & Boss (creature_assets).',
    usage: 'Chọn bất kỳ quái thường nào bạn đã tạo trong Kho Quái (Slime, Sói, Ma Trơi, hoặc quái custom mới).',
    logicDetail: 'Engine đọc nguyên model 3D, chỉ số và hành vi AI của sinh vật đó khi spawn vào đấu trường Boss.',
    example: 'Slime Bóng Đêm (builtin_shadow_slime) | Sói Bóng Đêm (builtin_shadow_wolf)',
  },
  skillSummonCount: {
    shortHint: 'Số lượng đệ tử gọi ra mỗi lần tung chiêu Triệu Hồi.',
    usage: 'Nên giữ từ 2–4 con để tạo áp lực mà không gây quá tải khung hình trên thiết bị di động.',
    logicDetail: 'Các đệ tử được xếp đều theo vòng tròn bán kính summonRadius xung quanh Boss.',
    example: '2 (quái tinh anh) | 3 (đàn chuẩn) | 4 (bầy đông)',
  },
  skillSummonRadius: {
    shortHint: 'Bán kính vòng tròn xuất hiện đệ tử quanh Boss (mét).',
    usage: 'Đặt lớn hơn bán kính thân Boss (4–6m) để đệ tử không bị chồng lấn vào người Boss.',
    logicDetail: 'Tự động kẹp trong bán kính đấu trường để đệ tử luôn đứng bên trong sân.',
    example: '4.5m – 5.5m',
  },

  // === PRESENTATION & PHASE 2 OVERRIDE ===
  skillDefaultAnimSlot: {
    shortHint: 'Nhóm hành động mặc định để engine chọn animation phù hợp khi tung chiêu.',
    usage: 'Dùng làm fallback tự động khi Boss chưa gán Animation Clip .glb riêng cho chiêu này.',
    logicDetail: 'skill1 → Đập đất, skill2 → Vung tay quét, roar → Gầm tụ lực, dash → Lao vồ, attack → Đánh thường.',
    example: 'Đập đất → skill1 | Quét quạt → skill2 | Triệu hồi → roar | Lao húc → dash',
  },
  skillVfxRingMaxRadius: {
    shortHint: 'Bán kính tối đa của vòng sóng xung kích VFX bung ra khi chiêu nổ (mét).',
    usage: 'Thường đặt lớn hơn Telegraph Radius khoảng 0.5–1.0m để hiệu ứng nổ trông hoành tráng.',
    logicDetail: 'Phát sự kiện RING_VFX đồng bộ cả Solo, Multiplayer và 3D Demo.',
    example: '4.5m (Đập đất) | 5.5m (Vòng 360°) | 2.5m (Ném đá)',
  },
  skillSoundKey: {
    shortHint: 'Âm thanh hiệu ứng phát ra ngay khoảnh khắc tung chiêu.',
    usage: 'Chọn âm thanh tương xứng với độ nặng của kỹ năng để tăng phản hồi âm thanh cho người chơi.',
    logicDetail: 'Gọi trực tiếp WebAudio SoundEngine của game mà không cần tải thêm file âm thanh nặng.',
    example: 'BOSS_SLAM | SWING_HEAVY | CAST_ARCANE | ROAR',
  },
  skillPhase2Override: {
    shortHint: 'Thông số cường hóa tự động khi Boss bước sang Phase 2 trở lên.',
    usage: 'Giúp cùng 1 kỹ năng trở nên nguy hiểm hơn ở nửa sau trận đấu mà không cần tạo 2 bản sao kỹ năng.',
    logicDetail: 'Bỏ trống (hoặc 0) nghĩa là giữ nguyên thông số Phase 1. Ví dụ: Phun Bùn P1 = 1 vũng → P2 = 3 vũng.',
    example: 'targetCount: 3 | projectileCount: 12 | radius: 4.3 | cooldownMult: 0.85',
  },

  // === BOSS LOADOUT & MULTI-PHASE ===
  bossSkillSlots: {
    shortHint: 'Danh sách các kỹ năng động gắn cho Boss này từ Kho Kỹ Năng.',
    usage: 'Bấm "+ Thêm từ Kho" hoặc "+ Tạo nhanh kỹ năng" để lắp ghép bộ chiêu thức hoàn toàn riêng cho từng Boss.',
    logicDetail: 'Engine chọn chiêu dựa trên Phase hiện tại, khoảng cách người chơi, hồi chiêu từng slot, độ ưu tiên và trọng số.',
    example: 'Boss Rồng Băng: Hơi Thở Băng (P1,P2) + Mưa Băng (P1,P2) + Lao Húc Băng (P2,P3)',
  },
  bossSlotPhases: {
    shortHint: 'Các Giai đoạn (Phase) mà Boss được phép sử dụng kỹ năng này.',
    usage: 'Tắt P1 và chỉ bật P2/P3 để tạo "tuyệt chiêu giấu bài" chỉ xuất hiện khi Boss tụt máu.',
    logicDetail: 'Nếu Phase hiện tại của Boss không nằm trong danh sách này, kỹ năng sẽ không được chọn.',
    example: '[1, 2, 3] (dùng suốt trận) | [2, 3] (chỉ mở từ Phase 2)',
  },
  bossSlotWeight: {
    shortHint: 'Trọng số xác suất bốc thăm (10 – 200) khi nhiều kỹ năng cùng sẵn sàng.',
    usage: 'Đặt trọng số cao (120–150) cho chiêu chủ đạo; đặt thấp (40–60) cho chiêu hiếm.',
    logicDetail: 'Xác suất chọn = weight của slot / tổng weight các slot khả dụng cùng mức ưu tiên.',
    example: 'Đòn đánh chính: 120 | Chiêu diện rộng: 80 | Triệu hồi: 50',
  },
  bossSlotPriority: {
    shortHint: 'Mức ưu tiên (0 – 10): kỹ năng ưu tiên cao hơn sẽ được tung ngay khi hết hồi chiêu.',
    usage: 'Đặt 2–3 cho các chiêu chiến thuật có hồi chiêu dài (như Phun Bùn hoặc Triệu Hồi) để Boss không quên dùng.',
    logicDetail: 'SkillExecutor lọc nhóm ứng viên có priority cao nhất trước, sau đó mới bốc thăm theo weight trong nhóm đó.',
    example: 'Chiêu thường: 1 | Phun bùn / Triệu hồi ưu tiên: 2 | Chiêu bắt buộc: 3',
  },
  bossSlotAnimClip: {
    shortHint: 'Gán đích danh một Animation Clip có trong file .glb của Boss này cho riêng chiêu này.',
    usage: 'Để trống = dùng mặc định của kỹ năng. Chọn tên clip cụ thể từ danh sách Animation bên cột trái để chiêu khớp 100% động tác model.',
    logicDetail: 'Khi Boss vào pha Telegraph của chiêu này, AnimationMixer tự động crossfade sang đúng clip đã chọn.',
    example: 'Đập Đất → "Boss_GroundSlam" | Quét Quạt → "Boss_Sweep" | Mặc định → "(Tự động)"',
  },
  bossPhasesConfig: {
    shortHint: 'Cấu hình Đa Giai Đoạn (2–4 Phase) theo ngưỡng máu của Boss.',
    usage: 'Thêm Phase 2 (50% HP), Phase 3 Cuồng Nộ (25% HP)... để trận đánh Boss leo thang kịch tính.',
    logicDetail: 'Khi tỷ lệ HP tụt xuống <= hpThreshold, Boss tự chuyển Phase, áp dụng atkMult/speedMult mới và lập tức tung chiêu mở màn (nếu có).',
    example: 'P1 (100%, 1.0×) → P2 (55%, 1.25× ATK, Triệu hồi) → P3 (25%, 1.5× ATK, Vòng 360°)',
  },
  bossPhaseOnEnterSkill: {
    shortHint: 'Kỹ năng mở màn tự động kích hoạt ngay khoảnh khắc Boss chuyển sang Phase này.',
    usage: 'Rất hiệu quả để tạo điểm nhấn chuyển Phase (ví dụ: vừa xuống 50% máu lập tức gầm Triệu Hồi Đệ Tử hoặc xả Vòng Xoáy 360°).',
    logicDetail: 'Bỏ qua hồi chiêu và ưu tiên tung ngay 1 lần duy nhất khi Boss vừa bước vào Phase tương ứng.',
    example: 'Phase 2 → Triệu Hồi Đệ Tử | Phase 3 → Vòng Xoáy Tàn Độc',
  },
  bossEmbeddedSkills: {
    shortHint: 'Kỹ năng được đọc trực tiếp từ file model .glb của Boss (extras.luminaBossSkills hoặc tên Animation Clip).',
    usage: 'Lưu riêng trên từng Boss (không làm đầy Kho Kỹ Năng chung). Bật công tắc "Bật cho Boss" để thêm vào bộ chiêu thức, hoặc bấm Chỉnh để tinh chỉnh thông số.',
    logicDetail: 'Upload model tự đọc extras.luminaBossSkills trước; nếu không có sẽ suy ra từ tên clip có tiền tố Skill_ hoặc từ khóa (slam, nova, sweep, dash...). Boss chỉ tung chiêu sau khi Admin bật.',
    example: 'lumina_boss_titan_template.gltf → Đập Đất Titan (Extras), Vòng Lõi Bùng Nổ (P2+), Quét Tay Khổng Lồ',
  },
  bossEmbeddedSource: {
    shortHint: 'Nguồn gốc của kỹ năng nhúng: đọc từ extras JSON trong .glb hay suy ra từ tên Animation Clip.',
    usage: 'Nhãn "Extras" mang đầy đủ thông số thiết kế trong file; nhãn "Clip" lấy timing từ độ dài clip và dùng cấu hình chuẩn của kiểu chiêu tương ứng.',
    logicDetail: 'Khi upload lại model (re-scan), kỹ năng đã được Admin chỉnh tay sẽ được giữ nguyên; kỹ năng không còn trong file mới sẽ tự gỡ.',
    example: 'Extras · Skill_Slam | Clip · Skill_CONE_CLEAVE_FrostBreath',
  },
};

// === SANITIZERS ===

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeHex(val, fallback) {
  const s = typeof val === 'string' ? val.trim() : '';
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

export function sanitizeSkillSlug(raw, fallback = 'custom_skill') {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function sanitizeI18n(raw, fallbackVi, fallbackEn, maxLen = 120) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const vi = String(obj.vi ?? fallbackVi ?? '').trim().slice(0, maxLen) || fallbackVi || '';
  const en = String(obj.en ?? fallbackEn ?? vi).trim().slice(0, maxLen) || fallbackEn || vi;
  return { vi, en };
}

export function sanitizeSkillDefinition(raw, existing = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const base = existing && typeof existing === 'object' ? existing : BUILTIN_SKILL_DEFINITIONS[0];

  const deliveryType = SKILL_DELIVERY_TYPES.includes(src.deliveryType)
    ? src.deliveryType
    : SKILL_DELIVERY_TYPES.includes(base.deliveryType)
      ? base.deliveryType
      : 'AOE_CIRCLE';
  const deliveryMeta = SKILL_DELIVERY_META[deliveryType] || SKILL_DELIVERY_META.AOE_CIRCLE;

  const ownerScope = SKILL_OWNER_SCOPES.includes(src.ownerScope)
    ? src.ownerScope
    : SKILL_OWNER_SCOPES.includes(base.ownerScope)
      ? base.ownerScope
      : 'BOSS';

  const element = CREATURE_ELEMENTS.includes(src.element)
    ? src.element
    : CREATURE_ELEMENTS.includes(base.element)
      ? base.element
      : 'NONE';

  const slug = sanitizeSkillSlug(src.slug ?? base.slug, 'custom_skill');
  const id = String(src.id ?? base.id ?? `skill_${slug}`).trim().slice(0, 80) || `skill_${slug}`;

  const rawTgt = src.targeting && typeof src.targeting === 'object' ? src.targeting : {};
  const baseTgt = base.targeting || {};
  const minRange = clampNum(rawTgt.minRange ?? baseTgt.minRange, 0, 24, 0);
  const maxRange = clampNum(rawTgt.maxRange ?? baseTgt.maxRange, Math.max(2, minRange + 0.5), 32, 12);

  const rawTim = src.timing && typeof src.timing === 'object' ? src.timing : {};
  const baseTim = base.timing || {};

  const rawTel = src.telegraph && typeof src.telegraph === 'object' ? src.telegraph : {};
  const baseTel = base.telegraph || {};

  const rawPay = src.payload && typeof src.payload === 'object' ? src.payload : {};
  const basePay = base.payload || {};

  const rawPres = src.presentation && typeof src.presentation === 'object' ? src.presentation : {};
  const basePres = base.presentation || {};

  const rawP2 = src.phase2Override && typeof src.phase2Override === 'object' ? src.phase2Override : {};
  const phase2Override = {};
  if (rawP2.targetCount != null && Number(rawP2.targetCount) > 0) {
    phase2Override.targetCount = Math.round(clampNum(rawP2.targetCount, 1, 8, 1));
  }
  if (rawP2.projectileCount != null && Number(rawP2.projectileCount) > 0) {
    phase2Override.projectileCount = Math.round(clampNum(rawP2.projectileCount, 1, 24, 1));
  }
  if (rawP2.radius != null && Number(rawP2.radius) > 0) {
    phase2Override.radius = Number(clampNum(rawP2.radius, 0.6, 12, 3.5).toFixed(2));
  }
  if (rawP2.damageMult != null && Number(rawP2.damageMult) > 0) {
    phase2Override.damageMult = Number(clampNum(rawP2.damageMult, 0.1, 5, 1.2).toFixed(2));
  }
  if (rawP2.cooldownMult != null && Number(rawP2.cooldownMult) > 0) {
    phase2Override.cooldownMult = Number(clampNum(rawP2.cooldownMult, 0.35, 1.5, 0.85).toFixed(2));
  }

  return {
    id,
    slug,
    ownerScope,
    deliveryType,
    element,
    name: sanitizeI18n(src.name, base.name?.vi || 'Kỹ Năng Mới', base.name?.en || 'New Skill', 80),
    description: sanitizeI18n(src.description, base.description?.vi || '', base.description?.en || '', 300),
    isBuiltin: Boolean(existing?.isBuiltin ?? src.isBuiltin ?? false),
    targeting: {
      minRange: Number(minRange.toFixed(1)),
      maxRange: Number(maxRange.toFixed(1)),
      aimMode: SKILL_AIM_MODES.includes(rawTgt.aimMode)
        ? rawTgt.aimMode
        : SKILL_AIM_MODES.includes(baseTgt.aimMode)
          ? baseTgt.aimMode
          : 'TARGET_POS',
      targetCount: Math.round(clampNum(rawTgt.targetCount ?? baseTgt.targetCount, 1, 8, 1)),
      spreadRadius: Number(clampNum(rawTgt.spreadRadius ?? baseTgt.spreadRadius, 0, 10, 0).toFixed(2)),
    },
    timing: {
      telegraphSec: Number(clampNum(rawTim.telegraphSec ?? baseTim.telegraphSec, 0.25, 3.0, 0.75).toFixed(2)),
      cooldownSec: Number(clampNum(rawTim.cooldownSec ?? baseTim.cooldownSec, 1.0, 45.0, 5.0).toFixed(1)),
      recoverySec: Number(clampNum(rawTim.recoverySec ?? baseTim.recoverySec, 0.3, 3.0, 0.9).toFixed(2)),
    },
    telegraph: {
      shape: SKILL_TELEGRAPH_SHAPES.includes(rawTel.shape)
        ? rawTel.shape
        : SKILL_TELEGRAPH_SHAPES.includes(baseTel.shape)
          ? baseTel.shape
          : deliveryMeta.defaultShape,
      radius: Number(clampNum(rawTel.radius ?? baseTel.radius, 0.8, 12.0, 3.5).toFixed(2)),
      width: Number(clampNum(rawTel.width ?? baseTel.width, 0.8, 6.0, 2.2).toFixed(2)),
      angleDeg: Math.round(clampNum(rawTel.angleDeg ?? baseTel.angleDeg, 20, 360, 90)),
      colorHex: sanitizeHex(rawTel.colorHex ?? baseTel.colorHex, deliveryMeta.badgeColor),
      cameraShake: Number(clampNum(rawTel.cameraShake ?? baseTel.cameraShake, 0, 1.0, 0.25).toFixed(2)),
    },
    payload: {
      damageMult: Number(clampNum(rawPay.damageMult ?? basePay.damageMult, 0, 5.0, 1.0).toFixed(2)),
      knockback: Number(clampNum(rawPay.knockback ?? basePay.knockback, 0, 6.0, 0.8).toFixed(2)),
      projectileKind: CREATURE_PROJECTILE_KINDS.includes(rawPay.projectileKind)
        ? rawPay.projectileKind
        : CREATURE_PROJECTILE_KINDS.includes(basePay.projectileKind)
          ? basePay.projectileKind
          : 'BOULDER',
      projectileCount: Math.round(clampNum(rawPay.projectileCount ?? basePay.projectileCount, 1, 24, 3)),
      fanAngleDeg: Math.round(clampNum(rawPay.fanAngleDeg ?? basePay.fanAngleDeg, 0, 360, 40)),
      projectileSpeed: Number(clampNum(rawPay.projectileSpeed ?? basePay.projectileSpeed, 4, 30, 12).toFixed(1)),
      projectileRadius: Number(clampNum(rawPay.projectileRadius ?? basePay.projectileRadius, 0.2, 1.8, 0.55).toFixed(2)),
      projectileColor: sanitizeHex(rawPay.projectileColor ?? basePay.projectileColor, deliveryMeta.badgeColor),
      arcHeight: Number(clampNum(rawPay.arcHeight ?? basePay.arcHeight, 1.0, 9.0, 3.2).toFixed(1)),
      arcDurationMs: Math.round(clampNum(rawPay.arcDurationMs ?? basePay.arcDurationMs, 300, 1800, 620)),
      hazardKind: SKILL_HAZARD_KINDS.includes(rawPay.hazardKind)
        ? rawPay.hazardKind
        : SKILL_HAZARD_KINDS.includes(basePay.hazardKind)
          ? basePay.hazardKind
          : 'NONE',
      hazardRadius: Number(clampNum(rawPay.hazardRadius ?? basePay.hazardRadius, 0.8, 5.0, 1.5).toFixed(2)),
      hazardDurationMs: Math.round(clampNum(rawPay.hazardDurationMs ?? basePay.hazardDurationMs, 1500, 15000, 5500)),
      hazardSlowFactor: Number(clampNum(rawPay.hazardSlowFactor ?? basePay.hazardSlowFactor, 0.2, 1.0, 0.55).toFixed(2)),
      hazardDps: Number(clampNum(rawPay.hazardDps ?? basePay.hazardDps, 0, 60, 0).toFixed(1)),
      dashDistance: Number(clampNum(rawPay.dashDistance ?? basePay.dashDistance, 3, 18, 9).toFixed(1)),
      dashSpeed: Number(clampNum(rawPay.dashSpeed ?? basePay.dashSpeed, 6, 30, 16).toFixed(1)),
      summonCreatureId: String(rawPay.summonCreatureId ?? basePay.summonCreatureId ?? 'builtin_shadow_slime').trim().slice(0, 80),
      summonCount: Math.round(clampNum(rawPay.summonCount ?? basePay.summonCount, 1, 6, 3)),
      summonRadius: Number(clampNum(rawPay.summonRadius ?? basePay.summonRadius, 2.0, 10.0, 4.8).toFixed(1)),
    },
    presentation: {
      defaultAnimSlot: SKILL_ANIM_SLOTS.includes(rawPres.defaultAnimSlot)
        ? rawPres.defaultAnimSlot
        : SKILL_ANIM_SLOTS.includes(basePres.defaultAnimSlot)
          ? basePres.defaultAnimSlot
          : 'attack',
      vfxRingMaxRadius: Number(clampNum(rawPres.vfxRingMaxRadius ?? basePres.vfxRingMaxRadius, 0, 14, 4.0).toFixed(1)),
      vfxColorHex: sanitizeHex(rawPres.vfxColorHex ?? basePres.vfxColorHex, deliveryMeta.badgeColor),
      soundKey: SKILL_SOUND_KEYS.includes(rawPres.soundKey)
        ? rawPres.soundKey
        : SKILL_SOUND_KEYS.includes(basePres.soundKey)
          ? basePres.soundKey
          : 'BOSS_SLAM',
    },
    phase2Override,
    updatedBy: src.updatedBy ?? existing?.updatedBy ?? null,
    updatedAt: src.updatedAt ?? existing?.updatedAt ?? null,
  };
}

/**
 * Convert legacy enabledSkills (['GROUND_SLAM', ...]) into dynamic BossSkillSlot[]
 * so older bosses remain 100% compatible without manual migration.
 */
export function legacyBossSkillsToSlots(enabledSkills = []) {
  const list = Array.isArray(enabledSkills) ? enabledSkills : [];
  const slots = [];
  const seen = new Set();
  for (const code of list) {
    const skillId = LEGACY_SKILL_ID_MAP[code];
    if (!skillId || seen.has(skillId)) continue;
    seen.add(skillId);
    const isP2Only = code === 'RING_OF_BLIGHT';
    const isHighPrio = code === 'MIRE_SPIT' || code === 'SUMMON';
    slots.push({
      skillId,
      enabledPhases: isP2Only ? [2, 3, 4] : [1, 2, 3, 4],
      weight: code === 'SUMMON' ? 55 : 100,
      priority: isHighPrio ? 2 : 1,
      cooldownOverrideSec: null,
      damageMultOverride: null,
      animClipOverride: '',
    });
  }
  return slots;
}

export function sanitizeBossSkillSlots(rawSlots, legacyEnabledSkills = []) {
  if (!Array.isArray(rawSlots) || rawSlots.length === 0) {
    return legacyBossSkillsToSlots(legacyEnabledSkills);
  }
  const out = [];
  for (const item of rawSlots) {
    if (!item || typeof item !== 'object') continue;
    const skillId = String(item.skillId ?? '').trim().slice(0, 80);
    if (!skillId) continue;
    const rawPhases = Array.isArray(item.enabledPhases)
      ? item.enabledPhases.map((p) => Math.round(Number(p))).filter((p) => p >= 1 && p <= 4)
      : [1, 2, 3, 4];
    const enabledPhases = rawPhases.length > 0 ? [...new Set(rawPhases)].sort((a, b) => a - b) : [1, 2, 3, 4];
    out.push({
      skillId,
      enabledPhases,
      weight: Math.round(clampNum(item.weight, 10, 200, 100)),
      priority: Math.round(clampNum(item.priority, 0, 10, 1)),
      cooldownOverrideSec:
        item.cooldownOverrideSec != null && Number(item.cooldownOverrideSec) > 0
          ? Number(clampNum(item.cooldownOverrideSec, 1, 60, 5).toFixed(1))
          : null,
      damageMultOverride:
        item.damageMultOverride != null && Number(item.damageMultOverride) > 0
          ? Number(clampNum(item.damageMultOverride, 0.1, 5, 1).toFixed(2))
          : null,
      animClipOverride: String(item.animClipOverride ?? '').trim().slice(0, 120),
    });
  }
  return out;
}

export function sanitizeBossPhases(rawPhases, legacyP2Threshold = 0.5, legacyP2Atk = 1.28, legacyP2Spd = 1.22) {
  if (!Array.isArray(rawPhases) || rawPhases.length === 0) {
    const p2Hp = Number(clampNum(legacyP2Threshold, 0.1, 0.9, 0.5).toFixed(2));
    return [
      { phase: 1, hpThreshold: 1.0, atkMult: 1.0, speedMult: 1.0, onEnterSkillId: '' },
      {
        phase: 2,
        hpThreshold: p2Hp,
        atkMult: Number(clampNum(legacyP2Atk, 1.0, 3.0, 1.28).toFixed(2)),
        speedMult: Number(clampNum(legacyP2Spd, 1.0, 2.5, 1.22).toFixed(2)),
        onEnterSkillId: '',
      },
    ];
  }
  const normalized = rawPhases
    .filter((p) => p && typeof p === 'object')
    .slice(0, 4)
    .map((p, idx) => ({
      phase: idx + 1,
      hpThreshold:
        idx === 0
          ? 1.0
          : Number(clampNum(p.hpThreshold, 0.05, 0.95, Math.max(0.15, 0.55 - (idx - 1) * 0.2)).toFixed(2)),
      atkMult: Number(clampNum(p.atkMult, 0.5, 4.0, idx === 0 ? 1.0 : 1.25).toFixed(2)),
      speedMult: Number(clampNum(p.speedMult, 0.5, 3.0, idx === 0 ? 1.0 : 1.2).toFixed(2)),
      onEnterSkillId: String(p.onEnterSkillId ?? '').trim().slice(0, 80),
    }));

  // Ensure strictly descending thresholds for phases >= 2
  for (let i = 1; i < normalized.length; i++) {
    const prev = normalized[i - 1].hpThreshold;
    if (normalized[i].hpThreshold >= prev) {
      normalized[i].hpThreshold = Number(Math.max(0.05, prev - 0.15).toFixed(2));
    }
  }
  return normalized;
}
