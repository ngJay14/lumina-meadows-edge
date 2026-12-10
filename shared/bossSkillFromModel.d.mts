import type { BossSkillDefinition, BossSkillSlot, SkillDeliveryType } from './bossSkillTypes.mjs';

export const MAX_EMBEDDED_BOSS_SKILLS: number;
export const EMBEDDED_SKILL_ID_PREFIX: 'emb_';
export type EmbeddedSkillSource = 'GLB_EXTRAS' | 'GLB_CLIP';
export const EMBEDDED_SKILL_SOURCES: EmbeddedSkillSource[];

export const CLIP_KEYWORD_DELIVERY: Array<{ delivery: SkillDeliveryType; keywords: string[] }>;

export interface EmbeddedBossSkill extends BossSkillDefinition {
  id: string;
  source: EmbeddedSkillSource;
  sourceClip: string;
  adminEdited: boolean;
  suggestedSlot: Omit<BossSkillSlot, 'skillId'>;
}

export interface MergeEmbeddedSkillsResult {
  merged: EmbeddedBossSkill[];
  added: string[];
  kept: string[];
  updated: string[];
  removed: string[];
}

export function getDeliveryBaseTemplate(deliveryType?: SkillDeliveryType | string): BossSkillDefinition;
export function inferDeliveryFromClipName(rawName: unknown): SkillDeliveryType | null;
export function prettifyClipName(rawName: unknown): string;
export function makeEmbeddedSkillId(creatureId: string, slug: string): string;
export function isEmbeddedSkillId(id: unknown): id is string;
export function sanitizeSuggestedSlot(raw: unknown, sourceClip?: string): Omit<BossSkillSlot, 'skillId'>;
export function slotFromEmbedded(skill: EmbeddedBossSkill): BossSkillSlot;
export function sanitizeEmbeddedBossSkill(
  raw: unknown,
  creatureId: string,
  existing?: EmbeddedBossSkill | null
): EmbeddedBossSkill;
export function sanitizeEmbeddedBossSkills(rawList: unknown, creatureId: string): EmbeddedBossSkill[];
export function buildEmbeddedSkillFromClip(
  clip: { name: string; durationSec?: number },
  deliveryIndex: number,
  creatureId: string
): EmbeddedBossSkill | null;
export function extractBossSkillsFromGltf(
  gltf: unknown,
  animations?: Array<{ name: string; durationSec?: number }>,
  creatureId?: string
): EmbeddedBossSkill[];
export function rekeyEmbeddedSkills(
  skills: EmbeddedBossSkill[],
  creatureId: string
): { skills: EmbeddedBossSkill[]; idMap: Record<string, string> };
export function mergeEmbeddedSkills(
  existing?: EmbeddedBossSkill[] | null,
  detected?: EmbeddedBossSkill[] | null
): MergeEmbeddedSkillsResult;
