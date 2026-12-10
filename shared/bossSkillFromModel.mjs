/**
 * Boss Skills embedded directly in a Boss .glb / .gltf model.
 *
 * Two detection tiers (pure, zero-DOM, shared by Server inspector + Admin Console):
 *   1. `extras.luminaBossSkills` (asset / first nodes / scenes) → full skill definitions authored in the file.
 *   2. Fallback: infer skills from AnimationClip names (`Skill_Slam`, `Skill_CONE_CLEAVE_Breath`, `sk_nova`...).
 *
 * Detected skills are stored per-boss in `creature.skills.embeddedSkills` (never in the Skill Library)
 * and only become active once the Admin enables them as a `skillSlot` (using `suggestedSlot`).
 */

import {
  BUILTIN_SKILL_DEFINITIONS,
  SKILL_DELIVERY_META,
  SKILL_DELIVERY_TYPES,
  sanitizeSkillDefinition,
  sanitizeSkillSlug,
} from './bossSkillTypes.mjs';

export const MAX_EMBEDDED_BOSS_SKILLS = 12;
export const EMBEDDED_SKILL_ID_PREFIX = 'emb_';
export const EMBEDDED_SKILL_SOURCES = ['GLB_EXTRAS', 'GLB_CLIP'];

const NON_SKILL_CLIP_RE = /(^|[_\-\s.|])(idle|walk|run|chase|hurt|hit|death|die|dead|enrage|tpose|t_pose|rest|pose)([_\-\s.|]|$)/i;
const SKILL_PREFIX_RE = /^(skill|sk)[_\-\s.]+/i;

/** Keyword → delivery primitive table (first match wins, order matters). */
export const CLIP_KEYWORD_DELIVERY = [
  { delivery: 'SUMMON_MINIONS', keywords: ['summon', 'call', 'minion', 'spawn'] },
  { delivery: 'DASH_CHARGE', keywords: ['dash', 'charge', 'rush', 'ram', 'lunge'] },
  { delivery: 'PARABOLIC_HAZARD', keywords: ['spit', 'lob', 'mortar', 'vomit', 'puke'] },
  { delivery: 'PROJECTILE_RING', keywords: ['nova', 'ring', 'burst', 'pulse'] },
  { delivery: 'CONE_CLEAVE', keywords: ['cleave', 'sweep', 'swipe', 'breath', 'swing'] },
  { delivery: 'PROJECTILE_FAN', keywords: ['throw', 'shoot', 'volley', 'fan', 'hurl', 'cast', 'fire'] },
  { delivery: 'AOE_CIRCLE', keywords: ['slam', 'smash', 'stomp', 'quake', 'aoe', 'pound', 'attack'] },
];

