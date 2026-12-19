/**
 * Shared 100% Data-Driven Character Roster, 4-Skill Kit (with Damage Zone Markers),
 * and Character Skin Economy Types & Sanitizers.
 * Used identically by Server (PostgreSQL + 20Hz RoomSim) and Client (Solo + HUD + Admin).
 */

export const CHARACTER_ARCHETYPES = ['SWORDSMAN', 'ROGUE', 'MAGE', 'RANGER', 'GUARDIAN', 'CUSTOM'];

export const CHARACTER_ARCHETYPE_META = {
  SWORDSMAN: {
    label: { vi: 'Kiếm Sĩ', en: 'Swordsman' },
    colorHex: '#f59e0b',
  },
  ROGUE: {
    label: { vi: 'Đạo Chích', en: 'Rogue' },
    colorHex: '#a855f7',
  },
  MAGE: {
    label: { vi: 'Pháp Sư', en: 'Mage' },
    colorHex: '#38bdf8',
  },
  RANGER: {
    label: { vi: 'Cung Thủ', en: 'Ranger' },
    colorHex: '#22c55e',
  },
  GUARDIAN: {
    label: { vi: 'Hộ Vệ', en: 'Guardian' },
    colorHex: '#f97316',
  },
  CUSTOM: {
    label: { vi: 'Tự Định Nghĩa', en: 'Custom' },
    colorHex: '#94a3b8',
  },
};

export const DAMAGE_ZONE_SHAPES = ['CIRCLE', 'CONE', 'BOX', 'RING', 'PROJECTILE', 'SELF_BUFF'];

export const DAMAGE_ZONE_SHAPE_META = {
  CIRCLE: { label: { vi: 'Vòng Tròn (AoE)', en: 'Circle AoE' }, colorHex: '#f59e0b' },
  CONE: { label: { vi: 'Hình Quạt (Chém)', en: 'Cone Cleave' }, colorHex: '#ef4444' },
  BOX: { label: { vi: 'Đường Thẳng / Lướt', en: 'Box / Dash Line' }, colorHex: '#38bdf8' },
  RING: { label: { vi: 'Vòng Nhẫn Nổ', en: 'Shock Ring' }, colorHex: '#a855f7' },
  PROJECTILE: { label: { vi: 'Phóng Đạn / Phi Tiêu', en: 'Projectile Fan' }, colorHex: '#ec4899' },
  SELF_BUFF: { label: { vi: 'Tự Buff / Hào Quang', en: 'Self Buff Aura' }, colorHex: '#22c55e' },
};

export const SKIN_RARITIES = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'];

export const SKIN_ACQUISITION_MODES = ['FREE', 'SHOP', 'EXCHANGE', 'SHOP_AND_EXCHANGE'];

export const SKIN_EXCHANGE_LOCATIONS = ['SHOP', 'EXCHANGE', 'FORGE', 'LOCKER'];

export const SKIN_EXCHANGE_LOCATION_META = {
  SHOP: { label: { vi: 'Cửa Hàng (Shop)', en: 'Shop Tab' } },
  EXCHANGE: { label: { vi: 'Quầy Trao Đổi', en: 'Exchange Counter' } },
  FORGE: { label: { vi: 'Bàn Rèn Cổ', en: 'Ancient Forge' } },
  LOCKER: { label: { vi: 'Kho Nhân Vật (Sảnh)', en: 'Character Locker' } },
};

export const CHARACTER_SKILL_STATUS_TYPES = ['NONE', 'SHIELD_HEAL', 'SPEED_STEALTH', 'ATK_BOOST'];

export const SKILL_EFFECT_TYPES = [
  'INSTANT_DAMAGE',
  'PERSISTENT_DOT',
  'SLOW_ZONE',
  'STUN_ROOT',
  'HEAL_ZONE',
  'BUFF_ZONE',
  'DEBUFF_VULNERABLE',
  'KNOCKBACK_PULL',
];

export const SKILL_EFFECT_TYPE_META = {
  INSTANT_DAMAGE: {
    label: { vi: 'Sát Thương Tức Thì', en: 'Instant Damage' },
    shortLabel: { vi: 'Sát thương', en: 'Damage' },
    colorHex: '#f59e0b',
    defaultTeam: 'ENEMY',
    defaultStyle: 'SHOCKWAVE',
  },
  PERSISTENT_DOT: {
    label: { vi: 'Vùng Mất Máu Từ Từ (DoT)', en: 'Persistent DoT Zone' },
    shortLabel: { vi: 'Đốt / Độc', en: 'DoT' },
    colorHex: '#a855f7',
    defaultTeam: 'ENEMY',
    defaultStyle: 'POISON_CLOUD',
  },
  SLOW_ZONE: {
    label: { vi: 'Vùng Làm Chậm', en: 'Slow Zone' },
    shortLabel: { vi: 'Làm chậm', en: 'Slow' },
    colorHex: '#38bdf8',
    defaultTeam: 'ENEMY',
    defaultStyle: 'FROST_FIELD',
  },
  STUN_ROOT: {
    label: { vi: 'Vùng Trói Chân / Khống Chế', en: 'Root / Stun Zone' },
    shortLabel: { vi: 'Trói chân', en: 'Root' },
    colorHex: '#f43f5e',
    defaultTeam: 'ENEMY',
    defaultStyle: 'CURSE_SIGIL',
  },
  HEAL_ZONE: {
    label: { vi: 'Vùng Hồi Máu (Đồng Đội)', en: 'Ally Healing Zone' },
    shortLabel: { vi: 'Hồi máu', en: 'Heal' },
    colorHex: '#22c55e',
    defaultTeam: 'ALLY',
    defaultStyle: 'HEAL_SANCTUARY',
  },
  BUFF_ZONE: {
    label: { vi: 'Vùng Tăng Sức Mạnh (Buff)', en: 'Ally Buff Zone' },
    shortLabel: { vi: 'Buff', en: 'Buff' },
    colorHex: '#eab308',
    defaultTeam: 'ALLY',
    defaultStyle: 'BUFF_BANNER',
  },
  DEBUFF_VULNERABLE: {
    label: { vi: 'Vùng Phá Giáp / Suy Yếu', en: 'Vulnerability Debuff' },
    shortLabel: { vi: 'Phá giáp', en: 'Vulnerable' },
    colorHex: '#ec4899',
    defaultTeam: 'ENEMY',
    defaultStyle: 'CURSE_SIGIL',
  },
  KNOCKBACK_PULL: {
    label: { vi: 'Vùng Đẩy Lùi / Hút Gom', en: 'Knockback / Vortex Pull' },
    shortLabel: { vi: 'Đẩy / Hút', en: 'Pull/Push' },
    colorHex: '#818cf8',
    defaultTeam: 'ENEMY',
    defaultStyle: 'VORTEX_WELL',
  },
};

