/**
 * Built-in Seed Map Assets & Server-side Sanitizer/Validator.
 * Auto-seeded idempotently into `map_assets` so the Kho Asset Library is immediately rich
 * and 100% backward-compatible with all existing biomes and props.
 */

import {
  ANIMATION_MODES,
  ASSET_AMBIENT_VFX_META,
  ASSET_AMBIENT_VFX_PRESETS,
  ASSET_BEHAVIOR_LIST,
  ASSET_BEHAVIOR_META,
  COLLIDER_TYPES,
  PLAYER_EFFECT_BODY_ANIMS,
  PLAYER_EFFECT_PRESET_META,
  PLAYER_EFFECT_PRESETS,
  sanitizeLocalizedText,
} from '../shared/mapAssetTypes.mjs';

function makeSeed(overrides) {
  const behaviorType = overrides.behaviorType || 'DECORATIVE_SOLID';
  const meta = ASSET_BEHAVIOR_META[behaviorType];
  return {
    id: overrides.id,
    slug: overrides.slug || overrides.id,
    name: overrides.name,
    description: overrides.description,
    lore: overrides.lore || { vi: '', en: '' },
    behaviorType,
    tags: overrides.tags || [],
    defaultModelPath: overrides.defaultModelPath,
    blobSha256: null,
    modelMeta: {
      meshCount: 1,
      triangleCount: 0,
      nodeNames: [],
      animations: [],
    },
    transform: {
      defaultScale: 1.0,
      scaleMin: 0.85,
      scaleMax: 1.35,
      offsetY: 0,
      rotationYDeg: 0,
      randomRotationY: true,
      foliageTintable: false,
      castShadow: true,
      receiveShadow: true,
      ...(overrides.transform || {}),
    },
    animation: {
      mode: meta.recommendedAnimationMode,
      idleClip: '',
      triggerClip: '',
      interactClip: '',
      animSpeed: 1.0,
      loopIdle: true,
      ...(overrides.animation || {}),
    },
    collider: {
      type: meta.recommendedCollider,
      radius: 0.9,
      height: 2.4,
      halfWidth: 1.0,
      halfDepth: 1.0,
      ...(overrides.collider || {}),
    },
    placement: {
      footprintRadius: 1.5,
      defaultMinSpacing: 6.0,
      allowOnRoad: false,
      allowNearWater: false,
      showOnMinimap: false,
      minimapColor: meta.badgeColor,
      ...(overrides.placement || {}),
    },
    behaviorConfig: {
      ...meta.defaultBehaviorConfig,
      ...(overrides.behaviorConfig || {}),
    },
    isBuiltin: true,
  };
}

