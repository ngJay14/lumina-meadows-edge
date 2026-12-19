/**
 * Shared Zero-Allocation Character Skill Hitbox & Damage Resolver.
 * Used identically on Client (Solo) and Server (Co-op / PvP 20Hz RoomSim).
 *
 * Coordinate convention:
 *   - Character stands at (casterX, casterZ) facing `casterYaw` where forward vector = (sin(yaw), cos(yaw)) (+Z forward).
 *   - Right vector = (cos(yaw), -sin(yaw)).
 */

/**
 * Computes world-space center of a DamageZoneMarker relative to caster.
 * Writes directly into `out` to avoid per-tick allocations.
 */
export function computeDamageZoneWorldCenter(casterX, casterZ, casterYaw, zone, out) {
  const sinY = Math.sin(casterYaw);
  const cosY = Math.cos(casterYaw);
  const ox = Number(zone?.offsetX) || 0;
  const oz = Number(zone?.offsetZ) || 0;
  out.x = casterX + ox * cosY + oz * sinY;
  out.z = casterZ - ox * sinY + oz * cosY;
  return out;
}

/**
 * Pure 2D spatial hit test for a target circle `(tx, tz, targetRadius)` against a DamageZoneMarker.
 */
export function testTargetInDamageZone(casterX, casterZ, casterYaw, zone, tx, tz, targetRadius = 0.55) {
  if (!zone) return false;

  const sinY = Math.sin(casterYaw);
  const cosY = Math.cos(casterYaw);
  const ox = Number(zone.offsetX) || 0;
  const oz = Number(zone.offsetZ) || 0;

  const cx = casterX + ox * cosY + oz * sinY;
  const cz = casterZ - ox * sinY + oz * cosY;
  const dx = tx - cx;
  const dz = tz - cz;
  const distSq = dx * dx + dz * dz;

  const shape = zone.shape;
  if (shape === 'CIRCLE' || shape === 'SELF_BUFF') {
    const r = Math.max(0.3, Number(zone.radius) || 2.5) + targetRadius;
    return distSq <= r * r;
  }

  if (shape === 'RING') {
    const outer = Math.max(0.5, Number(zone.radius) || 3.5) + targetRadius;
    const inner = Math.max(0, (Number(zone.innerRadius) || 0) - targetRadius);
    return distSq <= outer * outer && distSq >= inner * inner;
  }

  if (shape === 'CONE') {
    const r = Math.max(0.5, Number(zone.radius) || 4.0) + targetRadius;
    if (distSq > r * r) return false;
    if (distSq < 0.04) return true;
    const dist = Math.sqrt(distSq);
    const dot = (dx * sinY + dz * cosY) / dist;
    const halfRad = ((Math.max(10, Math.min(360, Number(zone.angleDeg) || 95)) * Math.PI) / 180) * 0.5;
    return dot >= Math.cos(halfRad);
  }

  if (shape === 'BOX') {
    // Project (dx, dz) into caster's local forward/right axes around zone center
    const localForward = dx * sinY + dz * cosY;
    const localRight = dx * cosY - dz * sinY;
    const halfW = Math.max(0.3, Number(zone.width) || 2.0) * 0.5 + targetRadius;
    const halfL = Math.max(0.5, Number(zone.length) || 4.0) * 0.5 + targetRadius;
    return Math.abs(localRight) <= halfW && Math.abs(localForward) <= halfL;
  }

  if (shape === 'PROJECTILE') {
    // Immediate narrow-fan ray envelope for instant/server validation fallback
    const range = Math.max(1.0, Number(zone.length) || 10.0) + targetRadius;
    if (distSq > range * range) return false;
    if (distSq < 0.2) return true;
    const dist = Math.sqrt(distSq);
    const dot = (dx * sinY + dz * cosY) / dist;
    const halfRad = ((Math.max(12, Math.min(180, Number(zone.angleDeg) || 35)) * Math.PI) / 180) * 0.5;
    return dot >= Math.cos(halfRad);
  }

  return false;
}

/**
 * Computes final skill hit damage from base weapon/character ATK + zone multiplier.
 */
export function computeCharacterSkillDamage(baseAtk, zoneDamageMult, critRate = 0.1, critMult = 1.5, roll = 1.0) {
  const atk = Math.max(1, Number(baseAtk) || 16);
  const mult = Math.max(0.1, Number(zoneDamageMult) || 1.2);
  const isCrit = roll < Math.max(0, Math.min(0.95, Number(critRate) || 0));
  const raw = atk * mult * (isCrit ? Math.max(1.1, Number(critMult) || 1.5) : 1.0);
  return {
    damage: Math.max(1, Math.round(raw)),
    isCrit,
  };
}
