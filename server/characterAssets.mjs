/**
 * Server-Side Data-Driven Character Roster, Dynamic 4-Skill Kits,
 * Character Skins Wardrobe, and Atomic Shop/Exchange Transactions.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  sanitizeCharacterDefinition,
  sanitizeCharacterGender,
  sanitizeCharacterSkin,
} from '../shared/characterTypes.mjs';
import { inspectGlbBuffer } from './glbInspector.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

function blobUrl(sha) {
  return sha ? `/api/blobs/${sha}` : '';
}

function inspectPublicModelMeta(defaultModelPath) {
  try {
    if (!defaultModelPath || !defaultModelPath.startsWith('/')) return null;
    const full = path.join(PUBLIC_DIR, defaultModelPath.replace(/^\/+/, ''));
    if (!fs.existsSync(full)) return null;
    const buf = fs.readFileSync(full);
    const res = inspectGlbBuffer(buf);
    if (!res.ok) return null;
    return {
      meshCount: res.meta.meshCount,
      triangleCount: res.meta.triangleCount,
      nodeNames: res.meta.nodeNames,
      animations: res.meta.animations,
      detectedDamageZones: res.meta.detectedDamageZones || [],
      detectedSkills: res.meta.detectedCharacterSkills || [],
    };
  } catch {
    return null;
  }
}

export const BUILTIN_CHARACTERS = [
  {
    id: 'char_swordsman',
    slug: 'swordsman',
    archetype: 'SWORDSMAN',
    isEnabled: true,
    sortOrder: 1,
    name: { vi: 'Kiếm Sĩ Rừng', en: 'Forest Warden' },
    title: { vi: 'Người Bảo Hộ Thảo Nguyên', en: 'Meadow Blade Guardian' },
    description: {
      vi: 'Chiến binh cận chiến cân bằng giữa công và thủ, sở hữu các đòn chém diện rộng và chấn động mặt đất mạnh mẽ.',
      en: 'Balanced melee vanguard wielding sweeping blade arcs, whirlwind vortices, and earth-shattering slams.',
    },
    lore: {
      vi: 'Xuất thân từ đoàn kỵ sĩ giữ gìn ranh giới Đồng Cỏ Khởi Nguyên, các Kiếm Sĩ Rừng rèn luyện kiếm pháp hòa hợp cùng Quang Thạch để chặn đứng làn sóng dị biến sau Biến Cố Đêm Tàn Tro.',
      en: 'Sworn protectors of Meadow’s Edge, the Forest Wardens temper Lumina-infused steel to hold back the mutations unleashed by the Ashfall Fracture.',
    },
    defaultSkinId: 'skin_swordsman_default',
    baseStats: {
      maxHp: 115,
      baseAtk: 19,
      baseDef: 7,
      moveSpeed: 7.2,
      critRate: 0.14,
      critMult: 1.55,
      maxStamina: 105,
      staminaRegenPerSec: 22,
      dodgeCost: 24,
      baseInventorySlots: 16,
    },
    skills: [
      {
        slot: 1,
        id: 'csk_swordsman_1',
        slug: 'dash_cleave',
        name: { vi: 'Trảm Lướt', en: 'Dash Cleave' },
        description: {
          vi: 'Lướt nhanh về phía trước và tung nhát chém xuyên phá kẻ địch trên đường đi.',
          en: 'Lunge forward with a heavy blade slash cutting through enemies in a line.',
        },
        clip: 'Skill_1',
        staminaCost: 22,
        cooldownSec: 4.0,
        castTimeSec: 0.65,
        dashDistance: 4.2,
        vfxColorHex: '#38bdf8',
        vfxPreset: 'BLADE_DASH',
        statusEffect: null,
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill1',
            shape: 'BOX',
            width: 2.2,
            length: 4.4,
            radius: 2.2,
            innerRadius: 0,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.9,
            offsetZ: 2.1,
            hitTimeSec: 0.28,
            damageMult: 1.45,
            knockback: 2.6,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
      {
        slot: 2,
        id: 'csk_swordsman_2',
        slug: 'radiant_whirlwind',
        name: { vi: 'Lốc Xoáy Quang Kiếm', en: 'Radiant Whirlwind' },
        description: {
          vi: 'Xoay tròn thanh kiếm 360° tạo cơn lốc ánh sáng chém toàn bộ kẻ địch xung quanh.',
          en: 'Spin 360° with a radiant blade vortex damaging all nearby foes.',
        },
        clip: 'Skill_2',
        staminaCost: 28,
        cooldownSec: 6.0,
        castTimeSec: 0.8,
        dashDistance: 0,
        vfxColorHex: '#f59e0b',
        vfxPreset: 'BLADE_WHIRLWIND',
        statusEffect: null,
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill2',
            shape: 'CIRCLE',
            radius: 3.4,
            innerRadius: 0,
            width: 3.4,
            length: 3.4,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.85,
            offsetZ: 0,
            hitTimeSec: 0.34,
            damageMult: 1.65,
            knockback: 3.2,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
      {
        slot: 3,
        id: 'csk_swordsman_3',
        slug: 'crescent_wave',
        name: { vi: 'Kiếm Khí Xé Gió', en: 'Crescent Wave' },
        description: {
          vi: 'Bổ kiếm từ trên cao phóng ra luồng kiếm khí hình quạt cực mạnh phía trước.',
          en: 'Unleash an overhead crescent slash projecting a wide forward shockwave cone.',
        },
        clip: 'Skill_3',
        staminaCost: 26,
        cooldownSec: 5.5,
        castTimeSec: 0.75,
        dashDistance: 0,
        vfxColorHex: '#fbbf24',
        vfxPreset: 'CRESCENT_WAVE',
        statusEffect: null,
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill3',
            shape: 'CONE',
            radius: 5.2,
            innerRadius: 0,
            angleDeg: 95,
            width: 3.0,
            length: 5.2,
            offsetX: 0,
            offsetY: 0.9,
            offsetZ: 0.4,
            hitTimeSec: 0.36,
            damageMult: 1.75,
            knockback: 3.5,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
      {
        slot: 4,
        id: 'csk_swordsman_4',
        slug: 'aegis_slam',
        name: { vi: 'Thánh Kiếm Giáng Trần', en: 'Aegis Slam' },
        description: {
          vi: 'Nhảy lên giáng kiếm tạo chấn động diện rộng, đồng thời mở Thánh Vực hồi máu & tăng sức mạnh cho bản thân và đồng đội.',
          en: 'Leap and slam your sword for massive AoE damage, leaving a Healing & Buff Sanctuary for you and allies.',
        },
        clip: 'Skill_4',
        staminaCost: 36,
        cooldownSec: 10.0,
        castTimeSec: 0.9,
        dashDistance: 1.5,
        vfxColorHex: '#f97316',
        vfxPreset: 'HOLY_SLAM',
        statusEffect: { type: 'SHIELD_HEAL', healPct: 0.12, speedMult: 1, atkMult: 1, durationSec: 4.0 },
        effects: [
          {
            id: 'eff_swordsman_4_slam',
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 4.3,
            offsetZ: 1.1,
            delaySec: 0.42,
            durationSec: 0,
            damageMult: 2.25,
            knockback: 4.6,
            vfxColorHex: '#f97316',
            vfxStyle: 'SHOCKWAVE',
          },
          {
            id: 'eff_swordsman_4_heal',
            effectType: 'HEAL_ZONE',
            targetTeam: 'ALLY',
            shape: 'CIRCLE',
            radius: 4.6,
            offsetZ: 0.8,
            delaySec: 0.42,
            durationSec: 4.5,
            tickIntervalSec: 0.9,
            healPct: 0.05,
            vfxColorHex: '#22c55e',
            vfxStyle: 'HEAL_SANCTUARY',
          },
          {
            id: 'eff_swordsman_4_buff',
            effectType: 'BUFF_ZONE',
            targetTeam: 'ALLY',
            shape: 'CIRCLE',
            radius: 4.6,
            offsetZ: 0.8,
            delaySec: 0.42,
            durationSec: 4.5,
            tickIntervalSec: 0.9,
            buffStats: ['ATK', 'DAMAGE_REDUCTION'],
            atkMult: 1.2,
            damageReductionPct: 0.2,
            statusDurationSec: 2.0,
            vfxColorHex: '#eab308',
            vfxStyle: 'BUFF_BANNER',
          },
        ],
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill4',
            shape: 'CIRCLE',
            radius: 4.3,
            innerRadius: 0,
            width: 4.3,
            length: 4.3,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.25,
            offsetZ: 1.1,
            hitTimeSec: 0.42,
            damageMult: 2.25,
            knockback: 4.6,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
    ],
    unlockConfig: { mode: 'FREE', currencyId: 'currency_lumina_shard', priceAmount: 0, exchangeCosts: [], exchangeLocations: ['LOCKER'] },
    isBuiltin: true,
  },
  {
    id: 'char_rogue',
    slug: 'rogue',
    archetype: 'ROGUE',
    isEnabled: true,
    sortOrder: 2,
    name: { vi: 'Đạo Chích Bóng Đêm', en: 'Shadow Rogue' },
    title: { vi: 'Lưỡi Dao Vô Hình', en: 'Phantom Twin-Blade' },
    description: {
      vi: 'Sát thủ cơ động bậc nhất với tốc độ di chuyển cao, tỷ lệ chí mạng vượt trội cùng bộ chiêu lướt và phi tiêu liên hoàn.',
      en: 'Hyper-agile assassin with high crit rate, blinding twin-dagger flurries, fan of daggers, and shadow veil.',
    },
    lore: {
      vi: 'Từng là những kẻ trinh sát của Hội Bóng Mờ, các Đạo Chích di chuyển không tiếng động qua những khu rừng sương mù để săn lùng Ma Thạch quý hiếm trước khi kẻ địch kịp nhận ra.',
      en: 'Former scouts of the Dusk Guild who slip silently through misted woods, claiming rare Mana Stones before enemies ever spot their silhouette.',
    },
    defaultSkinId: 'skin_rogue_default',
    baseStats: {
      maxHp: 92,
      baseAtk: 21,
      baseDef: 4,
      moveSpeed: 8.15,
      critRate: 0.28,
      critMult: 1.75,
      maxStamina: 120,
      staminaRegenPerSec: 26,
      dodgeCost: 18,
      baseInventorySlots: 16,
    },
    skills: [
      {
        slot: 1,
        id: 'csk_rogue_1',
        slug: 'shadow_lunge',
        name: { vi: 'Ám Ảnh Đột Kích', en: 'Shadow Lunge' },
        description: {
          vi: 'Hóa bóng lao xuyên mục tiêu với tốc độ chớp nhoáng, gây chí mạng cao.',
          en: 'Blink-lunge through foes in a razor-thin shadow dash with lethal precision.',
        },
        clip: 'Skill_1',
        staminaCost: 18,
        cooldownSec: 3.2,
        castTimeSec: 0.52,
        dashDistance: 5.5,
        vfxColorHex: '#a855f7',
        vfxPreset: 'SHADOW_LUNGE',
        statusEffect: null,
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill1',
            shape: 'BOX',
            width: 1.8,
            length: 5.5,
            radius: 1.8,
            innerRadius: 0,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.85,
            offsetZ: 2.6,
            hitTimeSec: 0.2,
            damageMult: 1.5,
            knockback: 1.8,
            projectileCount: 1,
            projectileSpeed: 20,
          },
        ],
      },
      {
        slot: 2,
        id: 'csk_rogue_2',
        slug: 'fan_of_daggers',
        name: { vi: 'Phi Tiêu Bóng Tối', en: 'Fan of Daggers' },
        description: {
          vi: 'Phóng 5 lưỡi dao độc hình quạt tầm xa và tạo đám mây độc rút máu kẻ địch phía trước.',
          en: 'Hurl 5 venom daggers in a spread fan and leave a lingering poison cloud ahead.',
        },
        clip: 'Skill_2',
        staminaCost: 22,
        cooldownSec: 4.5,
        castTimeSec: 0.58,
        dashDistance: -1.2,
        vfxColorHex: '#ec4899',
        vfxPreset: 'SHURIKEN_FAN',
        statusEffect: null,
        effects: [
          {
            id: 'eff_rogue_2_fan',
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: 'PROJECTILE',
            radius: 0.55,
            length: 11.0,
            width: 1.0,
            angleDeg: 52,
            projectileCount: 5,
            projectileSpeed: 22.0,
            offsetY: 1.05,
            offsetZ: 0.65,
            delaySec: 0.24,
            durationSec: 0,
            damageMult: 0.85,
            knockback: 1.4,
          },
          {
            id: 'eff_rogue_2_poison',
            effectType: 'PERSISTENT_DOT',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 3.2,
            offsetZ: 4.2,
            delaySec: 0.35,
            durationSec: 3.5,
            tickIntervalSec: 0.7,
            damageMult: 0.38,
            vfxColorHex: '#a855f7',
            vfxStyle: 'POISON_CLOUD',
          },
        ],
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill2',
            shape: 'PROJECTILE',
            radius: 0.55,
            innerRadius: 0,
            length: 11.0,
            width: 1.0,
            angleDeg: 52,
            projectileCount: 5,
            projectileSpeed: 22.0,
            offsetX: 0,
            offsetY: 1.05,
            offsetZ: 0.65,
            hitTimeSec: 0.25,
            damageMult: 0.85,
            knockback: 1.4,
          },
        ],
      },
      {
        slot: 3,
        id: 'csk_rogue_3',
        slug: 'twin_blade_flurry',
        name: { vi: 'Vũ Điệu Song Đao', en: 'Twin Blade Flurry' },
        description: {
          vi: 'Liên hoàn chém song đoản kiếm cực nhanh vào vùng quạt cận chiến.',
          en: 'Unleash a blinding twin-dagger flurry slicing everything in front of you.',
        },
        clip: 'Skill_3',
        staminaCost: 24,
        cooldownSec: 5.0,
        castTimeSec: 0.68,
        dashDistance: 0.8,
        vfxColorHex: '#f43f5e',
        vfxPreset: 'TWIN_FLURRY',
        statusEffect: null,
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill3',
            shape: 'CONE',
            radius: 3.8,
            innerRadius: 0,
            angleDeg: 120,
            width: 2.6,
            length: 3.8,
            offsetX: 0,
            offsetY: 0.9,
            offsetZ: 0.35,
            hitTimeSec: 0.28,
            damageMult: 1.9,
            knockback: 2.0,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
      {
        slot: 4,
        id: 'csk_rogue_4',
        slug: 'phantom_veil',
        name: { vi: 'Sương Mù Ẩn Thân', en: 'Phantom Veil' },
        description: {
          vi: 'Kích nổ màn sương độc làm chậm & rút máu kẻ địch trong vùng, đồng thời tăng tốc chạy & ATK cho đồng đội.',
          en: 'Detonate a toxic veil that slows & poisons enemies while boosting ally speed and attack power.',
        },
        clip: 'Skill_4',
        staminaCost: 30,
        cooldownSec: 9.0,
        castTimeSec: 0.65,
        dashDistance: 0,
        vfxColorHex: '#8b5cf6',
        vfxPreset: 'SHADOW_VEIL',
        statusEffect: { type: 'SPEED_STEALTH', healPct: 0, speedMult: 1.38, atkMult: 1.15, durationSec: 4.0 },
        effects: [
          {
            id: 'eff_rogue_4_burst',
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: 'RING',
            innerRadius: 0.6,
            radius: 4.2,
            delaySec: 0.24,
            durationSec: 0,
            damageMult: 1.4,
            knockback: 3.5,
            vfxColorHex: '#8b5cf6',
            vfxStyle: 'SHOCKWAVE',
          },
          {
            id: 'eff_rogue_4_slow_dot',
            effectType: 'SLOW_ZONE',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 4.4,
            delaySec: 0.26,
            durationSec: 5.0,
            tickIntervalSec: 0.75,
            slowPct: 0.42,
            damageMult: 0.35,
            statusDurationSec: 1.5,
            vfxColorHex: '#a855f7',
            vfxStyle: 'POISON_CLOUD',
          },
          {
            id: 'eff_rogue_4_buff',
            effectType: 'BUFF_ZONE',
            targetTeam: 'ALLY',
            shape: 'CIRCLE',
            radius: 4.4,
            delaySec: 0.15,
            durationSec: 5.0,
            tickIntervalSec: 0.8,
            buffStats: ['SPEED', 'ATK'],
            speedMult: 1.35,
            atkMult: 1.15,
            statusDurationSec: 2.5,
            vfxColorHex: '#38bdf8',
            vfxStyle: 'BUFF_BANNER',
          },
        ],
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill4',
            shape: 'RING',
            innerRadius: 0.8,
            radius: 4.2,
            width: 4.2,
            length: 4.2,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.45,
            offsetZ: 0,
            hitTimeSec: 0.24,
            damageMult: 1.6,
            knockback: 3.8,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
    ],
    unlockConfig: { mode: 'FREE', currencyId: 'currency_lumina_shard', priceAmount: 0, exchangeCosts: [], exchangeLocations: ['LOCKER'] },
    isBuiltin: true,
  },
  {
    id: 'char_mage',
    slug: 'mage',
    archetype: 'MAGE',
    isEnabled: true,
    sortOrder: 3,
    name: { vi: 'Pháp Sư Tinh Quang', en: 'Astral Mage' },
    title: { vi: 'Học Giả Tháp Quang Thạch', en: 'Spire Arcane Weaver' },
    description: {
      vi: 'Bậc thầy phép thuật tầm xa điều khiển năng lượng tinh vân, bão băng diện rộng và dịch chuyển thời không.',
      en: 'Ranged arcane master commanding astral bolts, knockback novas, frost tempests, and phase-blink surges.',
    },
    lore: {
      vi: 'Các học giả cuối cùng của Tháp Tinh Quang nắm giữ bí thuật cộng hưởng trực tiếp với Lõi Quang Thạch vỡ nát, biến luồng ma lực hỗn loạn thành những trận bão phép hủy diệt.',
      en: 'Last scholars of the Astral Spire who resonate directly with fragments of the Lumina Core to weave devastating elemental storms.',
    },
    defaultSkinId: 'skin_mage_default',
    baseStats: {
      maxHp: 88,
      baseAtk: 24,
      baseDef: 3,
      moveSpeed: 7.0,
      critRate: 0.18,
      critMult: 1.65,
      maxStamina: 115,
      staminaRegenPerSec: 25,
      dodgeCost: 22,
      baseInventorySlots: 16,
    },
    skills: [
      {
        slot: 1,
        id: 'csk_mage_1',
        slug: 'astral_bolt',
        name: { vi: 'Cầu Lửa Tinh Vân', en: 'Astral Bolt' },
        description: {
          vi: 'Phóng 3 quả cầu năng lượng tinh quang bay xuyên về phía mục tiêu.',
          en: 'Fire a volley of 3 concentrated astral energy bolts along your aim.',
        },
        clip: 'Skill_1',
        staminaCost: 20,
        cooldownSec: 3.5,
        castTimeSec: 0.6,
        dashDistance: 0,
        vfxColorHex: '#38bdf8',
        vfxPreset: 'ARCANE_BOLT',
        statusEffect: null,
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill1',
            shape: 'PROJECTILE',
            radius: 0.65,
            innerRadius: 0,
            length: 14.0,
            width: 1.1,
            angleDeg: 24,
            projectileCount: 3,
            projectileSpeed: 19.0,
            offsetX: 0,
            offsetY: 1.15,
            offsetZ: 0.75,
            hitTimeSec: 0.26,
            damageMult: 1.1,
            knockback: 2.0,
          },
        ],
      },
      {
        slot: 2,
        id: 'csk_mage_2',
        slug: 'arcane_nova',
        name: { vi: 'Vòng Ấn Bùng Nổ', en: 'Arcane Nova' },
        description: {
          vi: 'Giải phóng vòng ấn ma pháp đẩy lùi toàn bộ kẻ địch áp sát.',
          en: 'Release a pulsing arcane shock-ring knocking back surrounding enemies.',
        },
        clip: 'Skill_2',
        staminaCost: 26,
        cooldownSec: 6.0,
        castTimeSec: 0.72,
        dashDistance: 0,
        vfxColorHex: '#818cf8',
        vfxPreset: 'ARCANE_NOVA',
        statusEffect: null,
        effects: [
          {
            id: 'eff_mage_2_nova',
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: 'RING',
            innerRadius: 0.5,
            radius: 4.6,
            delaySec: 0.36,
            durationSec: 0,
            damageMult: 1.65,
            knockback: 5.2,
            vfxColorHex: '#818cf8',
            vfxStyle: 'SHOCKWAVE',
          },
          {
            id: 'eff_mage_2_vuln',
            effectType: 'DEBUFF_VULNERABLE',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 4.8,
            delaySec: 0.36,
            durationSec: 0,
            vulnerablePct: 0.25,
            statusDurationSec: 4.5,
            vfxColorHex: '#ec4899',
            vfxStyle: 'CURSE_SIGIL',
          },
        ],
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill2',
            shape: 'RING',
            innerRadius: 0.5,
            radius: 4.6,
            width: 4.6,
            length: 4.6,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.6,
            offsetZ: 0,
            hitTimeSec: 0.36,
            damageMult: 1.65,
            knockback: 5.2,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
      {
        slot: 3,
        id: 'csk_mage_3',
        slug: 'frost_tempest',
        name: { vi: 'Bão Băng Thánh Điện', en: 'Frost Tempest' },
        description: {
          vi: 'Triệu hồi bão băng tinh thể gây nổ sát thương lớn, để lại vùng băng làm chậm 50% và rút máu kẻ địch trong 5 giây.',
          en: 'Summon a frost tempest dealing burst damage, leaving a 5s Frost Field that slows by 50% and deals DoT.',
        },
        clip: 'Skill_3',
        staminaCost: 32,
        cooldownSec: 7.5,
        castTimeSec: 0.85,
        dashDistance: 0,
        vfxColorHex: '#22d3ee',
        vfxPreset: 'FROST_TEMPEST',
        statusEffect: null,
        effects: [
          {
            id: 'eff_mage_3_burst',
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 4.2,
            offsetZ: 4.5,
            delaySec: 0.45,
            durationSec: 0,
            damageMult: 1.9,
            knockback: 2.4,
            vfxColorHex: '#22d3ee',
            vfxStyle: 'SHOCKWAVE',
          },
          {
            id: 'eff_mage_3_frost_field',
            effectType: 'SLOW_ZONE',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 4.4,
            offsetZ: 4.5,
            delaySec: 0.48,
            durationSec: 5.0,
            tickIntervalSec: 0.8,
            slowPct: 0.5,
            damageMult: 0.42,
            statusDurationSec: 1.6,
            vfxColorHex: '#38bdf8',
            vfxStyle: 'FROST_FIELD',
          },
        ],
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill3',
            shape: 'CIRCLE',
            radius: 4.2,
            innerRadius: 0,
            width: 4.2,
            length: 4.2,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.35,
            offsetZ: 4.5,
            hitTimeSec: 0.45,
            damageMult: 2.15,
            knockback: 2.4,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
      {
        slot: 4,
        id: 'csk_mage_4',
        slug: 'blink_surge',
        name: { vi: 'Dịch Chuyển Thời Không', en: 'Blink Surge' },
        description: {
          vi: 'Dịch chuyển chớp nhoáng, kích nổ tinh quang và mở vòng hồi phục + tăng tốc & hồi thể lực cho đồng đội tại điểm đáp.',
          en: 'Phase-blink forward, detonate astral damage, and open a healing + haste field for allies on arrival.',
        },
        clip: 'Skill_4',
        staminaCost: 28,
        cooldownSec: 8.5,
        castTimeSec: 0.6,
        dashDistance: 6.5,
        vfxColorHex: '#c084fc',
        vfxPreset: 'BLINK_SURGE',
        statusEffect: { type: 'SHIELD_HEAL', healPct: 0.1, speedMult: 1.15, atkMult: 1, durationSec: 3.5 },
        effects: [
          {
            id: 'eff_mage_4_surge',
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 3.6,
            offsetZ: 1.8,
            delaySec: 0.3,
            durationSec: 0,
            damageMult: 1.75,
            knockback: 3.5,
            vfxColorHex: '#c084fc',
            vfxStyle: 'SHOCKWAVE',
          },
          {
            id: 'eff_mage_4_heal',
            effectType: 'HEAL_ZONE',
            targetTeam: 'ALLY',
            shape: 'CIRCLE',
            radius: 4.0,
            offsetZ: 0.5,
            delaySec: 0.25,
            durationSec: 3.5,
            tickIntervalSec: 0.85,
            healPct: 0.05,
            vfxColorHex: '#22c55e',
            vfxStyle: 'HEAL_SANCTUARY',
          },
          {
            id: 'eff_mage_4_haste',
            effectType: 'BUFF_ZONE',
            targetTeam: 'ALLY',
            shape: 'CIRCLE',
            radius: 4.0,
            offsetZ: 0.5,
            delaySec: 0.25,
            durationSec: 3.5,
            tickIntervalSec: 0.85,
            buffStats: ['SPEED', 'STAMINA_REGEN'],
            speedMult: 1.25,
            staminaRegenMult: 1.6,
            statusDurationSec: 2.0,
            vfxColorHex: '#38bdf8',
            vfxStyle: 'BUFF_BANNER',
          },
        ],
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill4',
            shape: 'CIRCLE',
            radius: 3.6,
            innerRadius: 0,
            width: 3.6,
            length: 3.6,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.5,
            offsetZ: 1.8,
            hitTimeSec: 0.3,
            damageMult: 1.8,
            knockback: 3.5,
            projectileCount: 1,
            projectileSpeed: 18,
          },
        ],
      },
    ],
    unlockConfig: { mode: 'FREE', currencyId: 'currency_lumina_shard', priceAmount: 0, exchangeCosts: [], exchangeLocations: ['LOCKER'] },
    isBuiltin: true,
  },
  {
    id: 'char_ranger',
    slug: 'ranger',
    archetype: 'RANGER',
    isEnabled: true,
    sortOrder: 4,
    name: { vi: 'Cung Thủ Thảo Nguyên', en: 'Meadow Ranger' },
    title: { vi: 'Xạ Thủ Truy Phong', en: 'Windrunner Marksman' },
    description: {
      vi: 'Xạ thủ tầm xa cơ động, sử dụng Cung làm vũ khí chính [LMB] và Nỏ Tay / Dao Găm làm vũ khí phụ [RMB], áp đảo bằng mưa tên và liên xạ tinh quang.',
      en: 'Agile ranged marksman wielding Bows [LMB] and Hand Crossbows or Daggers [RMB], dominating with arrow rains and starlight volleys.',
    },
    lore: {
      vi: 'Những người canh gác đỉnh đồi gió phía bắc Thảo Nguyên, đôi mắt họ có thể phát hiện dấu chân ma thú từ cách hàng trăm bước và bắn hạ mục tiêu giữa cơn gió lớn.',
      en: 'Watchers of the northern windy ridges, capable of reading monster tracks from afar and threading arrows through howling gales.',
    },
    defaultSkinId: 'skin_ranger_default',
    defaultGender: 'FEMALE',
    weaponConfig: {
      allowedPrimaryWeapons: ['BOW'],
      allowedSecondaryWeapons: ['CROSSBOW', 'DAGGER'],
      defaultPrimaryWeaponId: 'hunters-shortbow',
      defaultSecondaryWeaponId: 'scout-hand-crossbow',
    },
    baseStats: {
      maxHp: 100,
      baseAtk: 18,
      baseDef: 5,
      moveSpeed: 7.6,
      critRate: 0.2,
      critMult: 1.65,
      maxStamina: 110,
      staminaRegenPerSec: 25,
      dodgeCost: 22,
      baseInventorySlots: 16,
    },
    skills: [
      {
        slot: 1,
        id: 'csk_ranger_1',
        slug: 'piercing_arrow',
        name: { vi: 'Mũi Tên Xuyên Phá', en: 'Piercing Arrow' },
        description: {
          vi: 'Kéo căng dây cung phóng 3 mũi tên xuyên phá tầm xa với sát thương chí mạng cao.',
          en: 'Draw deep and fire 3 high-velocity piercing arrows downrange.',
        },
        clip: 'Skill_1',
        staminaCost: 20,
        cooldownSec: 3.8,
        castTimeSec: 0.58,
        dashDistance: 0,
        vfxColorHex: '#4ade80',
        vfxPreset: 'PIERCING_ARROW',
        statusEffect: null,
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill1',
            shape: 'PROJECTILE',
            radius: 0.6,
            innerRadius: 0,
            width: 1.0,
            length: 16.0,
            angleDeg: 18,
            projectileCount: 3,
            projectileSpeed: 24.0,
            offsetX: 0,
            offsetY: 0.95,
            offsetZ: 0.75,
            hitTimeSec: 0.26,
            damageMult: 1.35,
            knockback: 2.2,
          },
        ],
      },
      {
        slot: 2,
        id: 'csk_ranger_2',
        slug: 'arrow_rain',
        name: { vi: 'Mưa Tên Thảo Nguyên', en: 'Arrow Rain' },
        description: {
          vi: 'Bắn vồng lên trời tạo cơn mưa tên diện rộng gây sát thương và để lại vùng làm chậm 45% trong 4 giây.',
          en: 'Loose a skyward volley raining arrows onto the ground, dealing burst damage and leaving a 4s 45% Slow Field.',
        },
        clip: 'Skill_2',
        staminaCost: 28,
        cooldownSec: 6.5,
        castTimeSec: 0.72,
        dashDistance: 0,
        vfxColorHex: '#22c55e',
        vfxPreset: 'ARROW_RAIN',
        statusEffect: null,
        effects: [
          {
            id: 'eff_ranger_2_burst',
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 4.2,
            offsetZ: 5.0,
            delaySec: 0.42,
            durationSec: 0,
            damageMult: 1.75,
            knockback: 2.0,
            vfxColorHex: '#22c55e',
            vfxStyle: 'SHOCKWAVE',
          },
          {
            id: 'eff_ranger_2_slow',
            effectType: 'SLOW_ZONE',
            targetTeam: 'ENEMY',
            shape: 'CIRCLE',
            radius: 4.4,
            offsetZ: 5.0,
            delaySec: 0.45,
            durationSec: 4.0,
            tickIntervalSec: 0.8,
            slowPct: 0.45,
            damageMult: 0.35,
            statusDurationSec: 1.5,
            vfxColorHex: '#4ade80',
            vfxStyle: 'POISON_CLOUD',
          },
        ],
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill2',
            shape: 'CIRCLE',
            radius: 4.2,
            innerRadius: 0,
            width: 4.2,
            length: 4.2,
            angleDeg: 360,
            offsetX: 0,
            offsetY: 0.35,
            offsetZ: 5.0,
            hitTimeSec: 0.42,
            damageMult: 1.75,
            knockback: 2.0,
            projectileCount: 1,
            projectileSpeed: 20,
          },
        ],
      },
      {
        slot: 3,
        id: 'csk_ranger_3',
        slug: 'evasive_leap',
        name: { vi: 'Bước Nhảy Rút Lui', en: 'Evasive Leap' },
        description: {
          vi: 'Nhảy lùi linh hoạt né đòn, đẩy lùi kẻ địch phía trước và tăng tốc chạy + tốc hồi thể lực trong 4 giây.',
          en: 'Vault backward to escape danger, pushing back nearby foes and boosting speed & stamina regen for 4s.',
        },
        clip: 'Skill_3',
        staminaCost: 22,
        cooldownSec: 5.5,
        castTimeSec: 0.52,
        dashDistance: -4.0,
        vfxColorHex: '#38bdf8',
        vfxPreset: 'WIND_VAULT',
        statusEffect: { type: 'SPEED_STEALTH', healPct: 0, speedMult: 1.3, atkMult: 1.1, durationSec: 4.0 },
        effects: [
          {
            id: 'eff_ranger_3_push',
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: 'CONE',
            radius: 4.5,
            angleDeg: 70,
            offsetZ: 0.8,
            delaySec: 0.22,
            durationSec: 0,
            damageMult: 1.25,
            knockback: 4.2,
            vfxColorHex: '#38bdf8',
            vfxStyle: 'SHOCKWAVE',
          },
          {
            id: 'eff_ranger_3_buff',
            effectType: 'BUFF_ZONE',
            targetTeam: 'SELF',
            shape: 'SELF_BUFF',
            radius: 2.5,
            delaySec: 0.1,
            durationSec: 0,
            followCaster: true,
            buffStats: ['SPEED', 'STAMINA_REGEN'],
            speedMult: 1.3,
            staminaRegenMult: 1.6,
            statusDurationSec: 4.0,
            vfxColorHex: '#4ade80',
            vfxStyle: 'BUFF_BANNER',
          },
        ],
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill3',
            shape: 'CONE',
            radius: 4.5,
            innerRadius: 0,
            angleDeg: 70,
            width: 2.8,
            length: 4.5,
            offsetX: 0,
            offsetY: 0.8,
            offsetZ: 0.8,
            hitTimeSec: 0.22,
            damageMult: 1.25,
            knockback: 4.2,
            projectileCount: 1,
            projectileSpeed: 20,
          },
        ],
      },
      {
        slot: 4,
        id: 'csk_ranger_4',
        slug: 'starlight_barrage',
        name: { vi: 'Liên Xạ Ánh Sao', en: 'Starlight Barrage' },
        description: {
          vi: 'Phóng loạt 7 mũi tên ánh sao hình quạt rộng xuyên phá toàn bộ kẻ địch phía trước.',
          en: 'Unleash a sweeping 7-arrow starlight fan tearing through every enemy ahead.',
        },
        clip: 'Skill_4',
        staminaCost: 34,
        cooldownSec: 9.0,
        castTimeSec: 0.8,
        dashDistance: 0,
        vfxColorHex: '#c084fc',
        vfxPreset: 'STARLIGHT_BARRAGE',
        statusEffect: null,
        damageZones: [
          {
            nodeName: 'DMG_ZONE_Skill4',
            shape: 'PROJECTILE',
            radius: 0.7,
            innerRadius: 0,
            width: 1.2,
            length: 18.0,
            angleDeg: 48,
            projectileCount: 7,
            projectileSpeed: 25.0,
            offsetX: 0,
            offsetY: 0.95,
            offsetZ: 0.75,
            hitTimeSec: 0.34,
            damageMult: 1.55,
            knockback: 2.6,
          },
        ],
      },
    ],
    unlockConfig: { mode: 'FREE', currencyId: 'currency_lumina_shard', priceAmount: 0, exchangeCosts: [], exchangeLocations: ['LOCKER'] },
    isBuiltin: true,
  },
];

export const BUILTIN_CHARACTER_SKINS = [
  // Swordsman skins
  {
    id: 'skin_swordsman_default',
    slug: 'swordsman_meadow_warden',
    characterId: 'char_swordsman',
    rarity: 'COMMON',
    isDefault: true,
    isEnabled: true,
    name: { vi: 'Hiệp Sĩ Thảo Nguyên', en: 'Meadow Warden' },
    description: {
      vi: 'Giáp nhẹ xanh lục kết hợp áo choàng đỏ thẫm — bộ trang phục tiêu chuẩn của đoàn Hộ Vệ Đồng Cỏ.',
      en: 'Emerald tunic with crimson cloak and silver broadsword — standard regalia of the Meadow Wardens.',
    },
    lore: {
      vi: 'Được dệt từ sợi cỏ ánh sáng chịu gió bão ở Rìa Thảo Nguyên, mỗi vết sờn trên áo choàng là chứng tích của hàng trăm cuộc tuần tra biên giới.',
      en: 'Woven from wind-resistant meadow fibers, every frayed hem bears witness to countless frontier patrols.',
    },
    flavorQuote: {
      vi: '“Chỉ cần còn ánh bình minh trên thảo nguyên, thanh kiếm này sẽ không bao giờ gục ngã.”',
      en: '“So long as dawn touches the meadow, this blade shall never falter.”',
    },
    origin: { vi: 'Trang phục khởi đầu của Kiếm Sĩ Rừng.', en: 'Starter outfit of the Forest Warden.' },
    defaultModelPath: '/models/characters/char_swordsman_default.glb',
    femaleDefaultModelPath: '/models/characters/char_swordsman_default_female.glb',
    ambientVfx: { preset: 'NONE', color: '#38bdf8', intensity: 1.0, speed: 1.0, radius: 1.0 },
    skinVfx: {
      auraPreset: 'EMERALD_BLOOM',
      primaryColor: '#34d399',
      secondaryColor: '#fef08a',
      intensity: 0.85,
      speed: 1.0,
      radius: 0.95,
      trailEnabled: true,
      trailColor: '#34d399',
      weaponGlowHex: '',
      skillTintHex: '',
    },
    acquisition: {
      mode: 'FREE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 0,
      exchangeCosts: [],
      exchangeLocations: ['LOCKER'],
    },
    isBuiltin: true,
  },
  {
    id: 'skin_swordsman_obsidian',
    slug: 'swordsman_obsidian_flame',
    characterId: 'char_swordsman',
    rarity: 'EPIC',
    isDefault: false,
    isEnabled: true,
    name: { vi: 'Kiếm Sĩ Hắc Diệm', en: 'Obsidian Flameblade' },
    description: {
      vi: 'Bộ giáp hắc diện thạch rực lửa dung nham cùng mũ chiến có sừng và đại kiếm lõi hỏa diệm.',
      en: 'Volcanic obsidian plate armor with glowing magma veins, horned knight helm, and ember greatsword.',
    },
    lore: {
      vi: 'Được rèn trong lò lửa cổ sâu dưới khe nứt Đêm Tàn Tro. Chỉ những kiếm sĩ từng sống sót trước Cổ Thần mới đủ sức khoác lên sức nặng rực cháy của bộ giáp này.',
      en: 'Forged inside the ancient calderas beneath the Ashfall Fracture. Only wardens who survived an Elder Sovereign can bear its searing weight.',
    },
    flavorQuote: {
      vi: '“Tro tàn không dập tắt ngọn lửa — nó chỉ tôi luyện thép thêm sắc.”',
      en: '“Ash does not smother the flame — it tempers the steel.”',
    },
    origin: { vi: 'Bán tại Cửa Hàng hoặc đổi bằng Ma Thạch tại Bàn Rèn.', en: 'Available in Shop or via Mana Stone Exchange at the Forge.' },
    defaultModelPath: '/models/characters/char_swordsman_obsidian.glb',
    femaleDefaultModelPath: '/models/characters/char_swordsman_obsidian_female.glb',
    ambientVfx: { preset: 'EMBER_RISE', color: '#f97316', intensity: 1.15, speed: 1.1, radius: 0.9 },
    skinVfx: {
      auraPreset: 'OBSIDIAN_FLAME',
      primaryColor: '#f97316',
      secondaryColor: '#ef4444',
      intensity: 1.25,
      speed: 1.15,
      radius: 1.05,
      trailEnabled: true,
      trailColor: '#f97316',
      weaponGlowHex: '#f97316',
      skillTintHex: '#f97316',
    },
    acquisition: {
      mode: 'SHOP_AND_EXCHANGE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 180,
      exchangeCosts: [{ itemId: 'mana_stone_ember', qty: 4 }],
      exchangeLocations: ['SHOP', 'EXCHANGE', 'FORGE', 'LOCKER'],
    },
    isBuiltin: true,
  },
  // Rogue skins
  {
    id: 'skin_rogue_default',
    slug: 'rogue_shadow_default',
    characterId: 'char_rogue',
    rarity: 'COMMON',
    isDefault: true,
    isEnabled: true,
    name: { vi: 'Đạo Chích Bóng Đêm', en: 'Shadow Rogue' },
    description: {
      vi: 'Trang phục trinh sát xanh chàm tối màu với mũ trùm kín, khăn quàng và song đoản kiếm thép lạnh.',
      en: 'Midnight indigo hooded garb with split mantle and twin cold-steel daggers.',
    },
    lore: {
      vi: 'May bằng vải nhuộm nhựa cây đêm giúp hấp thụ ánh trăng, cho phép người mặc hòa lẫn hoàn toàn vào bóng cây rậm rạp.',
      en: 'Dyed in night-sap to swallow moonlight, allowing its wearer to melt seamlessly into forest shadows.',
    },
    flavorQuote: {
      vi: '“Thứ bạn nghe thấy cuối cùng không phải tiếng bước chân, mà là tiếng gió rít.”',
      en: '“The last sound you hear is never footsteps — only the whisper of steel.”',
    },
    origin: { vi: 'Trang phục khởi đầu của Đạo Chích Bóng Đêm.', en: 'Starter outfit of the Shadow Rogue.' },
    defaultModelPath: '/models/characters/char_rogue_default.glb',
    femaleDefaultModelPath: '/models/characters/char_rogue_default_female.glb',
    ambientVfx: { preset: 'NONE', color: '#a855f7', intensity: 1.0, speed: 1.0, radius: 1.0 },
    skinVfx: {
      auraPreset: 'SHADOW_PHANTOM',
      primaryColor: '#a855f7',
      secondaryColor: '#4c1d95',
      intensity: 0.9,
      speed: 1.1,
      radius: 0.9,
      trailEnabled: true,
      trailColor: '#a855f7',
      weaponGlowHex: '',
      skillTintHex: '',
    },
    acquisition: {
      mode: 'FREE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 0,
      exchangeCosts: [],
      exchangeLocations: ['LOCKER'],
    },
    isBuiltin: true,
  },
  {
    id: 'skin_rogue_bloodmoon',
    slug: 'rogue_bloodmoon_assassin',
    characterId: 'char_rogue',
    rarity: 'LEGENDARY',
    isDefault: false,
    isEnabled: true,
    name: { vi: 'Thích Khách Huyết Nguyệt', en: 'Bloodmoon Assassin' },
    description: {
      vi: 'Áo choàng đỏ thẫm viền vàng kim, mặt nạ hồ ly bạc và cặp song đoản kiếm phát ánh sáng huyết nguyệt.',
      en: 'Crimson-black split mantle with gold trim, silver fox mask, and glowing bloodmoon twin blades.',
    },
    lore: {
      vi: 'Mỗi kỳ trăng máu mọc lên trên đỉnh rừng, truyền thuyết kể rằng một bóng áo đỏ sẽ xuất hiện để thu hồi những mảnh Ma Thạch bị đánh cắp khỏi Đền Cổ.',
      en: 'Whenever a bloodmoon rises over the canopy, legend speaks of a crimson silhouette reclaiming stolen Mana Stones from the Ancient Shrine.',
    },
    flavorQuote: {
      vi: '“Dưới ánh trăng đỏ, mọi bóng tối đều cúi đầu.”',
      en: '“Beneath the crimson moon, every shadow bows.”',
    },
    origin: { vi: 'Mua bằng Quang Thạch hoặc trao đổi bằng Ma Thạch Huyết Nguyệt.', en: 'Purchase with Lumina Shards or barter with Bloodmoon Mana Stones.' },
    defaultModelPath: '/models/characters/char_rogue_bloodmoon.glb',
    femaleDefaultModelPath: '/models/characters/char_rogue_bloodmoon_female.glb',
    ambientVfx: { preset: 'SHADOW_MIST', color: '#fb7185', intensity: 1.2, speed: 1.15, radius: 0.9 },
    skinVfx: {
      auraPreset: 'BLOODMOON_ECLIPSE',
      primaryColor: '#fb7185',
      secondaryColor: '#9f1239',
      intensity: 1.3,
      speed: 1.2,
      radius: 1.05,
      trailEnabled: true,
      trailColor: '#fb7185',
      weaponGlowHex: '#fb7185',
      skillTintHex: '#fb7185',
    },
    acquisition: {
      mode: 'SHOP_AND_EXCHANGE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 260,
      exchangeCosts: [{ itemId: 'mana_stone_bloodmoon', qty: 3 }],
      exchangeLocations: ['SHOP', 'EXCHANGE', 'LOCKER'],
    },
    isBuiltin: true,
  },
  // Mage skins
  {
    id: 'skin_mage_default',
    slug: 'mage_astral_default',
    characterId: 'char_mage',
    rarity: 'COMMON',
    isDefault: true,
    isEnabled: true,
    name: { vi: 'Pháp Sư Tinh Quang', en: 'Astral Mage' },
    description: {
      vi: 'Áo choàng xanh lam cổ cao, mũ nhọn cổ điển và quyền trượng gắn pha lê tinh vân phát sáng.',
      en: 'Royal sapphire high-collar robe, pointed arcane hat, and floating crystal-orb staff.',
    },
    lore: {
      vi: 'Lễ phục truyền thống của Tháp Tinh Quang, thêu các đường chỉ vàng giúp dẫn truyền ma lực ổn định khi thi triển phép thuật tầm xa.',
      en: 'Traditional attire of the Astral Spire, stitched with gilded conduits to stabilize ranged arcane channeling.',
    },
    flavorQuote: {
      vi: '“Ánh sao không bao giờ tắt, chúng chỉ chờ người biết lắng nghe.”',
      en: '“Starlight never fades; it merely awaits one who knows how to listen.”',
    },
    origin: { vi: 'Trang phục khởi đầu của Pháp Sư Tinh Quang.', en: 'Starter outfit of the Astral Mage.' },
    defaultModelPath: '/models/characters/char_mage_default.glb',
    femaleDefaultModelPath: '/models/characters/char_mage_default_female.glb',
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#38bdf8', intensity: 0.9, speed: 1.0, radius: 0.85 },
    skinVfx: {
      auraPreset: 'ARCANE_RUNES',
      primaryColor: '#38bdf8',
      secondaryColor: '#818cf8',
      intensity: 1.05,
      speed: 1.0,
      radius: 1.0,
      trailEnabled: true,
      trailColor: '#38bdf8',
      weaponGlowHex: '#38bdf8',
      skillTintHex: '',
    },
    acquisition: {
      mode: 'FREE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 0,
      exchangeCosts: [],
      exchangeLocations: ['LOCKER'],
    },
    isBuiltin: true,
  },
  {
    id: 'skin_mage_ashfall',
    slug: 'mage_ashfall_archmage',
    characterId: 'char_mage',
    rarity: 'LEGENDARY',
    isDefault: false,
    isEnabled: true,
    name: { vi: 'Học Giả Tàn Tro', en: 'Ashfall Archmage' },
    description: {
      vi: 'Áo choàng đại pháp sư tím tro viền vàng cổ, vương miện quang thạch và vòng hào quang lửa nổi sau lưng.',
      en: 'Ember-violet archmage robe with gilded crown, runic fire-crystal staff, and floating radiant halo.',
    },
    lore: {
      vi: 'Khoác lên di vật của Đại Pháp Sư từng phong ấn khe nứt Tàn Tro, vòng hào quang sau lưng vẫn lưu giữ nhịp đập nguyên sơ của Lõi Quang Thạch.',
      en: 'Clad in the relics of the Archmage who sealed the Ashfall Rift, its floating halo still echoes the primal pulse of the Lumina Core.',
    },
    flavorQuote: {
      vi: '“Từ đống tro tàn của kỷ nguyên cũ, ta nhóm lại mặt trời mới.”',
      en: '“From the cinders of a shattered age, I kindle a new sun.”',
    },
    origin: { vi: 'Cửa Hàng Quang Thạch hoặc Quầy Trao Đổi Tinh Hoa.', en: 'Lumina Shard Shop or Essence Exchange Counter.' },
    defaultModelPath: '/models/characters/char_mage_ashfall.glb',
    femaleDefaultModelPath: '/models/characters/char_mage_ashfall_female.glb',
    ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#f59e0b', intensity: 1.25, speed: 1.15, radius: 0.95 },
    skinVfx: {
      auraPreset: 'ASHFALL_PHOENIX',
      primaryColor: '#f59e0b',
      secondaryColor: '#fb7185',
      intensity: 1.35,
      speed: 1.15,
      radius: 1.1,
      trailEnabled: true,
      trailColor: '#f59e0b',
      weaponGlowHex: '#f59e0b',
      skillTintHex: '#f59e0b',
    },
    acquisition: {
      mode: 'SHOP_AND_EXCHANGE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 280,
      exchangeCosts: [{ itemId: 'mana_stone_void', qty: 3 }],
      exchangeLocations: ['SHOP', 'EXCHANGE', 'FORGE', 'LOCKER'],
    },
    isBuiltin: true,
  },
  // Ranger skins
  {
    id: 'skin_ranger_default',
    slug: 'ranger_meadow_default',
    characterId: 'char_ranger',
    rarity: 'COMMON',
    isDefault: true,
    isEnabled: true,
    name: { vi: 'Cung Thủ Thảo Nguyên', en: 'Meadow Ranger' },
    description: {
      vi: 'Mũ thợ săn xanh lá cắm lông vàng, ống tên da đeo lưng và áo choàng gọn nhẹ.',
      en: 'Forest-green plumed hunter cap, leather quiver, and nimble meadow cape.',
    },
    lore: {
      vi: 'Trang phục tuần tra kinh điển của đội trinh sát Rìa Thảo Nguyên, hòa lẫn hoàn hảo vào sắc xanh rừng sồi.',
      en: 'Classic scout attire of Meadow’s Edge, blending effortlessly into the emerald oakwood canopy.',
    },
    flavorQuote: {
      vi: '“Gió thổi hướng nào, mũi tên của ta sẽ đi trước gió một bước.”',
      en: '“Wherever the wind turns, my arrow arrives a heartbeat sooner.”',
    },
    origin: { vi: 'Trang phục khởi đầu của Cung Thủ Thảo Nguyên.', en: 'Starter outfit of the Meadow Ranger.' },
    defaultModelPath: '/models/characters/char_ranger_default.glb',
    femaleDefaultModelPath: '/models/characters/char_ranger_default_female.glb',
    ambientVfx: { preset: 'WIND_SWIRL', color: '#4ade80', intensity: 0.9, speed: 1.05, radius: 0.9 },
    skinVfx: {
      auraPreset: 'EMERALD_BLOOM',
      primaryColor: '#4ade80',
      secondaryColor: '#facc15',
      intensity: 0.95,
      speed: 1.05,
      radius: 0.95,
      trailEnabled: true,
      trailColor: '#4ade80',
      weaponGlowHex: '',
      skillTintHex: '',
    },
    acquisition: {
      mode: 'FREE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 0,
      exchangeCosts: [],
      exchangeLocations: ['LOCKER'],
    },
    isBuiltin: true,
  },
  {
    id: 'skin_ranger_starlight',
    slug: 'ranger_starlight_marksman',
    characterId: 'char_ranger',
    rarity: 'EPIC',
    isDefault: false,
    isEnabled: true,
    name: { vi: 'Xạ Thủ Tinh Quang', en: 'Starlight Marksman' },
    description: {
      vi: 'Vương miện bạc bán nguyệt, áo choàng chàm ánh sao và hào quang Chòm Sao Tinh Quang rực rỡ.',
      en: 'Silver crescent circlet, starry indigo cloak, and orbiting Starlight Constellation aura.',
    },
    lore: {
      vi: 'Khoác lên tinh phục của các xạ thủ ngắm sao cổ đại, mỗi phát bắn đều để lại vệt bụi sao ngân hà.',
      en: 'Garb of the ancient celestial archers—every loosed arrow leaves a glittering trail of stardust.',
    },
    flavorQuote: {
      vi: '“Đêm càng sâu, ánh sao trên đầu mũi tên càng rực sáng.”',
      en: '“The deeper the night, the brighter the star at the arrowhead.”',
    },
    origin: { vi: 'Cửa Hàng Quang Thạch hoặc Quầy Trao Đổi Tinh Hoa.', en: 'Lumina Shard Shop or Essence Exchange Counter.' },
    defaultModelPath: '/models/characters/char_ranger_starlight.glb',
    femaleDefaultModelPath: '/models/characters/char_ranger_starlight_female.glb',
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#c084fc', intensity: 1.2, speed: 1.15, radius: 1.0 },
    skinVfx: {
      auraPreset: 'STARLIGHT_CONSTELLATION',
      primaryColor: '#c084fc',
      secondaryColor: '#38bdf8',
      intensity: 1.3,
      speed: 1.15,
      radius: 1.08,
      trailEnabled: true,
      trailColor: '#c084fc',
      weaponGlowHex: '#c084fc',
      skillTintHex: '#c084fc',
    },
    acquisition: {
      mode: 'SHOP_AND_EXCHANGE',
      currencyId: 'currency_lumina_shard',
      priceAmount: 240,
      exchangeCosts: [{ itemId: 'mana_stone_frost', qty: 3 }],
      exchangeLocations: ['SHOP', 'EXCHANGE', 'LOCKER'],
    },
    isBuiltin: true,
  },
];

function rowToCharacter(row) {
  return sanitizeCharacterDefinition({
    id: row.id,
    slug: row.slug,
    archetype: row.archetype,
    isEnabled: row.is_enabled,
    sortOrder: row.sort_order,
    name: row.name_json,
    title: row.title_json,
    description: row.description_json,
    lore: row.lore_json,
    iconBlobSha256: row.icon_blob_sha256,
    iconUrl: blobUrl(row.icon_blob_sha256),
    defaultSkinId: row.default_skin_id,
    defaultGender: row.default_gender,
    weaponConfig: row.weapon_config_json,
    baseStats: row.base_stats_json,
    skills: row.skills_json,
    unlockConfig: row.unlock_config_json,
    isBuiltin: row.is_builtin,
  });
}

function rowToSkin(row) {
  return sanitizeCharacterSkin({
    id: row.id,
    slug: row.slug,
    characterId: row.character_id,
    rarity: row.rarity,
    isDefault: row.is_default,
    isEnabled: row.is_enabled,
    name: row.name_json,
    description: row.description_json,
    lore: row.lore_json,
    flavorQuote: row.flavor_quote_json,
    origin: row.origin_json,
    iconBlobSha256: row.icon_blob_sha256,
    iconUrl: blobUrl(row.icon_blob_sha256),
    modelBlobSha256: row.model_blob_sha256,
    defaultModelPath: row.default_model_path,
    modelUrl: row.model_blob_sha256 ? blobUrl(row.model_blob_sha256) : row.default_model_path,
    femaleModelBlobSha256: row.female_model_blob_sha256,
    femaleDefaultModelPath: row.female_default_model_path,
    femaleModelUrl: row.female_model_blob_sha256
      ? blobUrl(row.female_model_blob_sha256)
      : row.female_default_model_path,
    modelMeta: row.model_meta_json,
    transform: row.transform_json,
    animationBindings: row.animation_bindings_json,
    ambientVfx: row.ambient_vfx_json,
    skinVfx: row.skin_vfx_json,
    acquisition: row.acquisition_json,
    isBuiltin: row.is_builtin,
  });
}

export async function seedDefaultCharactersAndSkins(pool) {
  if (!pool) return;
  for (const rawChar of BUILTIN_CHARACTERS) {
    const ch = sanitizeCharacterDefinition(rawChar);
    await pool.query(
      `INSERT INTO character_definitions (
        id, slug, archetype, is_enabled, sort_order,
        name_json, title_json, description_json, lore_json,
        default_skin_id, default_gender, weapon_config_json, base_stats_json, skills_json, unlock_config_json, is_builtin
      ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,TRUE)
      ON CONFLICT (id) DO NOTHING`,
      [
        ch.id,
        ch.slug,
        ch.archetype,
        ch.isEnabled,
        ch.sortOrder,
        JSON.stringify(ch.name),
        JSON.stringify(ch.title),
        JSON.stringify(ch.description),
        JSON.stringify(ch.lore),
        ch.defaultSkinId,
        ch.defaultGender,
        JSON.stringify(ch.weaponConfig),
        JSON.stringify(ch.baseStats),
        JSON.stringify(ch.skills),
        JSON.stringify(ch.unlockConfig),
      ]
    );
    // Safe upgrade for legacy builtin character rows missing weapon_config_json, default_gender or multi-effect skills
    const existingRes = await pool.query(`SELECT skills_json, weapon_config_json, default_gender FROM character_definitions WHERE id = $1`, [ch.id]);
    const existingRow = existingRes.rows[0];
    if (existingRow) {
      if (ch.defaultGender === 'FEMALE' && (!existingRow.default_gender || existingRow.default_gender === 'MALE')) {
        await pool.query(
          `UPDATE character_definitions SET default_gender = $2, updated_at = NOW() WHERE id = $1`,
          [ch.id, ch.defaultGender]
        );
      }
      const existingSkills = existingRow.skills_json;
      const hasCustomEffects =
        Array.isArray(existingSkills) &&
        existingSkills.some((sk) => Array.isArray(sk?.effects) && sk.effects.length > 0);
      if (!hasCustomEffects) {
        await pool.query(
          `UPDATE character_definitions SET skills_json = $2::jsonb, updated_at = NOW() WHERE id = $1`,
          [ch.id, JSON.stringify(ch.skills)]
        );
      } else if (ch.id === 'char_ranger' && Array.isArray(existingSkills)) {
        // Safely migrate legacy borrowed Ranger presets to exclusive Ranger VFX presets
        const LEGACY_RANGER_UPGRADE = {
          piercing_arrow: { from: 'ARCANE_BOLT', to: 'PIERCING_ARROW' },
          arrow_rain: { from: 'FROST_TEMPEST', to: 'ARROW_RAIN' },
          evasive_leap: { from: 'CRESCENT_WAVE', to: 'WIND_VAULT' },
          starlight_barrage: { from: 'SHURIKEN_FAN', to: 'STARLIGHT_BARRAGE' },
        };
        let migrated = false;
        const nextSkills = existingSkills.map((sk) => {
          const rule = LEGACY_RANGER_UPGRADE[sk?.slug];
          if (rule && (!sk.vfxPreset || sk.vfxPreset === rule.from || sk.vfxPreset === 'AUTO')) {
            migrated = true;
            return { ...sk, vfxPreset: rule.to };
          }
          return sk;
        });
        if (migrated) {
          await pool.query(
            `UPDATE character_definitions SET skills_json = $2::jsonb, updated_at = NOW() WHERE id = $1`,
            [ch.id, JSON.stringify(nextSkills)]
          );
        }
      }
      const existingWc = existingRow.weapon_config_json;
      if (!existingWc || !Array.isArray(existingWc.allowedPrimaryWeapons) || existingWc.allowedPrimaryWeapons.length === 0) {
        await pool.query(
          `UPDATE character_definitions SET weapon_config_json = $2::jsonb, updated_at = NOW() WHERE id = $1`,
          [ch.id, JSON.stringify(ch.weaponConfig)]
        );
      }
    }
  }

  for (const rawSkin of BUILTIN_CHARACTER_SKINS) {
    const meta = inspectPublicModelMeta(rawSkin.defaultModelPath) || {};
    const sk = sanitizeCharacterSkin({ ...rawSkin, modelMeta: meta });
    await pool.query(
      `INSERT INTO character_skins (
        id, slug, character_id, rarity, is_default, is_enabled,
        name_json, description_json, lore_json, flavor_quote_json, origin_json,
        default_model_path, female_default_model_path, model_meta_json, transform_json, animation_bindings_json,
        ambient_vfx_json, skin_vfx_json, acquisition_json, is_builtin
      ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14::jsonb,$15::jsonb,$16::jsonb,$17::jsonb,$18::jsonb,$19::jsonb,TRUE)
      ON CONFLICT (id) DO NOTHING`,
      [
        sk.id,
        sk.slug,
        sk.characterId,
        sk.rarity,
        sk.isDefault,
        sk.isEnabled,
        JSON.stringify(sk.name),
        JSON.stringify(sk.description),
        JSON.stringify(sk.lore),
        JSON.stringify(sk.flavorQuote),
        JSON.stringify(sk.origin),
        sk.defaultModelPath,
        sk.femaleDefaultModelPath,
        JSON.stringify(sk.modelMeta),
        JSON.stringify(sk.transform),
        JSON.stringify(sk.animationBindings),
        JSON.stringify(sk.ambientVfx),
        JSON.stringify(sk.skinVfx),
        JSON.stringify(sk.acquisition),
      ]
    );
    // Safe one-time upgrade for legacy builtin skins without skin_vfx_json or female_default_model_path
    const existingSk = await pool.query(`SELECT skin_vfx_json, female_default_model_path FROM character_skins WHERE id = $1`, [sk.id]);
    const curVfx = existingSk.rows[0]?.skin_vfx_json;
    if (existingSk.rows.length > 0 && (!curVfx || !curVfx.auraPreset)) {
      await pool.query(
        `UPDATE character_skins SET skin_vfx_json = $2::jsonb, updated_at = NOW() WHERE id = $1`,
        [sk.id, JSON.stringify(sk.skinVfx)]
      );
    }
    if (existingSk.rows.length > 0 && !existingSk.rows[0]?.female_default_model_path && sk.femaleDefaultModelPath) {
      await pool.query(
        `UPDATE character_skins SET female_default_model_path = $2, updated_at = NOW() WHERE id = $1`,
        [sk.id, sk.femaleDefaultModelPath]
      );
    }
  }
}

export async function getCharacterCatalog(pool, { includeDisabled = false } = {}) {
  if (!pool) {
    return {
      characters: BUILTIN_CHARACTERS.map(sanitizeCharacterDefinition),
      skins: BUILTIN_CHARACTER_SKINS.map(sanitizeCharacterSkin),
      version: 1,
    };
  }
  const chRes = await pool.query(
    includeDisabled
      ? `SELECT * FROM character_definitions ORDER BY sort_order ASC, created_at ASC`
      : `SELECT * FROM character_definitions WHERE is_enabled = TRUE ORDER BY sort_order ASC, created_at ASC`
  );
  const skRes = await pool.query(
    includeDisabled
      ? `SELECT * FROM character_skins ORDER BY character_id ASC, is_default DESC, created_at ASC`
      : `SELECT * FROM character_skins WHERE is_enabled = TRUE ORDER BY character_id ASC, is_default DESC, created_at ASC`
  );
  return {
    characters: chRes.rows.map(rowToCharacter),
    skins: skRes.rows.map(rowToSkin),
    version: Date.now(),
  };
}

export async function upsertCharacterDefinition(pool, raw) {
  const ch = sanitizeCharacterDefinition(raw);
  const res = await pool.query(
    `INSERT INTO character_definitions (
      id, slug, archetype, is_enabled, sort_order,
      name_json, title_json, description_json, lore_json,
      icon_blob_sha256, default_skin_id, weapon_config_json, base_stats_json, skills_json, unlock_config_json, is_builtin, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,$16,NOW())
    ON CONFLICT (id) DO UPDATE SET
      slug = EXCLUDED.slug,
      archetype = EXCLUDED.archetype,
      is_enabled = EXCLUDED.is_enabled,
      sort_order = EXCLUDED.sort_order,
      name_json = EXCLUDED.name_json,
      title_json = EXCLUDED.title_json,
      description_json = EXCLUDED.description_json,
      lore_json = EXCLUDED.lore_json,
      icon_blob_sha256 = COALESCE(EXCLUDED.icon_blob_sha256, character_definitions.icon_blob_sha256),
      default_skin_id = EXCLUDED.default_skin_id,
      weapon_config_json = EXCLUDED.weapon_config_json,
      base_stats_json = EXCLUDED.base_stats_json,
      skills_json = EXCLUDED.skills_json,
      unlock_config_json = EXCLUDED.unlock_config_json,
      updated_at = NOW()
    RETURNING *`,
    [
      ch.id,
      ch.slug,
      ch.archetype,
      ch.isEnabled,
      ch.sortOrder,
      JSON.stringify(ch.name),
      JSON.stringify(ch.title),
      JSON.stringify(ch.description),
      JSON.stringify(ch.lore),
      ch.iconBlobSha256,
      ch.defaultSkinId,
      JSON.stringify(ch.weaponConfig),
      JSON.stringify(ch.baseStats),
      JSON.stringify(ch.skills),
      JSON.stringify(ch.unlockConfig),
      ch.isBuiltin,
    ]
  );
  return rowToCharacter(res.rows[0]);
}

export async function toggleCharacterEnabled(pool, id, isEnabled) {
  const res = await pool.query(
    `UPDATE character_definitions SET is_enabled = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [String(id), Boolean(isEnabled)]
  );
  if (res.rowCount === 0) return null;
  return rowToCharacter(res.rows[0]);
}

export async function deleteCharacterDefinition(pool, id) {
  const check = await pool.query(`SELECT is_builtin FROM character_definitions WHERE id = $1`, [String(id)]);
  if (check.rowCount === 0) return { ok: false, error: 'Không tìm thấy nhân vật.' };
  if (check.rows[0].is_builtin) {
    return { ok: false, error: 'Không thể xóa nhân vật mặc định — hãy dùng nút Tắt (Disable) để ẩn khỏi người chơi.' };
  }
  await pool.query(`DELETE FROM character_definitions WHERE id = $1`, [String(id)]);
  return { ok: true };
}

export async function upsertCharacterSkin(pool, raw) {
  const sk = sanitizeCharacterSkin(raw);
  if (!sk.characterId) throw new Error('Thiếu characterId cho skin.');

  if (sk.isDefault) {
    await pool.query(
      `UPDATE character_skins SET is_default = FALSE, updated_at = NOW() WHERE character_id = $1 AND id <> $2`,
      [sk.characterId, sk.id]
    );
  }

  const res = await pool.query(
    `INSERT INTO character_skins (
      id, slug, character_id, rarity, is_default, is_enabled,
      name_json, description_json, lore_json, flavor_quote_json, origin_json,
      icon_blob_sha256, model_blob_sha256, default_model_path, model_meta_json,
      transform_json, animation_bindings_json, ambient_vfx_json, skin_vfx_json, acquisition_json, is_builtin, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14,$15::jsonb,$16::jsonb,$17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb,$21,NOW())
    ON CONFLICT (id) DO UPDATE SET
      slug = EXCLUDED.slug,
      character_id = EXCLUDED.character_id,
      rarity = EXCLUDED.rarity,
      is_default = EXCLUDED.is_default,
      is_enabled = EXCLUDED.is_enabled,
      name_json = EXCLUDED.name_json,
      description_json = EXCLUDED.description_json,
      lore_json = EXCLUDED.lore_json,
      flavor_quote_json = EXCLUDED.flavor_quote_json,
      origin_json = EXCLUDED.origin_json,
      icon_blob_sha256 = COALESCE(EXCLUDED.icon_blob_sha256, character_skins.icon_blob_sha256),
      model_blob_sha256 = COALESCE(EXCLUDED.model_blob_sha256, character_skins.model_blob_sha256),
      default_model_path = EXCLUDED.default_model_path,
      model_meta_json = CASE WHEN jsonb_array_length(COALESCE(EXCLUDED.model_meta_json->'animations','[]'::jsonb)) > 0 THEN EXCLUDED.model_meta_json ELSE character_skins.model_meta_json END,
      transform_json = EXCLUDED.transform_json,
      animation_bindings_json = EXCLUDED.animation_bindings_json,
      ambient_vfx_json = EXCLUDED.ambient_vfx_json,
      skin_vfx_json = EXCLUDED.skin_vfx_json,
      acquisition_json = EXCLUDED.acquisition_json,
      updated_at = NOW()
    RETURNING *`,
    [
      sk.id,
      sk.slug,
      sk.characterId,
      sk.rarity,
      sk.isDefault,
      sk.isEnabled,
      JSON.stringify(sk.name),
      JSON.stringify(sk.description),
      JSON.stringify(sk.lore),
      JSON.stringify(sk.flavorQuote),
      JSON.stringify(sk.origin),
      sk.iconBlobSha256,
      sk.modelBlobSha256,
      sk.defaultModelPath,
      JSON.stringify(sk.modelMeta),
      JSON.stringify(sk.transform),
      JSON.stringify(sk.animationBindings),
      JSON.stringify(sk.ambientVfx),
      JSON.stringify(sk.skinVfx),
      JSON.stringify(sk.acquisition),
      sk.isBuiltin,
    ]
  );

  if (sk.isDefault) {
    await pool.query(
      `UPDATE character_definitions SET default_skin_id = $2, updated_at = NOW() WHERE id = $1`,
      [sk.characterId, sk.id]
    );
  }
  return rowToSkin(res.rows[0]);
}

export async function updateSkinModelBlob(pool, skinId, sha256, modelMeta) {
  const res = await pool.query(
    `UPDATE character_skins
     SET model_blob_sha256 = $2, model_meta_json = $3::jsonb, updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [String(skinId), String(sha256), JSON.stringify(modelMeta || {})]
  );
  if (res.rowCount === 0) return null;
  return rowToSkin(res.rows[0]);
}

export async function updateSkinIconBlob(pool, skinId, sha256) {
  const res = await pool.query(
    `UPDATE character_skins SET icon_blob_sha256 = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [String(skinId), String(sha256)]
  );
  if (res.rowCount === 0) return null;
  return rowToSkin(res.rows[0]);
}

export async function deleteCharacterSkin(pool, id) {
  const check = await pool.query(`SELECT is_default, is_builtin FROM character_skins WHERE id = $1`, [String(id)]);
  if (check.rowCount === 0) return { ok: false, error: 'Không tìm thấy skin.' };
  if (check.rows[0].is_default) {
    return { ok: false, error: 'Không thể xóa skin mặc định của nhân vật.' };
  }
  await pool.query(`DELETE FROM character_skins WHERE id = $1`, [String(id)]);
  return { ok: true };
}

export async function getPlayerCharacterProfile(pool, playerId) {
  const fallback = {
    selectedCharacterId: 'char_swordsman',
    selectedSkins: {
      char_swordsman: 'skin_swordsman_default',
      char_rogue: 'skin_rogue_default',
      char_mage: 'skin_mage_default',
      char_ranger: 'skin_ranger_default',
    },
    selectedGenders: {
      char_swordsman: 'MALE',
      char_rogue: 'MALE',
      char_mage: 'MALE',
      char_ranger: 'FEMALE',
    },
    unlockedCharacterIds: ['char_swordsman', 'char_rogue', 'char_mage', 'char_ranger'],
    unlockedSkinIds: ['skin_swordsman_default', 'skin_rogue_default', 'skin_mage_default', 'skin_ranger_default'],
  };
  if (!pool || !playerId) return fallback;

  const [pRes, uRes, freeChars, freeSkins] = await Promise.all([
    pool.query(`SELECT selected_character_id, selected_skins_json, selected_genders_json FROM players WHERE profile_id = $1`, [String(playerId)]),
    pool.query(`SELECT unlock_type, ref_id FROM player_character_unlocks WHERE player_id = $1`, [String(playerId)]),
    pool.query(`SELECT id, default_gender FROM character_definitions WHERE is_enabled = TRUE AND COALESCE(unlock_config_json->>'mode','FREE') = 'FREE'`),
    pool.query(`SELECT id, character_id, is_default FROM character_skins WHERE is_enabled = TRUE AND (is_default = TRUE OR COALESCE(acquisition_json->>'mode','FREE') = 'FREE')`),
  ]);

  const unlockedChars = new Set(freeChars.rows.map((r) => r.id));
  const unlockedSkins = new Set(freeSkins.rows.map((r) => r.id));
  for (const r of uRes.rows) {
    if (r.unlock_type === 'CHARACTER') unlockedChars.add(r.ref_id);
    if (r.unlock_type === 'SKIN') unlockedSkins.add(r.ref_id);
  }

  const row = pRes.rows[0];
  let selectedCharacterId = row?.selected_character_id || 'char_swordsman';
  // Ensure selected character is currently enabled
  const enabledCheck = await pool.query(`SELECT id FROM character_definitions WHERE id = $1 AND is_enabled = TRUE`, [selectedCharacterId]);
  if (enabledCheck.rowCount === 0) {
    const firstEnabled = await pool.query(`SELECT id FROM character_definitions WHERE is_enabled = TRUE ORDER BY sort_order ASC LIMIT 1`);
    selectedCharacterId = firstEnabled.rows[0]?.id || 'char_swordsman';
  }

  const selectedSkins = row?.selected_skins_json && typeof row.selected_skins_json === 'object' ? { ...row.selected_skins_json } : {};
  for (const s of freeSkins.rows) {
    if (s.is_default && !selectedSkins[s.character_id]) {
      selectedSkins[s.character_id] = s.id;
    }
  }

  const rawGenders = row?.selected_genders_json && typeof row.selected_genders_json === 'object' ? row.selected_genders_json : {};
  const selectedGenders = {};
  for (const c of freeChars.rows) {
    selectedGenders[c.id] = sanitizeCharacterGender(rawGenders[c.id], c.default_gender || 'MALE');
  }
  for (const [k, v] of Object.entries(rawGenders)) {
    if (!selectedGenders[k]) selectedGenders[k] = sanitizeCharacterGender(v, 'MALE');
  }

  return {
    selectedCharacterId,
    selectedSkins,
    selectedGenders,
    unlockedCharacterIds: [...unlockedChars],
    unlockedSkinIds: [...unlockedSkins],
  };
}

export async function selectPlayerCharacter(pool, playerId, characterId) {
  if (!pool || !playerId) return { ok: true, selectedCharacterId: characterId };
  const chRes = await pool.query(`SELECT id, is_enabled, unlock_config_json FROM character_definitions WHERE id = $1`, [String(characterId)]);
  if (chRes.rowCount === 0) return { ok: false, status: 404, error: 'Nhân vật không tồn tại.' };
  if (!chRes.rows[0].is_enabled) {
    return { ok: false, status: 403, error: 'Nhân vật này hiện đang bị Admin tạm tắt.' };
  }
  const mode = chRes.rows[0].unlock_config_json?.mode || 'FREE';
  if (mode !== 'FREE') {
    const uRes = await pool.query(
      `SELECT 1 FROM player_character_unlocks WHERE player_id = $1 AND unlock_type = 'CHARACTER' AND ref_id = $2`,
      [String(playerId), String(characterId)]
    );
    if (uRes.rowCount === 0) {
      return { ok: false, status: 403, error: 'Bạn chưa mở khóa nhân vật này.' };
    }
  }
  await pool.query(`UPDATE players SET selected_character_id = $2 WHERE profile_id = $1`, [String(playerId), String(characterId)]);
  return { ok: true, selectedCharacterId: String(characterId) };
}

export async function selectPlayerSkin(pool, playerId, characterId, skinId) {
  if (!pool || !playerId) return { ok: true, characterId, skinId };
  const skRes = await pool.query(`SELECT id, character_id, is_default, is_enabled, acquisition_json FROM character_skins WHERE id = $1`, [String(skinId)]);
  if (skRes.rowCount === 0) return { ok: false, status: 404, error: 'Skin không tồn tại.' };
  const sk = skRes.rows[0];
  if (sk.character_id !== String(characterId)) {
    return { ok: false, status: 400, error: 'Skin không thuộc nhân vật này.' };
  }
  if (!sk.is_enabled) {
    return { ok: false, status: 403, error: 'Skin này hiện đang bị tắt.' };
  }
  const mode = sk.acquisition_json?.mode || 'FREE';
  if (!sk.is_default && mode !== 'FREE') {
    const uRes = await pool.query(
      `SELECT 1 FROM player_character_unlocks WHERE player_id = $1 AND unlock_type = 'SKIN' AND ref_id = $2`,
      [String(playerId), String(skinId)]
    );
    if (uRes.rowCount === 0) {
      return { ok: false, status: 403, error: 'Bạn chưa sở hữu skin này.' };
    }
  }
  await pool.query(
    `UPDATE players
     SET selected_skins_json = COALESCE(selected_skins_json, '{}'::jsonb) || jsonb_build_object($2::text, $3::text)
     WHERE profile_id = $1`,
    [String(playerId), String(characterId), String(skinId)]
  );
  return { ok: true, characterId: String(characterId), skinId: String(skinId) };
}

export async function selectPlayerGender(pool, playerId, characterId, gender) {
  const cleanGender = sanitizeCharacterGender(gender, 'MALE');
  const charId = String(characterId || '').trim().slice(0, 80);
  if (!charId) return { ok: false, status: 400, error: 'Thiếu characterId.' };
  if (!pool || !playerId) return { ok: true, characterId: charId, gender: cleanGender };
  await pool.query(
    `UPDATE players
     SET selected_genders_json = COALESCE(selected_genders_json, '{}'::jsonb) || jsonb_build_object($2::text, $3::text)
     WHERE profile_id = $1`,
    [String(playerId), charId, cleanGender]
  );
  return { ok: true, characterId: charId, gender: cleanGender };
}

/**
 * Atomic skin purchase (currency) or exchange (items) with SELECT ... FOR UPDATE.
 * Validates location, prevents double-spend / duplicate unlock under concurrent requests.
 */