const DEFAULT_ANIM_SLOT_BY_DELIVERY = {
  AOE_CIRCLE: 'skill1',
  PROJECTILE_FAN: 'attack',
  PROJECTILE_RING: 'skill2',
  PARABOLIC_HAZARD: 'skill2',
  CONE_CLEAVE: 'skill2',
  DASH_CHARGE: 'dash',
  SUMMON_MINIONS: 'roar',
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function cloneJson(v) {
  return JSON.parse(JSON.stringify(v));
}

/** Base template (fully populated BossSkillDefinition) for a delivery primitive. */
export function getDeliveryBaseTemplate(deliveryType) {
  const dt = SKILL_DELIVERY_TYPES.includes(deliveryType) ? deliveryType : 'AOE_CIRCLE';
  const builtin = BUILTIN_SKILL_DEFINITIONS.find((d) => d.deliveryType === dt);
  const base = cloneJson(builtin || BUILTIN_SKILL_DEFINITIONS[0]);
  const meta = SKILL_DELIVERY_META[dt];
  base.deliveryType = dt;
  base.isBuiltin = false;
  if (!builtin) {
    base.telegraph.shape = meta.defaultShape;
    base.telegraph.colorHex = meta.badgeColor;
    base.presentation.vfxColorHex = meta.badgeColor;
    base.presentation.defaultAnimSlot = DEFAULT_ANIM_SLOT_BY_DELIVERY[dt];
    base.phase2Override = { damageMult: 1.2, cooldownMult: 0.85 };
    if (dt === 'CONE_CLEAVE') {
      base.targeting = { ...base.targeting, minRange: 0, maxRange: 6.5, aimMode: 'TARGET_POS' };
      base.telegraph = { ...base.telegraph, radius: 6.0, angleDeg: 100, cameraShake: 0.35 };
      base.payload = { ...base.payload, damageMult: 1.0, knockback: 2.0 };
      base.presentation.soundKey = 'SWING_HEAVY';
    } else if (dt === 'DASH_CHARGE') {
      base.targeting = { ...base.targeting, minRange: 4, maxRange: 14, aimMode: 'TARGET_POS' };
      base.telegraph = { ...base.telegraph, radius: 2.2, width: 2.4, cameraShake: 0.45 };
      base.payload = { ...base.payload, damageMult: 1.1, knockback: 2.8, dashDistance: 9, dashSpeed: 18 };
      base.timing = { ...base.timing, telegraphSec: 0.9, recoverySec: 1.2 };
      base.presentation.soundKey = 'ROAR';
    }
  }
  return base;
}

/** Infer a delivery primitive from a clip name, or null if the clip is not a skill clip. */
export function inferDeliveryFromClipName(rawName) {
  const name = String(rawName ?? '').trim();
  if (!name) return null;
  const hasPrefix = SKILL_PREFIX_RE.test(name);
  if (!hasPrefix && NON_SKILL_CLIP_RE.test(name)) return null;

  const upper = name.toUpperCase();
  for (const dt of SKILL_DELIVERY_TYPES) {
    if (upper.includes(dt)) return dt;
  }
  const lower = name.toLowerCase();
  for (const row of CLIP_KEYWORD_DELIVERY) {
    if (row.keywords.some((k) => lower.includes(k))) return row.delivery;
  }
  return hasPrefix ? 'AOE_CIRCLE' : null;
}

/** "Skill_CONE_CLEAVE_FrostBreath" → "Frost Breath"; "sk_ground-slam" → "Ground Slam". */
export function prettifyClipName(rawName) {
  let s = String(rawName ?? '').trim().replace(SKILL_PREFIX_RE, '');
  for (const dt of SKILL_DELIVERY_TYPES) {
    s = s.replace(new RegExp(`${dt}[_\\-\\s.]*`, 'i'), '');
  }
  s = s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-.|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) s = String(rawName ?? 'Skill').trim() || 'Skill';
  return s
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
    .slice(0, 80);
}

export function makeEmbeddedSkillId(creatureId, slug) {
  const owner = sanitizeSkillSlug(creatureId || 'boss', 'boss').slice(0, 40);
  return `${EMBEDDED_SKILL_ID_PREFIX}${owner}_${sanitizeSkillSlug(slug, 'skill')}`.slice(0, 80);
}

export function isEmbeddedSkillId(id) {
  return typeof id === 'string' && id.startsWith(EMBEDDED_SKILL_ID_PREFIX);
}

/** Normalize a suggested slot (everything except skillId). */
export function sanitizeSuggestedSlot(raw, sourceClip = '') {
  const s = raw && typeof raw === 'object' ? raw : {};
  const phases = Array.isArray(s.enabledPhases)
    ? [...new Set(s.enabledPhases.map((p) => Math.round(Number(p))).filter((p) => p >= 1 && p <= 4))].sort(
        (a, b) => a - b
      )
    : [];
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    enabledPhases: phases.length > 0 ? phases : [1, 2, 3, 4],
    weight: Math.round(num(s.weight, 10, 200, 100)),
    priority: Math.round(num(s.priority, 0, 10, 1)),
    cooldownOverrideSec:
      s.cooldownOverrideSec != null && Number(s.cooldownOverrideSec) > 0
        ? round2(num(s.cooldownOverrideSec, 1, 60, 5))
        : null,
    damageMultOverride:
      s.damageMultOverride != null && Number(s.damageMultOverride) > 0
        ? round2(num(s.damageMultOverride, 0.1, 5, 1))
        : null,
    animClipOverride: String(s.animClipOverride ?? sourceClip ?? '').trim().slice(0, 120),
  };
}