export const SKILL_TARGET_TEAMS = ['ENEMY', 'ALLY', 'SELF', 'ALL'];

export const SKILL_TARGET_TEAM_META = {
  ENEMY: { label: { vi: 'Kẻ Địch', en: 'Enemies' }, colorHex: '#ef4444' },
  ALLY: { label: { vi: 'Đồng Đội & Bản Thân', en: 'Allies & Self' }, colorHex: '#22c55e' },
  SELF: { label: { vi: 'Chỉ Bản Thân', en: 'Self Only' }, colorHex: '#38bdf8' },
  ALL: { label: { vi: 'Tất Cả Trong Vùng', en: 'Everyone in Zone' }, colorHex: '#f59e0b' },
};

export const SKILL_BUFF_STATS = ['SPEED', 'ATK', 'DAMAGE_REDUCTION', 'STAMINA_REGEN'];

export const SKILL_BUFF_STAT_META = {
  SPEED: { label: { vi: 'Tốc Chạy', en: 'Move Speed' }, shortLabel: { vi: 'Tốc chạy', en: 'Speed' }, colorHex: '#38bdf8' },
  ATK: { label: { vi: 'Sát Thương (ATK)', en: 'Attack Power' }, shortLabel: { vi: '+ATK', en: '+ATK' }, colorHex: '#f59e0b' },
  DAMAGE_REDUCTION: { label: { vi: 'Giảm Sát Thương (Giáp)', en: 'Damage Reduction' }, shortLabel: { vi: 'Giáp', en: 'Shield' }, colorHex: '#22c55e' },
  STAMINA_REGEN: { label: { vi: 'Hồi Thể Lực', en: 'Stamina Regen' }, shortLabel: { vi: 'Thể lực', en: 'Stamina' }, colorHex: '#a855f7' },
};

export const SKILL_FIELD_VFX_STYLES = [
  'AUTO',
  'FROST_FIELD',
  'POISON_CLOUD',
  'FLAME_GROUND',
  'HEAL_SANCTUARY',
  'BUFF_BANNER',
  'VORTEX_WELL',
  'SHOCKWAVE',
  'CURSE_SIGIL',
];

export const SKILL_FIELD_VFX_STYLE_META = {
  AUTO: { label: { vi: 'Tự Động Theo Hiệu Ứng', en: 'Auto (By Effect Type)' } },
  FROST_FIELD: { label: { vi: 'Trận Băng Tinh Thể', en: 'Crystalline Frost Field' } },
  POISON_CLOUD: { label: { vi: 'Đám Mây Độc Dược', en: 'Toxic Poison Cloud' } },
  FLAME_GROUND: { label: { vi: 'Mặt Đất Rực Cháy', en: 'Blazing Flame Ground' } },
  HEAL_SANCTUARY: { label: { vi: 'Thánh Vực Hồi Phục', en: 'Healing Sanctuary' } },
  BUFF_BANNER: { label: { vi: 'Hào Quang Chiến Kỳ', en: 'Radiant Buff Aura' } },
  VORTEX_WELL: { label: { vi: 'Hố Xoáy Hấp Dẫn', en: 'Gravity Vortex Well' } },
  SHOCKWAVE: { label: { vi: 'Sóng Xung Kích', en: 'Impact Shockwave' } },
  CURSE_SIGIL: { label: { vi: 'Ấn Chú Suy Yếu', en: 'Curse Hex Sigil' } },
};

export function resolveFieldVfxStyle(effect) {
  const raw = String(effect?.vfxStyle || 'AUTO').toUpperCase();
  if (raw && raw !== 'AUTO' && SKILL_FIELD_VFX_STYLES.includes(raw)) return raw;
  const meta = SKILL_EFFECT_TYPE_META[effect?.effectType];
  return meta?.defaultStyle || 'SHOCKWAVE';
}

