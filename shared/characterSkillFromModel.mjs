/**
 * Zero-DOM glTF/GLB Character Skill & Damage Zone Marker Extractor.
 *
 * Reads two layers authored in Blender / .gltf templates:
 *   1. 3D Marker Nodes named `DMG_ZONE_*` or `HITBOX_*` (or any node carrying `extras.luminaDamageZone`).
 *      Node translation/scale automatically populate offset & radius/width/length if not overridden.
 *   2. `extras.luminaCharacterSkills` on `asset`, `scenes[]`, or root `nodes[]` (object or JSON string).
 *   3. Fallback inference from `Skill_1..4` / `Skill_*` animation clip names.
 */

import {
  DAMAGE_ZONE_SHAPES,
  ensureFourCharacterSkills,
  sanitizeCharacterSkill,
  sanitizeDamageZone,
  sanitizeSkillEffect,
} from './characterTypes.mjs';

const DMG_NODE_RE = /^(dmg_zone|damage_zone|hitbox)[_\-\s.]*/i;
const SLOT_NUM_RE = /(?:skill|sk)[_\-\s.]*([1-4])/i;

function tryParseJson(val) {
  if (val && typeof val === 'object') return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return null;
      }
    }
  }
  return null;
}

function inferSlotFromName(name, fallbackIdx = 1) {
  const m = String(name || '').match(SLOT_NUM_RE);
  if (m) return Math.max(1, Math.min(4, Number(m[1]) || fallbackIdx));
  return Math.max(1, Math.min(4, fallbackIdx));
}

function inferShapeFromName(name) {
  const upper = String(name || '').toUpperCase();
  for (const sh of DAMAGE_ZONE_SHAPES) {
    if (upper.includes(sh)) return sh;
  }
  if (upper.includes('DASH') || upper.includes('LINE') || upper.includes('THRUST')) return 'BOX';
  if (upper.includes('FAN') || upper.includes('SHOT') || upper.includes('BOLT') || upper.includes('DAGGER')) return 'PROJECTILE';
  if (upper.includes('CLEAVE') || upper.includes('SWEEP') || upper.includes('WAVE')) return 'CONE';
  if (upper.includes('RING') || upper.includes('NOVA') || upper.includes('VEIL')) return 'RING';
  if (upper.includes('BUFF') || upper.includes('HEAL') || upper.includes('SHIELD')) return 'SELF_BUFF';
  return 'CIRCLE';
}

