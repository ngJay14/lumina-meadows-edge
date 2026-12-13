/**
 * Shared Data-Driven Map Asset Types, Behavior Definitions & Field Help Dictionary.
 * Single Source of Truth used by Server, Admin Console, and 3D Game Runtime.
 */

export const MAX_MAP_ASSET_GLB_BYTES = 5 * 1024 * 1024; // 5 MB

export const ASSET_BEHAVIOR_LIST = [
  'DECORATIVE_SOLID',
  'STEALTH_HIDE',
  'SLOW_ZONE',
  'SHOP_FORGE',
  'SPEED_BOOST',
  'HEAL_REST',
  'DAMAGE_HAZARD',
  'BOUNCE_PAD',
  'RESOURCE_NODE',
  'PORTAL_WAYPOINT',
  'EXPLOSIVE_BARREL',
  'LIGHT_BEACON',
];

export const ANIMATION_MODES = ['NONE', 'SHADER_SWAY', 'GLB_CLIP_LOOP', 'POOLED_TRIGGER'];

export const COLLIDER_TYPES = [
  'NONE',
  'SOLID_CYLINDER',
  'SOLID_BOX',
  'SOLID_SPHERE',
  'SENSOR_TRIGGER',
];

export const PLAYER_EFFECT_PRESETS = [
  'NONE',
  'HEAL_AURA',
  'SPEED_SURGE',
  'DAMAGE_BURN',
  'SLOW_MIRE',
  'BOUNCE_LAUNCH',
  'HARVEST_SPARKLE',
  'SHIELD_BLESS',
  'STEALTH_VEIL',
];

export const PLAYER_EFFECT_BODY_ANIMS = [
  'NONE',
  'CHEER_LIFT',
  'LEAP',
  'HARVEST_SWING',
  'FLINCH',
];

export const ASSET_AMBIENT_VFX_PRESETS = [
  'NONE',
  'HEAL_MOTES',
  'WIND_SWIRL',
  'FIRE_EMBERS',
  'ARCANE_ORBS',
  'TOXIC_SPORES',
  'GOLDEN_SPARKLE',
];

export const PLAYER_EFFECT_PRESET_META = {
  NONE: {
    preset: 'NONE',
    name: { vi: 'Không có hiệu ứng', en: 'None' },
    desc: { vi: 'Không phát hiệu ứng 3D lên nhân vật.', en: 'No 3D visual effect on player.' },
    defaultColor: '#34d399',
  },
  HEAL_AURA: {
    preset: 'HEAL_AURA',
    name: { vi: 'Hồi máu (Vòng sáng + hạt bay lên)', en: 'Heal Aura (Rising Ring & Motes)' },
    desc: { vi: 'Vòng năng lượng dâng lên và 6 hạt ánh sáng xoắn ốc quanh người chơi.', en: 'Rising energy halo and 6 spiraling orbs around the player.' },
    defaultColor: '#34d399',
  },
  SPEED_SURGE: {
    preset: 'SPEED_SURGE',
    name: { vi: 'Luồng gió tăng tốc', en: 'Speed Surge (Wind Swirl)' },
    desc: { vi: 'Vòng gió xoáy nhanh quanh thân kèm vệt sáng tăng tốc.', en: 'Fast-spinning wind rings and trailing speed orbs.' },
    defaultColor: '#06b6d4',
  },
  DAMAGE_BURN: {
    preset: 'DAMAGE_BURN',
    name: { vi: 'Cháy / Sát thương môi trường', en: 'Burn / Hazard Flare' },
    desc: { vi: 'Cột lửa/độc bùng nháy và tàn lửa bốc lên quanh nhân vật.', en: 'Pulsing hazard pillar and rising ember sparks.' },
    defaultColor: '#ef4444',
  },
  SLOW_MIRE: {
    preset: 'SLOW_MIRE',
    name: { vi: 'Bùn lầy / Trói chân', en: 'Slow Mire Ring' },
    desc: { vi: 'Vòng bùn bám sát chân cùng bọt khí nổi chậm.', en: 'Heavy ground mire ring clinging to player feet.' },
    defaultColor: '#a16207',
  },
  BOUNCE_LAUNCH: {
    preset: 'BOUNCE_LAUNCH',
    name: { vi: 'Xung lực bật nhảy', en: 'Bounce Launch Shockwave' },
    desc: { vi: 'Vòng sóng xung kích bùng nổ dưới chân khi bật vọt.', en: 'Expanding launch shockwave and upward burst streaks.' },
    defaultColor: '#a855f7',
  },
  HARVEST_SPARKLE: {
    preset: 'HARVEST_SPARKLE',
    name: { vi: 'Lấp lánh thu hoạch', en: 'Harvest Sparkle Burst' },
    desc: { vi: 'Chùm tia ánh kim lấp lánh tung lên quanh nhân vật.', en: 'Radiant golden sparkle burst rising above player.' },
    defaultColor: '#facc15',
  },
  SHIELD_BLESS: {
    preset: 'SHIELD_BLESS',
    name: { vi: 'Chúc phúc / Vòng bảo hộ', en: 'Blessing / Shield Halo' },
    desc: { vi: 'Cột ánh sáng thánh dịu và vòng bảo hộ xoay quanh thân.', en: 'Protective radiant halo and soft light pillar.' },
    defaultColor: '#f59e0b',
  },
  STEALTH_VEIL: {
    preset: 'STEALTH_VEIL',
    name: { vi: 'Màn sương ẩn thân', en: 'Stealth Mist Veil' },
    desc: { vi: 'Làn sương mờ nhẹ xoay sát mặt đất khi bước vào bụi.', en: 'Subtle misty ground ring and drifting stealth motes.' },
    defaultColor: '#22c55e',
  },
};

export const PLAYER_EFFECT_BODY_ANIM_META = {
  NONE: { id: 'NONE', name: { vi: 'Giữ nguyên dáng chạy/đứng', en: 'None (Keep locomotion)' } },
  CHEER_LIFT: { id: 'CHEER_LIFT', name: { vi: 'Nâng nhẹ tay đón năng lượng', en: 'Uplift / Blessing Pose' } },
  LEAP: { id: 'LEAP', name: { vi: 'Bật nhảy vọt lên không', en: 'Launch Leap' } },
  HARVEST_SWING: { id: 'HARVEST_SWING', name: { vi: 'Động tác vung tay thu hoạch', en: 'Harvest Flourish' } },
  FLINCH: { id: 'FLINCH', name: { vi: 'Giật mình / Trúng bẫy', en: 'Hazard Flinch' } },
};