export async function acquirePlayerSkinAtomic(
  pool,
  { playerId, skinId, method = 'SHOP', location = 'LOCKER', saveMode = 'SOLO', clientGold = null, clientItemBag = null }
) {
  if (!pool) return { ok: false, status: 503, error: 'Database unavailable.' };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Lock player row first to serialize concurrent purchase attempts
    const pRes = await client.query(`SELECT profile_id, selected_skins_json FROM players WHERE profile_id = $1 FOR UPDATE`, [String(playerId)]);
    if (pRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return { ok: false, status: 404, error: 'Không tìm thấy tài khoản người chơi.' };
    }

    const skRes = await client.query(`SELECT * FROM character_skins WHERE id = $1`, [String(skinId)]);
    if (skRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return { ok: false, status: 404, error: 'Skin không tồn tại.' };
    }
    const skin = rowToSkin(skRes.rows[0]);
    if (!skin.isEnabled) {
      await client.query('ROLLBACK');
      return { ok: false, status: 403, error: 'Skin này hiện đang tạm khóa.' };
    }

    // Check already unlocked
    const existingUnlock = await client.query(
      `SELECT 1 FROM player_character_unlocks WHERE player_id = $1 AND unlock_type = 'SKIN' AND ref_id = $2 FOR UPDATE`,
      [String(playerId), skin.id]
    );
    if (existingUnlock.rowCount > 0 || skin.isDefault || skin.acquisition.mode === 'FREE') {
      await client.query('ROLLBACK');
      return { ok: false, status: 409, error: 'Bạn đã sở hữu skin này rồi.' };
    }

    const acq = skin.acquisition;
    if (location && acq.exchangeLocations.length > 0 && !acq.exchangeLocations.includes(location)) {
      await client.query('ROLLBACK');
      return { ok: false, status: 403, error: `Skin này không hỗ trợ giao dịch tại ${location}.` };
    }

    // Lock open-world save row if present (for deducting currency or exchange items)
    const modeSlot = String(saveMode || 'SOLO').toUpperCase() === 'COOP' ? 'coop' : 'solo';
    const saveRes = await client.query(
      `SELECT save_data FROM player_open_world_saves WHERE profile_id = $1 FOR UPDATE`,
      [String(playerId)]
    );
    const hasSaveRow = saveRes.rowCount > 0 && saveRes.rows[0].save_data && typeof saveRes.rows[0].save_data === 'object';
    const saveData = hasSaveRow ? structuredClone(saveRes.rows[0].save_data) : null;
    const slotData = saveData?.[modeSlot] && typeof saveData[modeSlot] === 'object' ? saveData[modeSlot] : saveData;
    const playerObj = slotData?.player && typeof slotData.player === 'object' ? slotData.player : null;

    let remainingGold = playerObj
      ? Math.max(0, Number(playerObj.embers ?? playerObj.gold) || 0)
      : Math.max(0, Number(clientGold) || 0);
    const itemBag = playerObj?.itemBag && typeof playerObj.itemBag === 'object'
      ? { ...playerObj.itemBag }
      : clientItemBag && typeof clientItemBag === 'object'
        ? { ...clientItemBag }
        : {};

    if (method === 'SHOP') {
      if (acq.mode !== 'SHOP' && acq.mode !== 'SHOP_AND_EXCHANGE') {
        await client.query('ROLLBACK');
        return { ok: false, status: 400, error: 'Skin này không mở bán bằng tiền tệ.' };
      }
      const price = Math.max(0, Number(acq.priceAmount) || 0);
      if (remainingGold < price) {
        await client.query('ROLLBACK');
        return { ok: false, status: 400, error: `Không đủ Quang Thạch (cần ${price}, hiện có ${remainingGold}).` };
      }
      remainingGold -= price;
      if (playerObj) {
        playerObj.embers = remainingGold;
        if ('gold' in playerObj) playerObj.gold = remainingGold;
      }
    } else if (method === 'EXCHANGE') {
      if (acq.mode !== 'EXCHANGE' && acq.mode !== 'SHOP_AND_EXCHANGE') {
        await client.query('ROLLBACK');
        return { ok: false, status: 400, error: 'Skin này không hỗ trợ trao đổi vật phẩm.' };
      }
      if (!acq.exchangeCosts || acq.exchangeCosts.length === 0) {
        await client.query('ROLLBACK');
        return { ok: false, status: 400, error: 'Skin chưa cấu hình công thức vật phẩm trao đổi.' };
      }
      for (const cost of acq.exchangeCosts) {
        const owned = Math.max(0, Number(itemBag[cost.itemId]) || 0);
        if (owned < cost.qty) {
          await client.query('ROLLBACK');
          return {
            ok: false,
            status: 400,
            error: `Không đủ vật phẩm trao đổi (${cost.itemId}: cần ${cost.qty}, có ${owned}).`,
          };
        }
      }
      for (const cost of acq.exchangeCosts) {
        const nextQty = Math.max(0, (Number(itemBag[cost.itemId]) || 0) - cost.qty);
        if (nextQty <= 0) delete itemBag[cost.itemId];
        else itemBag[cost.itemId] = nextQty;
      }
      if (playerObj) playerObj.itemBag = itemBag;
    } else {
      await client.query('ROLLBACK');
      return { ok: false, status: 400, error: 'Phương thức giao dịch không hợp lệ.' };
    }

    // Persist updated save if it exists
    if (hasSaveRow && saveData) {
      await client.query(
        `UPDATE player_open_world_saves SET save_data = $2::jsonb, updated_at = NOW() WHERE profile_id = $1`,
        [String(playerId), JSON.stringify(saveData)]
      );
    }

    // Record atomic unlock
    await client.query(
      `INSERT INTO player_character_unlocks (player_id, unlock_type, ref_id, unlocked_via)
       VALUES ($1, 'SKIN', $2, $3)`,
      [String(playerId), skin.id, `${method}:${location}`]
    );

    await client.query('COMMIT');
    return {
      ok: true,
      skinId: skin.id,
      characterId: skin.characterId,
      method,
      remainingGold,
      itemBag,
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    return { ok: false, status: 500, error: err instanceof Error ? err.message : 'Lỗi giao dịch skin.' };
  } finally {
    client.release();
  }
}