export function extractCharacterSkillsFromGltf(gltf, parsedAnimations = []) {
  const nodes = Array.isArray(gltf?.nodes) ? gltf.nodes : [];
  const detectedDamageZones = [];
  const zonesBySlot = new Map();

  // Tier 1: Scan all nodes for DMG_ZONE_* / HITBOX_* or extras.luminaDamageZone
  nodes.forEach((node, idx) => {
    const name = String(node?.name || '').trim();
    const rawExtra = node?.extras?.luminaDamageZone;
    const parsedExtra = tryParseJson(rawExtra);
    const isNamedMarker = DMG_NODE_RE.test(name);
    if (!isNamedMarker && !parsedExtra) return;

    const t = Array.isArray(node?.translation) && node.translation.length >= 3 ? node.translation : [0, 0.75, 0];
    const s = Array.isArray(node?.scale) && node.scale.length >= 3 ? node.scale : [1, 1, 1];
    const extraObj = parsedExtra && typeof parsedExtra === 'object' ? parsedExtra : {};
    const slot = Math.max(
      1,
      Math.min(4, Number(extraObj.skillSlot) || inferSlotFromName(name, (detectedDamageZones.length % 4) + 1))
    );

    const zone = sanitizeDamageZone(
      {
        nodeName: name || `DMG_ZONE_Skill${slot}`,
        shape: extraObj.shape || inferShapeFromName(name),
        radius: extraObj.radius ?? Math.max(0.5, Math.abs(Number(s[0]) || 2.5)),
        innerRadius: extraObj.innerRadius ?? 0,
        angleDeg: extraObj.angleDeg ?? undefined,
        width: extraObj.width ?? Math.max(0.5, Math.abs(Number(s[0]) || 2.0)),
        length: extraObj.length ?? Math.max(0.5, Math.abs(Number(s[2]) || 3.5)),
        offsetX: extraObj.offsetX ?? Number(t[0]) ?? 0,
        offsetY: extraObj.offsetY ?? Number(t[1]) ?? 0.75,
        offsetZ: extraObj.offsetZ ?? Number(t[2]) ?? 0,
        hitTimeSec: extraObj.hitTimeSec ?? 0.28,
        damageMult: extraObj.damageMult ?? 1.5,
        knockback: extraObj.knockback ?? 2.2,
        projectileCount: extraObj.projectileCount ?? 1,
        projectileSpeed: extraObj.projectileSpeed ?? 18,
      },
      idx
    );

    const detectedEffect = extraObj.effectType
      ? sanitizeSkillEffect(
          {
            ...extraObj,
            shape: zone.shape,
            radius: zone.radius,
            innerRadius: zone.innerRadius,
            angleDeg: zone.angleDeg,
            width: zone.width,
            length: zone.length,
            offsetX: zone.offsetX,
            offsetY: zone.offsetY,
            offsetZ: zone.offsetZ,
            delaySec: extraObj.delaySec ?? zone.hitTimeSec,
            damageMult: extraObj.damageMult ?? zone.damageMult,
            knockback: extraObj.knockback ?? zone.knockback,
            projectileCount: extraObj.projectileCount ?? zone.projectileCount,
            projectileSpeed: extraObj.projectileSpeed ?? zone.projectileSpeed,
          },
          idx
        )
      : null;

    detectedDamageZones.push({ ...zone, skillSlot: slot, ...(detectedEffect ? { effect: detectedEffect } : {}) });
    if (!zonesBySlot.has(slot)) zonesBySlot.set(slot, []);
    zonesBySlot.get(slot).push(zone);
  });

  // Tier 2: Read extras.luminaCharacterSkills from asset / scenes / first 12 nodes
  const extraCandidates = [
    gltf?.asset?.extras,
    ...(Array.isArray(gltf?.scenes) ? gltf.scenes.slice(0, 2).map((sc) => sc?.extras) : []),
    ...nodes.slice(0, 12).map((n) => n?.extras),
  ];

  let rawSkillsList = null;
  for (const ex of extraCandidates) {
    if (!ex || typeof ex !== 'object') continue;
    const parsed = tryParseJson(ex.luminaCharacterSkills);
    if (Array.isArray(parsed) && parsed.length > 0) {
      rawSkillsList = parsed;
      break;
    }
  }

  let detectedSkills = [];
  if (rawSkillsList) {
    detectedSkills = ensureFourCharacterSkills(
      rawSkillsList.map((raw, i) => {
        const slot = Math.max(1, Math.min(4, Number(raw?.slot) || i + 1));
        const markerZones = zonesBySlot.get(slot);
        const damageZones =
          Array.isArray(raw?.damageZones) && raw.damageZones.length > 0
            ? raw.damageZones
            : markerZones && markerZones.length > 0
              ? markerZones
              : undefined;
        return sanitizeCharacterSkill(
          { ...raw, slot, damageZones, vfxPreset: raw?.vfxPreset || 'NONE' },
          slot
        );
      })
    );
  } else if (detectedDamageZones.length > 0 || parsedAnimations.some((a) => SLOT_NUM_RE.test(a?.name || ''))) {
    // Tier 3: Synthesize from DMG_ZONE_* nodes + Skill_1..4 animation clips
    const clipsBySlot = new Map();
    for (const anim of parsedAnimations) {
      const m = String(anim?.name || '').match(SLOT_NUM_RE);
      if (m) {
        const sl = Number(m[1]);
        if (!clipsBySlot.has(sl)) clipsBySlot.set(sl, anim);
      }
    }
    const built = [];
    for (let slot = 1; slot <= 4; slot++) {
      const clipObj = clipsBySlot.get(slot);
      const zList = zonesBySlot.get(slot) || [];
      if (!clipObj && zList.length === 0) continue;
      built.push(
        sanitizeCharacterSkill(
          {
            slot,
            slug: `skill_${slot}`,
            clip: clipObj?.name || `Skill_${slot}`,
            castTimeSec: clipObj?.durationSec > 0 ? Math.min(2.0, Math.max(0.35, clipObj.durationSec)) : 0.65,
            vfxPreset: 'NONE',
            damageZones: zList.length > 0 ? zList : undefined,
          },
          slot
        )
      );
    }
    if (built.length > 0) {
      detectedSkills = ensureFourCharacterSkills(built);
    }
  }

  return {
    detectedDamageZones,
    detectedSkills,
  };
}