export const ASSET_AMBIENT_VFX_META = {
  NONE: {
    preset: 'NONE',
    name: { vi: 'Không có hiệu ứng tự thân', en: 'None' },
    desc: { vi: 'Chỉ hiển thị model 3D, không phát hạt tự thân.', en: 'Model only, no ambient particles.' },
    defaultColor: '#34d399',
  },
  HEAL_MOTES: {
    preset: 'HEAL_MOTES',
    name: { vi: 'Hạt sinh lực bay xung quanh', en: 'Floating Healing Motes' },
    desc: { vi: 'Các hạt sáng bay lơ lửng xoắn lên quanh trụ + vòng sáng chân đế.', en: 'Spiraling healing motes rising around the asset with a soft base halo.' },
    defaultColor: '#34d399',
  },
  WIND_SWIRL: {
    preset: 'WIND_SWIRL',
    name: { vi: 'Luồng gió xoáy quanh thân', en: 'Orbiting Wind Swirl' },
    desc: { vi: 'Vòng gió và các luồng khí xoay nhanh quanh vật thể.', en: 'Fast-orbiting wind rings and air currents.' },
    defaultColor: '#06b6d4',
  },
  FIRE_EMBERS: {
    preset: 'FIRE_EMBERS',
    name: { vi: 'Tàn lửa bốc lên', en: 'Rising Fire Embers' },
    desc: { vi: 'Tàn lửa nóng bốc lên liên tục kèm hào quang ấm.', en: 'Rising glowing embers and warm pulsing core.' },
    defaultColor: '#ffaa44',
  },
  ARCANE_ORBS: {
    preset: 'ARCANE_ORBS',
    name: { vi: 'Quả cầu ma pháp quay quanh', en: 'Orbiting Arcane Orbs' },
    desc: { vi: 'Các tinh thể ma pháp quay theo quỹ đạo nghiêng quanh trụ/cổng.', en: 'Mystic orbs orbiting in tilted planes around portals or pads.' },
    defaultColor: '#38bdf8',
  },
  TOXIC_SPORES: {
    preset: 'TOXIC_SPORES',
    name: { vi: 'Bào tử độc / Bọt sương', en: 'Drifting Toxic Spores' },
    desc: { vi: 'Bào tử/bọt khí nổi chậm sát mặt đất quanh vùng bùn hoặc bẫy.', en: 'Low bubbling spores drifting above mire or hazard zones.' },
    defaultColor: '#84cc16',
  },
  GOLDEN_SPARKLE: {
    preset: 'GOLDEN_SPARKLE',
    name: { vi: 'Tia sáng lấp lánh', en: 'Twinkling Golden Sparkles' },
    desc: { vi: 'Các đốm sáng lấp lánh nhẹ quanh bàn rèn hoặc mỏ tài nguyên.', en: 'Twinkling sparkles floating around forges or resource nodes.' },
    defaultColor: '#f59e0b',
  },
};

export function buildDefaultPlayerEffect(preset = 'NONE', overrides = {}) {
  const safePreset = PLAYER_EFFECT_PRESETS.includes(preset) ? preset : 'NONE';
  const meta = PLAYER_EFFECT_PRESET_META[safePreset] || PLAYER_EFFECT_PRESET_META.NONE;
  return {
    preset: safePreset,
    color: meta.defaultColor,
    durationSec: 1.2,
    intensity: 1.0,
    bodyAnim: 'NONE',
    ...overrides,
  };
}

export function buildDefaultAssetVfx(preset = 'NONE', overrides = {}) {
  const safePreset = ASSET_AMBIENT_VFX_PRESETS.includes(preset) ? preset : 'NONE';
  const meta = ASSET_AMBIENT_VFX_META[safePreset] || ASSET_AMBIENT_VFX_META.NONE;
  return {
    preset: safePreset,
    color: meta.defaultColor,
    intensity: 1.0,
    speed: 1.0,
    radius: 1.4,
    ...overrides,
  };
}

