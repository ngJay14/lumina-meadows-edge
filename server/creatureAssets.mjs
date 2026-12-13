/**
 * Built-in Seed Creature (Monster & Boss) Assets & Server-side Sanitizer/Validator.
 * Auto-seeded idempotently into `creature_assets` so Kho Quái & Boss works out of the box
 * and remains 100% backward-compatible with Slime, Wisp, Wolf, and Ancient Forest Guardian.
 */

import {
  ASSET_AMBIENT_VFX_META,
  ASSET_AMBIENT_VFX_PRESETS,
  sanitizeLocalizedText,
} from '../shared/mapAssetTypes.mjs';
import {
  BOSS_SKILL_LIST,
  CREATURE_ARCHETYPES,
  CREATURE_CATEGORIES,
  CREATURE_ELEMENTS,
  CREATURE_HABITATS,
  CREATURE_PROJECTILE_KINDS,
  CREATURE_TIERS,
  FALLBACK_PROCEDURAL_RIGS,
  WEAPON_RARITY_OPTIONS,
} from '../shared/creatureAssetTypes.mjs';
import { sanitizeBossPhases, sanitizeBossSkillSlots } from '../shared/bossSkillTypes.mjs';
import { sanitizeCreatureLootDrops } from '../shared/itemAssetTypes.mjs';
import {
  isEmbeddedSkillId,
  rekeyEmbeddedSkills,
  sanitizeEmbeddedBossSkills,
} from '../shared/bossSkillFromModel.mjs';

function makeSeedCreature(overrides) {
  const isBoss = overrides.category === 'BOSS';
  return {
    id: overrides.id,
    slug: overrides.slug || overrides.id,
    category: isBoss ? 'BOSS' : 'MOB',
    tier: overrides.tier || (isBoss ? 'WORLD_BOSS' : 'NORMAL'),
    archetype: overrides.archetype || (isBoss ? 'BOSS_GUARDIAN' : 'MELEE_SWARM'),
    element: overrides.element || 'NONE',
    name: overrides.name,
    title: overrides.title || { vi: '', en: '' },
    description: overrides.description,
    lore: overrides.lore || { vi: '', en: '' },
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
      scaleMin: isBoss ? 1.0 : 0.9,
      scaleMax: isBoss ? 1.0 : 1.15,
      offsetY: 0,
      rotationYDeg: 0,
      colliderRadius: isBoss ? 2.1 : 0.75,
      colliderHeight: isBoss ? 4.2 : 1.4,
      hpBarHeightOffset: isBoss ? 4.5 : 1.7,
      tintHex: '',
      emissiveHex: '',
      castShadow: true,
      ...(overrides.transform || {}),
    },
    animation: {
      idleClip: '',
      walkClip: '',
      swimClip: '',
      chaseClip: '',
      telegraphClip: '',
      attackClip: '',
      skill1Clip: '',
      skill2Clip: '',
      hurtClip: '',
      deathClip: '',
      enrageClip: '',
      animSpeed: 1.0,
      crossfadeSec: 0.15,
      hitTriggerMs: isBoss ? 500 : 240,
      fallbackProceduralRig: 'AUTO',
      ...(overrides.animation || {}),
    },
    combat: {
      maxHp: isBoss ? 650 : 50,
      attack: isBoss ? 26 : 12,
      defense: isBoss ? 6 : 1,
      moveSpeed: isBoss ? 3.5 : 3.2,
      chaseSpeedMult: 1.15,
      attackRange: isBoss ? 4.2 : 2.2,
      attackCooldownSec: isBoss ? 2.4 : 1.6,
      telegraphSec: isBoss ? 1.1 : 0.5,
      critChance: isBoss ? 0.12 : 0.05,
      critMultiplier: 1.5,
      knockbackResist: isBoss ? 0.95 : 0.1,
      hpRegenPerSec: 0,
      hpPerLevelPct: 14,
      atkPerLevelPct: 8,
      ...(overrides.combat || {}),
    },
    ai: {
      habitat: 'LAND',
      aggroRange: isBoss ? 15.0 : 9.0,
      leashRange: isBoss ? 22.0 : 22.0,
      patrolRadius: isBoss ? 0 : 5.0,
      preferredRange: 0,
      callForHelpRadius: isBoss ? 0 : 6.0,
      fleeHpPct: 0,
      nightAggroMult: 1.2,
      nightStatMult: 1.12,
      ...(overrides.ai || {}),
    },
    skills: {
      projectileKind: 'WISP_BOLT',
      projectileSpeed: 13.0,
      projectileColor: '#38bdf8',
      lungeSpeed: 13.5,
      enabledSkills: isBoss
        ? ['GROUND_SLAM', 'BOULDER_THROW', 'RING_OF_BLIGHT', 'MIRE_SPIT', 'SUMMON']
        : [],
      embeddedSkills: [],
      phase2HpThreshold: isBoss ? 0.5 : 0,
      phase2AtkMult: 1.25,
      phase2SpeedMult: 1.2,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 2,
      defaultArenaRadius: 16,
      ...(overrides.skills || {}),
    },
    rewards: {
      expReward: isBoss ? 450 : 30,
      emberMin: isBoss ? 120 : 6,
      emberMax: isBoss ? 200 : 14,
      potionDropChance: isBoss ? 1.0 : 0.2,
      weaponDropChance: isBoss ? 1.0 : 0.08,
      minWeaponRarity: isBoss ? 'EPIC' : 'COMMON',
      respawnSec: isBoss ? 0 : 22,
      ...(overrides.rewards || {}),
    },
    vfx: {
      ambientVfx: {
        preset: 'NONE',
        color: '#a855f7',
        intensity: 1.0,
        speed: 1.0,
        radius: isBoss ? 2.2 : 1.1,
      },
      hurtFlashColor: '#ffffff',
      telegraphColor: '#ef4444',
      enrageAuraColor: '#dc2626',
      ...(overrides.vfx || {}),
    },
    isBuiltin: true,
  };
}

