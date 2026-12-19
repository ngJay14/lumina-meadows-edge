import type { CharacterSkillDefinition, DamageZoneMarker } from './characterTypes.mjs';

export interface DetectedDamageZoneMarker extends DamageZoneMarker {
  skillSlot: number;
}

export interface ExtractedCharacterModelSkills {
  detectedDamageZones: DetectedDamageZoneMarker[];
  detectedSkills: CharacterSkillDefinition[];
}

export function extractCharacterSkillsFromGltf(
  gltf: unknown,
  parsedAnimations?: Array<{ name: string; durationSec?: number }>
): ExtractedCharacterModelSkills;