export const ASSET_BEHAVIOR_META = {
  DECORATIVE_SOLID: {
    type: 'DECORATIVE_SOLID',
    name: { vi: 'Trang trí / Vật cản', en: 'Decorative / Solid Prop' },
    shortDesc: {
      vi: 'Vật thể cảnh quan thuần túy (cây, đá, tượng, hàng rào), tùy chọn va chạm cứng.',
      en: 'Pure scenery prop (trees, rocks, statues, fences) with optional solid collision.',
    },
    triggerMechanism: {
      vi: 'Không có tương tác kích hoạt. Tối ưu tối đa bằng GPU InstancedMesh.',
      en: 'No trigger interaction. Rendered via GPU InstancedMesh for maximum FPS.',
    },
    gameplayImpact: {
      vi: 'Tạo cảnh quan, che tầm nhìn hoặc làm vật cản vật lý (chặn nhân vật và đạn nếu bật Solid Collider).',
      en: 'Shapes terrain visuals and blocks movement/projectiles when Solid Collider is enabled.',
    },
    examples: {
      vi: 'Cây Thông, Cây Sồi, Tảng Đá, Cổng Tàn Tích, Hàng Rào Gỗ, Trụ Đá Cổ.',
      en: 'Pine Tree, Oak Tree, Boulder, Ruin Arch, Wooden Fence, Ancient Pillar.',
    },
    recommendedCollider: 'SOLID_CYLINDER',
    recommendedAnimationMode: 'SHADER_SWAY',
    badgeColor: '#10b981',
    defaultBehaviorConfig: {},
  },
  STEALTH_HIDE: {
    type: 'STEALTH_HIDE',
    name: { vi: 'Ẩn thân / Giấu vật thể', en: 'Stealth / Hide Cover' },
    shortDesc: {
      vi: 'Vùng che giấu giúp người chơi tàng hình trước quái và đối thủ khi bước vào.',
      en: 'Concealment zone that hides players from mobs and rivals when standing inside.',
    },
    triggerMechanism: {
      vi: 'Tự động kích hoạt khi tâm nhân vật nằm trong bán kính triggerRadius (đi xuyên qua, không cản bước).',
      en: 'Auto-activates when player center enters triggerRadius (walk-through sensor).',
    },
    gameplayImpact: {
      vi: 'Nhân vật chuyển sang trạng thái Ẩn Thân (mờ dần, mất target quái); lộ diện khi tấn công hoặc đối thủ đứng gần hơn revealDistance.',
      en: 'Grants stealth state (faded silhouette, breaks mob aggro); breaks on attack or if rivals approach within revealDistance.',
    },
    examples: {
      vi: 'Bụi Rậm Ẩn Thân, Lùm Lau Sậy, Màn Sương Mù, Tán Dương Xỉ Lớn.',
      en: 'Stealth Bush, Reed Cluster, Mist Patch, Giant Fern Canopy.',
    },
    recommendedCollider: 'SENSOR_TRIGGER',
    recommendedAnimationMode: 'SHADER_SWAY',
    badgeColor: '#22c55e',
    defaultBehaviorConfig: {
      triggerRadius: 1.85,
      revealDistance: 2.6,
      playerEffect: { preset: 'STEALTH_VEIL', color: '#22c55e', durationSec: 0.9, intensity: 0.85, bodyAnim: 'NONE' },
      assetVfx: { preset: 'NONE', color: '#22c55e', intensity: 0.8, speed: 0.8, radius: 1.4 },
    },
  },
  SLOW_ZONE: {
    type: 'SLOW_ZONE',
    name: { vi: 'Vùng làm chậm', en: 'Slow / Mire Zone' },
    shortDesc: {
      vi: 'Bề mặt lầy lội hoặc dính nhớt làm giảm tốc độ di chuyển khi bước lên.',
      en: 'Sticky or muddy terrain that reduces movement speed while standing on it.',
    },
    triggerMechanism: {
      vi: 'Cảm biến mặt đất theo bán kính triggerRadius (nhân vật đi xuyên qua).',
      en: 'Ground sensor within triggerRadius (walk-through).',
    },
    gameplayImpact: {
      vi: 'Nhân tốc độ di chuyển với slowMultiplier (ví dụ 0.55 = chậm 45%). Nếu dotDamagePerSec > 0 sẽ gây thêm sát thương theo giây.',
      en: 'Multiplies movement speed by slowMultiplier (e.g. 0.55 = 45% slow). Optional DoT if dotDamagePerSec > 0.',
    },
    examples: {
      vi: 'Vũng Bùn Tự Nhiên, Đầm Lầy Độc, Mạng Nhện Khổng Lồ, Sân Băng Trơn.',
      en: 'Natural Mud Puddle, Toxic Mire, Giant Cobweb, Sticky Tar Pit.',
    },
    recommendedCollider: 'SENSOR_TRIGGER',
    recommendedAnimationMode: 'NONE',
    badgeColor: '#a16207',
    defaultBehaviorConfig: {
      triggerRadius: 1.45,
      slowMultiplier: 0.55,
      dotDamagePerSec: 0,
      playerEffect: { preset: 'SLOW_MIRE', color: '#a16207', durationSec: 0.85, intensity: 0.95, bodyAnim: 'NONE' },
      assetVfx: { preset: 'TOXIC_SPORES', color: '#84cc16', intensity: 0.85, speed: 0.7, radius: 1.25 },
    },
  },
  SHOP_FORGE: {
    type: 'SHOP_FORGE',
    name: { vi: 'Mua bán / Chế tác Item', en: 'Shop / Forge Station' },
    shortDesc: {
      vi: 'Trạm tương tác cho phép người chơi mở giao diện mua bán, nâng cấp và chế tạo trang bị.',
      en: 'Interactive station opening the Forge / Merchant upgrade & trading modal.',
    },
    triggerMechanism: {
      vi: 'Khi đứng trong interactRadius, hiện nút tương tác [E] (hoặc chạm nút trên Mobile) để mở giao diện Cửa hàng / Bàn Rèn.',
      en: 'Displays [E] / touch prompt within interactRadius to open the Forge / Shop UI.',
    },
    gameplayImpact: {
      vi: 'Người chơi dùng Vàng/Tài nguyên để cường hóa vũ khí, mua bình máu hoặc chế tạo vật phẩm ngay trên bản đồ.',
      en: 'Allows players to spend Gold/resources to upgrade gear or buy items in the field.',
    },
    examples: {
      vi: 'Bàn Rèn Cổ, Quầy Thương Nhân Du Mục, Bàn Giả Kim, Tượng Chế Tác.',
      en: 'Ancient Forge Altar, Wandering Merchant Stall, Alchemy Table.',
    },
    recommendedCollider: 'SOLID_BOX',
    recommendedAnimationMode: 'GLB_CLIP_LOOP',
    badgeColor: '#f59e0b',
    defaultBehaviorConfig: {
      interactRadius: 3.2,
      stationServices: ['SHOP', 'EXCHANGE', 'FORGE'],
      promptLabel: { vi: 'Mở Bàn Rèn / Cửa Hàng', en: 'Open Forge / Shop' },
      playerEffect: { preset: 'SHIELD_BLESS', color: '#f59e0b', durationSec: 1.2, intensity: 0.95, bodyAnim: 'NONE' },
      assetVfx: { preset: 'GOLDEN_SPARKLE', color: '#f59e0b', intensity: 1.0, speed: 0.9, radius: 1.45 },
    },
  },
  SPEED_BOOST: {
    type: 'SPEED_BOOST',
    name: { vi: 'Tăng tốc / Đền Gió', en: 'Speed Boost Shrine' },
    shortDesc: {
      vi: 'Ban hiệu ứng tăng tốc chạy khi người chơi chạm vào hoặc kích hoạt.',
      en: 'Grants a temporary movement speed burst on touch or interaction.',
    },
    triggerMechanism: {
      vi: 'Tự động kích hoạt khi bước vào triggerRadius nếu đã hết cooldownSec.',
      en: 'Auto-triggers on entering triggerRadius when off cooldownSec.',
    },
    gameplayImpact: {
      vi: 'Tăng tốc độ di chuyển theo boostMultiplier trong boostDurationSec giây, kèm animation kích hoạt (triggerClip).',
      en: 'Boosts move speed by boostMultiplier for boostDurationSec seconds and plays triggerClip.',
    },
    examples: {
      vi: 'Đền Gió Tăng Tốc, Vòng Phong Ấn, Bụi Hoa Gió.',
      en: 'Wind Shrine, Gale Ring, Zephyr Totem.',
    },
    recommendedCollider: 'SOLID_CYLINDER',
    recommendedAnimationMode: 'POOLED_TRIGGER',
    badgeColor: '#06b6d4',
    defaultBehaviorConfig: {
      triggerRadius: 2.6,
      boostMultiplier: 1.45,
      boostDurationSec: 6,
      cooldownSec: 18,
      playerEffect: { preset: 'SPEED_SURGE', color: '#06b6d4', durationSec: 6.0, intensity: 1.15, bodyAnim: 'NONE' },
      assetVfx: { preset: 'WIND_SWIRL', color: '#06b6d4', intensity: 1.1, speed: 1.4, radius: 1.3 },
    },
  },
  HEAL_REST: {
    type: 'HEAL_REST',
    name: { vi: 'Hồi phục / Trại nghỉ', en: 'Healing / Rest Camp' },
    shortDesc: {
      vi: 'Vùng an lành tự động hồi máu cho người chơi đứng gần.',
      en: 'Restorative aura that regenerates player HP while standing nearby.',
    },
    triggerMechanism: {
      vi: 'Tự động hồi máu mỗi giây khi người chơi còn sống đứng trong triggerRadius.',
      en: 'Ticks HP regeneration every second while an alive player stands within triggerRadius.',
    },
    gameplayImpact: {
      vi: 'Hồi healPerSec máu mỗi giây (không vượt quá Max HP), phát sáng ấm dịu vào ban đêm.',
      en: 'Restores healPerSec HP/s up to Max HP with a warm ambient glow at night.',
    },
    examples: {
      vi: 'Lửa Trại Lữ Khách, Suối Thánh, Đền Ánh Sáng, Hoa Hồi Sinh.',
      en: 'Wayfarer Campfire, Sacred Spring, Spirit Shrine, Healing Blossom.',
    },
    recommendedCollider: 'SOLID_CYLINDER',
    recommendedAnimationMode: 'GLB_CLIP_LOOP',
    badgeColor: '#34d399',
    defaultBehaviorConfig: {
      triggerRadius: 3.4,
      healPerSec: 8,
      lightColor: '#fbbf24',
      lightIntensity: 1.8,
      playerEffect: { preset: 'HEAL_AURA', color: '#34d399', durationSec: 1.4, intensity: 1.05, bodyAnim: 'CHEER_LIFT' },
      assetVfx: { preset: 'HEAL_MOTES', color: '#34d399', intensity: 1.1, speed: 1.0, radius: 1.6 },
    },
  },
  DAMAGE_HAZARD: {
    type: 'DAMAGE_HAZARD',
    name: { vi: 'Vùng gây sát thương / Bẫy', en: 'Damage Hazard / Trap' },
    shortDesc: {
      vi: 'Chướng ngại nguy hiểm gây sát thương theo chu kỳ khi chạm phải.',
      en: 'Environmental hazard dealing periodic damage while standing inside.',
    },
    triggerMechanism: {
      vi: 'Cảm biến bán kính triggerRadius, gây sát thương mỗi tickIntervalSec giây.',
      en: 'Sensor radius triggerRadius dealing damage every tickIntervalSec seconds.',
    },
    gameplayImpact: {
      vi: 'Trừ damagePerTick HP của người chơi mỗi chu kỳ (bỏ qua nếu đang bất tử/ngã gục).',
      en: 'Deals damagePerTick HP per interval (respects invulnerability/downed state).',
    },
    examples: {
      vi: 'Bãi Gai Độc, Hồ Dung Nham, Nấm Bào Tử Độc, Bẫy Gai Cổ.',
      en: 'Thorn Patch, Lava Pool, Toxic Spore Cap, Ancient Spike Trap.',
    },
    recommendedCollider: 'SENSOR_TRIGGER',
    recommendedAnimationMode: 'POOLED_TRIGGER',
    badgeColor: '#ef4444',
    defaultBehaviorConfig: {
      triggerRadius: 1.8,
      damagePerTick: 6,
      tickIntervalSec: 1.0,
      playerEffect: { preset: 'DAMAGE_BURN', color: '#ef4444', durationSec: 1.0, intensity: 1.1, bodyAnim: 'FLINCH' },
      assetVfx: { preset: 'FIRE_EMBERS', color: '#ef4444', intensity: 1.0, speed: 1.2, radius: 1.3 },
    },
  },
  BOUNCE_PAD: {
    type: 'BOUNCE_PAD',
    name: { vi: 'Bệ bật nhảy / Đẩy lùi', en: 'Bounce / Launch Pad' },
    shortDesc: {
      vi: 'Đẩy nhân vật vọt về phía trước theo hướng di chuyển khi bước vào.',
      en: 'Launches the player forward with an impulse burst upon stepping on it.',
    },
    triggerMechanism: {
      vi: 'Kích hoạt ngay khi bước vào triggerRadius (có thời gian hồi cooldownSec để tránh kẹt lặp).',
      en: 'Triggers immediately inside triggerRadius with per-pad cooldownSec.',
    },
    gameplayImpact: {
      vi: 'Tạo xung lực đẩy mạnh (impulseForce) theo hướng đang chạy, kèm animation nảy (triggerClip).',
      en: 'Applies a forward/upward velocity impulse (impulseForce) and triggers bounce animation.',
    },
    examples: {
      vi: 'Nấm Bật Nảy Khổng Lồ, Mạch Khí Phun, Bệ Lò Xo Cổ.',
      en: 'Giant Bounce Mushroom, Geyser Vent, Ancient Spring Pad.',
    },
    recommendedCollider: 'SENSOR_TRIGGER',
    recommendedAnimationMode: 'POOLED_TRIGGER',
    badgeColor: '#a855f7',
    defaultBehaviorConfig: {
      triggerRadius: 1.5,
      impulseForce: 18,
      cooldownSec: 1.5,
      playerEffect: { preset: 'BOUNCE_LAUNCH', color: '#a855f7', durationSec: 0.85, intensity: 1.25, bodyAnim: 'LEAP' },
      assetVfx: { preset: 'ARCANE_ORBS', color: '#a855f7', intensity: 1.0, speed: 1.3, radius: 1.1 },
    },
  },
  RESOURCE_NODE: {
    type: 'RESOURCE_NODE',
    name: { vi: 'Mỏ tài nguyên / Thu hoạch', en: 'Harvestable Resource Node' },
    shortDesc: {
      vi: 'Vật thể có thể thu hoạch bằng phím [E] để nhận Vàng & XP, sau đó tự hồi sinh.',
      en: 'Interactive node harvested with [E] for Gold & XP, then respawns after a timer.',
    },
    triggerMechanism: {
      vi: 'Đứng trong interactRadius và nhấn [E] để thu hoạch; biến mất/mờ đi trong respawnSec giây rồi mọc lại.',
      en: 'Press [E] within interactRadius to harvest; enters depleted state for respawnSec seconds.',
    },
    gameplayImpact: {
      vi: 'Cộng goldReward Vàng và xpReward XP cho người chơi + phát animation thu hoạch (interactClip / harvest_shake).',
      en: 'Grants goldReward Gold & xpReward XP and plays interactClip / harvest_shake.',
    },
    examples: {
      vi: 'Mỏ Ma Thạch, Cụm Nấm Hiếm, Bụi Thảo Dược, Rương Tài Nguyên.',
      en: 'Mana Crystal Vein, Rare Mushroom Cluster, Herb Bush, Supply Crate.',
    },
    recommendedCollider: 'SOLID_CYLINDER',
    recommendedAnimationMode: 'POOLED_TRIGGER',
    badgeColor: '#eab308',
    defaultBehaviorConfig: {
      interactRadius: 2.5,
      goldReward: 25,
      xpReward: 15,
      respawnSec: 45,
      promptLabel: { vi: 'Thu hoạch tài nguyên', en: 'Harvest Resource' },
      playerEffect: { preset: 'HARVEST_SPARKLE', color: '#facc15', durationSec: 1.1, intensity: 1.1, bodyAnim: 'HARVEST_SWING' },
      assetVfx: { preset: 'GOLDEN_SPARKLE', color: '#facc15', intensity: 1.0, speed: 1.0, radius: 1.1 },
    },
  },
  PORTAL_WAYPOINT: {
    type: 'PORTAL_WAYPOINT',
    name: { vi: 'Cổng dịch chuyển', en: 'Teleport Portal' },
    shortDesc: {
      vi: 'Cổng kết nối cho phép người chơi mở bản đồ dịch chuyển nhanh giữa các vùng.',
      en: 'Portal structure that opens the fast-travel Portal Travel modal.',
    },
    triggerMechanism: {
      vi: 'Đứng trong interactRadius hiện nút [E] mở danh sách điểm dịch chuyển.',
      en: 'Shows [E] prompt inside interactRadius to open Portal Travel.',
    },
    gameplayImpact: {
      vi: 'Tích hợp trực tiếp với hệ thống dịch chuyển nhanh giữa các vùng và phòng Boss.',
      en: 'Integrates with Open World fast-travel and Boss Sanctum portals.',
    },
    examples: {
      vi: 'Cổng Dịch Chuyển Cổ, Bia Đá Không Gian, Vòng Xoáy Ánh Sáng.',
      en: 'Ancient Teleport Portal, Waystone Obelisk, Lumina Rift.',
    },
    recommendedCollider: 'SOLID_CYLINDER',
    recommendedAnimationMode: 'GLB_CLIP_LOOP',
    badgeColor: '#38bdf8',
    defaultBehaviorConfig: {
      interactRadius: 3.4,
      promptLabel: { vi: 'Mở Cổng Dịch Chuyển', en: 'Open Teleport Portal' },
      playerEffect: { preset: 'SHIELD_BLESS', color: '#38bdf8', durationSec: 1.2, intensity: 1.0, bodyAnim: 'NONE' },
      assetVfx: { preset: 'ARCANE_ORBS', color: '#38bdf8', intensity: 1.2, speed: 1.2, radius: 1.7 },
    },
  },
  EXPLOSIVE_BARREL: {
    type: 'EXPLOSIVE_BARREL',
    name: { vi: 'Vật thể phát nổ', en: 'Explosive Barrel / Pod' },
    shortDesc: {
      vi: 'Bình/thùng phát nổ diện rộng khi bị kích hoạt hoặc đánh trúng, sau đó hồi sinh.',
      en: 'Detonates with AoE damage when triggered, then respawns.',
    },
    triggerMechanism: {
      vi: 'Đứng trong interactRadius nhấn [E] kích nổ hoặc bước sát kích hoạt dây cháy chậm.',
      en: 'Detonate via [E] within interactRadius or proximity trigger.',
    },
    gameplayImpact: {
      vi: 'Gây explosionDamage sát thương trong bán kính explosionRadius và tự tái tạo sau respawnSec giây.',
      en: 'Deals explosionDamage in explosionRadius and respawns after respawnSec seconds.',
    },
    examples: {
      vi: 'Bình Blight Nổ, Thùng Thuốc Nổ, Tinh Thể Bất Ổn.',
      en: 'Blight Explosive Pod, Powder Keg, Unstable Crystal.',
    },
    recommendedCollider: 'SOLID_CYLINDER',
    recommendedAnimationMode: 'POOLED_TRIGGER',
    badgeColor: '#f97316',
    defaultBehaviorConfig: {
      interactRadius: 2.6,
      explosionRadius: 5.5,
      explosionDamage: 35,
      respawnSec: 30,
      promptLabel: { vi: 'Kích nổ', en: 'Detonate' },
    },
  },
  LIGHT_BEACON: {
    type: 'LIGHT_BEACON',
    name: { vi: 'Đèn / Điểm sáng dẫn đường', en: 'Light Beacon / Landmark' },
    shortDesc: {
      vi: 'Cột đèn hoặc tinh thể tỏa sáng vào ban đêm và đánh dấu điểm mốc dẫn đường.',
      en: 'Illuminates surroundings at night and optionally marks a landmark on the minimap.',
    },
    triggerMechanism: {
      vi: 'Tự động tăng cường độ sáng khi trời chuyển tối (nightFactor) trong bán kính 32m quanh người chơi.',
      en: 'Automatically ramps light intensity at night when within 32m of the player.',
    },
    gameplayImpact: {
      vi: 'Tăng tầm nhìn ban đêm, định hướng đường đi, không tốn GPU nhờ tắt đèn tự động khi ở xa.',
      en: 'Improves night visibility and wayfinding with automatic distance light culling.',
    },
    examples: {
      vi: 'Cột Đuốc Cổ, Đèn Lồng Rừng, Tinh Thể Quang Thạch, Hải Đăng Bờ Biển.',
      en: 'Ancient Torch Pillar, Forest Lantern, Lumina Crystal, Coastal Beacon.',
    },
    recommendedCollider: 'SOLID_CYLINDER',
    recommendedAnimationMode: 'GLB_CLIP_LOOP',
    badgeColor: '#fde047',
    defaultBehaviorConfig: {
      lightColor: '#ffaa44',
      lightIntensity: 2.6,
      lightDistance: 14,
      playerEffect: { preset: 'NONE', color: '#ffaa44', durationSec: 1.0, intensity: 1.0, bodyAnim: 'NONE' },
      assetVfx: { preset: 'FIRE_EMBERS', color: '#ffaa44', intensity: 1.0, speed: 1.1, radius: 0.75 },
    },
  },
};