export const DEFAULT_SEED_CREATURE_ASSETS = [
  makeSeedCreature({
    id: 'builtin_shadow_slime',
    slug: 'builtin_shadow_slime',
    category: 'MOB',
    tier: 'NORMAL',
    archetype: 'MELEE_SWARM',
    element: 'BLIGHT',
    name: { vi: 'Slime Bóng Đêm', en: 'Shadow Slime' },
    description: {
      vi: 'Quái cận chiến di chuyển bằng cách bật nhảy, thích hợp rải thành đàn ở vùng khởi đầu.',
      en: 'Bouncing melee swarmer ideal for early-region packs.',
    },
    lore: {
      vi: 'Tụ hình từ giọt sương Tàn Độc lắng đọng dưới tán rừng ẩm ướt.',
      en: 'Coalesced from lingering Blight dew beneath damp forest canopies.',
    },
    tags: ['slime', 'melee', 'starter', 'blight'],
    defaultModelPath: '/models/enemy_slime.glb',
    transform: {
      defaultScale: 1.0,
      scaleMin: 0.88,
      scaleMax: 1.18,
      colliderRadius: 0.62,
      colliderHeight: 1.0,
      hpBarHeightOffset: 1.45,
    },
    animation: { fallbackProceduralRig: 'SLIME', hitTriggerMs: 220 },
    combat: {
      maxHp: 45,
      attack: 10,
      defense: 0,
      moveSpeed: 2.8,
      chaseSpeedMult: 1.12,
      attackRange: 2.2,
      attackCooldownSec: 1.5,
      telegraphSec: 0.45,
      knockbackResist: 0.0,
    },
    ai: {
      aggroRange: 8.5,
      leashRange: 20,
      patrolRadius: 4.5,
      callForHelpRadius: 5.5,
    },
    rewards: {
      expReward: 25,
      emberMin: 5,
      emberMax: 11,
      potionDropChance: 0.18,
      weaponDropChance: 0.06,
      minWeaponRarity: 'COMMON',
      respawnSec: 20,
      lootDrops: [
        { itemId: 'mana_stone_fragment', dropChance: 1.0, minQty: 1, maxQty: 2 },
        { itemId: 'mana_stone_moss', dropChance: 0.35, minQty: 1, maxQty: 1 },
        { itemId: 'item_health_potion', dropChance: 0.18, minQty: 1, maxQty: 1 },
        { itemId: 'item_stamina_tonic', dropChance: 0.16, minQty: 1, maxQty: 1 },
      ],
    },
  }),
  makeSeedCreature({
    id: 'builtin_stone_wisp',
    slug: 'builtin_stone_wisp',
    category: 'MOB',
    tier: 'NORMAL',
    archetype: 'RANGED_CASTER',
    element: 'ARCANE',
    name: { vi: 'Ma Trơi Đá Cổ', en: 'Stone Wisp' },
    description: {
      vi: 'Tinh linh đá bay lơ lửng, giữ khoảng cách và bắn tia năng lượng tầm xa.',
      en: 'Floating stone spirit that kites players and fires arcane bolts from afar.',
    },
    lore: {
      vi: 'Mảnh vỡ lõi đá cổ thức tỉnh nhờ tàn dư năng lượng Quang Thạch.',
      en: 'Ancient rune-stone shards animated by residual Lumina resonance.',
    },
    tags: ['wisp', 'ranged', 'arcane', 'floating'],
    defaultModelPath: '/models/enemy_wisp.glb',
    transform: {
      defaultScale: 1.0,
      scaleMin: 0.92,
      scaleMax: 1.12,
      offsetY: 0,
      colliderRadius: 0.68,
      colliderHeight: 1.8,
      hpBarHeightOffset: 2.25,
    },
    animation: { fallbackProceduralRig: 'WISP', hitTriggerMs: 320 },
    combat: {
      maxHp: 60,
      attack: 14,
      defense: 2,
      moveSpeed: 3.2,
      chaseSpeedMult: 1.08,
      attackRange: 9.0,
      attackCooldownSec: 2.1,
      telegraphSec: 0.6,
      knockbackResist: 0.15,
    },
    ai: {
      aggroRange: 11.5,
      leashRange: 24,
      patrolRadius: 5.5,
      preferredRange: 6.5,
      callForHelpRadius: 7.0,
    },
    skills: {
      projectileKind: 'WISP_BOLT',
      projectileSpeed: 13.5,
      projectileColor: '#38bdf8',
    },
    rewards: {
      expReward: 40,
      emberMin: 10,
      emberMax: 18,
      potionDropChance: 0.22,
      weaponDropChance: 0.09,
      minWeaponRarity: 'COMMON',
      respawnSec: 24,
      lootDrops: [
        { itemId: 'mana_stone_forest', dropChance: 1.0, minQty: 1, maxQty: 2 },
        { itemId: 'mana_stone_dew', dropChance: 0.4, minQty: 1, maxQty: 2 },
        { itemId: 'item_whetstone', dropChance: 0.15, minQty: 1, maxQty: 1 },
        { itemId: 'item_stamina_tonic', dropChance: 0.18, minQty: 1, maxQty: 1 },
      ],
    },
    vfx: {
      ambientVfx: {
        preset: 'ARCANE_ORBS',
        color: '#38bdf8',
        intensity: 0.85,
        speed: 1.1,
        radius: 1.0,
      },
      hurtFlashColor: '#ffffff',
      telegraphColor: '#38bdf8',
      enrageAuraColor: '#a855f7',
    },
  }),
  makeSeedCreature({
    id: 'builtin_blight_wolf',
    slug: 'builtin_blight_wolf',
    category: 'MOB',
    tier: 'NORMAL',
    archetype: 'ASSASSIN_LUNGER',
    element: 'BLIGHT',
    name: { vi: 'Sói Tàn Độc', en: 'Blight Wolf' },
    description: {
      vi: 'Thú săn mồi tốc độ cao, thu mình cảnh báo rồi lao vồ thẳng và biết gọi bầy.',
      en: 'High-speed predator that crouches to telegraph a lunge and calls packmates.',
    },
    lore: {
      vi: 'Bầy sói rừng bị tha hóa bởi sương mù Tàn Độc, trở nên hung hãn gấp bội về đêm.',
      en: 'Forest wolves corrupted by Blight mist, growing far fiercer under moonlight.',
    },
    tags: ['wolf', 'assassin', 'fast', 'pack'],
    defaultModelPath: '/models/enemy_wolf.glb',
    transform: {
      defaultScale: 1.0,
      scaleMin: 0.92,
      scaleMax: 1.18,
      colliderRadius: 0.82,
      colliderHeight: 1.35,
      hpBarHeightOffset: 1.8,
    },
    animation: { fallbackProceduralRig: 'WOLF', hitTriggerMs: 200 },
    combat: {
      maxHp: 85,
      attack: 18,
      defense: 3,
      moveSpeed: 5.2,
      chaseSpeedMult: 1.22,
      attackRange: 4.0,
      attackCooldownSec: 1.65,
      telegraphSec: 0.55,
      critChance: 0.1,
      critMultiplier: 1.6,
      knockbackResist: 0.25,
    },
    ai: {
      aggroRange: 10.0,
      leashRange: 26,
      patrolRadius: 6.5,
      callForHelpRadius: 10.0,
      nightAggroMult: 1.35,
      nightStatMult: 1.2,
    },
    skills: {
      lungeSpeed: 14.5,
    },
    rewards: {
      expReward: 60,
      emberMin: 15,
      emberMax: 28,
      potionDropChance: 0.25,
      weaponDropChance: 0.12,
      minWeaponRarity: 'RARE',
      respawnSec: 28,
      lootDrops: [
        { itemId: 'mana_stone_ember', dropChance: 0.85, minQty: 1, maxQty: 2 },
        { itemId: 'mana_stone_amber', dropChance: 0.55, minQty: 1, maxQty: 2 },
        { itemId: 'item_stamina_elixir', dropChance: 0.18, minQty: 1, maxQty: 1 },
        { itemId: 'item_whetstone', dropChance: 0.2, minQty: 1, maxQty: 1 },
      ],
    },
  }),
  makeSeedCreature({
    id: 'builtin_forest_guardian',
    slug: 'builtin_forest_guardian',
    category: 'BOSS',
    tier: 'WORLD_BOSS',
    archetype: 'BOSS_GUARDIAN',
    element: 'NATURE',
    name: { vi: 'Cổ Thụ Vương Hộ Vệ', en: 'Ancient Forest Guardian' },
    title: { vi: 'Kẻ Canh Giữ Đền Thần', en: 'Warden of the Spirit Shrine' },
    description: {
      vi: 'Boss đấu trường 2 giai đoạn với 5 kỹ năng: Đập Đất, Ném Đá, Vòng Blight, Phun Bùn và Triệu Hồi.',
      en: 'Two-phase arena sovereign wielding Ground Slam, Boulder Throw, Ring of Blight, Mire Spit, and Summon.',
    },
    lore: {
      vi: 'Hộ vệ cổ xưa kết tinh từ thân cây thần ngàn năm, chỉ thức tỉnh khi có lữ khách đặt chân vào Đấu Trường.',
      en: 'An ancient arboreal colossus awakened only when trespassers step inside its sacred sanctum.',
    },
    tags: ['boss', 'guardian', 'forest', 'arena'],
    defaultModelPath: '/models/boss_guardian.glb',
    transform: {
      defaultScale: 1.0,
      scaleMin: 1.0,
      scaleMax: 1.0,
      colliderRadius: 2.1,
      colliderHeight: 4.4,
      hpBarHeightOffset: 4.6,
    },
    animation: { fallbackProceduralRig: 'BOSS', hitTriggerMs: 520, crossfadeSec: 0.2 },
    combat: {
      maxHp: 650,
      attack: 26,
      defense: 6,
      moveSpeed: 3.6,
      chaseSpeedMult: 1.15,
      attackRange: 4.4,
      attackCooldownSec: 2.3,
      telegraphSec: 1.15,
      critChance: 0.12,
      critMultiplier: 1.65,
      knockbackResist: 0.95,
      hpRegenPerSec: 0,
      hpPerLevelPct: 16,
      atkPerLevelPct: 9,
    },
    ai: {
      aggroRange: 16.0,
      leashRange: 22.0,
      patrolRadius: 0,
      callForHelpRadius: 0,
      nightAggroMult: 1.1,
      nightStatMult: 1.1,
    },
    skills: {
      projectileKind: 'BOULDER',
      projectileSpeed: 15.0,
      projectileColor: '#a855f7',
      enabledSkills: ['GROUND_SLAM', 'BOULDER_THROW', 'RING_OF_BLIGHT', 'MIRE_SPIT', 'SUMMON'],
      phase2HpThreshold: 0.5,
      phase2AtkMult: 1.28,
      phase2SpeedMult: 1.22,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 3,
      defaultArenaRadius: 16,
    },
    rewards: {
      expReward: 450,
      emberMin: 140,
      emberMax: 240,
      potionDropChance: 1.0,
      weaponDropChance: 1.0,
      minWeaponRarity: 'EPIC',
      respawnSec: 0,
      lootDrops: [
        { itemId: 'mana_stone_ancient', dropChance: 1.0, minQty: 2, maxQty: 4 },
        { itemId: 'mana_stone_bloodmoon', dropChance: 0.6, minQty: 1, maxQty: 2 },
        { itemId: 'item_repair_dust', dropChance: 1.0, minQty: 1, maxQty: 2 },
        { itemId: 'item_stamina_elixir', dropChance: 0.8, minQty: 1, maxQty: 2 },
      ],
    },
    vfx: {
      ambientVfx: {
        preset: 'TOXIC_SPORES',
        color: '#a855f7',
        intensity: 1.1,
        speed: 0.9,
        radius: 2.4,
      },
      hurtFlashColor: '#ffffff',
      telegraphColor: '#ef4444',
      enrageAuraColor: '#dc2626',
    },
  }),
  makeSeedCreature({
    id: 'builtin_river_serpent',
    slug: 'builtin_river_serpent',
    category: 'MOB',
    tier: 'NORMAL',
    archetype: 'ASSASSIN_LUNGER',
    element: 'FROST',
    name: { vi: 'Hải Xà Sông Sâu', en: 'Deep-River Serpent' },
    title: { vi: 'Thợ Săn Dòng Chảy', en: 'Current Stalker' },
    description: {
      vi: 'Rắn nước vây phát sáng ẩn mình dưới sông sâu và hồ băng, có thể lao lên cắn người chơi đang đi qua cầu.',
      en: 'Bioluminescent water serpent prowling deep rivers and lakes; strikes players crossing bridges from below.',
    },
    lore: {
      vi: 'Sinh trưởng dọc các mạch nước ngầm hấp thụ tinh thể băng tuyết, Hải Xà thường phục kích gần các cây cầu gỗ cổ.',
      en: 'Born along glacial river currents, Deep-River Serpents ambush travelers crossing timber bridges.',
    },
    tags: ['water', 'aquatic', 'serpent', 'bridge_ambush'],
    defaultModelPath: '/models/enemy_river_serpent.glb',
    transform: {
      defaultScale: 1.05,
      scaleMin: 0.9,
      scaleMax: 1.2,
      offsetY: 0,
      colliderRadius: 0.85,
      colliderHeight: 1.15,
      hpBarHeightOffset: 1.65,
    },
    animation: {
      idleClip: 'idle',
      walkClip: 'swim',
      swimClip: 'swim',
      chaseClip: 'swim',
      attackClip: 'attack',
      deathClip: 'death',
      animSpeed: 1.1,
      crossfadeSec: 0.14,
      hitTriggerMs: 240,
      fallbackProceduralRig: 'AUTO',
    },
    combat: {
      maxHp: 78,
      attack: 16,
      defense: 2,
      moveSpeed: 4.5,
      chaseSpeedMult: 1.28,
      attackRange: 3.1,
      attackCooldownSec: 1.5,
      telegraphSec: 0.45,
      critChance: 0.1,
      knockbackResist: 0.2,
    },
    ai: {
      habitat: 'WATER',
      aggroRange: 11.5,
      leashRange: 26.0,
      patrolRadius: 6.5,
      callForHelpRadius: 7.0,
    },
    skills: {
      lungeSpeed: 14.5,
    },
    rewards: {
      expReward: 48,
      emberMin: 0,
      emberMax: 0,
      potionDropChance: 0.18,
      weaponDropChance: 0.12,
      minWeaponRarity: 'COMMON',
      respawnSec: 26,
      lootDrops: [
        { itemId: 'mana_stone_forest', dropChance: 0.9, minQty: 1, maxQty: 2 },
        { itemId: 'item_health_potion', dropChance: 0.18, minQty: 1, maxQty: 1 },
      ],
    },
    vfx: {
      ambientVfx: {
        preset: 'FROST_MIST',
        color: '#38bdf8',
        intensity: 0.85,
        speed: 1.1,
        radius: 1.1,
      },
      hurtFlashColor: '#ffffff',
      telegraphColor: '#38bdf8',
      enrageAuraColor: '#0284c7',
    },
  }),
  makeSeedCreature({
    id: 'builtin_tide_jelly',
    slug: 'builtin_tide_jelly',
    category: 'MOB',
    tier: 'NORMAL',
    archetype: 'RANGED_CASTER',
    element: 'ARCANE',
    name: { vi: 'Sứa Ma Thạch', en: 'Arcane Tide Jelly' },
    title: { vi: 'Đèn Lồng Vực Nước', en: 'Lantern of the Shallows' },
    description: {
      vi: 'Sứa phát sáng trôi nổi trên sông hồ, bắn tia năng lượng bí thuật lên bờ và lên cầu.',
      en: 'Luminous jellyfish drifting in rivers and lakes, firing arcane water bolts at targets on banks and bridges.',
    },
    lore: {
      vi: 'Những khối ma thạch chìm đáy hồ lâu năm hòa vào sinh vật phù du tạo nên loài Sứa Ma Thạch rực sáng trong đêm.',
      en: 'Sunken mana crystals fused with lake polyps, giving rise to glowing Tide Jellies that illuminate dark waters.',
    },
    tags: ['water', 'aquatic', 'jelly', 'ranged'],
    defaultModelPath: '/models/enemy_tide_jelly.glb',
    transform: {
      defaultScale: 1.0,
      scaleMin: 0.88,
      scaleMax: 1.18,
      offsetY: 0.05,
      colliderRadius: 0.78,
      colliderHeight: 1.4,
      hpBarHeightOffset: 2.1,
    },
    animation: {
      idleClip: 'idle',
      walkClip: 'swim',
      swimClip: 'swim',
      chaseClip: 'swim',
      attackClip: 'attack',
      deathClip: 'death',
      animSpeed: 1.0,
      crossfadeSec: 0.18,
      hitTriggerMs: 280,
      fallbackProceduralRig: 'WISP',
    },
    combat: {
      maxHp: 64,
      attack: 15,
      defense: 2,
      moveSpeed: 3.1,
      chaseSpeedMult: 1.12,
      attackRange: 10.5,
      attackCooldownSec: 1.9,
      telegraphSec: 0.55,
      critChance: 0.08,
      knockbackResist: 0.15,
    },
    ai: {
      habitat: 'WATER',
      aggroRange: 12.5,
      leashRange: 25.0,
      patrolRadius: 5.5,
      preferredRange: 6.5,
      callForHelpRadius: 6.0,
    },
    skills: {
      projectileKind: 'WISP_BOLT',
      projectileSpeed: 13.0,
      projectileColor: '#38bdf8',
    },
    rewards: {
      expReward: 44,
      emberMin: 0,
      emberMax: 0,
      potionDropChance: 0.2,
      weaponDropChance: 0.1,
      minWeaponRarity: 'COMMON',
      respawnSec: 25,
      lootDrops: [
        { itemId: 'mana_stone_forest', dropChance: 0.92, minQty: 1, maxQty: 2 },
        { itemId: 'mana_stone_fragment', dropChance: 0.45, minQty: 1, maxQty: 2 },
      ],
    },
    vfx: {
      ambientVfx: {
        preset: 'ARCANE_ORBS',
        color: '#a855f7',
        intensity: 0.9,
        speed: 1.0,
        radius: 1.1,
      },
      hurtFlashColor: '#ffffff',
      telegraphColor: '#c084fc',
      enrageAuraColor: '#9333ea',
    },
  }),
  makeSeedCreature({
    id: 'builtin_mire_croc',
    slug: 'builtin_mire_croc',
    category: 'MOB',
    tier: 'ELITE',
    archetype: 'MELEE_BRUISER',
    element: 'NATURE',
    name: { vi: 'Cá Sấu Đầm Lầy', en: 'Mire Snapper' },
    title: { vi: 'Kẻ Thống Trị Bờ Sông', en: 'Riverbank Juggernaut' },
    description: {
      vi: 'Quái vật lưỡng cư giáp rêu dày, đi bộ 4 chân trên cạn và khép chân uốn đuôi bơi cực nhanh khi xuống nước.',
      en: 'Armored mossy amphibious brute that stalks riverbanks on four legs and switches to a streamlined tail-swim in water.',
    },
    lore: {
      vi: 'Lớp vảy cổ phủ rêu xanh giúp Cá Sấu Đầm Lầy ngụy trang hoàn hảo giữa bờ bùn và lòng sông sâu.',
      en: 'Moss-crusted osteoderms let Mire Snappers vanish seamlessly between muddy banks and deep riverbeds.',
    },
    tags: ['amphibious', 'croc', 'bruiser', 'swamp'],
    defaultModelPath: '/models/enemy_mire_croc.glb',
    transform: {
      defaultScale: 1.1,
      scaleMin: 0.95,
      scaleMax: 1.25,
      offsetY: 0,
      colliderRadius: 0.98,
      colliderHeight: 1.25,
      hpBarHeightOffset: 1.75,
    },
    animation: {
      idleClip: 'idle',
      walkClip: 'walk',
      swimClip: 'swim',
      chaseClip: 'walk',
      attackClip: 'attack',
      deathClip: 'death',
      animSpeed: 1.05,
      crossfadeSec: 0.16,
      hitTriggerMs: 260,
      fallbackProceduralRig: 'AUTO',
    },
    combat: {
      maxHp: 115,
      attack: 20,
      defense: 5,
      moveSpeed: 3.6,
      chaseSpeedMult: 1.22,
      attackRange: 2.6,
      attackCooldownSec: 1.7,
      telegraphSec: 0.5,
      critChance: 0.08,
      knockbackResist: 0.55,
    },
    ai: {
      habitat: 'AMPHIBIOUS',
      aggroRange: 10.5,
      leashRange: 26.0,
      patrolRadius: 6.0,
      callForHelpRadius: 6.0,
    },
    rewards: {
      expReward: 68,
      emberMin: 0,
      emberMax: 0,
      potionDropChance: 0.25,
      weaponDropChance: 0.18,
      minWeaponRarity: 'RARE',
      respawnSec: 30,
      lootDrops: [
        { itemId: 'mana_stone_ember', dropChance: 0.9, minQty: 1, maxQty: 2 },
        { itemId: 'item_health_potion', dropChance: 0.25, minQty: 1, maxQty: 1 },
      ],
    },
    vfx: {
      ambientVfx: {
        preset: 'TOXIC_SPORES',
        color: '#22c55e',
        intensity: 0.65,
        speed: 0.9,
        radius: 1.15,
      },
      hurtFlashColor: '#ffffff',
      telegraphColor: '#ef4444',
      enrageAuraColor: '#16a34a',
    },
  }),
];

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