export function sanitizeBuffStats(raw, fallbackStats = ['SPEED', 'ATK']) {
  if (raw === 'ALL') return [...SKILL_BUFF_STATS];
  if (Array.isArray(raw)) {
    const cleaned = [];
    for (const item of raw) {
      const u = String(item || '').toUpperCase().trim();
      if (u === 'ALL') return [...SKILL_BUFF_STATS];
      if (SKILL_BUFF_STATS.includes(u) && !cleaned.includes(u)) {
        cleaned.push(u);
      }
    }
    return cleaned.length > 0 ? cleaned : [...fallbackStats];
  }
  return [...fallbackStats];
}

export const SKILL_VFX_PRESETS = [
  'NONE',
  'AUTO',
  'BLADE_DASH',
  'BLADE_WHIRLWIND',
  'CRESCENT_WAVE',
  'HOLY_SLAM',
  'SHADOW_LUNGE',
  'SHURIKEN_FAN',
  'TWIN_FLURRY',
  'SHADOW_VEIL',
  'ARCANE_BOLT',
  'ARCANE_NOVA',
  'FROST_TEMPEST',
  'BLINK_SURGE',
];

export const SKILL_VFX_PRESET_META = {
  NONE: { label: { vi: 'Chỉ dùng VFX của file .GLB (Tắt VFX hệ thống)', en: 'GLB Built-in VFX Only (No System VFX)' } },
  AUTO: { label: { vi: 'Tự Động Theo Kỹ Năng (VFX Hệ Thống)', en: 'Auto System VFX (By Skill Shape)' } },
  BLADE_DASH: { label: { vi: 'Trảm Lướt Kiếm Ảnh', en: 'Blade Dash Slash' } },
  BLADE_WHIRLWIND: { label: { vi: 'Lốc Xoáy Quang Kiếm', en: 'Radiant Blade Whirlwind' } },
  CRESCENT_WAVE: { label: { vi: 'Kiếm Khí Trăng Khuyết', en: 'Crescent Blade Wave' } },
  HOLY_SLAM: { label: { vi: 'Thánh Kiếm Giáng Trần', en: 'Holy Sword Slam' } },
  SHADOW_LUNGE: { label: { vi: 'Ám Ảnh Đột Kích', en: 'Shadow Lunge' } },
  SHURIKEN_FAN: { label: { vi: 'Phi Tiêu Bóng Tối', en: 'Throwing Shuriken Fan' } },
  TWIN_FLURRY: { label: { vi: 'Vũ Điệu Song Đao', en: 'Twin Dagger Flurry' } },
  SHADOW_VEIL: { label: { vi: 'Sương Mù Ẩn Thân', en: 'Shadow Smoke Veil' } },
  ARCANE_BOLT: { label: { vi: 'Cầu Ma Pháp Tinh Vân', en: 'Astral Magic Bolts' } },
  ARCANE_NOVA: { label: { vi: 'Vòng Ấn Bùng Nổ', en: 'Arcane Rune Nova' } },
  FROST_TEMPEST: { label: { vi: 'Bão Băng Tinh Thể', en: 'Crystalline Frost Tempest' } },
  BLINK_SURGE: { label: { vi: 'Dịch Chuyển Thời Không', en: 'Dimensional Blink Surge' } },
};

