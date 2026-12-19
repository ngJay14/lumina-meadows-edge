import type { DamageZoneMarker, SkillEffectDefinition } from './characterTypes.mjs';

export type SpatialZoneLike = Pick<
  DamageZoneMarker | SkillEffectDefinition,
  'shape' | 'radius' | 'innerRadius' | 'angleDeg' | 'width' | 'length' | 'offsetX' | 'offsetZ'
>;

export function computeDamageZoneWorldCenter(
  casterX: number,
  casterZ: number,
  casterYaw: number,
  zone: Partial<SpatialZoneLike>,
  out: { x: number; z: number }
): { x: number; z: number };

export function testTargetInDamageZone(
  casterX: number,
  casterZ: number,
  casterYaw: number,
  zone: Partial<SpatialZoneLike>,
  tx: number,
  tz: number,
  targetRadius?: number
): boolean;

export function computeCharacterSkillDamage(
  baseAtk: number,
  zoneDamageMult: number,
  critRate?: number,
  critMult?: number,
  roll?: number
): { damage: number; isCrit: boolean };