export const DEFAULT_SEED_MAP_ASSETS = [
  makeSeed({
    id: 'builtin_pine_tree',
    slug: 'builtin_pine_tree',
    name: { vi: 'Cây Thông Rừng', en: 'Forest Pine Tree' },
    description: {
      vi: 'Cây thông cao tự nhuộm màu theo biome (tuyết trắng, rừng trúc, rừng xanh).',
      en: 'Tall conifer that automatically tints to match the local biome foliage.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['tree', 'forest', 'foliage'],
    defaultModelPath: '/models/prop_pine_tree.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.85, scaleMax: 1.35, foliageTintable: true },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.62, height: 3.5 },
    placement: { footprintRadius: 1.85, defaultMinSpacing: 6.5 },
  }),
  makeSeed({
    id: 'builtin_oak_tree',
    slug: 'builtin_oak_tree',
    name: { vi: 'Cây Sồi Cổ Thụ', en: 'Ancient Oak Tree' },
    description: {
      vi: 'Cây tán rộng nhuộm màu lá theo mùa (hoa anh đào, lá thu, xanh ngọc).',
      en: 'Broad-canopy tree adapting to Cherry Grove, Autumn Wood, and Greenwood.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['tree', 'forest', 'foliage'],
    defaultModelPath: '/models/prop_oak_tree.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.9, scaleMax: 1.35, foliageTintable: true },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.78, height: 3.6 },
    placement: { footprintRadius: 2.35, defaultMinSpacing: 8.5 },
  }),
  makeSeed({
    id: 'builtin_rock',
    slug: 'builtin_rock',
    name: { vi: 'Tảng Đá Môi Trường', en: 'Wilderness Boulder' },
    description: {
      vi: 'Đá tảng che chắn đạn và tạo địa hình chiến thuật tự nhiên.',
      en: 'Natural stone boulder providing cover and terrain silhouette.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['rock', 'stone', 'cover'],
    defaultModelPath: '/models/prop_rock.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.8, scaleMax: 1.45, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_SPHERE', radius: 1.15, height: 1.8 },
    placement: { footprintRadius: 1.6, defaultMinSpacing: 6.0 },
  }),
  makeSeed({
    id: 'builtin_mushroom_cluster',
    slug: 'builtin_mushroom_cluster',
    name: { vi: 'Cụm Nấm Phát Sáng', en: 'Glowing Mushroom Cluster' },
    description: {
      vi: 'Cụm nấm rừng trang trí, không chặn đường đi.',
      en: 'Decorative luminescent mushroom cluster.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['mushroom', 'hollow', 'foliage'],
    defaultModelPath: '/models/prop_mushroom_cluster.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.8, scaleMax: 1.4, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'NONE', radius: 0.6, height: 1.0 },
    placement: { footprintRadius: 1.1, defaultMinSpacing: 5.5 },
  }),
  makeSeed({
    id: 'builtin_flower_bush',
    slug: 'builtin_flower_bush',
    name: { vi: 'Bụi Hoa Rừng', en: 'Wildflower Bush' },
    description: {
      vi: 'Bụi hoa nhỏ điểm xuyết cho đồng cỏ và ven đường.',
      en: 'Small decorative flower bush for meadows and paths.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['flower', 'meadow', 'foliage'],
    defaultModelPath: '/models/prop_flower_bush.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.85, scaleMax: 1.35, foliageTintable: true },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'NONE', radius: 0.5, height: 0.8 },
    placement: { footprintRadius: 0.9, defaultMinSpacing: 4.5 },
  }),
  makeSeed({
    id: 'builtin_ruin_arch',
    slug: 'builtin_ruin_arch',
    name: { vi: 'Cổng Tàn Tích Cổ', en: 'Ancient Ruin Arch' },
    description: {
      vi: 'Di tích đá lớn mang dấu ấn Biên Niên Sử Tàn Quang.',
      en: 'Monumental stone archway from the shattered age of Lumina.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['ruin', 'landmark', 'stone'],
    defaultModelPath: '/models/prop_ruin_arch.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.95, scaleMax: 1.15, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_BOX', radius: 1.6, height: 3.4, halfWidth: 1.8, halfDepth: 0.8 },
    placement: { footprintRadius: 3.4, defaultMinSpacing: 22.0 },
  }),
  makeSeed({
    id: 'builtin_stealth_bush',
    slug: 'builtin_stealth_bush',
    name: { vi: 'Bụi Rậm Ẩn Thân', en: 'Stealth Cover Bush' },
    description: {
      vi: 'Bước vào bụi rậm để ẩn thân khỏi quái và phục kích kẻ địch.',
      en: 'Step inside to become stealthed from mobs and ambush rivals.',
    },
    behaviorType: 'STEALTH_HIDE',
    tags: ['stealth', 'bush', 'tactical'],
    defaultModelPath: '/models/stealth_bush.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.85, scaleMax: 1.45, foliageTintable: true },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SENSOR_TRIGGER', radius: 1.85, height: 1.5 },
    placement: { footprintRadius: 1.9, defaultMinSpacing: 6.5 },
    behaviorConfig: { triggerRadius: 1.85, revealDistance: 2.6 },
  }),
  makeSeed({
    id: 'builtin_mud_puddle',
    slug: 'builtin_mud_puddle',
    name: { vi: 'Vũng Bùn Tự Nhiên', en: 'Natural Mud Puddle' },
    description: {
      vi: 'Vũng bùn lầy làm chậm tốc độ di chuyển còn 55% khi đi qua.',
      en: 'Sticky mire slowing movement speed to 55% while wading through.',
    },
    behaviorType: 'SLOW_ZONE',
    tags: ['mud', 'slow', 'swamp'],
    defaultModelPath: '/models/mud_puddle.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.7, scaleMax: 1.65, foliageTintable: false, castShadow: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SENSOR_TRIGGER', radius: 1.35, height: 0.3 },
    placement: { footprintRadius: 1.8, defaultMinSpacing: 9.0 },
    behaviorConfig: { triggerRadius: 1.35, slowMultiplier: 0.55, dotDamagePerSec: 0 },
  }),
  makeSeed({
    id: 'builtin_forge_altar',
    slug: 'builtin_forge_altar',
    name: { vi: 'Bàn Rèn Cổ (Mua Bán / Cường Hóa)', en: 'Ancient Forge Altar' },
    description: {
      vi: 'Nhấn [E] để mở Bàn Rèn mua vật phẩm và cường hóa trang bị.',
      en: 'Press [E] to open the Forge for item crafting and upgrades.',
    },
    behaviorType: 'SHOP_FORGE',
    tags: ['shop', 'forge', 'station'],
    defaultModelPath: '/models/forge_altar.glb',
    transform: { defaultScale: 1.0, scaleMin: 1.0, scaleMax: 1.0, randomRotationY: false },
    animation: { mode: 'GLB_CLIP_LOOP' },
    collider: { type: 'SOLID_BOX', radius: 1.2, height: 1.6, halfWidth: 1.2, halfDepth: 0.9 },
    placement: {
      footprintRadius: 2.2,
      defaultMinSpacing: 28.0,
      showOnMinimap: true,
      minimapColor: '#f59e0b',
    },
    behaviorConfig: {
      interactRadius: 3.2,
      promptLabel: { vi: 'Mở Bàn Rèn Cổ', en: 'Open Forge Altar' },
      playerEffect: { preset: 'SHIELD_BLESS', color: '#f59e0b', durationSec: 1.2, intensity: 0.95, bodyAnim: 'NONE' },
      assetVfx: { preset: 'GOLDEN_SPARKLE', color: '#f59e0b', intensity: 1.0, speed: 0.9, radius: 1.45 },
    },
  }),
  makeSeed({
    id: 'builtin_wind_shrine',
    slug: 'builtin_wind_shrine',
    name: { vi: 'Đền Gió Tăng Tốc', en: 'Wind Boost Shrine' },
    description: {
      vi: 'Chạm vào Đền Gió để nhận buff tăng tốc độ chạy trong 6 giây.',
      en: 'Touch the Wind Shrine for a 6-second movement speed burst.',
    },
    behaviorType: 'SPEED_BOOST',
    tags: ['shrine', 'speed', 'buff'],
    defaultModelPath: '/models/wind_shrine.glb',
    transform: { defaultScale: 1.0, scaleMin: 1.0, scaleMax: 1.0, randomRotationY: false },
    animation: { mode: 'POOLED_TRIGGER' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.85, height: 2.2 },
    placement: {
      footprintRadius: 1.8,
      defaultMinSpacing: 24.0,
      showOnMinimap: true,
      minimapColor: '#06b6d4',
    },
    behaviorConfig: { triggerRadius: 2.6, boostMultiplier: 1.45, boostDurationSec: 6, cooldownSec: 18 },
  }),
  makeSeed({
    id: 'builtin_healing_shrine',
    slug: 'builtin_healing_shrine',
    name: { vi: 'Đền Ánh Sáng Hồi Phục', en: 'Spirit Healing Shrine' },
    description: {
      vi: 'Tự động hồi 8 HP mỗi giây cho người chơi đứng gần.',
      en: 'Automatically restores 8 HP/sec to nearby players.',
    },
    behaviorType: 'HEAL_REST',
    tags: ['heal', 'shrine', 'rest'],
    defaultModelPath: '/models/prop_shrine.glb',
    transform: { defaultScale: 0.7, scaleMin: 0.7, scaleMax: 0.7, randomRotationY: false },
    animation: { mode: 'GLB_CLIP_LOOP' },
    collider: { type: 'SOLID_CYLINDER', radius: 1.0, height: 2.6 },
    placement: {
      footprintRadius: 2.2,
      defaultMinSpacing: 32.0,
      showOnMinimap: true,
      minimapColor: '#34d399',
    },
    behaviorConfig: {
      triggerRadius: 3.6,
      healPerSec: 8,
      lightColor: '#34d399',
      lightIntensity: 1.9,
      playerEffect: { preset: 'HEAL_AURA', color: '#34d399', durationSec: 1.4, intensity: 1.05, bodyAnim: 'CHEER_LIFT' },
      assetVfx: { preset: 'HEAL_MOTES', color: '#34d399', intensity: 1.15, speed: 1.0, radius: 1.6 },
    },
  }),
  makeSeed({
    id: 'builtin_torch_beacon',
    slug: 'builtin_torch_beacon',
    name: { vi: 'Cột Đuốc Dẫn Đường', en: 'Wayfarer Torch Beacon' },
    description: {
      vi: 'Tỏa ánh sáng ấm áp vào ban đêm giúp định hướng dọc tuyến đường.',
      en: 'Casts warm light at night to guide wayfarers along trails.',
    },
    behaviorType: 'LIGHT_BEACON',
    tags: ['light', 'torch', 'beacon'],
    defaultModelPath: '/models/torch.glb',
    transform: { defaultScale: 1.6, scaleMin: 1.4, scaleMax: 1.8, offsetY: 0.4, randomRotationY: false },
    animation: { mode: 'GLB_CLIP_LOOP' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.35, height: 2.0 },
    placement: { footprintRadius: 0.9, defaultMinSpacing: 12.0, showOnMinimap: false, minimapColor: '#fde047' },
    behaviorConfig: {
      lightColor: '#ffaa44',
      lightIntensity: 2.6,
      lightDistance: 14,
      assetVfx: { preset: 'FIRE_EMBERS', color: '#ffaa44', intensity: 1.05, speed: 1.1, radius: 0.75 },
    },
  }),
  // 20 Stylized Biome-Themed Map Assets (2 signature assets per biome across 10 regions)
  makeSeed({
    id: 'builtin_camp_tent',
    slug: 'builtin_camp_tent',
    name: { vi: 'Lều Trại Lữ Khách', en: 'Traveler Camp Tent' },
    description: {
      vi: 'Trại nghỉ có lửa trại ấm áp giúp hồi máu khi đứng gần (chủ đề Rừng Xanh).',
      en: 'Warm traveler tent with campfire that gently heals nearby players (The Greenwood).',
    },
    behaviorType: 'HEAL_REST',
    tags: ['greenwood', 'camp', 'heal', 'landmark'],
    defaultModelPath: '/models/prop_camp_tent.glb',
    transform: { defaultScale: 1.05, scaleMin: 0.95, scaleMax: 1.15, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_BOX', radius: 1.5, height: 2.0, halfWidth: 1.4, halfDepth: 1.4 },
    placement: { footprintRadius: 2.8, defaultMinSpacing: 26.0, showOnMinimap: true, minimapColor: '#10b981' },
    behaviorConfig: {
      triggerRadius: 3.4,
      healPerSec: 8,
      playerEffect: { preset: 'HEAL_AURA', color: '#34d399', durationSec: 1.4, intensity: 0.95, bodyAnim: 'NONE' },
      assetVfx: { preset: 'FIRE_EMBERS', color: '#ff9e44', intensity: 0.9, speed: 0.9, radius: 1.2 },
    },
  }),
  makeSeed({
    id: 'builtin_wooden_signpost',
    slug: 'builtin_wooden_signpost',
    name: { vi: 'Biển Chỉ Đường Gỗ', en: 'Crossroads Wooden Signpost' },
    description: {
      vi: 'Cột chỉ đường gỗ đặt ven đường mòn và ngã ba Rừng Xanh.',
      en: 'Weathered wooden trail signpost for crossroads and clearings.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['greenwood', 'road', 'sign'],
    defaultModelPath: '/models/prop_wooden_signpost.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.9, scaleMax: 1.15, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.3, height: 2.2 },
    placement: { footprintRadius: 0.9, defaultMinSpacing: 18.0, allowOnRoad: false },
  }),
  makeSeed({
    id: 'builtin_snow_pine',
    slug: 'builtin_snow_pine',
    name: { vi: 'Cây Thông Phủ Tuyết', en: 'Snow-Laden Alpine Pine' },
    description: {
      vi: 'Cây thông tán tuyết trắng đặc trưng của Đồi Tuyết Rơi.',
      en: 'Snow-capped conifer native to Snowfell Hills.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['snow', 'tree', 'pine'],
    defaultModelPath: '/models/prop_snow_pine.glb',
    transform: { defaultScale: 1.15, scaleMin: 0.9, scaleMax: 1.5, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.65, height: 4.5 },
    placement: { footprintRadius: 2.0, defaultMinSpacing: 7.0 },
  }),
  makeSeed({
    id: 'builtin_ice_crystal',
    slug: 'builtin_ice_crystal',
    name: { vi: 'Cụm Tinh Thể Băng', en: 'Glowing Frost Crystal' },
    description: {
      vi: 'Tinh thể băng phát sáng xanh lam soi đường qua bão tuyết.',
      en: 'Radiant frost crystal cluster illuminating snowy peaks at night.',
    },
    behaviorType: 'LIGHT_BEACON',
    tags: ['snow', 'ice', 'crystal', 'light'],
    defaultModelPath: '/models/prop_ice_crystal.glb',
    transform: { defaultScale: 1.1, scaleMin: 0.85, scaleMax: 1.45, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.85, height: 2.2 },
    placement: { footprintRadius: 1.7, defaultMinSpacing: 14.0 },
    behaviorConfig: {
      lightColor: '#7dd3fc',
      lightIntensity: 2.2,
      lightDistance: 13,
      assetVfx: { preset: 'ARCANE_ORBS', color: '#38bdf8', intensity: 0.9, speed: 0.8, radius: 1.1 },
    },
  }),
  makeSeed({
    id: 'builtin_sakura_tree',
    slug: 'builtin_sakura_tree',
    name: { vi: 'Cây Anh Đào Nở Rộ', en: 'Blooming Sakura Tree' },
    description: {
      vi: 'Cây anh đào tán hồng rực rỡ đặc trưng của Rừng Anh Đào.',
      en: 'Pink-canopy cherry blossom tree signature to Cherry Grove.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['cherry', 'sakura', 'tree'],
    defaultModelPath: '/models/prop_sakura_tree.glb',
    transform: { defaultScale: 1.15, scaleMin: 0.9, scaleMax: 1.45, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.72, height: 3.8 },
    placement: { footprintRadius: 2.3, defaultMinSpacing: 8.5 },
  }),
  makeSeed({
    id: 'builtin_stone_lantern',
    slug: 'builtin_stone_lantern',
    name: { vi: 'Đèn Đá Đền Cổ', en: 'Mossy Stone Lantern' },
    description: {
      vi: 'Đèn đá cổ phủ rêu tỏa ánh sáng vàng ấm áp trong Rừng Anh Đào.',
      en: 'Ancient mossy stone lantern casting warm golden glow.',
    },
    behaviorType: 'LIGHT_BEACON',
    tags: ['cherry', 'lantern', 'light', 'shrine'],
    defaultModelPath: '/models/prop_stone_lantern.glb',
    transform: { defaultScale: 1.0, scaleMin: 0.9, scaleMax: 1.15, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.5, height: 2.3 },
    placement: { footprintRadius: 1.3, defaultMinSpacing: 15.0 },
    behaviorConfig: {
      lightColor: '#fbbf24',
      lightIntensity: 2.4,
      lightDistance: 14,
      assetVfx: { preset: 'GOLDEN_SPARKLE', color: '#fde68a', intensity: 0.85, speed: 0.75, radius: 0.9 },
    },
  }),
  makeSeed({
    id: 'builtin_giant_glowshroom',
    slug: 'builtin_giant_glowshroom',
    name: { vi: 'Nấm Khổng Lồ Phát Sáng', en: 'Giant Twilight Glowshroom' },
    description: {
      vi: 'Cây nấm khổng lồ phát quang tím xanh đặc trưng của Thung Lũng Nấm.',
      en: 'Towering luminescent mushroom lighting up Mushroom Hollow.',
    },
    behaviorType: 'LIGHT_BEACON',
    tags: ['mushroom', 'hollow', 'light', 'tree'],
    defaultModelPath: '/models/prop_giant_glowshroom.glb',
    transform: { defaultScale: 1.15, scaleMin: 0.85, scaleMax: 1.5, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.6, height: 3.5 },
    placement: { footprintRadius: 2.1, defaultMinSpacing: 9.0 },
    behaviorConfig: {
      lightColor: '#a78bfa',
      lightIntensity: 2.2,
      lightDistance: 14,
      assetVfx: { preset: 'TOXIC_SPORES', color: '#a855f7', intensity: 0.9, speed: 0.65, radius: 1.5 },
    },
  }),
  makeSeed({
    id: 'builtin_spore_pod',
    slug: 'builtin_spore_pod',
    name: { vi: 'Nang Bào Tử Nẩy', en: 'Springy Spore Pod' },
    description: {
      vi: 'Nang nấm đàn hồi giúp bật nhảy vọt qua địa hình hiểm trở trong Thung Lũng Nấm.',
      en: 'Elastic fungal pod that launches players forward across Mushroom Hollow.',
    },
    behaviorType: 'BOUNCE_PAD',
    tags: ['mushroom', 'bounce', 'interactive'],
    defaultModelPath: '/models/prop_spore_pod.glb',
    transform: { defaultScale: 1.05, scaleMin: 0.9, scaleMax: 1.25, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SENSOR_TRIGGER', radius: 1.15, height: 1.1 },
    placement: { footprintRadius: 1.6, defaultMinSpacing: 16.0 },
    behaviorConfig: {
      triggerRadius: 1.25,
      launchSpeed: 13.5,
      cooldownSec: 4,
      playerEffect: { preset: 'BOUNCE_LAUNCH', color: '#a3e635', durationSec: 1.0, intensity: 1.1, bodyAnim: 'LEAP' },
      assetVfx: { preset: 'TOXIC_SPORES', color: '#a3e635', intensity: 0.95, speed: 0.9, radius: 1.0 },
    },
  }),
  makeSeed({
    id: 'builtin_maple_tree',
    slug: 'builtin_maple_tree',
    name: { vi: 'Cây Phong Lá Đỏ', en: 'Crimson Maple Tree' },
    description: {
      vi: 'Cây phong lá đỏ cam rực rỡ đặc trưng của Rừng Lá Đỏ.',
      en: 'Vibrant crimson and amber maple tree of Autumn Wood.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['autumn', 'maple', 'tree'],
    defaultModelPath: '/models/prop_maple_tree.glb',
    transform: { defaultScale: 1.15, scaleMin: 0.9, scaleMax: 1.45, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.72, height: 3.8 },
    placement: { footprintRadius: 2.3, defaultMinSpacing: 8.5 },
  }),
  makeSeed({
    id: 'builtin_fallen_log',
    slug: 'builtin_fallen_log',
    name: { vi: 'Thân Cây Đổ Phủ Rêu', en: 'Mossy Fallen Log' },
    description: {
      vi: 'Thân cây đổ lớn phủ rêu và nấm rừng, làm vật cản chiến thuật che đạn.',
      en: 'Moss-draped fallen timber providing low tactical cover.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['autumn', 'log', 'cover'],
    defaultModelPath: '/models/prop_fallen_log.glb',
    transform: { defaultScale: 1.05, scaleMin: 0.85, scaleMax: 1.35, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_BOX', radius: 1.3, height: 0.95, halfWidth: 1.7, halfDepth: 0.55 },
    placement: { footprintRadius: 2.0, defaultMinSpacing: 12.0 },
  }),
  makeSeed({
    id: 'builtin_bamboo_cluster',
    slug: 'builtin_bamboo_cluster',
    name: { vi: 'Khóm Trúc Xanh', en: 'Jade Bamboo Cluster' },
    description: {
      vi: 'Khóm trúc cao vút đung đưa trong gió đặc trưng của Rừng Trúc Tĩnh Lặng.',
      en: 'Tall swaying jade bamboo stalks iconic to Bamboo Hush.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['bamboo', 'tree', 'foliage'],
    defaultModelPath: '/models/prop_bamboo_cluster.glb',
    transform: { defaultScale: 1.1, scaleMin: 0.85, scaleMax: 1.45, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.65, height: 5.0 },
    placement: { footprintRadius: 1.65, defaultMinSpacing: 6.0 },
  }),
  makeSeed({
    id: 'builtin_bamboo_shrine',
    slug: 'builtin_bamboo_shrine',
    name: { vi: 'Miếu Trúc Thanh Tịnh', en: 'Tranquil Bamboo Shrine' },
    description: {
      vi: 'Miếu trúc tỏa luồng gió xanh giúp tăng tốc độ chạy cho lữ khách.',
      en: 'Serene bamboo pavilion granting a refreshing movement speed boost.',
    },
    behaviorType: 'SPEED_BOOST',
    tags: ['bamboo', 'shrine', 'speed', 'landmark'],
    defaultModelPath: '/models/prop_bamboo_shrine.glb',
    transform: { defaultScale: 1.05, scaleMin: 0.95, scaleMax: 1.15, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_CYLINDER', radius: 1.1, height: 2.8 },
    placement: { footprintRadius: 2.4, defaultMinSpacing: 28.0, showOnMinimap: true, minimapColor: '#14b8a6' },
    behaviorConfig: {
      triggerRadius: 2.8,
      boostMultiplier: 1.4,
      boostDurationSec: 6,
      cooldownSec: 16,
      playerEffect: { preset: 'SPEED_SURGE', color: '#2dd4bf', durationSec: 6.0, intensity: 1.05, bodyAnim: 'NONE' },
      assetVfx: { preset: 'WIND_SWIRL', color: '#2dd4bf', intensity: 1.0, speed: 1.2, radius: 1.4 },
    },
  }),
  makeSeed({
    id: 'builtin_cypress_tree',
    slug: 'builtin_cypress_tree',
    name: { vi: 'Cây Bách Đầm Lầy', en: 'Gnarled Swamp Cypress' },
    description: {
      vi: 'Cây bách cổ thụ rễ bạnh và rêu rủ đặc trưng của Đầm Lầy Sương Mù.',
      en: 'Buttressed cypress draped in hanging moss native to Misty Fen.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['fen', 'swamp', 'tree'],
    defaultModelPath: '/models/prop_cypress_tree.glb',
    transform: { defaultScale: 1.15, scaleMin: 0.9, scaleMax: 1.45, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.8, height: 3.8 },
    placement: { footprintRadius: 2.2, defaultMinSpacing: 8.5, allowNearWater: true },
  }),
  makeSeed({
    id: 'builtin_swamp_reed',
    slug: 'builtin_swamp_reed',
    name: { vi: 'Bụi Lau Sậy Đầm Lầy', en: 'Marsh Reeds & Cattails' },
    description: {
      vi: 'Bụi lau sậy cao giúp ẩn thân khỏi quái vật trong Đầm Lầy Sương Mù.',
      en: 'Tall marsh reeds offering stealth concealment across Misty Fen.',
    },
    behaviorType: 'STEALTH_HIDE',
    tags: ['fen', 'stealth', 'reed'],
    defaultModelPath: '/models/prop_swamp_reed.glb',
    transform: { defaultScale: 1.05, scaleMin: 0.85, scaleMax: 1.35, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SENSOR_TRIGGER', radius: 1.75, height: 1.9 },
    placement: { footprintRadius: 1.8, defaultMinSpacing: 6.5, allowNearWater: true },
    behaviorConfig: { triggerRadius: 1.8, revealDistance: 2.6 },
  }),
  makeSeed({
    id: 'builtin_desert_cactus',
    slug: 'builtin_desert_cactus',
    name: { vi: 'Xương Rồng Sa Mạc', en: 'Saguaro Desert Cactus' },
    description: {
      vi: 'Cây xương rồng cao nở hoa vàng đặc trưng của Đồi Cát Đỏ.',
      en: 'Tall blooming desert cactus native to Red Dunes.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['desert', 'cactus', 'dunes'],
    defaultModelPath: '/models/prop_desert_cactus.glb',
    transform: { defaultScale: 1.05, scaleMin: 0.8, scaleMax: 1.4, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.5, height: 3.1 },
    placement: { footprintRadius: 1.35, defaultMinSpacing: 7.5 },
  }),
  makeSeed({
    id: 'builtin_sandstone_arch',
    slug: 'builtin_sandstone_arch',
    name: { vi: 'Vòm Đá Sa Thạch', en: 'Crimson Sandstone Arch' },
    description: {
      vi: 'Vòm đá sa thạch đỏ tự nhiên tạo điểm nhấn hùng vĩ giữa Đồi Cát Đỏ.',
      en: 'Wind-carved red sandstone arch landmark for Red Dunes.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['desert', 'arch', 'landmark', 'rock'],
    defaultModelPath: '/models/prop_sandstone_arch.glb',
    transform: { defaultScale: 1.15, scaleMin: 0.95, scaleMax: 1.35, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_BOX', radius: 1.8, height: 3.6, halfWidth: 2.3, halfDepth: 0.95 },
    placement: { footprintRadius: 3.6, defaultMinSpacing: 24.0 },
  }),
  makeSeed({
    id: 'builtin_sunflower_patch',
    slug: 'builtin_sunflower_patch',
    name: { vi: 'Khóm Hoa Hướng Dương', en: 'Golden Sunflower Patch' },
    description: {
      vi: 'Khóm hoa hướng dương vàng rực rỡ đung đưa trong nắng Đồng Hoa.',
      en: 'Bright sunlit sunflower cluster blooming across Flower Meadow.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['meadow', 'flower', 'sunflower'],
    defaultModelPath: '/models/prop_sunflower_patch.glb',
    transform: { defaultScale: 1.05, scaleMin: 0.85, scaleMax: 1.35, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'NONE', radius: 0.6, height: 1.4 },
    placement: { footprintRadius: 1.1, defaultMinSpacing: 5.5 },
  }),
  makeSeed({
    id: 'builtin_meadow_windmill',
    slug: 'builtin_meadow_windmill',
    name: { vi: 'Cối Xay Gió Đồng Cỏ', en: 'Meadow Wooden Windmill' },
    description: {
      vi: 'Cối xay gió đồng cỏ tạo luồng gió mát giúp tăng tốc chạy khi lại gần.',
      en: 'Charming wooden windmill landmark granting a brisk breeze speed boost.',
    },
    behaviorType: 'SPEED_BOOST',
    tags: ['meadow', 'windmill', 'landmark', 'speed'],
    defaultModelPath: '/models/prop_meadow_windmill.glb',
    transform: { defaultScale: 1.1, scaleMin: 0.95, scaleMax: 1.2, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_CYLINDER', radius: 1.35, height: 4.5 },
    placement: { footprintRadius: 3.0, defaultMinSpacing: 32.0, showOnMinimap: true, minimapColor: '#eab308' },
    behaviorConfig: {
      triggerRadius: 3.2,
      boostMultiplier: 1.35,
      boostDurationSec: 6,
      cooldownSec: 16,
      playerEffect: { preset: 'SPEED_SURGE', color: '#facc15', durationSec: 6.0, intensity: 1.0, bodyAnim: 'NONE' },
      assetVfx: { preset: 'WIND_SWIRL', color: '#fde047', intensity: 0.9, speed: 1.1, radius: 1.6 },
    },
  }),
  makeSeed({
    id: 'builtin_palm_tree',
    slug: 'builtin_palm_tree',
    name: { vi: 'Cây Dừa Bờ Biển', en: 'Coastal Palm Tree' },
    description: {
      vi: 'Cây dừa thân cong đặc trưng của Bờ Biển Yên Bình.',
      en: 'Curved tropical palm tree lining The Quiet Shore.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['shore', 'beach', 'palm', 'tree'],
    defaultModelPath: '/models/prop_palm_tree.glb',
    transform: { defaultScale: 1.15, scaleMin: 0.9, scaleMax: 1.45, foliageTintable: false },
    animation: { mode: 'SHADER_SWAY' },
    collider: { type: 'SOLID_CYLINDER', radius: 0.55, height: 4.0 },
    placement: { footprintRadius: 2.0, defaultMinSpacing: 8.5, allowNearWater: true },
  }),
  makeSeed({
    id: 'builtin_driftwood_boat',
    slug: 'builtin_driftwood_boat',
    name: { vi: 'Thuyền Gỗ Cổ Mắc Cạn', en: 'Weathered Driftwood Boat' },
    description: {
      vi: 'Chiếc thuyền gỗ cũ nằm trên bãi cát vàng tạo điểm nhấn cảnh quan và vật chắn.',
      en: 'Weathered wooden rowboat resting along golden coastal sands.',
    },
    behaviorType: 'DECORATIVE_SOLID',
    tags: ['shore', 'beach', 'boat', 'landmark'],
    defaultModelPath: '/models/prop_driftwood_boat.glb',
    transform: { defaultScale: 1.1, scaleMin: 0.95, scaleMax: 1.25, foliageTintable: false },
    animation: { mode: 'NONE' },
    collider: { type: 'SOLID_BOX', radius: 1.4, height: 0.85, halfWidth: 0.85, halfDepth: 1.75 },
    placement: { footprintRadius: 2.5, defaultMinSpacing: 22.0, allowNearWater: true },
  }),
];

function clampNum(v, fallback, min, max, decimals = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(min, Math.min(max, n));
  const p = Math.pow(10, decimals);
  return Math.round(clamped * p) / p;
}

function sanitizeHex(raw, fallback) {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return fallback;
}

export function sanitizeMapAssetInput(raw, existing = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawSlug = String(src.slug || src.id || existing?.slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);

  const id =
    existing?.id ||
    (rawSlug && rawSlug.length >= 2 ? rawSlug : `asset_${Date.now().toString(36)}`);
  const slug = rawSlug && rawSlug.length >= 2 ? rawSlug : id;

  const behaviorType = ASSET_BEHAVIOR_LIST.includes(src.behaviorType)
    ? src.behaviorType
    : existing?.behaviorType || 'DECORATIVE_SOLID';
  const meta = ASSET_BEHAVIOR_META[behaviorType];

  const name = sanitizeLocalizedText(
    src.name,
    existing?.name?.vi || 'Asset Mới',
    existing?.name?.en || 'New Asset'
  );
  const description = sanitizeLocalizedText(
    src.description,
    existing?.description?.vi || meta.shortDesc.vi,
    existing?.description?.en || meta.shortDesc.en
  );
  const lore = sanitizeLocalizedText(src.lore, existing?.lore?.vi || '', existing?.lore?.en || '');

  const tags = Array.isArray(src.tags)
    ? src.tags
        .filter((t) => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().toLowerCase().slice(0, 24))
        .slice(0, 12)
    : existing?.tags || [];

  const defaultModelPath =
    typeof src.defaultModelPath === 'string' && src.defaultModelPath.startsWith('/models/')
      ? src.defaultModelPath.trim().slice(0, 160)
      : existing?.defaultModelPath || '/models/prop_rock.glb';

  const blobSha256 =
    typeof src.blobSha256 === 'string' && /^[a-f0-9]{64}$/.test(src.blobSha256.trim())
      ? src.blobSha256.trim()
      : src.blobSha256 === null
        ? null
        : existing?.blobSha256 || null;

  const tr = src.transform && typeof src.transform === 'object' ? src.transform : existing?.transform || {};
  const scaleMin = clampNum(tr.scaleMin, 0.85, 0.1, 8.0, 2);
  const scaleMax = clampNum(tr.scaleMax, Math.max(scaleMin, 1.25), scaleMin, 8.0, 2);
  const transform = {
    defaultScale: clampNum(tr.defaultScale, 1.0, 0.05, 10.0, 2),
    scaleMin,
    scaleMax,
    offsetY: clampNum(tr.offsetY, 0, -5, 10, 2),
    rotationYDeg: clampNum(tr.rotationYDeg, 0, -180, 180, 1),
    randomRotationY: tr.randomRotationY !== false,
    foliageTintable: Boolean(tr.foliageTintable),
    castShadow: tr.castShadow !== false,
    receiveShadow: tr.receiveShadow !== false,
  };

  const an = src.animation && typeof src.animation === 'object' ? src.animation : existing?.animation || {};
  const animation = {
    mode: ANIMATION_MODES.includes(an.mode) ? an.mode : meta.recommendedAnimationMode,
    idleClip: typeof an.idleClip === 'string' ? an.idleClip.trim().slice(0, 80) : '',
    triggerClip: typeof an.triggerClip === 'string' ? an.triggerClip.trim().slice(0, 80) : '',
    interactClip: typeof an.interactClip === 'string' ? an.interactClip.trim().slice(0, 80) : '',
    animSpeed: clampNum(an.animSpeed, 1.0, 0.1, 4.0, 2),
    loopIdle: an.loopIdle !== false,
  };

  const co = src.collider && typeof src.collider === 'object' ? src.collider : existing?.collider || {};
  const collider = {
    type: COLLIDER_TYPES.includes(co.type) ? co.type : meta.recommendedCollider,
    radius: clampNum(co.radius, 0.9, 0.15, 12.0, 2),
    height: clampNum(co.height, 2.2, 0.2, 20.0, 2),
    halfWidth: clampNum(co.halfWidth, 1.0, 0.2, 12.0, 2),
    halfDepth: clampNum(co.halfDepth, 1.0, 0.2, 12.0, 2),
  };

  const pl = src.placement && typeof src.placement === 'object' ? src.placement : existing?.placement || {};
  const placement = {
    footprintRadius: clampNum(pl.footprintRadius, 1.5, 0.3, 15.0, 2),
    defaultMinSpacing: clampNum(pl.defaultMinSpacing, 6.0, 0.5, 120.0, 1),
    allowOnRoad: Boolean(pl.allowOnRoad),
    allowNearWater: Boolean(pl.allowNearWater),
    showOnMinimap: Boolean(pl.showOnMinimap),
    minimapColor: sanitizeHex(pl.minimapColor, meta.badgeColor),
  };

  const rawBc =
    src.behaviorConfig && typeof src.behaviorConfig === 'object'
      ? src.behaviorConfig
      : existing?.behaviorConfig || {};
  const bcDef = meta.defaultBehaviorConfig || {};
  const behaviorConfig = { ...bcDef };

  if ('triggerRadius' in bcDef || 'triggerRadius' in rawBc) {
    behaviorConfig.triggerRadius = clampNum(rawBc.triggerRadius, bcDef.triggerRadius ?? 2.0, 0.5, 15.0, 2);
  }
  if ('interactRadius' in bcDef || 'interactRadius' in rawBc) {
    behaviorConfig.interactRadius = clampNum(rawBc.interactRadius, bcDef.interactRadius ?? 3.0, 1.0, 12.0, 2);
  }
  if ('revealDistance' in bcDef || 'revealDistance' in rawBc) {
    behaviorConfig.revealDistance = clampNum(rawBc.revealDistance, bcDef.revealDistance ?? 2.6, 0.8, 12.0, 2);
  }
  if ('slowMultiplier' in bcDef || 'slowMultiplier' in rawBc) {
    behaviorConfig.slowMultiplier = clampNum(rawBc.slowMultiplier, bcDef.slowMultiplier ?? 0.55, 0.15, 0.95, 2);
  }
  if ('dotDamagePerSec' in bcDef || 'dotDamagePerSec' in rawBc) {
    behaviorConfig.dotDamagePerSec = clampNum(rawBc.dotDamagePerSec, bcDef.dotDamagePerSec ?? 0, 0, 100, 1);
  }
  if ('boostMultiplier' in bcDef || 'boostMultiplier' in rawBc) {
    behaviorConfig.boostMultiplier = clampNum(rawBc.boostMultiplier, bcDef.boostMultiplier ?? 1.45, 1.05, 2.8, 2);
  }
  if ('boostDurationSec' in bcDef || 'boostDurationSec' in rawBc) {
    behaviorConfig.boostDurationSec = clampNum(rawBc.boostDurationSec, bcDef.boostDurationSec ?? 6, 1, 60, 1);
  }
  if ('cooldownSec' in bcDef || 'cooldownSec' in rawBc) {
    behaviorConfig.cooldownSec = clampNum(rawBc.cooldownSec, bcDef.cooldownSec ?? 15, 0.5, 300, 1);
  }
  if ('healPerSec' in bcDef || 'healPerSec' in rawBc) {
    behaviorConfig.healPerSec = clampNum(rawBc.healPerSec, bcDef.healPerSec ?? 8, 1, 200, 1);
  }
  if ('damagePerTick' in bcDef || 'damagePerTick' in rawBc) {
    behaviorConfig.damagePerTick = clampNum(rawBc.damagePerTick, bcDef.damagePerTick ?? 6, 1, 200, 1);
  }
  if ('tickIntervalSec' in bcDef || 'tickIntervalSec' in rawBc) {
    behaviorConfig.tickIntervalSec = clampNum(rawBc.tickIntervalSec, bcDef.tickIntervalSec ?? 1.0, 0.25, 10, 2);
  }
  if ('impulseForce' in bcDef || 'impulseForce' in rawBc) {
    behaviorConfig.impulseForce = clampNum(rawBc.impulseForce, bcDef.impulseForce ?? 18, 5, 45, 1);
  }
  if ('goldReward' in bcDef || 'goldReward' in rawBc) {
    behaviorConfig.goldReward = Math.round(clampNum(rawBc.goldReward, bcDef.goldReward ?? 25, 0, 5000, 0));
  }
  if ('xpReward' in bcDef || 'xpReward' in rawBc) {
    behaviorConfig.xpReward = Math.round(clampNum(rawBc.xpReward, bcDef.xpReward ?? 15, 0, 5000, 0));
  }
  if ('respawnSec' in bcDef || 'respawnSec' in rawBc) {
    behaviorConfig.respawnSec = clampNum(rawBc.respawnSec, bcDef.respawnSec ?? 45, 3, 600, 0);
  }
  if ('explosionRadius' in bcDef || 'explosionRadius' in rawBc) {
    behaviorConfig.explosionRadius = clampNum(rawBc.explosionRadius, bcDef.explosionRadius ?? 5.5, 1.5, 18, 1);
  }
  if ('explosionDamage' in bcDef || 'explosionDamage' in rawBc) {
    behaviorConfig.explosionDamage = clampNum(rawBc.explosionDamage, bcDef.explosionDamage ?? 35, 1, 500, 0);
  }
  if ('lightColor' in bcDef || 'lightColor' in rawBc) {
    behaviorConfig.lightColor = sanitizeHex(rawBc.lightColor, bcDef.lightColor ?? '#ffaa44');
  }
  if ('lightIntensity' in bcDef || 'lightIntensity' in rawBc) {
    behaviorConfig.lightIntensity = clampNum(rawBc.lightIntensity, bcDef.lightIntensity ?? 2.2, 0.2, 8.0, 2);
  }
  if ('lightDistance' in bcDef || 'lightDistance' in rawBc) {
    behaviorConfig.lightDistance = clampNum(rawBc.lightDistance, bcDef.lightDistance ?? 14, 3, 40, 1);
  }
  if ('promptLabel' in bcDef || 'promptLabel' in rawBc) {
    const defPrompt = bcDef.promptLabel || { vi: 'Tương tác', en: 'Interact' };
    behaviorConfig.promptLabel = sanitizeLocalizedText(rawBc.promptLabel, defPrompt.vi, defPrompt.en);
  }

  // Data-driven Player Interaction Effect (always sanitized, inherits behavior default if absent)
  {
    const defPe = bcDef.playerEffect && typeof bcDef.playerEffect === 'object'
      ? bcDef.playerEffect
      : { preset: 'NONE', color: '#34d399', durationSec: 1.2, intensity: 1.0, bodyAnim: 'NONE' };
    const rawPe = rawBc.playerEffect && typeof rawBc.playerEffect === 'object' ? rawBc.playerEffect : defPe;
    const preset = PLAYER_EFFECT_PRESETS.includes(rawPe.preset) ? rawPe.preset : defPe.preset;
    const presetMeta = PLAYER_EFFECT_PRESET_META[preset] || PLAYER_EFFECT_PRESET_META.NONE;
    behaviorConfig.playerEffect = {
      preset,
      color: sanitizeHex(rawPe.color, defPe.color || presetMeta.defaultColor),
      durationSec: clampNum(rawPe.durationSec, defPe.durationSec ?? 1.2, 0.3, 12.0, 2),
      intensity: clampNum(rawPe.intensity, defPe.intensity ?? 1.0, 0.2, 2.5, 2),
      bodyAnim: PLAYER_EFFECT_BODY_ANIMS.includes(rawPe.bodyAnim) ? rawPe.bodyAnim : (defPe.bodyAnim || 'NONE'),
    };
  }

  // Data-driven Asset Self / Ambient VFX (always sanitized, inherits behavior default if absent)
  {
    const defAv = bcDef.assetVfx && typeof bcDef.assetVfx === 'object'
      ? bcDef.assetVfx
      : { preset: 'NONE', color: '#34d399', intensity: 1.0, speed: 1.0, radius: 1.4 };
    const rawAv = rawBc.assetVfx && typeof rawBc.assetVfx === 'object' ? rawBc.assetVfx : defAv;
    const preset = ASSET_AMBIENT_VFX_PRESETS.includes(rawAv.preset) ? rawAv.preset : defAv.preset;
    const presetMeta = ASSET_AMBIENT_VFX_META[preset] || ASSET_AMBIENT_VFX_META.NONE;
    behaviorConfig.assetVfx = {
      preset,
      color: sanitizeHex(rawAv.color, defAv.color || presetMeta.defaultColor),
      intensity: clampNum(rawAv.intensity, defAv.intensity ?? 1.0, 0.2, 2.5, 2),
      speed: clampNum(rawAv.speed, defAv.speed ?? 1.0, 0.2, 3.0, 2),
      radius: clampNum(rawAv.radius, defAv.radius ?? 1.4, 0.4, 4.5, 2),
    };
  }

  const mm = src.modelMeta && typeof src.modelMeta === 'object' ? src.modelMeta : existing?.modelMeta || {};
  const modelMeta = {
    meshCount: Math.max(0, Math.round(Number(mm.meshCount || 0))),
    triangleCount: Math.max(0, Math.round(Number(mm.triangleCount || 0))),
    nodeNames: Array.isArray(mm.nodeNames) ? mm.nodeNames.slice(0, 64).map(String) : [],
    animations: Array.isArray(mm.animations)
      ? mm.animations.slice(0, 64).map((a) => ({
          name: String(a?.name || '').slice(0, 80),
          durationSec: clampNum(a?.durationSec, 0, 0, 600, 2),
          channelCount: Math.max(0, Math.round(Number(a?.channelCount || 0))),
        }))
      : [],
    sizeBytes: Number.isFinite(Number(mm.sizeBytes)) ? Number(mm.sizeBytes) : undefined,
    filename: typeof mm.filename === 'string' ? mm.filename.slice(0, 120) : undefined,
  };

  return {
    id,
    slug,
    name,
    description,
    lore,
    behaviorType,
    tags,
    defaultModelPath,
    blobSha256,
    modelUrl: blobSha256 ? `/api/blobs/${blobSha256}` : defaultModelPath,
    modelMeta,
    transform,
    animation,
    collider,
    placement,
    behaviorConfig,
    isBuiltin: Boolean(existing?.isBuiltin),
  };
}