export function resolveSkillVfxPreset(skill) {
  const raw = String(skill?.vfxPreset || 'AUTO').toUpperCase();
  if (raw === 'NONE') return null;
  if (raw && raw !== 'AUTO' && SKILL_VFX_PRESETS.includes(raw)) return raw;
  const slug = String(skill?.slug || skill?.id || '').toLowerCase();
  if (slug.includes('shuriken') || slug.includes('dagger') || slug.includes('kunai')) return 'SHURIKEN_FAN';
  if (slug.includes('astral_bolt') || slug.includes('fireball') || slug.includes('magic_bolt')) return 'ARCANE_BOLT';
  if (slug.includes('arcane_nova') || slug.includes('nova')) return 'ARCANE_NOVA';
  if (slug.includes('frost') || slug.includes('blizzard') || slug.includes('ice')) return 'FROST_TEMPEST';
  if (slug.includes('blink') || slug.includes('teleport')) return 'BLINK_SURGE';
  if (slug.includes('shadow_lunge') || slug.includes('lunge')) return 'SHADOW_LUNGE';
  if (slug.includes('flurry') || slug.includes('twin_blade')) return 'TWIN_FLURRY';
  if (slug.includes('veil') || slug.includes('smoke')) return 'SHADOW_VEIL';
  if (slug.includes('whirlwind')) return 'BLADE_WHIRLWIND';
  if (slug.includes('crescent') || slug.includes('wave')) return 'CRESCENT_WAVE';
  if (slug.includes('slam') || slug.includes('aegis')) return 'HOLY_SLAM';
  if (slug.includes('dash') || slug.includes('cleave')) return 'BLADE_DASH';
  const shape = String(skill?.damageZones?.[0]?.shape || 'CIRCLE').toUpperCase();
  if (shape === 'PROJECTILE') return 'ARCANE_BOLT';
  if (shape === 'CONE') return 'CRESCENT_WAVE';
  if (shape === 'BOX') return 'BLADE_DASH';
  if (shape === 'RING') return 'ARCANE_NOVA';
  if (shape === 'SELF_BUFF') return 'SHADOW_VEIL';
  return 'HOLY_SLAM';
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function num(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(clamp(n, min, max) * 1000) / 1000;
}

function cleanHex(raw, fallback) {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return fallback;
}

export function sanitizeLocalized(raw, fallbackVi = '', fallbackEn = '') {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const vi = typeof obj.vi === 'string' ? obj.vi.trim().slice(0, 1200) : String(fallbackVi || '').slice(0, 1200);
  const en = typeof obj.en === 'string' ? obj.en.trim().slice(0, 1200) : String(fallbackEn || vi || '').slice(0, 1200);
  return { vi: vi || en || fallbackVi, en: en || vi || fallbackEn };
}

export function sanitizeSlug(raw, fallback = 'entry') {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return s || fallback;
}

export function sanitizeDamageZone(raw, index = 0) {
  const z = raw && typeof raw === 'object' ? raw : {};
  const shape = DAMAGE_ZONE_SHAPES.includes(String(z.shape || '').toUpperCase())
    ? String(z.shape).toUpperCase()
    : 'CIRCLE';
  const radius = num(z.radius, 2.8, 0.3, 18);
  const innerRadius = num(z.innerRadius, 0, 0, Math.max(0, radius - 0.2));
  return {
    nodeName: String(z.nodeName || `DMG_ZONE_${index + 1}`).trim().slice(0, 80),
    shape,
    radius,
    innerRadius,
    angleDeg: num(z.angleDeg, shape === 'CONE' ? 95 : shape === 'PROJECTILE' ? 35 : 360, 5, 360),
    width: num(z.width, shape === 'BOX' ? 2.0 : radius, 0.3, 16),
    length: num(z.length, shape === 'BOX' ? 4.2 : shape === 'PROJECTILE' ? 12.0 : radius, 0.5, 28),
    offsetX: num(z.offsetX, 0, -10, 10),
    offsetY: num(z.offsetY, 0.75, -2, 6),
    offsetZ: num(z.offsetZ, shape === 'BOX' ? 2.0 : 0, -10, 16),
    hitTimeSec: num(z.hitTimeSec, 0.28, 0.02, 4.0),
    damageMult: num(z.damageMult, 1.4, 0.1, 8.0),
    knockback: num(z.knockback, 2.2, 0, 15),
    projectileCount: Math.round(num(z.projectileCount, shape === 'PROJECTILE' ? 3 : 1, 1, 12)),
    projectileSpeed: num(z.projectileSpeed, 18, 4, 45),
  };
}

export function sanitizeSkillEffect(raw, index = 0) {
  const e = raw && typeof raw === 'object' ? raw : {};
  const effectType = SKILL_EFFECT_TYPES.includes(String(e.effectType || '').toUpperCase())
    ? String(e.effectType).toUpperCase()
    : 'INSTANT_DAMAGE';
  const meta = SKILL_EFFECT_TYPE_META[effectType] || SKILL_EFFECT_TYPE_META.INSTANT_DAMAGE;
  const targetTeam = SKILL_TARGET_TEAMS.includes(String(e.targetTeam || '').toUpperCase())
    ? String(e.targetTeam).toUpperCase()
    : meta.defaultTeam;
  const shape = DAMAGE_ZONE_SHAPES.includes(String(e.shape || '').toUpperCase())
    ? String(e.shape).toUpperCase()
    : effectType === 'BUFF_ZONE' || effectType === 'HEAL_ZONE'
      ? 'CIRCLE'
      : 'CIRCLE';
  const radius = num(e.radius, 3.2, 0.3, 18);
  const innerRadius = num(e.innerRadius, 0, 0, Math.max(0, radius - 0.2));
  const isPersistentDefault =
    effectType === 'PERSISTENT_DOT' ||
    effectType === 'SLOW_ZONE' ||
    effectType === 'HEAL_ZONE' ||
    effectType === 'BUFF_ZONE';
  const durationSec = num(e.durationSec, isPersistentDefault ? 4.0 : 0, 0, 20);
  const tickIntervalSec = num(e.tickIntervalSec, durationSec > 0 ? 0.75 : 0.5, 0.2, 5.0);
  const inferredBuffs = [];
  if (Number(e.speedMult) > 1.01) inferredBuffs.push('SPEED');
  if (Number(e.atkMult) > 1.01) inferredBuffs.push('ATK');
  if (Number(e.damageReductionPct) > 0.01) inferredBuffs.push('DAMAGE_REDUCTION');
  if (Number(e.staminaRegenMult) > 1.01) inferredBuffs.push('STAMINA_REGEN');
  const buffStats = sanitizeBuffStats(
    e.buffStats,
    inferredBuffs.length > 0 ? inferredBuffs : ['SPEED', 'ATK']
  );

  return {
    id: String(e.id || `eff_${index + 1}_${effectType.toLowerCase()}`).trim().slice(0, 80),
    effectType,
    targetTeam,
    shape,
    radius,
    innerRadius,
    width: num(e.width, shape === 'BOX' ? 2.2 : radius, 0.3, 16),
    length: num(e.length, shape === 'BOX' ? 4.4 : shape === 'PROJECTILE' ? 12.0 : radius, 0.5, 28),
    angleDeg: num(e.angleDeg, shape === 'CONE' ? 95 : shape === 'PROJECTILE' ? 35 : 360, 5, 360),
    offsetX: num(e.offsetX, 0, -10, 10),
    offsetY: num(e.offsetY, 0.6, -2, 6),
    offsetZ: num(e.offsetZ, shape === 'BOX' ? 2.0 : 0, -10, 16),
    delaySec: num(e.delaySec ?? e.hitTimeSec, 0.24, 0, 4.0),
    durationSec,
    tickIntervalSec,
    followCaster: Boolean(e.followCaster ?? (shape === 'SELF_BUFF')),
    damageMult: num(
      e.damageMult,
      effectType === 'INSTANT_DAMAGE' ? 1.45 : effectType === 'PERSISTENT_DOT' ? 0.45 : 0,
      0,
      8.0
    ),
    knockback: num(
      e.knockback,
      effectType === 'KNOCKBACK_PULL' ? -4.5 : effectType === 'INSTANT_DAMAGE' ? 2.2 : 0,
      -15,
      15
    ),
    healPct: num(e.healPct, effectType === 'HEAL_ZONE' ? 0.06 : 0, 0, 0.6),
    slowPct: num(e.slowPct, effectType === 'SLOW_ZONE' ? 0.45 : 0, 0, 0.85),
    buffStats,
    speedMult: num(e.speedMult, effectType === 'BUFF_ZONE' ? 1.25 : 1.0, 0.5, 2.2),
    atkMult: num(e.atkMult, effectType === 'BUFF_ZONE' ? 1.22 : 1.0, 0.5, 2.5),
    damageReductionPct: num(e.damageReductionPct, effectType === 'BUFF_ZONE' ? 0.2 : 0, 0, 0.65),
    staminaRegenMult: num(e.staminaRegenMult, effectType === 'BUFF_ZONE' ? 1.5 : 1.0, 1.0, 3.0),
    vulnerablePct: num(e.vulnerablePct, effectType === 'DEBUFF_VULNERABLE' ? 0.3 : 0, 0, 0.85),
    statusDurationSec: num(
      e.statusDurationSec,
      effectType === 'STUN_ROOT' ? 1.8 : effectType === 'DEBUFF_VULNERABLE' ? 4.0 : 2.5,
      0.3,
      15
    ),
    projectileCount: Math.round(num(e.projectileCount, shape === 'PROJECTILE' ? 3 : 1, 1, 12)),
    projectileSpeed: num(e.projectileSpeed, 18, 4, 45),
    vfxEnabled: e.vfxEnabled !== undefined ? Boolean(e.vfxEnabled) : true,
    vfxColorHex: e.vfxColorHex ? cleanHex(e.vfxColorHex, '') : '',
    vfxStyle: SKILL_FIELD_VFX_STYLES.includes(String(e.vfxStyle || '').toUpperCase())
      ? String(e.vfxStyle).toUpperCase()
      : 'AUTO',
  };
}

export function createPresetSkillEffect(effectType = 'INSTANT_DAMAGE', index = 0) {
  const presets = {
    INSTANT_DAMAGE: {
      effectType: 'INSTANT_DAMAGE',
      targetTeam: 'ENEMY',
      shape: 'CIRCLE',
      radius: 3.4,
      delaySec: 0.25,
      durationSec: 0,
      damageMult: 1.5,
      knockback: 2.5,
      vfxStyle: 'SHOCKWAVE',
    },
    PERSISTENT_DOT: {
      effectType: 'PERSISTENT_DOT',
      targetTeam: 'ENEMY',
      shape: 'CIRCLE',
      radius: 3.8,
      offsetZ: 2.2,
      delaySec: 0.3,
      durationSec: 4.5,
      tickIntervalSec: 0.75,
      damageMult: 0.45,
      vfxColorHex: '#a855f7',
      vfxStyle: 'POISON_CLOUD',
    },
    SLOW_ZONE: {
      effectType: 'SLOW_ZONE',
      targetTeam: 'ENEMY',
      shape: 'CIRCLE',
      radius: 4.2,
      offsetZ: 2.5,
      delaySec: 0.3,
      durationSec: 4.5,
      tickIntervalSec: 0.6,
      slowPct: 0.48,
      damageMult: 0.22,
      statusDurationSec: 1.5,
      vfxColorHex: '#38bdf8',
      vfxStyle: 'FROST_FIELD',
    },
    STUN_ROOT: {
      effectType: 'STUN_ROOT',
      targetTeam: 'ENEMY',
      shape: 'CIRCLE',
      radius: 3.5,
      delaySec: 0.25,
      durationSec: 0,
      damageMult: 0.65,
      statusDurationSec: 2.0,
      vfxColorHex: '#f43f5e',
      vfxStyle: 'CURSE_SIGIL',
    },
    HEAL_ZONE: {
      effectType: 'HEAL_ZONE',
      targetTeam: 'ALLY',
      shape: 'CIRCLE',
      radius: 4.2,
      delaySec: 0.2,
      durationSec: 4.5,
      tickIntervalSec: 0.9,
      healPct: 0.06,
      vfxColorHex: '#22c55e',
      vfxStyle: 'HEAL_SANCTUARY',
    },
    BUFF_ZONE: {
      effectType: 'BUFF_ZONE',
      targetTeam: 'ALLY',
      shape: 'CIRCLE',
      radius: 4.2,
      delaySec: 0.2,
      durationSec: 5.0,
      tickIntervalSec: 0.75,
      buffStats: ['SPEED', 'ATK'],
      speedMult: 1.28,
      atkMult: 1.22,
      damageReductionPct: 0.2,
      staminaRegenMult: 1.5,
      statusDurationSec: 2.5,
      vfxColorHex: '#eab308',
      vfxStyle: 'BUFF_BANNER',
    },
    DEBUFF_VULNERABLE: {
      effectType: 'DEBUFF_VULNERABLE',
      targetTeam: 'ENEMY',
      shape: 'RING',
      radius: 4.4,
      innerRadius: 0.4,
      delaySec: 0.28,
      durationSec: 0,
      vulnerablePct: 0.3,
      statusDurationSec: 4.5,
      vfxColorHex: '#ec4899',
      vfxStyle: 'CURSE_SIGIL',
    },
    KNOCKBACK_PULL: {
      effectType: 'KNOCKBACK_PULL',
      targetTeam: 'ENEMY',
      shape: 'CIRCLE',
      radius: 4.6,
      offsetZ: 2.5,
      delaySec: 0.25,
      durationSec: 2.5,
      tickIntervalSec: 0.5,
      knockback: -4.5,
      damageMult: 0.25,
      vfxColorHex: '#818cf8',
      vfxStyle: 'VORTEX_WELL',
    },
  };
  return sanitizeSkillEffect(presets[effectType] || presets.INSTANT_DAMAGE, index);
}

export function sanitizeCharacterSkill(raw, slotIndex = 1) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const slot = Math.round(clamp(Number(s.slot) || slotIndex, 1, 4));
  const slug = sanitizeSlug(s.slug || s.id || `skill_${slot}`, `skill_${slot}`);
  const zonesRaw = Array.isArray(s.damageZones) && s.damageZones.length > 0
    ? s.damageZones
    : [sanitizeDamageZone({ nodeName: `DMG_ZONE_Skill${slot}`, shape: 'CIRCLE', radius: 3.0 }, 0)];
  let damageZones = zonesRaw.slice(0, 6).map((z, idx) => sanitizeDamageZone(z, idx));
  const se = s.statusEffect && typeof s.statusEffect === 'object' ? s.statusEffect : null;
  const statusType = se && CHARACTER_SKILL_STATUS_TYPES.includes(se.type) ? se.type : 'NONE';
  const normalizedStatusEffect =
    statusType === 'NONE'
      ? null
      : {
          type: statusType,
          healPct: num(se.healPct, 0, 0, 0.6),
          speedMult: num(se.speedMult, 1, 0.5, 2.2),
          atkMult: num(se.atkMult, 1, 0.5, 2.5),
          durationSec: num(se.durationSec, 3.5, 0.5, 15),
        };

  // Dynamic multi-effect stack (1..6 effects). Auto-migrates legacy damageZones + statusEffect if absent.
  let effects = [];
  if (Array.isArray(s.effects) && s.effects.length > 0) {
    effects = s.effects.slice(0, 6).map((eff, idx) => sanitizeSkillEffect(eff, idx));
    // Keep damageZones[0] mirrored from the first effect for legacy UI/GLB compatibility
    const e0 = effects[0];
    damageZones = [
      sanitizeDamageZone(
        {
          nodeName: damageZones[0]?.nodeName || `DMG_ZONE_Skill${slot}`,
          shape: e0.shape,
          radius: e0.radius,
          innerRadius: e0.innerRadius,
          angleDeg: e0.angleDeg,
          width: e0.width,
          length: e0.length,
          offsetX: e0.offsetX,
          offsetY: e0.offsetY,
          offsetZ: e0.offsetZ,
          hitTimeSec: e0.delaySec,
          damageMult: Math.max(0.1, e0.damageMult || 1.0),
          knockback: Math.max(0, e0.knockback || 0),
          projectileCount: e0.projectileCount,
          projectileSpeed: e0.projectileSpeed,
        },
        0
      ),
      ...damageZones.slice(1),
    ];
  } else {
    for (let i = 0; i < damageZones.length; i++) {
      const z = damageZones[i];
      if (z.shape === 'SELF_BUFF') continue;
      effects.push(
        sanitizeSkillEffect(
          {
            id: `eff_${slot}_${i + 1}`,
            effectType: 'INSTANT_DAMAGE',
            targetTeam: 'ENEMY',
            shape: z.shape,
            radius: z.radius,
            innerRadius: z.innerRadius,
            width: z.width,
            length: z.length,
            angleDeg: z.angleDeg,
            offsetX: z.offsetX,
            offsetY: z.offsetY,
            offsetZ: z.offsetZ,
            delaySec: z.hitTimeSec,
            durationSec: 0,
            damageMult: z.damageMult,
            knockback: z.knockback,
            projectileCount: z.projectileCount,
            projectileSpeed: z.projectileSpeed,
          },
          effects.length
        )
      );
    }
    if (normalizedStatusEffect) {
      if (normalizedStatusEffect.healPct > 0) {
        effects.push(
          sanitizeSkillEffect(
            {
              id: `eff_${slot}_heal`,
              effectType: 'HEAL_ZONE',
              targetTeam: 'ALLY',
              shape: 'CIRCLE',
              radius: 3.6,
              delaySec: 0.12,
              durationSec: 0,
              healPct: normalizedStatusEffect.healPct,
              vfxColorHex: '#22c55e',
              vfxStyle: 'HEAL_SANCTUARY',
            },
            effects.length
          )
        );
      }
      if (normalizedStatusEffect.speedMult > 1.01 || normalizedStatusEffect.atkMult > 1.01) {
        const stats = [];
        if (normalizedStatusEffect.speedMult > 1.01) stats.push('SPEED');
        if (normalizedStatusEffect.atkMult > 1.01) stats.push('ATK');
        effects.push(
          sanitizeSkillEffect(
            {
              id: `eff_${slot}_buff`,
              effectType: 'BUFF_ZONE',
              targetTeam: 'ALLY',
              shape: 'SELF_BUFF',
              radius: 3.6,
              delaySec: 0.1,
              durationSec: 0,
              followCaster: true,
              buffStats: stats,
              speedMult: normalizedStatusEffect.speedMult,
              atkMult: normalizedStatusEffect.atkMult,
              statusDurationSec: normalizedStatusEffect.durationSec,
              vfxColorHex: '#eab308',
              vfxStyle: 'BUFF_BANNER',
            },
            effects.length
          )
        );
      }
    }
    if (effects.length === 0) {
      effects.push(createPresetSkillEffect('INSTANT_DAMAGE', 0));
    }
  }

  return {
    slot,
    id: String(s.id || `csk_${slug}_${slot}`).trim().slice(0, 80),
    slug,
    name: sanitizeLocalized(s.name, `Kỹ Năng ${slot}`, `Skill ${slot}`),
    description: sanitizeLocalized(s.description, 'Kỹ năng chủ động của nhân vật.', 'Active character skill.'),
    clip: String(s.clip || `Skill_${slot}`).trim().slice(0, 80),
    staminaCost: Math.round(num(s.staminaCost, 24, 0, 100)),
    cooldownSec: num(s.cooldownSec, 5.0, 0.5, 60),
    castTimeSec: num(s.castTimeSec, 0.65, 0.15, 3.0),
    dashDistance: num(s.dashDistance, 0, -8, 12),
    vfxColorHex: cleanHex(s.vfxColorHex, '#38bdf8'),
    vfxPreset: SKILL_VFX_PRESETS.includes(String(s.vfxPreset || '').toUpperCase())
      ? String(s.vfxPreset).toUpperCase()
      : 'AUTO',
    statusEffect: normalizedStatusEffect,
    damageZones,
    effects,
  };
}