function sanitizeHexOptional(raw) {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return '';
}

function sanitizeHexRequired(raw, fallback) {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return fallback;
}

function sanitizeClipName(raw) {
  return typeof raw === 'string' ? raw.trim().slice(0, 80) : '';
}

export function sanitizeCreatureAssetInput(raw, existing = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawSlug = String(src.slug || src.id || existing?.slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);

  const id =
    existing?.id ||
    (rawSlug && rawSlug.length >= 2 ? rawSlug : `creature_${Date.now().toString(36)}`);
  const slug = rawSlug && rawSlug.length >= 2 ? rawSlug : id;

  const category = CREATURE_CATEGORIES.includes(src.category)
    ? src.category
    : existing?.category || 'MOB';
  const isBoss = category === 'BOSS';

  const tier = CREATURE_TIERS.includes(src.tier)
    ? src.tier
    : existing?.tier || (isBoss ? 'WORLD_BOSS' : 'NORMAL');

  const archetype = CREATURE_ARCHETYPES.includes(src.archetype)
    ? src.archetype
    : existing?.archetype || (isBoss ? 'BOSS_GUARDIAN' : 'MELEE_SWARM');

  const element = CREATURE_ELEMENTS.includes(src.element)
    ? src.element
    : existing?.element || 'NONE';

  const name = sanitizeLocalizedText(
    src.name,
    existing?.name?.vi || (isBoss ? 'Boss Mới' : 'Quái Mới'),
    existing?.name?.en || (isBoss ? 'New Boss' : 'New Monster')
  );
  const title = {
    vi: typeof src.title?.vi === 'string' ? src.title.vi.trim().slice(0, 80) : existing?.title?.vi || '',
    en: typeof src.title?.en === 'string' ? src.title.en.trim().slice(0, 80) : existing?.title?.en || '',
  };
  const description = sanitizeLocalizedText(
    src.description,
    existing?.description?.vi || '',
    existing?.description?.en || ''
  );
  const lore = {
    vi: typeof src.lore?.vi === 'string' ? src.lore.vi.trim().slice(0, 300) : existing?.lore?.vi || '',
    en: typeof src.lore?.en === 'string' ? src.lore.en.trim().slice(0, 300) : existing?.lore?.en || '',
  };

  const tags = Array.isArray(src.tags)
    ? src.tags
        .map((t) => String(t).trim().toLowerCase().slice(0, 24))
        .filter(Boolean)
        .slice(0, 12)
    : existing?.tags || [];

  const defaultModelPath =
    typeof src.defaultModelPath === 'string' && src.defaultModelPath.startsWith('/models/')
      ? src.defaultModelPath.slice(0, 120)
      : existing?.defaultModelPath || (isBoss ? '/models/boss_guardian.glb' : '/models/enemy_slime.glb');

  const blobSha256 =
    src.blobSha256 === null
      ? null
      : typeof src.blobSha256 === 'string' && /^[a-f0-9]{64}$/i.test(src.blobSha256.trim())
        ? src.blobSha256.trim().toLowerCase()
        : existing?.blobSha256 ?? null;

  const mm = src.modelMeta && typeof src.modelMeta === 'object' ? src.modelMeta : existing?.modelMeta || {};
  const modelMeta = {
    meshCount: clampInt(mm.meshCount, 0, 0, 5000),
    triangleCount: clampInt(mm.triangleCount, 0, 0, 5000000),
    nodeNames: Array.isArray(mm.nodeNames) ? mm.nodeNames.map((n) => String(n).slice(0, 64)).slice(0, 60) : [],
    animations: Array.isArray(mm.animations)
      ? mm.animations
          .filter((a) => a && typeof a === 'object' && typeof a.name === 'string')
          .slice(0, 48)
          .map((a) => ({
            name: String(a.name).slice(0, 80),
            durationSec: clampNum(a.durationSec, 0, 0, 120, 2),
          }))
      : [],
  };

  const tr = src.transform && typeof src.transform === 'object' ? src.transform : {};
  const exTr = existing?.transform || {};
  const scaleMin = clampNum(tr.scaleMin, exTr.scaleMin ?? (isBoss ? 1.0 : 0.9), 0.2, 5.0, 2);
  const scaleMax = clampNum(tr.scaleMax, exTr.scaleMax ?? Math.max(scaleMin, isBoss ? 1.0 : 1.15), scaleMin, 5.0, 2);
  const transform = {
    defaultScale: clampNum(tr.defaultScale, exTr.defaultScale ?? 1.0, 0.2, 6.0, 2),
    scaleMin,
    scaleMax,
    offsetY: clampNum(tr.offsetY, exTr.offsetY ?? 0, -3.0, 5.0, 2),
    rotationYDeg: clampNum(tr.rotationYDeg, exTr.rotationYDeg ?? 0, -180, 180, 1),
    colliderRadius: clampNum(tr.colliderRadius, exTr.colliderRadius ?? (isBoss ? 2.1 : 0.75), 0.2, 8.0, 2),
    colliderHeight: clampNum(tr.colliderHeight, exTr.colliderHeight ?? (isBoss ? 4.2 : 1.4), 0.3, 14.0, 2),
    hpBarHeightOffset: clampNum(tr.hpBarHeightOffset, exTr.hpBarHeightOffset ?? (isBoss ? 4.5 : 1.7), 0.4, 14.0, 2),
    tintHex: tr.tintHex !== undefined ? sanitizeHexOptional(tr.tintHex) : sanitizeHexOptional(exTr.tintHex),
    emissiveHex: tr.emissiveHex !== undefined ? sanitizeHexOptional(tr.emissiveHex) : sanitizeHexOptional(exTr.emissiveHex),
    castShadow: tr.castShadow !== undefined ? Boolean(tr.castShadow) : exTr.castShadow !== false,
  };

  const an = src.animation && typeof src.animation === 'object' ? src.animation : {};
  const exAn = existing?.animation || {};
  const animation = {
    idleClip: an.idleClip !== undefined ? sanitizeClipName(an.idleClip) : sanitizeClipName(exAn.idleClip),
    walkClip: an.walkClip !== undefined ? sanitizeClipName(an.walkClip) : sanitizeClipName(exAn.walkClip),
    swimClip: an.swimClip !== undefined ? sanitizeClipName(an.swimClip) : sanitizeClipName(exAn.swimClip),
    chaseClip: an.chaseClip !== undefined ? sanitizeClipName(an.chaseClip) : sanitizeClipName(exAn.chaseClip),
    telegraphClip: an.telegraphClip !== undefined ? sanitizeClipName(an.telegraphClip) : sanitizeClipName(exAn.telegraphClip),
    attackClip: an.attackClip !== undefined ? sanitizeClipName(an.attackClip) : sanitizeClipName(exAn.attackClip),
    skill1Clip: an.skill1Clip !== undefined ? sanitizeClipName(an.skill1Clip) : sanitizeClipName(exAn.skill1Clip),
    skill2Clip: an.skill2Clip !== undefined ? sanitizeClipName(an.skill2Clip) : sanitizeClipName(exAn.skill2Clip),
    hurtClip: an.hurtClip !== undefined ? sanitizeClipName(an.hurtClip) : sanitizeClipName(exAn.hurtClip),
    deathClip: an.deathClip !== undefined ? sanitizeClipName(an.deathClip) : sanitizeClipName(exAn.deathClip),
    enrageClip: an.enrageClip !== undefined ? sanitizeClipName(an.enrageClip) : sanitizeClipName(exAn.enrageClip),
    animSpeed: clampNum(an.animSpeed, exAn.animSpeed ?? 1.0, 0.25, 3.0, 2),
    crossfadeSec: clampNum(an.crossfadeSec, exAn.crossfadeSec ?? 0.15, 0.05, 0.6, 2),
    hitTriggerMs: clampInt(an.hitTriggerMs, exAn.hitTriggerMs ?? (isBoss ? 500 : 240), 50, 2500),
    fallbackProceduralRig: FALLBACK_PROCEDURAL_RIGS.includes(an.fallbackProceduralRig)
      ? an.fallbackProceduralRig
      : exAn.fallbackProceduralRig || 'AUTO',
  };

  const cb = src.combat && typeof src.combat === 'object' ? src.combat : {};
  const exCb = existing?.combat || {};
  const combat = {
    maxHp: clampInt(cb.maxHp, exCb.maxHp ?? (isBoss ? 650 : 50), 5, 200000),
    attack: clampInt(cb.attack, exCb.attack ?? (isBoss ? 26 : 12), 1, 5000),
    defense: clampInt(cb.defense, exCb.defense ?? (isBoss ? 6 : 1), 0, 500),
    moveSpeed: clampNum(cb.moveSpeed, exCb.moveSpeed ?? (isBoss ? 3.5 : 3.2), 0.5, 16.0, 2),
    chaseSpeedMult: clampNum(cb.chaseSpeedMult, exCb.chaseSpeedMult ?? 1.15, 0.5, 2.5, 2),
    attackRange: clampNum(cb.attackRange, exCb.attackRange ?? (isBoss ? 4.2 : 2.2), 1.0, 28.0, 2),
    attackCooldownSec: clampNum(cb.attackCooldownSec, exCb.attackCooldownSec ?? (isBoss ? 2.3 : 1.6), 0.3, 12.0, 2),
    telegraphSec: clampNum(cb.telegraphSec, exCb.telegraphSec ?? (isBoss ? 1.1 : 0.5), 0.1, 4.0, 2),
    critChance: clampNum(cb.critChance, exCb.critChance ?? (isBoss ? 0.12 : 0.05), 0, 0.85, 2),
    critMultiplier: clampNum(cb.critMultiplier, exCb.critMultiplier ?? 1.5, 1.1, 3.5, 2),
    knockbackResist: clampNum(cb.knockbackResist, exCb.knockbackResist ?? (isBoss ? 0.95 : 0.1), 0, 1.0, 2),
    hpRegenPerSec: clampNum(cb.hpRegenPerSec, exCb.hpRegenPerSec ?? 0, 0, 200, 1),
    hpPerLevelPct: clampNum(cb.hpPerLevelPct, exCb.hpPerLevelPct ?? 14, 0, 100, 1),
    atkPerLevelPct: clampNum(cb.atkPerLevelPct, exCb.atkPerLevelPct ?? 8, 0, 100, 1),
  };

  const aiSrc = src.ai && typeof src.ai === 'object' ? src.ai : {};
  const exAi = existing?.ai || {};
  const ai = {
    habitat: CREATURE_HABITATS.includes(aiSrc.habitat)
      ? aiSrc.habitat
      : CREATURE_HABITATS.includes(exAi.habitat)
        ? exAi.habitat
        : 'LAND',
    aggroRange: clampNum(aiSrc.aggroRange, exAi.aggroRange ?? (isBoss ? 15.0 : 9.0), 2.0, 40.0, 1),
    leashRange: clampNum(aiSrc.leashRange, exAi.leashRange ?? 22.0, 6.0, 80.0, 1),
    patrolRadius: clampNum(aiSrc.patrolRadius, exAi.patrolRadius ?? (isBoss ? 0 : 5.0), 0, 30.0, 1),
    preferredRange: clampNum(aiSrc.preferredRange, exAi.preferredRange ?? 0, 0, 20.0, 1),
    callForHelpRadius: clampNum(aiSrc.callForHelpRadius, exAi.callForHelpRadius ?? (isBoss ? 0 : 6.0), 0, 28.0, 1),
    fleeHpPct: clampNum(aiSrc.fleeHpPct, exAi.fleeHpPct ?? 0, 0, 0.6, 2),
    nightAggroMult: clampNum(aiSrc.nightAggroMult, exAi.nightAggroMult ?? 1.2, 0.5, 2.5, 2),
    nightStatMult: clampNum(aiSrc.nightStatMult, exAi.nightStatMult ?? 1.12, 0.5, 2.5, 2),
  };

  const sk = src.skills && typeof src.skills === 'object' ? src.skills : {};
  const exSk = existing?.skills || {};
  const rawBossSkills = isBoss
    ? Array.isArray(sk.enabledSkills)
      ? sk.enabledSkills
      : exSk.enabledSkills || []
    : [];
  const enabledSkills = isBoss
    ? [...new Set(rawBossSkills.filter((s) => BOSS_SKILL_LIST.includes(s)))]
    : [];
  const resolvedEnabledSkills = !isBoss
    ? []
    : enabledSkills.length === 0
      ? ['GROUND_SLAM', 'BOULDER_THROW']
      : enabledSkills;
  const phase2HpThreshold = isBoss
    ? clampNum(sk.phase2HpThreshold, exSk.phase2HpThreshold ?? 0.5, 0, 0.9, 2)
    : 0;
  const phase2AtkMult = clampNum(sk.phase2AtkMult, exSk.phase2AtkMult ?? 1.25, 1.0, 3.0, 2);
  const phase2SpeedMult = clampNum(sk.phase2SpeedMult, exSk.phase2SpeedMult ?? 1.2, 1.0, 2.5, 2);
  const rawSlots = Array.isArray(sk.skillSlots) ? sk.skillSlots : exSk.skillSlots;
  const rawPhases = Array.isArray(sk.phases) ? sk.phases : exSk.phases;
  const rawEmbedded = Array.isArray(sk.embeddedSkills) ? sk.embeddedSkills : exSk.embeddedSkills;
  const sanitizedEmbedded = isBoss ? sanitizeEmbeddedBossSkills(rawEmbedded, id) : [];
  const { skills: embeddedSkills, idMap: embeddedIdMap } = isBoss
    ? rekeyEmbeddedSkills(sanitizedEmbedded, id)
    : { skills: [], idMap: {} };
  const validEmbeddedIds = new Set(embeddedSkills.map((s) => s.id));

  const remappedRawSlots = Array.isArray(rawSlots)
    ? rawSlots.map((sl) =>
        sl && typeof sl === 'object' && embeddedIdMap[sl.skillId]
          ? { ...sl, skillId: embeddedIdMap[sl.skillId] }
          : sl
      )
    : rawSlots;
  const cleanedSkillSlots = isBoss
    ? sanitizeBossSkillSlots(remappedRawSlots, resolvedEnabledSkills).filter(
        (sl) => !isEmbeddedSkillId(sl.skillId) || validEmbeddedIds.has(sl.skillId)
      )
    : [];

  const remappedRawPhases = Array.isArray(rawPhases)
    ? rawPhases.map((ph) =>
        ph && typeof ph === 'object' && embeddedIdMap[ph.onEnterSkillId]
          ? { ...ph, onEnterSkillId: embeddedIdMap[ph.onEnterSkillId] }
          : ph
      )
    : rawPhases;
  const cleanedPhases = isBoss
    ? sanitizeBossPhases(remappedRawPhases, phase2HpThreshold, phase2AtkMult, phase2SpeedMult).map((ph) =>
        isEmbeddedSkillId(ph.onEnterSkillId) && !validEmbeddedIds.has(ph.onEnterSkillId)
          ? { ...ph, onEnterSkillId: '' }
          : ph
      )
    : [];

  const skills = {
    projectileKind: CREATURE_PROJECTILE_KINDS.includes(sk.projectileKind)
      ? sk.projectileKind
      : exSk.projectileKind || 'WISP_BOLT',
    projectileSpeed: clampNum(sk.projectileSpeed, exSk.projectileSpeed ?? 13.0, 4.0, 35.0, 1),
    projectileColor: sanitizeHexRequired(sk.projectileColor, exSk.projectileColor || '#38bdf8'),
    lungeSpeed: clampNum(sk.lungeSpeed, exSk.lungeSpeed ?? 13.5, 5.0, 30.0, 1),
    enabledSkills: resolvedEnabledSkills,
    skillSlots: cleanedSkillSlots,
    embeddedSkills,
    phases: cleanedPhases,
    phase2HpThreshold,
    phase2AtkMult,
    phase2SpeedMult,
    summonCreatureId:
      typeof sk.summonCreatureId === 'string' && /^[a-z0-9_-]{2,64}$/.test(sk.summonCreatureId.trim().toLowerCase())
        ? sk.summonCreatureId.trim().toLowerCase()
        : exSk.summonCreatureId || 'builtin_shadow_slime',
    summonCount: clampInt(sk.summonCount, exSk.summonCount ?? 2, 1, 8),
    defaultArenaRadius: clampNum(sk.defaultArenaRadius, exSk.defaultArenaRadius ?? 16, 10, 34, 1),
  };

  const rw = src.rewards && typeof src.rewards === 'object' ? src.rewards : {};
  const exRw = existing?.rewards || {};
  const emberMin = clampInt(rw.emberMin, exRw.emberMin ?? (isBoss ? 120 : 6), 0, 50000);
  const emberMax = clampInt(rw.emberMax, exRw.emberMax ?? Math.max(emberMin, isBoss ? 200 : 14), emberMin, 100000);
  const rewards = {
    expReward: clampInt(rw.expReward, exRw.expReward ?? (isBoss ? 450 : 30), 0, 100000),
    emberMin,
    emberMax,
    potionDropChance: clampNum(rw.potionDropChance, exRw.potionDropChance ?? (isBoss ? 1.0 : 0.2), 0, 1.0, 2),
    weaponDropChance: clampNum(rw.weaponDropChance, exRw.weaponDropChance ?? (isBoss ? 1.0 : 0.08), 0, 1.0, 2),
    minWeaponRarity: WEAPON_RARITY_OPTIONS.includes(rw.minWeaponRarity)
      ? rw.minWeaponRarity
      : exRw.minWeaponRarity || (isBoss ? 'EPIC' : 'COMMON'),
    respawnSec: clampInt(rw.respawnSec, exRw.respawnSec ?? (isBoss ? 0 : 22), 0, 7200),
    lootDrops: Array.isArray(rw.lootDrops)
      ? sanitizeCreatureLootDrops(rw.lootDrops)
      : Array.isArray(exRw.lootDrops)
        ? sanitizeCreatureLootDrops(exRw.lootDrops)
        : [],
  };

  const vf = src.vfx && typeof src.vfx === 'object' ? src.vfx : {};
  const exVf = existing?.vfx || {};
  const rawAmb = vf.ambientVfx && typeof vf.ambientVfx === 'object' ? vf.ambientVfx : exVf.ambientVfx || {};
  const ambPreset = ASSET_AMBIENT_VFX_PRESETS.includes(rawAmb.preset) ? rawAmb.preset : 'NONE';
  const ambMeta = ASSET_AMBIENT_VFX_META[ambPreset] || ASSET_AMBIENT_VFX_META.NONE;
  const vfx = {
    ambientVfx: {
      preset: ambPreset,
      color: sanitizeHexRequired(rawAmb.color, ambMeta.defaultColor),
      intensity: clampNum(rawAmb.intensity, 1.0, 0.2, 2.5, 2),
      speed: clampNum(rawAmb.speed, 1.0, 0.2, 3.0, 2),
      radius: clampNum(rawAmb.radius, isBoss ? 2.2 : 1.1, 0.4, 5.0, 2),
    },
    hurtFlashColor: sanitizeHexRequired(vf.hurtFlashColor, exVf.hurtFlashColor || '#ffffff'),
    telegraphColor: sanitizeHexRequired(vf.telegraphColor, exVf.telegraphColor || '#ef4444'),
    enrageAuraColor: sanitizeHexRequired(vf.enrageAuraColor, exVf.enrageAuraColor || '#dc2626'),
  };

  return {
    id,
    slug,
    category,
    tier,
    archetype,
    element,
    name,
    title,
    description,
    lore,
    tags,
    defaultModelPath,
    blobSha256,
    modelMeta,
    transform,
    animation,
    combat,
    ai,
    skills,
    rewards,
    vfx,
    isBuiltin: Boolean(existing?.isBuiltin),
  };
}