/** Build a BossSkillSlot from an embedded skill (called only when the Admin enables it). */
export function slotFromEmbedded(skill) {
  const sug = sanitizeSuggestedSlot(skill?.suggestedSlot, skill?.sourceClip || '');
  return { skillId: skill.id, ...sug };
}

/**
 * Sanitize one embedded skill. `raw` may be a partial definition; missing fields
 * fall back to the delivery base template.
 */
export function sanitizeEmbeddedBossSkill(raw, creatureId, existing = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const deliveryType = SKILL_DELIVERY_TYPES.includes(src.deliveryType)
    ? src.deliveryType
    : existing?.deliveryType || 'AOE_CIRCLE';
  const base = existing && existing.deliveryType === deliveryType ? existing : getDeliveryBaseTemplate(deliveryType);
  const slug = sanitizeSkillSlug(src.slug ?? existing?.slug ?? prettifyClipName(src.sourceClip || src.clip), 'model_skill');
  const def = sanitizeSkillDefinition({ ...src, deliveryType, slug, ownerScope: 'BOSS' }, base);
  const sourceClip = String(src.sourceClip ?? src.clip ?? existing?.sourceClip ?? '').trim().slice(0, 120);
  return {
    ...def,
    id: isEmbeddedSkillId(src.id) ? String(src.id).slice(0, 80) : makeEmbeddedSkillId(creatureId, slug),
    slug,
    ownerScope: 'BOSS',
    isBuiltin: false,
    source: EMBEDDED_SKILL_SOURCES.includes(src.source) ? src.source : existing?.source || 'GLB_EXTRAS',
    sourceClip,
    adminEdited: Boolean(src.adminEdited ?? existing?.adminEdited ?? false),
    suggestedSlot: sanitizeSuggestedSlot(src.suggestedSlot ?? src.slot ?? existing?.suggestedSlot, sourceClip),
  };
}

export function sanitizeEmbeddedBossSkills(rawList, creatureId) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    if (out.length >= MAX_EMBEDDED_BOSS_SKILLS) break;
    if (!item || typeof item !== 'object') continue;
    const s = sanitizeEmbeddedBossSkill(item, creatureId);
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

function findLuminaBossSkillsExtras(gltf) {
  const candidates = [
    gltf?.asset?.extras,
    ...(Array.isArray(gltf?.nodes) ? gltf.nodes.slice(0, 8).map((n) => n?.extras) : []),
    ...(Array.isArray(gltf?.scenes) ? gltf.scenes.slice(0, 2).map((s) => s?.extras) : []),
  ];
  for (const ex of candidates) {
    if (ex && typeof ex === 'object' && Array.isArray(ex.luminaBossSkills) && ex.luminaBossSkills.length > 0) {
      return ex.luminaBossSkills;
    }
  }
  return null;
}

/** Build one embedded skill from a clip `{ name, durationSec }`. */
export function buildEmbeddedSkillFromClip(clip, deliveryIndex, creatureId) {
  const deliveryType = inferDeliveryFromClipName(clip?.name);
  if (!deliveryType) return null;
  const meta = SKILL_DELIVERY_META[deliveryType];
  const base = getDeliveryBaseTemplate(deliveryType);
  const dur = Number(clip?.durationSec) > 0 ? Number(clip.durationSec) : 0;
  const pretty = prettifyClipName(clip.name);
  const viTypeName = meta.name.vi.replace(/\s*\(.*\)\s*$/, '');
  return sanitizeEmbeddedBossSkill(
    {
      deliveryType,
      slug: pretty,
      source: 'GLB_CLIP',
      sourceClip: String(clip.name),
      name: { vi: `${viTypeName} · ${deliveryIndex}`, en: pretty },
      description: { vi: meta.shortDesc.vi, en: meta.shortDesc.en },
      timing: dur
        ? {
            telegraphSec: round2(clamp(dur * 0.6, 0.35, 2.0)),
            cooldownSec: base.timing.cooldownSec,
            recoverySec: round2(clamp(dur * 0.4, 0.3, 1.5)),
          }
        : base.timing,
    },
    creatureId
  );
}