/**
 * Detailed Field Help Dictionary for interactive (?) popovers in AdminMapAssetsTab & AdminWorldMapTab.
 */
export const ASSET_FIELD_HELP = {
  slug: {
    shortHint: 'Mã định danh duy nhất (chữ thường, số, dấu gạch dưới).',
    usage: 'Dùng làm khóa tham chiếu ổn định giữa Kho Asset và các Vùng Bản Đồ.',
    logicDetail:
      'Chỉ chấp nhận ký tự a-z, 0-9, _ và - (2–48 ký tự). Khi bản đồ lưu cấu hình assetSpawns, nó lưu theo ID/slug này để không bị hỏng nếu bạn đổi tên hiển thị.',
    example: 'ancient_heal_campfire, swamp_slow_mire, crystal_ore_node',
  },
  name: {
    shortHint: 'Tên hiển thị song ngữ Việt / Anh của Asset.',
    usage: 'Hiển thị trong Kho Asset, danh sách chọn ở Map Editor và nhãn tương tác [E] trong game.',
    logicDetail:
      'Game tự động chọn trường vi hoặc en theo ngôn ngữ người chơi đang bật (Strict Bilingual i18n).',
    example: 'VI: "Lửa Trại Hồi Phục" | EN: "Healing Campfire"',
  },
  description: {
    shortHint: 'Mô tả công dụng và đặc điểm nổi bật của Asset.',
    usage: 'Giúp Admin phân biệt nhanh các asset trong kho và dùng cho tooltip/bách khoa trong game.',
    logicDetail: 'Lưu dưới dạng LocalizedText { vi, en }, tối đa 300 ký tự mỗi ngôn ngữ.',
    example: 'VI: "Tự động hồi 8 HP/giây cho lữ khách đứng gần."',
  },
  lore: {
    shortHint: 'Cốt truyện ngắn hoặc truyền thuyết về vật thể này (tùy chọn).',
    usage: 'Bổ sung chiều sâu thế giới mở Chronicles of Lumina cho các công trình cổ hoặc vật thể đặc biệt.',
    logicDetail: 'Không bắt buộc; có thể để trống với các prop cảnh quan thông thường.',
    example: 'VI: "Ngọn lửa được thắp từ mảnh vỡ Lõi Quang Thạch từ đêm Biến Cố Tàn Tro."',
  },
  behaviorType: {
    shortHint: 'Quyết định toàn bộ logic tương tác của vật thể trong game.',
    usage: 'Chọn 1 trong 12 loại hành vi có sẵn. Form tham số bên dưới sẽ tự đổi theo loại bạn chọn.',
    logicDetail:
      'Runtime dùng duy nhất 1 engine EffectTrigger đọc behaviorType + behaviorConfig (0% hardcode theo tên model), nên bất kỳ asset mới nào bạn tải lên đều chạy gameplay ngay lập tức.',
    example: 'Bụi rậm → STEALTH_HIDE | Vũng bùn → SLOW_ZONE | Bàn rèn → SHOP_FORGE',
  },
  defaultScale: {
    shortHint: 'Tỉ lệ phóng to/thu nhỏ gốc của model 3D (1.0 = đúng kích thước Blender).',
    usage: 'Chỉnh nếu model .glb xuất từ Blender bị quá to hoặc quá nhỏ so với chuẩn 1 unit = 1m.',
    logicDetail:
      'Tỉ lệ cuối cùng trong thế giới = defaultScale × scaleRoll(scaleMin..scaleMax). Chuẩn nhân vật cao ~1.7m.',
    example: '1.0 (chuẩn), 0.5 (thu nhỏ một nửa), 1.8 (cây cổ thụ lớn)',
  },
  scaleRange: {
    shortHint: 'Khoảng ngẫu nhiên hóa kích thước (Min – Max) khi rải trên bản đồ.',
    usage: 'Tạo cảm giác tự nhiên cho rừng cây, đá tảng mà không cần upload nhiều model.',
    logicDetail:
      'Dùng PRNG xác định mulberry32(worldSeed, regionId, ruleId) nên mọi người chơi trong phòng Co-op/PvP đều thấy kích thước giống hệt nhau.',
    example: 'Cây cối: 0.85 – 1.35 | Bàn rèn / Cổng: 1.0 – 1.0 (giữ cố định)',
  },
  offsetY: {
    shortHint: 'Dịch chuyển độ cao theo trục Y (mét) so với mặt đất.',
    usage: 'Dùng để hạ model xuống nếu bị bay lơ lửng, hoặc nâng lên nếu bị chìm chân.',
    logicDetail: 'Cộng trực tiếp vào tọa độ Y của model sau khi đặt lên mặt đất (Y = 0).',
    example: '0 (chuẩn Y=0 ở đáy), -0.15 (cắm rễ sâu hơn), +0.2 (tinh thể bay lơ lửng)',
  },
  rotationY: {
    shortHint: 'Góc xoay trục đứng mặc định (độ, -180° đến 180°).',
    usage: 'Xoay hướng mặt trước của model về đúng hướng +Z nếu file Blender xuất bị ngược mặt.',
    logicDetail: 'Chuyển sang radian và cộng vào rotation.y trước khi áp dụng xoay ngẫu nhiên hoặc góc đặt cố định.',
    example: '0°, 90°, 180°',
  },
  foliageTintable: {
    shortHint: 'Cho phép nhuộm nhẹ màu lá/tán theo màu chủ đạo của từng vùng Biome.',
    usage: 'Bật cho cây cối, bụi hoa, cỏ để cùng 1 model cây có thể xanh ở Rừng Xanh, vàng ở Rừng Thu và hồng ở Đồi Anh Đào.',
    logicDetail:
      'Khi render InstancedMesh, engine pha trộn màu foliageTint của vùng (58%) với màu gốc của texture/material (42%) mà không tăng draw call.',
    example: 'Bật cho Cây, Bụi rậm | Tắt cho Đá, Bàn rèn, Cổng dịch chuyển',
  },
  animationMode: {
    shortHint: 'Cách phát hoạt ảnh 3D để cân bằng giữa độ đẹp và hiệu năng 60 FPS.',
    usage: 'Chọn NONE cho đá/tượng, SHADER_SWAY cho cây/bụi, GLB_CLIP_LOOP cho vật thể quay/cháy liên tục, POOLED_TRIGGER cho vật thể chỉ động khi tương tác.',
    logicDetail:
      'NONE & SHADER_SWAY gộp thành 1 InstancedMesh duy nhất (chịu được hàng trăm vật thể ở 60 FPS Mobile). GLB_CLIP_LOOP & POOLED_TRIGGER dùng SkeletonUtils.clone() + AnimationMixer chỉ trong bán kính hiển thị gần người chơi.',
    example: 'Cây thông → SHADER_SWAY | Cổng dịch chuyển → GLB_CLIP_LOOP | Nấm bật nảy → POOLED_TRIGGER',
  },
  animationClips: {
    shortHint: 'Gán tên AnimationClip nhúng trong file .glb vào từng trạng thái.',
    usage: 'Sau khi tải .glb lên, hệ thống tự quét mọi AnimationClip có sẵn để bạn chọn từ dropdown.',
    logicDetail:
      'idleClip chạy khi đứng yên (loop); triggerClip phát 1 lần khi chạm/kích hoạt; interactClip phát khi bấm [E]. Nếu để trống hoặc file không có clip, game tự dùng hiệu ứng fallback nhẹ (không bao giờ crash).',
    example: 'idleClip: "idle" | triggerClip: "trigger_activate" | interactClip: "harvest_shake"',
  },
  colliderType: {
    shortHint: 'Hình dạng va chạm vật lý Rapier WASM của vật thể.',
    usage: 'Dùng SOLID_* cho vật cản cứng (cây, đá, bàn rèn); dùng SENSOR_TRIGGER cho vùng đi xuyên qua (bụi rậm, vũng bùn, bẫy); dùng NONE cho hoa nhỏ.',
    logicDetail:
      'Luôn sử dụng hình khối cơ bản (Cylinder/Box/Sphere) thay vì trimesh để đảm bảo Rapier WASM nhẹ và không tụt FPS. Collider chỉ được gắn cho các chunk gần người chơi.',
    example: 'Cây → SOLID_CYLINDER | Bàn rèn → SOLID_BOX | Bụi ẩn thân → SENSOR_TRIGGER',
  },
  footprintRadius: {
    shortHint: 'Bán kính chiếm chỗ (mét) dùng để tránh chồng lấn và tránh sông/hồ.',
    usage: 'Nhập gần bằng bán kính tán cây hoặc đáy vật thể để cây không mọc đè lên nhau hoặc thò ra giữa sông.',
    logicDetail:
      'Spawner kiểm tra isInWorldWater(x, z, footprintRadius) và khoảng cách đến vật thể khác trước khi đặt. Nếu đặt quá lớn, vùng chật có thể spawn ít hơn targetCount.',
    example: 'Bụi hoa: 0.9m | Cây thông: 1.8m | Cổng tàn tích: 3.5m',
  },
  defaultMinSpacing: {
    shortHint: 'Khoảng cách tối thiểu mặc định (mét) giữa 2 bản sao cùng loại.',
    usage: 'Tránh việc nhiều bụi rậm, vũng bùn hoặc bàn rèn mọc dính chùm vào nhau.',
    logicDetail: 'Có thể ghi đè riêng cho từng vùng ở tab Bản Đồ Thế Giới.',
    example: 'Cây cối: 5m | Vũng bùn: 10m | Bàn rèn: 25m',
  },
  allowOnRoad: {
    shortHint: 'Cho phép vật thể xuất hiện đè lên đường mòn nối các vùng hay không.',
    usage: 'Thường TẮT để đường đi luôn thông thoáng. Chỉ bật cho vật thể đặc biệt như bẫy hoặc vũng nước nhỏ.',
    logicDetail: 'Khi tắt, spawner tự động loại bỏ mọi điểm có distanceToRoadNetwork <= 2.9m + footprintRadius.',
    example: 'Tắt cho hầu hết cây/đá/công trình.',
  },
  allowNearWater: {
    shortHint: 'Cho phép đặt sát bờ nước hoặc trên mặt nước nông.',
    usage: 'TẮT cho cây cối/bàn rèn để không mọc trên sông hồ. Có thể BẬT cho hoa sen, cột đèn bến cảng hoặc đá ngầm.',
    logicDetail: 'Khi tắt, áp dụng quy tắc worldPhysicalRules.mjs (cách bờ sông/hồ tối thiểu 2.2m + footprintRadius và không đè lên cầu).',
    example: 'Tắt cho cây/đá thường | Bật cho lau sậy ven hồ.',
  },
  // Behavior-specific parameters
  triggerRadius: {
    shortHint: 'Bán kính (mét) từ tâm vật thể để tự động kích hoạt hiệu ứng.',
    usage: 'Chỉnh khớp với kích thước hiển thị của bụi rậm, vũng bùn hoặc vòng hồi máu.',
    logicDetail: 'Tự động nhân thêm với tỉ lệ scale thực tế của từng bản sao trên bản đồ: effectiveR = triggerRadius × instance.scale.',
    example: 'Bụi rậm: 1.85m | Vũng bùn: 1.45m | Lửa trại hồi máu: 3.4m',
  },
  interactRadius: {
    shortHint: 'Khoảng cách tối đa (mét) để hiện nút tương tác [E].',
    usage: 'Nên lớn hơn colliderRadius ít nhất 1.2m để người chơi đứng cạnh vật thể có thể bấm [E] dễ dàng.',
    logicDetail: 'Khi người chơi đứng trong interactRadius, HUD tự hiện nhãn song ngữ promptLabel kèm phím [E] / nút chạm Mobile.',
    example: 'Bàn rèn: 3.2m | Mỏ tài nguyên: 2.5m | Cổng dịch chuyển: 3.4m',
  },
  slowMultiplier: {
    shortHint: 'Hệ số tốc độ di chuyển khi đứng trong vùng làm chậm (0.15 – 0.95).',
    usage: 'Số càng nhỏ thì làm chậm càng mạnh (0.55 = còn 55% tốc độ, tức giảm 45%).',
    logicDetail: 'Áp dụng mượt qua THREE.MathUtils.damp vào tốc độ nhân vật. Nếu người chơi có Perk Kháng Bùn, mức phạt giảm 70%.',
    example: '0.55 (bùn thường), 0.35 (đầm lầy nặng), 0.75 (tuyết dày)',
  },
  revealDistance: {
    shortHint: 'Khoảng cách (mét) mà đối thủ tiến sát sẽ làm lộ người chơi đang ẩn thân.',
    usage: 'Cân bằng độ lợi hại của bụi rậm trong PvP và Co-op.',
    logicDetail: 'Khi khoảng cách đến kẻ địch <= revealDistance hoặc người chơi tung đòn đánh, trạng thái ẩn thân bị phá vỡ trong 3 giây.',
    example: '2.6m (chuẩn bụi rậm), 1.8m (bụi ẩn thân sâu)',
  },
  boostMultiplier: {
    shortHint: 'Hệ số nhân tốc độ chạy khi nhận buff tăng tốc (1.1 – 2.5).',
    usage: '1.45 nghĩa là chạy nhanh hơn 45% so với bình thường.',
    logicDetail: 'Cộng dồn an toàn với hệ thống Wind Shrine buff hiện có trong boostDurationSec giây.',
    example: '1.45 (Đền Gió chuẩn), 1.75 (vòng tăng tốc đường đua)',
  },
  healPerSec: {
    shortHint: 'Lượng HP hồi mỗi giây khi đứng trong vùng hồi phục.',
    usage: 'Chỉnh thấp (4–8) cho hoa hồi máu ngoài trời, cao hơn (12–20) cho trại nghỉ chính.',
    logicDetail: 'Mỗi 1000ms cộng trực tiếp healPerSec vào HP hiện tại (giới hạn tối đa ở maxHp) và hiện số hồi máu xanh.',
    example: '8 HP/s (lửa trại), 15 HP/s (suối thánh)',
  },
  damagePerTick: {
    shortHint: 'Lượng sát thương gây ra mỗi nhịp khi đứng trong vùng nguy hiểm.',
    usage: 'Kết hợp với tickIntervalSec để kiểm soát mức độ nguy hiểm của bẫy/dung nham.',
    logicDetail: 'Gọi qua hệ thống sát thương môi trường (tôn trọng trạng thái bất tử khi dash hoặc đã ngã gục).',
    example: '6 HP mỗi 1.0s (gai độc), 15 HP mỗi 0.8s (dung nham)',
  },
  impulseForce: {
    shortHint: 'Lực đẩy vọt (m/s) khi bước lên Bệ Bật Nhảy.',
    usage: 'Số càng lớn nhân vật bị đẩy vọt càng xa theo hướng đang di chuyển.',
    logicDetail: 'Gán xung lực trực tiếp vào Rapier RigidBody theo vector hướng nhìn/di chuyển của nhân vật + kích hoạt triggerClip.',
    example: '14 (bật nhẹ), 18 (nấm bật nảy chuẩn), 26 (đại bác gió)',
  },
  goldReward: {
    shortHint: 'Số Vàng nhận được mỗi lần thu hoạch Mỏ Tài Nguyên.',
    usage: 'Tạo động lực khám phá các vùng biên giới trên bản đồ.',
    logicDetail: 'Cộng ngay vào túi Vàng người chơi kèm toast thông báo song ngữ và đặt trạng thái hồi sinh respawnSec.',
    example: '25 Vàng (quặng thường), 80 Vàng (tinh thể hiếm)',
  },
  respawnSec: {
    shortHint: 'Thời gian hồi sinh lại (giây) sau khi thu hoạch hoặc phát nổ.',
    usage: 'Đặt 30–60s cho mỏ tài nguyên thường, 120–300s cho tài nguyên quý.',
    logicDetail: 'Trong lúc chờ hồi sinh, vật thể ẩn đi/mờ đi và không thể tương tác lại cho đến khi hết bộ đếm.',
    example: '30s (bình nổ), 45s (mỏ quặng), 90s (thảo dược hiếm)',
  },
  // Map Editor spawn fields
  targetCount: {
    shortHint: 'Số lượng bản sao muốn rải tự động trong Vùng này.',
    usage: 'Nhập 0 để tạm không rải; tăng lên để làm vùng rậm rạp hơn.',
    logicDetail:
      'Spawner cố gắng đặt tối đa targetCount bản sao bên trong ranh giới vùng theo PRNG mulberry32, vẫn tuân thủ nghiêm ngặt luật tránh sông/hồ/cầu, đường mòn và minSpacing.',
    example: 'Cây thông: 35 | Bụi ẩn thân: 12 | Lửa trại: 2',
  },
  placementMode: {
    shortHint: 'Chọn rải tự động trong vùng hoặc tự chấm tọa độ chính xác trên bản đồ 2D.',
    usage: 'Dùng Rải Tự Động cho cây, đá, bụi rậm, vũng bùn. Dùng Đặt Tọa Độ Cố Định cho Bàn Rèn, Cổng Dịch Chuyển, Lửa Trại trung tâm.',
    logicDetail:
      'PROCEDURAL_REGION sinh ngẫu nhiên xác định theo seed; FIXED_PLACEMENTS đặt chính xác từng cặp (x, z, góc xoay, tỉ lệ) bạn chấm trên canvas 2D.',
    example: 'Cây cối → PROCEDURAL_REGION | Bàn rèn làng → FIXED_PLACEMENTS',
  },
  assetVfx: {
    shortHint: 'Hiệu ứng hạt / vòng sáng tự thân phát liên tục xung quanh Asset 3D.',
    usage: 'Dùng cho trụ hồi máu (hạt xanh bay lên), đền gió (luồng gió xoáy), đuốc (tàn lửa), cổng (cầu ma pháp). Tự ẩn khi ở xa để giữ 60 FPS.',
    logicDetail:
      'Nếu file .glb có sẵn node tên VFX_Origin hoặc metadata extras.luminaAssetVfx (từ file .gltf mẫu), hệ thống sẽ tự áp dụng ngay khi tải lên.',
    example: 'Trụ hồi máu → HEAL_MOTES (#34d399) | Cột đuốc → FIRE_EMBERS (#ffaa44)',
  },
  playerEffect: {
    shortHint: 'Hiệu ứng 3D và phản ứng cơ thể phát trực tiếp lên Nhân vật khi tương tác với Asset.',
    usage: 'Hiển thị vòng hồi máu, luồng gió tăng tốc, bùng lửa trúng bẫy, sóng xung kích bật nhảy hoặc động tác thu hoạch trên nhân vật.',
    logicDetail:
      'Render bằng pool hình học dùng chung gắn trên WardenModel (0 cấp phát bộ nhớ trong useFrame). Có thể nhúng sẵn trong extras.luminaPlayerEffect của file .gltf mẫu.',
    example: 'Hồi máu → HEAL_AURA + CHEER_LIFT | Bệ bật nhảy → BOUNCE_LAUNCH + LEAP',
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

export function sanitizeLocalizedText(raw, fallbackVi, fallbackEn) {
  if (typeof raw === 'string' && raw.trim()) {
    const s = raw.trim().slice(0, 300);
    return { vi: s, en: s };
  }
  const vi =
    raw && typeof raw.vi === 'string' && raw.vi.trim() ? raw.vi.trim().slice(0, 300) : fallbackVi;
  const en =
    raw && typeof raw.en === 'string' && raw.en.trim() ? raw.en.trim().slice(0, 300) : fallbackEn;
  return { vi, en };
}

/**
 * Converts legacy RegionPropWeights into concrete RegionAssetSpawnRule[] referencing the seeded
 * built-in Map Assets so existing worlds migrate seamlessly with zero missing props.
 */
export function buildDefaultAssetSpawnsFromWeights(propWeights, region = null) {
  const pw = propWeights && typeof propWeights === 'object' ? propWeights : {};
  const areaFactor =
    region && Number.isFinite(region.width) && Number.isFinite(region.height)
      ? Math.max(0.45, Math.min(2.6, (region.width * region.height) / (190 * 170)))
      : 1.0;

  const mappings = [
    { weightKey: 'pineTree', assetId: 'builtin_pine_tree', baseCount: 24, minSpacing: 6.5, scaleMin: 0.85, scaleMax: 1.35 },
    { weightKey: 'oakTree', assetId: 'builtin_oak_tree', baseCount: 16, minSpacing: 8.5, scaleMin: 0.9, scaleMax: 1.35 },
    { weightKey: 'rock', assetId: 'builtin_rock', baseCount: 16, minSpacing: 6.0, scaleMin: 0.8, scaleMax: 1.45 },
    { weightKey: 'mushroom', assetId: 'builtin_mushroom_cluster', baseCount: 14, minSpacing: 5.5, scaleMin: 0.8, scaleMax: 1.4 },
    { weightKey: 'flowerBush', assetId: 'builtin_flower_bush', baseCount: 18, minSpacing: 4.5, scaleMin: 0.85, scaleMax: 1.35 },
    { weightKey: 'ruinArch', assetId: 'builtin_ruin_arch', baseCount: 3, minSpacing: 22.0, scaleMin: 0.95, scaleMax: 1.15 },
    { weightKey: 'stealthBush', assetId: 'builtin_stealth_bush', baseCount: 12, minSpacing: 6.5, scaleMin: 0.85, scaleMax: 1.45 },
    { weightKey: 'mudPuddle', assetId: 'builtin_mud_puddle', baseCount: 7, minSpacing: 9.0, scaleMin: 0.7, scaleMax: 1.65 },
  ];

  const rules = [];
  for (const m of mappings) {
    const w = Number(pw[m.weightKey] ?? 0);
    if (!Number.isFinite(w) || w <= 0.02) continue;
    const targetCount = clampInt(Math.round(m.baseCount * w * areaFactor), 1, 1, 160);
    rules.push({
      id: `spawn_${m.weightKey}`,
      assetId: m.assetId,
      enabled: true,
      placementMode: 'PROCEDURAL_REGION',
      targetCount,
      minSpacing: m.minSpacing,
      scaleMin: m.scaleMin,
      scaleMax: m.scaleMax,
      randomRotationY: true,
      fixedPoints: [],
    });
  }
  return rules;
}

export function sanitizeRegionAssetSpawns(rawSpawns, fallbackPropWeights, region = null) {
  if (!Array.isArray(rawSpawns)) {
    return buildDefaultAssetSpawnsFromWeights(fallbackPropWeights, region);
  }
  const seen = new Set();
  const out = [];
  for (let i = 0; i < rawSpawns.length && out.length < 64; i++) {
    const r = rawSpawns[i];
    if (!r || typeof r !== 'object') continue;
    const assetId =
      typeof r.assetId === 'string' && /^[a-z0-9_-]{2,64}$/.test(r.assetId.trim().toLowerCase())
        ? r.assetId.trim().toLowerCase()
        : '';
    if (!assetId) continue;

    let id =
      typeof r.id === 'string' && /^[a-z0-9_-]{2,64}$/.test(r.id.trim().toLowerCase())
        ? r.id.trim().toLowerCase()
        : `spawn_${assetId}_${i + 1}`;
    while (seen.has(id)) {
      id = `${id}_${i + 1}`;
    }
    seen.add(id);

    const placementMode =
      r.placementMode === 'FIXED_PLACEMENTS' ? 'FIXED_PLACEMENTS' : 'PROCEDURAL_REGION';
    const scaleMin = clampNum(r.scaleMin, 0.85, 0.1, 8.0, 2);
    const scaleMax = clampNum(r.scaleMax, Math.max(scaleMin, 1.25), scaleMin, 8.0, 2);

    const rawPoints = Array.isArray(r.fixedPoints) ? r.fixedPoints : [];
    const fixedPoints = rawPoints
      .filter(
        (pt) =>
          pt &&
          typeof pt === 'object' &&
          Number.isFinite(Number(pt.x)) &&
          Number.isFinite(Number(pt.z))
      )
      .slice(0, 64)
      .map((pt) => ({
        x: clampNum(pt.x, 0, -700, 700, 1),
        z: clampNum(pt.z, 0, -700, 700, 1),
        rotationYDeg: clampNum(pt.rotationYDeg, 0, -180, 180, 1),
        scale: clampNum(pt.scale, 1.0, 0.1, 8.0, 2),
      }));

    out.push({
      id,
      assetId,
      enabled: r.enabled !== false,
      placementMode,
      targetCount: clampInt(r.targetCount, placementMode === 'FIXED_PLACEMENTS' ? fixedPoints.length : 10, 0, 400),
      minSpacing: clampNum(r.minSpacing, 6.0, 0.5, 120, 1),
      scaleMin,
      scaleMax,
      randomRotationY: r.randomRotationY !== false,
      fixedPoints,
    });
  }
  return out;
}