export function ensureFourCharacterSkills(rawSkills) {
  const list = Array.isArray(rawSkills) ? rawSkills : [];
  const bySlot = new Map();
  list.forEach((raw, idx) => {
    const sk = sanitizeCharacterSkill(raw, idx + 1);
    if (!bySlot.has(sk.slot)) bySlot.set(sk.slot, sk);
  });
  const out = [];
  for (let slot = 1; slot <= 4; slot++) {
    if (bySlot.has(slot)) {
      out.push(bySlot.get(slot));
    } else {
      out.push(sanitizeCharacterSkill({ slot, slug: `skill_${slot}`, clip: `Skill_${slot}` }, slot));
    }
  }
  return out;
}

export function sanitizeCharacterBaseStats(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  return {
    maxHp: Math.round(num(b.maxHp, 100, 40, 500)),
    baseAtk: Math.round(num(b.baseAtk, 18, 4, 200)),
    baseDef: Math.round(num(b.baseDef, 5, 0, 100)),
    moveSpeed: num(b.moveSpeed, 7.2, 3.5, 14),
    critRate: num(b.critRate, 0.12, 0, 0.9),
    critMult: num(b.critMult, 1.5, 1.1, 3.5),
    maxStamina: Math.round(num(b.maxStamina, 100, 40, 300)),
    staminaRegenPerSec: num(b.staminaRegenPerSec, 22, 5, 80),
    dodgeCost: Math.round(num(b.dodgeCost, 25, 5, 60)),
    baseInventorySlots: Math.round(num(b.baseInventorySlots, 16, 4, 64)),
  };
}