/**
 * Extract embedded boss skills from parsed glTF JSON.
 * @param gltf parsed glTF JSON
 * @param animations [{ name, durationSec }] (optional; used for the clip-name fallback)
 * @param creatureId owner id (optional at upload time; ids are re-keyed on save)
 */
export function extractBossSkillsFromGltf(gltf, animations = [], creatureId = 'boss') {
  const fromExtras = findLuminaBossSkillsExtras(gltf);
  if (fromExtras) {
    return sanitizeEmbeddedBossSkills(
      fromExtras.map((s) => ({ ...(s && typeof s === 'object' ? s : {}), source: 'GLB_EXTRAS' })),
      creatureId
    );
  }
  const clips = Array.isArray(animations) && animations.length > 0
    ? animations
    : (Array.isArray(gltf?.animations) ? gltf.animations : []).map((a, i) => ({
        name: typeof a?.name === 'string' && a.name.trim() ? a.name.trim() : `Clip_${i + 1}`,
        durationSec: 0,
      }));
  const out = [];
  const perDelivery = {};
  const seen = new Set();
  for (const clip of clips) {
    if (out.length >= MAX_EMBEDDED_BOSS_SKILLS) break;
    const dt = inferDeliveryFromClipName(clip?.name);
    if (!dt) continue;
    perDelivery[dt] = (perDelivery[dt] || 0) + 1;
    const skill = buildEmbeddedSkillFromClip(clip, perDelivery[dt], creatureId);
    if (!skill || seen.has(skill.id)) continue;
    seen.add(skill.id);
    out.push(skill);
  }
  return out;
}

/** Re-key embedded skill ids to a (new) owner creature id, keeping slot references consistent. */
export function rekeyEmbeddedSkills(skills, creatureId) {
  const idMap = {};
  const out = (Array.isArray(skills) ? skills : []).map((s) => {
    const id = makeEmbeddedSkillId(creatureId, s.slug);
    idMap[s.id] = id;
    return { ...s, id };
  });
  return { skills: out, idMap };
}

/**
 * Merge a fresh scan into the existing embedded skills of a boss.
 * - kept: Admin-edited skills whose slug still exists (keep Admin params, refresh sourceClip)
 * - updated: non-edited skills replaced by the new scan
 * - added: new slugs
 * - removed: slugs no longer in the file (also removed from slots by the caller)
 */
export function mergeEmbeddedSkills(existing, detected) {
  const prev = Array.isArray(existing) ? existing : [];
  const next = Array.isArray(detected) ? detected : [];
  const prevBySlug = new Map(prev.map((s) => [s.slug, s]));
  const nextSlugs = new Set(next.map((s) => s.slug));
  const merged = [];
  const added = [];
  const kept = [];
  const updated = [];
  for (const s of next) {
    const old = prevBySlug.get(s.slug);
    if (!old) {
      merged.push(s);
      added.push(s.id);
    } else if (old.adminEdited) {
      merged.push({ ...old, sourceClip: s.sourceClip || old.sourceClip, source: s.source });
      kept.push(old.id);
    } else {
      merged.push({ ...s, id: old.id });
      updated.push(old.id);
    }
  }
  const removed = prev.filter((s) => !nextSlugs.has(s.slug)).map((s) => s.id);
  return { merged: merged.slice(0, MAX_EMBEDDED_BOSS_SKILLS), added, kept, updated, removed };
}