export function sanitizeSkinAcquisition(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const mode = SKIN_ACQUISITION_MODES.includes(a.mode) ? a.mode : 'FREE';
  const exchangeCosts = Array.isArray(a.exchangeCosts)
    ? a.exchangeCosts
        .filter((c) => c && typeof c === 'object' && String(c.itemId || '').trim())
        .slice(0, 6)
        .map((c) => ({
          itemId: String(c.itemId).trim().slice(0, 80),
          qty: Math.max(1, Math.round(num(c.qty, 1, 1, 9999))),
        }))
    : [];
  const rawLocs = Array.isArray(a.exchangeLocations)
    ? a.exchangeLocations.filter((l) => SKIN_EXCHANGE_LOCATIONS.includes(l))
    : [];
  const exchangeLocations =
    rawLocs.length > 0
      ? [...new Set(rawLocs)]
      : mode === 'EXCHANGE'
        ? ['EXCHANGE', 'LOCKER']
        : mode === 'SHOP'
          ? ['SHOP', 'LOCKER']
          : mode === 'SHOP_AND_EXCHANGE'
            ? ['SHOP', 'EXCHANGE', 'LOCKER']
            : ['LOCKER'];

  return {
    mode,
    currencyId: String(a.currencyId || 'currency_lumina_shard').trim().slice(0, 80),
    priceAmount: Math.max(0, Math.round(num(a.priceAmount, 0, 0, 999999))),
    exchangeCosts,
    exchangeLocations,
    stationAssetIds: Array.isArray(a.stationAssetIds)
      ? a.stationAssetIds.map((x) => String(x).trim()).filter(Boolean).slice(0, 16)
      : [],
  };
}

export function sanitizeSkinAnimationBindings(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const str = (k, fb) => String(b[k] ?? fb).trim().slice(0, 80);
  return {
    idle: str('idle', 'idle'),
    walk: str('walk', 'walk'),
    run: str('run', 'run'),
    dodge: str('dodge', 'dodge'),
    hurt: str('hurt', 'hurt'),
    death: str('death', 'death'),
    skill1: str('skill1', 'Skill_1'),
    skill2: str('skill2', 'Skill_2'),
    skill3: str('skill3', 'Skill_3'),
    skill4: str('skill4', 'Skill_4'),
  };
}

export function sanitizeSkinTransform(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  return {
    scale: num(t.scale, 1.0, 0.35, 2.5),
    offsetY: num(t.offsetY, 0.0, -1.5, 2.0),
    rotationYDeg: num(t.rotationYDeg, 0.0, -180, 180),
    tintHex: t.tintHex ? cleanHex(t.tintHex, '') : '',
    emissiveHex: t.emissiveHex ? cleanHex(t.emissiveHex, '') : '',
  };
}

export function sanitizeCharacterDefinition(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const slug = sanitizeSlug(r.slug || r.id || r.name?.en || 'character', 'character');
  const id = String(r.id || `char_${slug}`).trim().slice(0, 80);
  const archetype = CHARACTER_ARCHETYPES.includes(r.archetype) ? r.archetype : 'CUSTOM';
  return {
    id,
    slug,
    archetype,
    isEnabled: r.isEnabled !== undefined ? Boolean(r.isEnabled) : true,
    sortOrder: Math.round(num(r.sortOrder, 0, -999, 9999)),
    name: sanitizeLocalized(r.name, 'Nhân Vật Mới', 'New Character'),
    title: sanitizeLocalized(r.title, 'Lữ Khách Lumina', 'Lumina Wayfarer'),
    description: sanitizeLocalized(r.description, '', ''),
    lore: sanitizeLocalized(r.lore, '', ''),
    iconBlobSha256: r.iconBlobSha256 ? String(r.iconBlobSha256).trim() : null,
    iconUrl: String(r.iconUrl || '').trim(),
    defaultSkinId: String(r.defaultSkinId || '').trim().slice(0, 80),
    baseStats: sanitizeCharacterBaseStats(r.baseStats),
    skills: ensureFourCharacterSkills(r.skills),
    unlockConfig: sanitizeSkinAcquisition(r.unlockConfig || { mode: 'FREE' }),
    isBuiltin: Boolean(r.isBuiltin),
  };
}

export function sanitizeCharacterSkin(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const slug = sanitizeSlug(r.slug || r.id || r.name?.en || 'skin', 'skin');
  const id = String(r.id || `skin_${slug}`).trim().slice(0, 80);
  const rarity = SKIN_RARITIES.includes(r.rarity) ? r.rarity : 'COMMON';
  const modelMeta = r.modelMeta && typeof r.modelMeta === 'object' ? r.modelMeta : {};
  return {
    id,
    slug,
    characterId: String(r.characterId || '').trim().slice(0, 80),
    rarity,
    isDefault: Boolean(r.isDefault),
    isEnabled: r.isEnabled !== undefined ? Boolean(r.isEnabled) : true,
    name: sanitizeLocalized(r.name, 'Trang Phục Mới', 'New Skin'),
    description: sanitizeLocalized(r.description, '', ''),
    lore: sanitizeLocalized(r.lore, '', ''),
    flavorQuote: sanitizeLocalized(r.flavorQuote, '', ''),
    origin: sanitizeLocalized(r.origin, '', ''),
    iconBlobSha256: r.iconBlobSha256 ? String(r.iconBlobSha256).trim() : null,
    iconUrl: String(r.iconUrl || '').trim(),
    modelBlobSha256: r.modelBlobSha256 ? String(r.modelBlobSha256).trim() : null,
    defaultModelPath: String(r.defaultModelPath || '').trim(),
    modelUrl: String(r.modelUrl || r.defaultModelPath || '').trim(),
    modelMeta: {
      meshCount: Math.max(0, Math.round(Number(modelMeta.meshCount) || 0)),
      triangleCount: Math.max(0, Math.round(Number(modelMeta.triangleCount) || 0)),
      nodeNames: Array.isArray(modelMeta.nodeNames) ? modelMeta.nodeNames.map(String).slice(0, 200) : [],
      animations: Array.isArray(modelMeta.animations) ? modelMeta.animations.slice(0, 60) : [],
      detectedDamageZones: Array.isArray(modelMeta.detectedDamageZones) ? modelMeta.detectedDamageZones.slice(0, 24) : [],
      detectedSkills: Array.isArray(modelMeta.detectedSkills) ? modelMeta.detectedSkills.slice(0, 8) : [],
    },
    transform: sanitizeSkinTransform(r.transform),
    animationBindings: sanitizeSkinAnimationBindings(r.animationBindings),
    ambientVfx:
      r.ambientVfx && typeof r.ambientVfx === 'object'
        ? {
            preset: String(r.ambientVfx.preset || 'NONE'),
            color: cleanHex(r.ambientVfx.color, '#38bdf8'),
            intensity: num(r.ambientVfx.intensity, 1.0, 0.2, 2.5),
            speed: num(r.ambientVfx.speed, 1.0, 0.2, 3.0),
            radius: num(r.ambientVfx.radius, 1.0, 0.4, 3.5),
          }
        : { preset: 'NONE', color: '#38bdf8', intensity: 1.0, speed: 1.0, radius: 1.0 },
    acquisition: sanitizeSkinAcquisition(r.acquisition),
    isBuiltin: Boolean(r.isBuiltin),
  };
}
