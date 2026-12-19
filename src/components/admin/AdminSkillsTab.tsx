import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Copy,
  Flame,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BUILTIN_SKILL_DEFINITIONS,
  SKILL_AIM_MODES,
  SKILL_AIM_MODE_META,
  SKILL_ANIM_SLOTS,
  SKILL_ANIM_SLOT_META,
  SKILL_DELIVERY_META,
  SKILL_DELIVERY_TYPES,
  SKILL_HAZARD_KINDS,
  SKILL_HAZARD_META,
  SKILL_SOUND_KEYS,
  SKILL_SOUND_META,
  SKILL_TELEGRAPH_SHAPES,
  SKILL_TELEGRAPH_SHAPE_META,
  sanitizeSkillDefinition,
  sanitizeSkillSlug,
  type BossSkillDefinition,
  type SkillDeliveryType,
} from '../../../shared/bossSkillTypes.mjs';
import {
  CREATURE_ELEMENTS,
  CREATURE_ELEMENT_META,
  CREATURE_PROJECTILE_KINDS,
  type CreatureAssetDefinition,
} from '../../../shared/creatureAssetTypes.mjs';
import {
  sanitizeEmbeddedBossSkill,
  type EmbeddedBossSkill,
} from '../../../shared/bossSkillFromModel.mjs';
import { applyLiveSkills } from '../../store/useSkillCatalogStore';
import { applyLiveCreatureAssets, useCreatureAssetStore } from '../../store/useCreatureAssetStore';
import { AdminNumericInput } from './AdminNumericInput';
import { AdminJsonToolkit } from './AdminJsonToolkit';
import { FieldHelpLabel } from './FieldHelpLabel';
import { BossSkillPreview3D } from './BossSkillPreview3D';

interface AdminSkillsTabProps {
  token: string;
  creatures: CreatureAssetDefinition[];
}

function createBlankSkill(deliveryType: SkillDeliveryType = 'AOE_CIRCLE'): BossSkillDefinition {
  const meta = SKILL_DELIVERY_META[deliveryType];
  const uid = `skill_${Date.now().toString(36)}`;
  return sanitizeSkillDefinition({
    id: uid,
    slug: uid,
    ownerScope: 'BOSS',
    deliveryType,
    element: deliveryType === 'CONE_CLEAVE' ? 'FROST' : deliveryType === 'DASH_CHARGE' ? 'FIRE' : 'ARCANE',
    name: { vi: `${meta.name.vi} Mới`, en: `New ${meta.name.en}` },
    description: { vi: meta.shortDesc.vi, en: meta.shortDesc.en },
    isBuiltin: false,
    targeting: {
      minRange: deliveryType === 'PROJECTILE_FAN' || deliveryType === 'PARABOLIC_HAZARD' ? 3.5 : 0,
      maxRange: deliveryType === 'CONE_CLEAVE' ? 7.0 : 15.0,
      aimMode:
        deliveryType === 'PROJECTILE_RING' || deliveryType === 'SUMMON_MINIONS'
          ? 'SELF'
          : deliveryType === 'PARABOLIC_HAZARD'
            ? 'LEAD_VELOCITY'
            : 'TARGET_POS',
      targetCount: deliveryType === 'PARABOLIC_HAZARD' ? 2 : 1,
      spreadRadius: deliveryType === 'PARABOLIC_HAZARD' ? 2.8 : 0,
    },
    timing: {
      telegraphSec: deliveryType === 'DASH_CHARGE' ? 0.9 : 0.8,
      cooldownSec: deliveryType === 'SUMMON_MINIONS' ? 16.0 : 5.5,
      recoverySec: 0.95,
    },
    telegraph: {
      shape: meta.defaultShape,
      radius: deliveryType === 'CONE_CLEAVE' ? 6.0 : deliveryType === 'PARABOLIC_HAZARD' ? 1.6 : 3.6,
      width: 2.6,
      angleDeg: deliveryType === 'CONE_CLEAVE' ? 105 : 90,
      colorHex: meta.badgeColor,
      cameraShake: deliveryType === 'AOE_CIRCLE' || deliveryType === 'DASH_CHARGE' ? 0.5 : 0.25,
    },
    payload: {
      damageMult: deliveryType === 'SUMMON_MINIONS' ? 0 : 1.15,
      knockback: deliveryType === 'DASH_CHARGE' || deliveryType === 'CONE_CLEAVE' ? 2.2 : 1.0,
      projectileKind:
        deliveryType === 'PARABOLIC_HAZARD'
          ? 'MUD_GLOB'
          : deliveryType === 'PROJECTILE_RING'
            ? 'BLIGHT_ORB'
            : 'BOULDER',
      projectileCount: deliveryType === 'PROJECTILE_RING' ? 10 : 3,
      fanAngleDeg: 45,
      projectileSpeed: 12.5,
      projectileRadius: 0.55,
      projectileColor: meta.badgeColor,
      arcHeight: 3.4,
      arcDurationMs: 650,
      hazardKind: deliveryType === 'PARABOLIC_HAZARD' ? 'BURN' : 'NONE',
      hazardRadius: 1.6,
      hazardDurationMs: 5500,
      hazardSlowFactor: 0.6,
      hazardDps: deliveryType === 'PARABOLIC_HAZARD' ? 8 : 0,
      dashDistance: 9.5,
      dashSpeed: 18,
      summonCreatureId: 'builtin_shadow_slime',
      summonCount: 3,
      summonRadius: 4.8,
    },
    presentation: {
      defaultAnimSlot:
        deliveryType === 'DASH_CHARGE'
          ? 'dash'
          : deliveryType === 'SUMMON_MINIONS'
            ? 'roar'
            : deliveryType === 'CONE_CLEAVE'
              ? 'skill2'
              : 'skill1',
      vfxRingMaxRadius: 4.4,
      vfxColorHex: meta.badgeColor,
      soundKey: deliveryType === 'SUMMON_MINIONS' ? 'ROAR' : 'BOSS_SLAM',
    },
    phase2Override: {
      cooldownMult: 0.85,
    },
  });
}

export function SkillEditorForm({
  draft,
  setDraft,
  mobsForSummon,
  compact = false,
}: {
  draft: BossSkillDefinition;
  setDraft: React.Dispatch<React.SetStateAction<BossSkillDefinition>>;
  mobsForSummon: CreatureAssetDefinition[];
  compact?: boolean;
}) {
  const [section, setSection] = useState<'BASIC' | 'TIMING' | 'TELEGRAPH' | 'PAYLOAD' | 'PHASE2'>('BASIC');
  const d = draft.deliveryType;
  const usesProjectiles = d === 'PROJECTILE_FAN' || d === 'PROJECTILE_RING' || d === 'PARABOLIC_HAZARD';
  const usesHazard = d === 'PARABOLIC_HAZARD' || d === 'AOE_CIRCLE';
  const usesDash = d === 'DASH_CHARGE';
  const usesCone = d === 'CONE_CLEAVE';
  const usesSummon = d === 'SUMMON_MINIONS';

  const tabs: Array<{ id: typeof section; label: string }> = [
    { id: 'BASIC', label: '1. Cơ bản & Kiểu' },
    { id: 'TIMING', label: '2. Tầm & Nhịp điệu' },
    { id: 'TELEGRAPH', label: '3. Cảnh báo 3D' },
    { id: 'PAYLOAD', label: '4. Sát thương & Đòn' },
    { id: 'PHASE2', label: '5. VFX & Phase 2+' },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5 border-b border-stone-800 pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
              section === t.id
                ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                : 'border-stone-800 bg-stone-900/70 text-stone-400 hover:text-stone-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {section === 'BASIC' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <FieldHelpLabel label="Mã kỹ năng (Slug)" helpKey="skillSlug" showInlineHint={!compact} />
              <input
                type="text"
                value={draft.slug}
                disabled={draft.isBuiltin}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    slug: sanitizeSkillSlug(e.target.value, p.slug),
                  }))
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100 disabled:opacity-55"
              />
            </div>

            <div className="space-y-1">
              <FieldHelpLabel label="Hệ Nguyên Tố" helpKey="skillElement" showInlineHint={!compact} />
              <select
                value={draft.element}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, element: e.target.value as BossSkillDefinition['element'] }))
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              >
                {CREATURE_ELEMENTS.map((el) => (
                  <option key={el} value={el}>
                    {CREATURE_ELEMENT_META[el].name.vi} ({el})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <FieldHelpLabel label="Khối Hành Vi Cốt Lõi (Delivery Primitive)" helpKey="skillDeliveryType" showInlineHint />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {SKILL_DELIVERY_TYPES.map((dt) => {
                const meta = SKILL_DELIVERY_META[dt];
                const active = draft.deliveryType === dt;
                return (
                  <button
                    key={dt}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        deliveryType: dt,
                        telegraph: {
                          ...p.telegraph,
                          shape: meta.defaultShape,
                          colorHex: meta.badgeColor,
                        },
                      }))
                    }
                    className={`text-left rounded-lg border p-2 transition ${
                      active
                        ? 'border-amber-400/70 bg-amber-500/15 text-stone-100'
                        : 'border-stone-800 bg-stone-950/70 text-stone-400 hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="inline-block w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: meta.badgeColor }}
                      />
                      <span className="text-[11px] font-bold">{meta.name.vi}</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-stone-400 leading-snug">{meta.shortDesc.vi}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <FieldHelpLabel label="Tên hiển thị (Tiếng Việt)" helpKey="skillName" />
              <input
                type="text"
                value={draft.name.vi}
                onChange={(e) => setDraft((p) => ({ ...p, name: { ...p.name, vi: e.target.value } }))}
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
            </div>
            <div className="space-y-1">
              <FieldHelpLabel label="Tên hiển thị (English)" helpKey="skillName" />
              <input
                type="text"
                value={draft.name.en}
                onChange={(e) => setDraft((p) => ({ ...p, name: { ...p.name, en: e.target.value } }))}
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <FieldHelpLabel label="Mô tả (Tiếng Việt)" helpKey="skillDesc" />
              <textarea
                rows={2}
                value={draft.description.vi}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, description: { ...p.description, vi: e.target.value } }))
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
            </div>
            <div className="space-y-1">
              <FieldHelpLabel label="Mô tả (English)" helpKey="skillDesc" />
              <textarea
                rows={2}
                value={draft.description.en}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, description: { ...p.description, en: e.target.value } }))
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
              />
            </div>
          </div>
        </div>
      )}

      {section === 'TIMING' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <FieldHelpLabel label="Cự ly tối thiểu (m)" helpKey="skillMinRange" showInlineHint />
            <AdminNumericInput
              allowDecimal
              min={0}
              max={24}
              step={0.5}
              value={draft.targeting.minRange}
              onChange={(v) => setDraft((p) => ({ ...p, targeting: { ...p.targeting, minRange: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>

          <div className="space-y-1">
            <FieldHelpLabel label="Cự ly tối đa (m)" helpKey="skillMaxRange" showInlineHint />
            <AdminNumericInput
              allowDecimal
              min={2}
              max={32}
              step={0.5}
              value={draft.targeting.maxRange}
              onChange={(v) => setDraft((p) => ({ ...p, targeting: { ...p.targeting, maxRange: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <FieldHelpLabel label="Kiểu ngắm mục tiêu (Aim Mode)" helpKey="skillAimMode" showInlineHint />
            <select
              value={draft.targeting.aimMode}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  targeting: { ...p.targeting, aimMode: e.target.value as BossSkillDefinition['targeting']['aimMode'] },
                }))
              }
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
            >
              {SKILL_AIM_MODES.map((m) => (
                <option key={m} value={m}>
                  {SKILL_AIM_MODE_META[m].name.vi} ({m})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <FieldHelpLabel label="Số tâm điểm nổ / vũng" helpKey="skillTargetCount" showInlineHint />
            <AdminNumericInput
              min={1}
              max={8}
              step={1}
              value={draft.targeting.targetCount}
              onChange={(v) => setDraft((p) => ({ ...p, targeting: { ...p.targeting, targetCount: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>

          <div className="space-y-1">
            <FieldHelpLabel label="Bán kính tản ra (m)" helpKey="skillSpreadRadius" showInlineHint />
            <AdminNumericInput
              allowDecimal
              min={0}
              max={10}
              step={0.2}
              value={draft.targeting.spreadRadius}
              onChange={(v) => setDraft((p) => ({ ...p, targeting: { ...p.targeting, spreadRadius: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>

          <div className="space-y-1">
            <FieldHelpLabel label="Thời gian cảnh báo (giây)" helpKey="skillTelegraphSec" showInlineHint />
            <AdminNumericInput
              allowDecimal
              min={0.25}
              max={3.0}
              step={0.05}
              value={draft.timing.telegraphSec}
              onChange={(v) => setDraft((p) => ({ ...p, timing: { ...p.timing, telegraphSec: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>

          <div className="space-y-1">
            <FieldHelpLabel label="Hồi chiêu riêng (giây)" helpKey="skillCooldownSec" showInlineHint />
            <AdminNumericInput
              allowDecimal
              min={1}
              max={45}
              step={0.5}
              value={draft.timing.cooldownSec}
              onChange={(v) => setDraft((p) => ({ ...p, timing: { ...p.timing, cooldownSec: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <FieldHelpLabel label="Thời gian nghỉ sau chiêu (giây)" helpKey="skillRecoverySec" showInlineHint />
            <AdminNumericInput
              allowDecimal
              min={0.3}
              max={3.0}
              step={0.05}
              value={draft.timing.recoverySec}
              onChange={(v) => setDraft((p) => ({ ...p, timing: { ...p.timing, recoverySec: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>
        </div>
      )}

      {section === 'TELEGRAPH' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1 sm:col-span-2">
            <FieldHelpLabel label="Hình dạng Cảnh báo 3D (Telegraph Shape)" helpKey="skillTelegraphShape" showInlineHint />
            <select
              value={draft.telegraph.shape}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  telegraph: { ...p.telegraph, shape: e.target.value as BossSkillDefinition['telegraph']['shape'] },
                }))
              }
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
            >
              {SKILL_TELEGRAPH_SHAPES.map((s) => (
                <option key={s} value={s}>
                  {SKILL_TELEGRAPH_SHAPE_META[s].name.vi}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <FieldHelpLabel label="Bán kính / Tầm quét (m)" helpKey="skillTelegraphRadius" showInlineHint />
            <AdminNumericInput
              allowDecimal
              min={0.8}
              max={12}
              step={0.1}
              value={draft.telegraph.radius}
              onChange={(v) => setDraft((p) => ({ ...p, telegraph: { ...p.telegraph, radius: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>

          <div className="space-y-1">
            <FieldHelpLabel label="Cường độ rung camera (0–1)" helpKey="skillCameraShake" showInlineHint />
            <AdminNumericInput
              allowDecimal
              min={0}
              max={1}
              step={0.05}
              value={draft.telegraph.cameraShake}
              onChange={(v) => setDraft((p) => ({ ...p, telegraph: { ...p.telegraph, cameraShake: v } }))}
              className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
            />
          </div>

          {(usesDash || draft.telegraph.shape === 'LINE') && (
            <div className="space-y-1">
              <FieldHelpLabel label="Chiều rộng vệt lao (m)" helpKey="skillTelegraphWidth" showInlineHint />
              <AdminNumericInput
                allowDecimal
                min={0.8}
                max={6}
                step={0.1}
                value={draft.telegraph.width}
                onChange={(v) => setDraft((p) => ({ ...p, telegraph: { ...p.telegraph, width: v } }))}
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
              />
            </div>
          )}

          {(usesCone || draft.telegraph.shape === 'CONE') && (
            <div className="space-y-1">
              <FieldHelpLabel label="Góc mở hình quạt (độ)" helpKey="skillTelegraphAngle" showInlineHint />
              <AdminNumericInput
                min={20}
                max={180}
                step={5}
                value={draft.telegraph.angleDeg}
                onChange={(v) => setDraft((p) => ({ ...p, telegraph: { ...p.telegraph, angleDeg: v } }))}
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
              />
            </div>
          )}

          <div className="space-y-1 sm:col-span-2">
            <FieldHelpLabel label="Màu vùng cảnh báo (HEX)" helpKey="skillTelegraphColor" showInlineHint />
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={draft.telegraph.colorHex}
                onChange={(e) => setDraft((p) => ({ ...p, telegraph: { ...p.telegraph, colorHex: e.target.value } }))}
                className="h-8 w-10 rounded border border-stone-700 bg-stone-900 cursor-pointer"
              />
              <input
                type="text"
                value={draft.telegraph.colorHex}
                onChange={(e) => setDraft((p) => ({ ...p, telegraph: { ...p.telegraph, colorHex: e.target.value } }))}
                className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-stone-100"
              />
            </div>
          </div>
        </div>
      )}

      {section === 'PAYLOAD' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <FieldHelpLabel label="Hệ số Sát thương (× Boss ATK)" helpKey="skillDamageMult" showInlineHint />
              <AdminNumericInput
                allowDecimal
                min={0}
                max={5}
                step={0.05}
                value={draft.payload.damageMult}
                onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, damageMult: v } }))}
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
              />
            </div>
            <div className="space-y-1">
              <FieldHelpLabel label="Lực đẩy lùi (m)" helpKey="skillKnockback" showInlineHint />
              <AdminNumericInput
                allowDecimal
                min={0}
                max={6}
                step={0.1}
                value={draft.payload.knockback}
                onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, knockback: v } }))}
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-mono text-amber-100"
              />
            </div>
          </div>

          {usesProjectiles && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/10 p-2.5 space-y-2.5">
              <div className="text-[11px] font-bold text-amber-300">Thông số Đạn (Projectile)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <FieldHelpLabel label="Hình dáng đạn 3D" helpKey="skillProjectileKind" showInlineHint />
                  <select
                    value={draft.payload.projectileKind}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        payload: {
                          ...p.payload,
                          projectileKind: e.target.value as BossSkillDefinition['payload']['projectileKind'],
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                  >
                    {CREATURE_PROJECTILE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <FieldHelpLabel label="Số viên đạn" helpKey="skillProjectileCount" showInlineHint />
                  <AdminNumericInput
                    min={1}
                    max={24}
                    step={1}
                    value={draft.payload.projectileCount}
                    onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, projectileCount: v } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                  />
                </div>

                {d === 'PROJECTILE_FAN' && (
                  <div className="space-y-1">
                    <FieldHelpLabel label="Góc quạt đạn (độ)" helpKey="skillFanAngleDeg" showInlineHint />
                    <AdminNumericInput
                      min={0}
                      max={180}
                      step={5}
                      value={draft.payload.fanAngleDeg}
                      onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, fanAngleDeg: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                    />
                  </div>
                )}

                {d !== 'PARABOLIC_HAZARD' && (
                  <div className="space-y-1">
                    <FieldHelpLabel label="Tốc độ bay (m/s)" helpKey="skillProjectileSpeed" showInlineHint />
                    <AdminNumericInput
                      allowDecimal
                      min={4}
                      max={30}
                      step={0.5}
                      value={draft.payload.projectileSpeed}
                      onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, projectileSpeed: v } }))}
                      className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <FieldHelpLabel label="Bán kính đạn (m)" helpKey="skillProjectileRadius" showInlineHint />
                  <AdminNumericInput
                    allowDecimal
                    min={0.2}
                    max={1.8}
                    step={0.05}
                    value={draft.payload.projectileRadius}
                    onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, projectileRadius: v } }))}
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                  />
                </div>

                <div className="space-y-1">
                  <FieldHelpLabel label="Màu sắc đạn (HEX)" helpKey="skillProjectileColor" showInlineHint />
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.payload.projectileColor}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, payload: { ...p.payload, projectileColor: e.target.value } }))
                      }
                      className="h-8 w-10 rounded border border-stone-700 bg-stone-900 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={draft.payload.projectileColor}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, payload: { ...p.payload, projectileColor: e.target.value } }))
                      }
                      className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-stone-100"
                    />
                  </div>
                </div>

                {d === 'PARABOLIC_HAZARD' && (
                  <>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Độ cao Parabol (m)" helpKey="skillArcHeight" showInlineHint />
                      <AdminNumericInput
                        allowDecimal
                        min={1}
                        max={9}
                        step={0.2}
                        value={draft.payload.arcHeight}
                        onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, arcHeight: v } }))}
                        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Thời gian bay (ms)" helpKey="skillArcDurationMs" showInlineHint />
                      <AdminNumericInput
                        min={300}
                        max={1800}
                        step={20}
                        value={draft.payload.arcDurationMs}
                        onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, arcDurationMs: v } }))}
                        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {usesHazard && (
            <div className="rounded-xl border border-purple-500/30 bg-purple-950/10 p-2.5 space-y-2.5">
              <div className="text-[11px] font-bold text-purple-300">Vùng Nguy Hiểm Mặt Đất (Ground Hazard)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1 sm:col-span-2">
                  <FieldHelpLabel label="Loại vùng nguy hiểm" helpKey="skillHazardKind" showInlineHint />
                  <select
                    value={draft.payload.hazardKind}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        payload: {
                          ...p.payload,
                          hazardKind: e.target.value as BossSkillDefinition['payload']['hazardKind'],
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                  >
                    {SKILL_HAZARD_KINDS.map((hk) => (
                      <option key={hk} value={hk}>
                        {SKILL_HAZARD_META[hk].name.vi} ({hk})
                      </option>
                    ))}
                  </select>
                </div>

                {draft.payload.hazardKind !== 'NONE' && (
                  <>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Bán kính vũng (m)" helpKey="skillHazardRadius" showInlineHint />
                      <AdminNumericInput
                        allowDecimal
                        min={0.8}
                        max={5}
                        step={0.1}
                        value={draft.payload.hazardRadius}
                        onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, hazardRadius: v } }))}
                        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Thời gian tồn tại (ms)" helpKey="skillHazardDurationMs" showInlineHint />
                      <AdminNumericInput
                        min={1500}
                        max={15000}
                        step={250}
                        value={draft.payload.hazardDurationMs}
                        onChange={(v) =>
                          setDraft((p) => ({ ...p, payload: { ...p.payload, hazardDurationMs: v } }))
                        }
                        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Hệ số làm chậm (0.2–1.0)" helpKey="skillHazardSlowFactor" showInlineHint />
                      <AdminNumericInput
                        allowDecimal
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={draft.payload.hazardSlowFactor}
                        onChange={(v) =>
                          setDraft((p) => ({ ...p, payload: { ...p.payload, hazardSlowFactor: v } }))
                        }
                        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <FieldHelpLabel label="Sát thương mỗi giây (DPS)" helpKey="skillHazardDps" showInlineHint />
                      <AdminNumericInput
                        allowDecimal
                        min={0}
                        max={60}
                        step={1}
                        value={draft.payload.hazardDps}
                        onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, hazardDps: v } }))}
                        className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {usesDash && (
            <div className="rounded-xl border border-orange-500/30 bg-orange-950/10 p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <FieldHelpLabel label="Quãng đường lao húc (m)" helpKey="skillDashDistance" showInlineHint />
                <AdminNumericInput
                  allowDecimal
                  min={3}
                  max={18}
                  step={0.5}
                  value={draft.payload.dashDistance}
                  onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, dashDistance: v } }))}
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Tốc độ lao húc (m/s)" helpKey="skillDashSpeed" showInlineHint />
                <AdminNumericInput
                  allowDecimal
                  min={6}
                  max={30}
                  step={0.5}
                  value={draft.payload.dashSpeed}
                  onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, dashSpeed: v } }))}
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                />
              </div>
            </div>
          )}

          {usesSummon && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/10 p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1 sm:col-span-2">
                <FieldHelpLabel label="Quái triệu hồi từ Kho" helpKey="skillSummonCreatureId" showInlineHint />
                <select
                  value={draft.payload.summonCreatureId}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, payload: { ...p.payload, summonCreatureId: e.target.value } }))
                  }
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
                >
                  {mobsForSummon.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name.vi} ({m.slug})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Số lượng triệu hồi" helpKey="skillSummonCount" showInlineHint />
                <AdminNumericInput
                  min={1}
                  max={6}
                  step={1}
                  value={draft.payload.summonCount}
                  onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, summonCount: v } }))}
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Bán kính xuất hiện (m)" helpKey="skillSummonRadius" showInlineHint />
                <AdminNumericInput
                  allowDecimal
                  min={2}
                  max={10}
                  step={0.5}
                  value={draft.payload.summonRadius}
                  onChange={(v) => setDraft((p) => ({ ...p, payload: { ...p.payload, summonRadius: v } }))}
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {section === 'PHASE2' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <FieldHelpLabel label="Nhóm Animation mặc định" helpKey="skillDefaultAnimSlot" showInlineHint />
              <select
                value={draft.presentation.defaultAnimSlot}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    presentation: {
                      ...p.presentation,
                      defaultAnimSlot: e.target.value as BossSkillDefinition['presentation']['defaultAnimSlot'],
                    },
                  }))
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
              >
                {SKILL_ANIM_SLOTS.map((sl) => (
                  <option key={sl} value={sl}>
                    {SKILL_ANIM_SLOT_META[sl].name.vi}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <FieldHelpLabel label="Âm thanh tung chiêu" helpKey="skillSoundKey" showInlineHint />
              <select
                value={draft.presentation.soundKey}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    presentation: {
                      ...p.presentation,
                      soundKey: e.target.value as BossSkillDefinition['presentation']['soundKey'],
                    },
                  }))
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-100"
              >
                {SKILL_SOUND_KEYS.map((sk) => (
                  <option key={sk} value={sk}>
                    {SKILL_SOUND_META[sk].name.vi}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <FieldHelpLabel label="Bán kính sóng xung kích VFX (m)" helpKey="skillVfxRingMaxRadius" showInlineHint />
              <AdminNumericInput
                allowDecimal
                min={0}
                max={14}
                step={0.2}
                value={draft.presentation.vfxRingMaxRadius}
                onChange={(v) =>
                  setDraft((p) => ({ ...p, presentation: { ...p.presentation, vfxRingMaxRadius: v } }))
                }
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-amber-100"
              />
            </div>

            <div className="space-y-1">
              <FieldHelpLabel label="Màu sóng xung kích VFX" helpKey="skillTelegraphColor" showInlineHint />
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={draft.presentation.vfxColorHex}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, presentation: { ...p.presentation, vfxColorHex: e.target.value } }))
                  }
                  className="h-8 w-10 rounded border border-stone-700 bg-stone-900 cursor-pointer"
                />
                <input
                  type="text"
                  value={draft.presentation.vfxColorHex}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, presentation: { ...p.presentation, vfxColorHex: e.target.value } }))
                  }
                  className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs font-mono text-stone-100"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-rose-500/35 bg-rose-950/15 p-2.5 space-y-2.5">
            <FieldHelpLabel
              label="Biến thể Cường Hóa ở Phase 2+ (để 0 = giữ nguyên Phase 1)"
              helpKey="skillPhase2Override"
              showInlineHint
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <FieldHelpLabel label="Số điểm nổ P2" helpKey="skillPhase2TargetCount" />
                <AdminNumericInput
                  min={0}
                  max={8}
                  step={1}
                  value={draft.phase2Override?.targetCount ?? 0}
                  onChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      phase2Override: { ...p.phase2Override, targetCount: v > 0 ? v : undefined },
                    }))
                  }
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Số viên đạn P2" helpKey="skillPhase2ProjectileCount" />
                <AdminNumericInput
                  min={0}
                  max={24}
                  step={1}
                  value={draft.phase2Override?.projectileCount ?? 0}
                  onChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      phase2Override: { ...p.phase2Override, projectileCount: v > 0 ? v : undefined },
                    }))
                  }
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Bán kính P2 (m)" helpKey="skillPhase2Radius" />
                <AdminNumericInput
                  allowDecimal
                  min={0}
                  max={12}
                  step={0.1}
                  value={draft.phase2Override?.radius ?? 0}
                  onChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      phase2Override: { ...p.phase2Override, radius: v > 0 ? v : undefined },
                    }))
                  }
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Hệ số DMG P2 (×)" helpKey="skillPhase2DamageMult" />
                <AdminNumericInput
                  allowDecimal
                  min={0}
                  max={5}
                  step={0.05}
                  value={draft.phase2Override?.damageMult ?? 0}
                  onChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      phase2Override: { ...p.phase2Override, damageMult: v > 0 ? v : undefined },
                    }))
                  }
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                />
              </div>
              <div className="space-y-1">
                <FieldHelpLabel label="Hệ số hồi chiêu P2" helpKey="skillPhase2CooldownMult" />
                <AdminNumericInput
                  allowDecimal
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={draft.phase2Override?.cooldownMult ?? 0}
                  onChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      phase2Override: { ...p.phase2Override, cooldownMult: v > 0 ? v : undefined },
                    }))
                  }
                  className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs font-mono text-amber-100"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Reusable Modal for Quick-Creating a Boss Skill directly from AdminCreatureAssetsTab,
 * complete with live 3D Boss Demo preview!
 */
export function QuickCreateSkillModal({
  token,
  lockedBoss,
  creatures,
  onClose,
  onCreated,
}: {
  token: string;
  lockedBoss: CreatureAssetDefinition;
  creatures: CreatureAssetDefinition[];
  onClose: () => void;
  onCreated: (skill: BossSkillDefinition) => void;
}) {
  const [draft, setDraft] = useState<BossSkillDefinition>(() => createBlankSkill('CONE_CLEAVE'));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const mobsForSummon = useMemo(() => creatures.filter((c) => c.category === 'MOB'), [creatures]);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/admin/skills', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ skill: draft }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Không thể lưu kỹ năng mới.');
        setSaving(false);
        return;
      }
      if (Array.isArray(data.skills)) {
        applyLiveSkills(data.skills, data.version);
      }
      onCreated(data.skill);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi kết nối.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl border border-amber-500/40 bg-stone-950 p-4 shadow-2xl space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-stone-100">
              Tạo nhanh Kỹ Năng Boss &amp; Demo 3D với {lockedBoss.name.vi}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5">
            <BossSkillPreview3D
              skill={draft}
              bosses={creatures}
              lockedBoss={lockedBoss}
              className="h-72"
            />
          </div>
          <div className="lg:col-span-7">
            <SkillEditorForm draft={draft} setDraft={setDraft} mobsForSummon={mobsForSummon} />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-stone-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-700 bg-stone-900 px-3 py-1.5 text-xs font-semibold text-stone-300 hover:bg-stone-800"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-1.5 text-xs font-bold text-stone-950 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Đang lưu...' : 'Lưu & Gắn ngay cho Boss'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Modal for editing a Boss's embedded model skill directly inside AdminCreatureAssetsTab.
 * Saves into the Boss draft (never into the global Skill Library) and marks `adminEdited = true`.
 */
export function EditEmbeddedSkillModal({
  skill,
  lockedBoss,
  creatures,
  onClose,
  onSave,
}: {
  skill: EmbeddedBossSkill;
  lockedBoss: CreatureAssetDefinition;
  creatures: CreatureAssetDefinition[];
  onClose: () => void;
  onSave: (updated: EmbeddedBossSkill) => void;
}) {
  const [draft, setDraft] = useState<BossSkillDefinition>(() => structuredClone(skill));
  const mobsForSummon = useMemo(() => creatures.filter((c) => c.category === 'MOB'), [creatures]);

  const handleApply = () => {
    const updated = sanitizeEmbeddedBossSkill(
      {
        ...draft,
        id: skill.id,
        slug: skill.slug,
        source: skill.source,
        sourceClip: skill.sourceClip,
        suggestedSlot: skill.suggestedSlot,
        adminEdited: true,
      },
      lockedBoss.id || lockedBoss.slug || 'boss',
      skill
    );
    onSave(updated);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-stone-950 p-4 shadow-2xl space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Box className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-stone-100">
              Chỉnh Kỹ Năng Từ Model: {skill.name.vi} ({lockedBoss.name.vi})
            </h3>
            <span className="rounded bg-cyan-500/20 border border-cyan-400/40 px-1.5 py-0.5 text-[10px] font-mono text-cyan-200">
              {skill.source === 'GLB_EXTRAS' ? 'Extras' : 'Clip'}
              {skill.sourceClip ? ` · ${skill.sourceClip}` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5">
            <BossSkillPreview3D
              skill={draft}
              bosses={creatures}
              lockedBoss={lockedBoss}
              animClipOverride={skill.sourceClip || ''}
              className="h-72"
            />
          </div>
          <div className="lg:col-span-7">
            <SkillEditorForm draft={draft} setDraft={setDraft} mobsForSummon={mobsForSummon} />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-stone-800 pt-3">
          <span className="text-[11px] text-stone-400">
            Lưu riêng trên Boss này (không thêm vào Kho chung). Đánh dấu &ldquo;Đã chỉnh&rdquo; để giữ nguyên khi upload lại model.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-700 bg-stone-900 px-3 py-1.5 text-xs font-semibold text-stone-300 hover:bg-stone-800"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-4 py-1.5 text-xs font-bold text-stone-950"
            >
              <Save className="w-3.5 h-3.5" />
              Áp dụng vào Boss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminSkillsTab({ token, creatures: creaturesProp }: AdminSkillsTabProps) {
  const liveCreatures = useCreatureAssetStore((s) => s.creatures);
  const creatures = liveCreatures.length > 0 ? liveCreatures : creaturesProp;

  const [skills, setSkills] = useState<BossSkillDefinition[]>(BUILTIN_SKILL_DEFINITIONS);
  const [selectedId, setSelectedId] = useState<string>(BUILTIN_SKILL_DEFINITIONS[0].id);
  const [selectedEmbeddedOwnerId, setSelectedEmbeddedOwnerId] = useState<string | null>(null);
  const [draft, setDraft] = useState<BossSkillDefinition>(BUILTIN_SKILL_DEFINITIONS[0]);
  const [search, setSearch] = useState('');
  const [deliveryFilter, setDeliveryFilter] = useState<'ALL' | SkillDeliveryType>('ALL');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const mobsForSummon = useMemo(() => creatures.filter((c) => c.category === 'MOB'), [creatures]);
  const selectedEmbeddedOwner = useMemo(
    () => (selectedEmbeddedOwnerId ? creatures.find((c) => c.id === selectedEmbeddedOwnerId) || null : null),
    [creatures, selectedEmbeddedOwnerId]
  );

  const embeddedGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const groups: Array<{ boss: CreatureAssetDefinition; skills: EmbeddedBossSkill[] }> = [];
    for (const c of creatures) {
      if (c.category !== 'BOSS') continue;
      const list = Array.isArray(c.skills?.embeddedSkills) ? c.skills.embeddedSkills : [];
      if (list.length === 0) continue;
      const filtered = list.filter((s) => {
        if (deliveryFilter !== 'ALL' && s.deliveryType !== deliveryFilter) return false;
        if (!q) return true;
        return (
          s.name.vi.toLowerCase().includes(q) ||
          s.name.en.toLowerCase().includes(q) ||
          s.slug.toLowerCase().includes(q) ||
          c.name.vi.toLowerCase().includes(q) ||
          (s.sourceClip || '').toLowerCase().includes(q)
        );
      });
      if (filtered.length > 0) {
        groups.push({ boss: c, skills: filtered });
      }
    }
    return groups;
  }, [creatures, search, deliveryFilter]);

  const totalEmbeddedCount = useMemo(
    () =>
      creatures.reduce(
        (acc, c) =>
          acc + (c.category === 'BOSS' && Array.isArray(c.skills?.embeddedSkills) ? c.skills.embeddedSkills.length : 0),
        0
      ),
    [creatures]
  );

  const fetchSkills = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/skills', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.skills)) {
        setSkills(data.skills);
        applyLiveSkills(data.skills, data.version);
        const found = data.skills.find((s: BossSkillDefinition) => s.id === selectedId) || data.skills[0];
        if (found) {
          setSelectedId(found.id);
          setDraft(found);
        }
      }
    } catch {
      // keep existing
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchSkills();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const filteredSkills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skills.filter((s) => {
      if (deliveryFilter !== 'ALL' && s.deliveryType !== deliveryFilter) return false;
      if (!q) return true;
      return (
        s.name.vi.toLowerCase().includes(q) ||
        s.name.en.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q)
      );
    });
  }, [skills, search, deliveryFilter]);

  const handleSelect = (sk: BossSkillDefinition) => {
    setSelectedEmbeddedOwnerId(null);
    setSelectedId(sk.id);
    setDraft(structuredClone(sk));
    setNotice(null);
  };

  const handleSelectEmbedded = (boss: CreatureAssetDefinition, sk: EmbeddedBossSkill) => {
    setSelectedEmbeddedOwnerId(boss.id);
    setSelectedId(sk.id);
    setDraft(structuredClone(sk));
    setNotice(null);
  };

  const handleCreateNew = (type: SkillDeliveryType = 'CONE_CLEAVE') => {
    const fresh = createBlankSkill(type);
    setSelectedEmbeddedOwnerId(null);
    setSelectedId(fresh.id);
    setDraft(fresh);
    setNotice({ type: 'ok', text: 'Đã tạo bản nháp kỹ năng mới. Hãy chỉnh thông số, bấm Demo 3D rồi Lưu!' });
  };

  const handleDuplicate = () => {
    const suffix = Date.now().toString(36).slice(-4);
    const cloned = sanitizeSkillDefinition({
      ...structuredClone(draft),
      id: `skill_${draft.slug}_${suffix}`,
      slug: sanitizeSkillSlug(`${draft.slug}_${suffix}`),
      name: { vi: `${draft.name.vi} (Bản sao)`, en: `${draft.name.en} (Copy)` },
      isBuiltin: false,
    });
    setSelectedEmbeddedOwnerId(null);
    setSelectedId(cloned.id);
    setDraft(cloned);
    setNotice({ type: 'ok', text: 'Đã nhân bản kỹ năng. Bấm Lưu & Đồng bộ Live để thêm vào Kho.' });
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      if (selectedEmbeddedOwner) {
        const existingList = selectedEmbeddedOwner.skills.embeddedSkills || [];
        const prevItem = existingList.find((s) => s.id === draft.id) || null;
        const updatedEmbedded = sanitizeEmbeddedBossSkill(
          {
            ...draft,
            id: prevItem?.id || draft.id,
            slug: prevItem?.slug || draft.slug,
            source: prevItem?.source || 'GLB_EXTRAS',
            sourceClip: prevItem?.sourceClip || '',
            suggestedSlot: prevItem?.suggestedSlot,
            adminEdited: true,
          },
          selectedEmbeddedOwner.id,
          prevItem
        );
        const nextBoss: CreatureAssetDefinition = {
          ...selectedEmbeddedOwner,
          skills: {
            ...selectedEmbeddedOwner.skills,
            embeddedSkills: existingList.map((s) => (s.id === updatedEmbedded.id ? updatedEmbedded : s)),
          },
        };
        const res = await fetch('/api/admin/creature-assets', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ creature: nextBoss }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setNotice({ type: 'err', text: data.error || 'Không thể lưu kỹ năng nhúng trên Boss.' });
        } else {
          if (Array.isArray(data.creatures)) {
            applyLiveCreatureAssets(data.creatures, data.version);
          }
          const savedBoss: CreatureAssetDefinition | undefined = data.creature;
          const savedSkill = savedBoss?.skills?.embeddedSkills?.find((s) => s.id === updatedEmbedded.id);
          if (savedSkill) {
            setSelectedId(savedSkill.id);
            setDraft(structuredClone(savedSkill));
          }
          setNotice({
            type: 'ok',
            text: `Đã lưu & đồng bộ Live kỹ năng từ model "${updatedEmbedded.name.vi}" trên Boss "${selectedEmbeddedOwner.name.vi}"!`,
          });
        }
        return;
      }

      const res = await fetch('/api/admin/skills', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ skill: draft }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice({ type: 'err', text: data.error || 'Không thể lưu kỹ năng.' });
      } else {
        setSkills(data.skills);
        applyLiveSkills(data.skills, data.version);
        setSelectedId(data.skill.id);
        setDraft(data.skill);
        setNotice({ type: 'ok', text: `Đã lưu & đồng bộ Live kỹ năng "${data.skill.name.vi}"!` });
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Lỗi kết nối server.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (draft.isBuiltin) return;
    if (!window.confirm(`Xóa kỹ năng "${draft.name.vi}" khỏi Kho Kỹ Năng?`)) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/skills/${encodeURIComponent(draft.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice({ type: 'err', text: data.error || 'Không thể xóa kỹ năng.' });
      } else {
        setSkills(data.skills);
        applyLiveSkills(data.skills, data.version);
        const first = data.skills[0];
        if (first) {
          setSelectedId(first.id);
          setDraft(first);
        }
        setNotice({ type: 'ok', text: 'Đã xóa kỹ năng thành công.' });
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Lỗi xóa.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-800 bg-stone-900/70 p-3">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-bold text-stone-100">
              Kho Kỹ Năng Boss Động ({skills.length} trong kho{totalEmbeddedCount > 0 ? ` • ${totalEmbeddedCount} từ model` : ''})
            </h2>
          </div>
          <p className="text-[11px] text-stone-400">
            Tạo không giới hạn chiêu thức từ 7 khối hành vi nguyên thủy, chạy Demo 3D ngay với Model Boss thật, rồi gắn cho bất kỳ Boss nào.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleCreateNew('CONE_CLEAVE')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3 py-1.5 text-xs font-bold text-stone-950 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Tạo Kỹ Năng Mới
          </button>
          <button
            type="button"
            onClick={() => void fetchSkills()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-xl border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-stone-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Tải lại
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
            notice.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Skill List + Live 3D Boss Demo */}
        <div className="lg:col-span-5 space-y-3">
          <BossSkillPreview3D
            skill={draft}
            bosses={creatures}
            lockedBoss={selectedEmbeddedOwner}
            animClipOverride={(draft as Partial<EmbeddedBossSkill>).sourceClip || ''}
            className="h-72"
          />

          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-3 space-y-2.5">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[140px]">
                <Search className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm tên / slug kỹ năng..."
                  className="w-full rounded-lg border border-stone-700 bg-stone-950 pl-8 pr-2.5 py-1.5 text-xs text-stone-100"
                />
              </div>
              <select
                value={deliveryFilter}
                onChange={(e) => setDeliveryFilter(e.target.value as 'ALL' | SkillDeliveryType)}
                className="rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
              >
                <option value="ALL">Tất cả kiểu chiêu</option>
                {SKILL_DELIVERY_TYPES.map((dt) => (
                  <option key={dt} value={dt}>
                    {SKILL_DELIVERY_META[dt].name.vi}
                  </option>
                ))}
              </select>
            </div>

            <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
              {/* Group 1: Embedded Boss Skills from .glb models */}
              {embeddedGroups.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                    <Box className="w-3 h-3" />
                    Từ model ({embeddedGroups.reduce((a, g) => a + g.skills.length, 0)})
                  </div>
                  {embeddedGroups.map(({ boss, skills: embList }) => (
                    <div key={boss.id} className="space-y-1">
                      <div className="px-1.5 text-[10px] font-semibold text-stone-400">
                        Từ model · {boss.name.vi}
                      </div>
                      {embList.map((sk) => {
                        const meta = SKILL_DELIVERY_META[sk.deliveryType];
                        const active = selectedEmbeddedOwnerId === boss.id && sk.id === selectedId;
                        return (
                          <button
                            key={sk.id}
                            type="button"
                            onClick={() => handleSelectEmbedded(boss, sk)}
                            className={`w-full text-left rounded-xl border p-2.5 transition ${
                              active
                                ? 'border-cyan-400/80 bg-cyan-500/15'
                                : 'border-cyan-900/50 bg-stone-950/70 hover:border-cyan-700/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-stone-100 truncate">{sk.name.vi}</span>
                              <span
                                className="rounded-md px-1.5 py-0.5 text-[9px] font-bold text-stone-950 shrink-0"
                                style={{ backgroundColor: meta?.badgeColor || '#f59e0b' }}
                              >
                                {meta?.name.vi || sk.deliveryType}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-stone-400 font-mono">
                              <span className="rounded bg-cyan-950/80 border border-cyan-500/30 px-1 text-[9px] text-cyan-200">
                                {sk.source === 'GLB_EXTRAS' ? 'Extras' : 'Clip'}
                                {sk.sourceClip ? `: ${sk.sourceClip}` : ''}
                              </span>
                              <span>• {sk.payload.damageMult}× ATK</span>
                              <span>• CD {sk.timing.cooldownSec}s</span>
                              {sk.adminEdited && (
                                <span className="rounded bg-amber-500/20 px-1 text-[9px] text-amber-200">
                                  Đã chỉnh
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  <div className="pt-1 border-t border-stone-800/80 px-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Kho Kỹ Năng ({filteredSkills.length})
                  </div>
                </div>
              )}

              {filteredSkills.map((sk) => {
                const meta = SKILL_DELIVERY_META[sk.deliveryType];
                const active = !selectedEmbeddedOwnerId && sk.id === selectedId;
                return (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => handleSelect(sk)}
                    className={`w-full text-left rounded-xl border p-2.5 transition ${
                      active
                        ? 'border-amber-400/70 bg-amber-500/15'
                        : 'border-stone-800 bg-stone-950/70 hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-100 truncate">{sk.name.vi}</span>
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[9px] font-bold text-stone-950 shrink-0"
                        style={{ backgroundColor: meta?.badgeColor || '#f59e0b' }}
                      >
                        {meta?.name.vi || sk.deliveryType}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-stone-400 font-mono">
                      <span>{sk.slug}</span>
                      <span>• {sk.payload.damageMult}× ATK</span>
                      <span>• CD {sk.timing.cooldownSec}s</span>
                      {sk.isBuiltin && (
                        <span className="rounded bg-stone-800 px-1 text-[9px] text-stone-300">Mặc định</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Skill Blueprint Editor */}
        <div className="lg:col-span-7 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="text-sm font-bold text-stone-100">{draft.name.vi || 'Kỹ Năng Mới'}</div>
                {selectedEmbeddedOwner && (
                  <span className="rounded-md bg-cyan-500/20 border border-cyan-400/40 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                    Từ model · {selectedEmbeddedOwner.name.vi}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-stone-400 font-mono">
                ID: {draft.id} • Bấm nút (?) cạnh bất kỳ thông số nào để xem giải thích &amp; ví dụ chi tiết
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleDuplicate}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:bg-stone-800"
              >
                <Copy className="w-3.5 h-3.5" />
                Nhân bản
              </button>
              {!draft.isBuiltin && !selectedEmbeddedOwner && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa
                </button>
              )}
              <AdminJsonToolkit<typeof draft>
                sectionName={`Kỹ năng Boss: ${draft.name.vi}`}
                filePrefix={`boss_skill_${draft.id}`}
                sampleData={draft}
                currentData={draft}
                compact
                guideText="Import JSON để nạp nhanh bộ thông số timing, telegraph, payload và phase2Override của kỹ năng Boss."
                validate={(parsed) => {
                  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    return { ok: false, error: 'JSON phải là object SkillDefinition.' };
                  }
                  const merged = { ...draft, ...(parsed as Partial<typeof draft>), id: draft.id };
                  return { ok: true, data: merged, summary: `Hợp lệ — cập nhật kỹ năng "${merged.name?.vi || merged.id}"` };
                }}
                onApply={(merged) => setDraft(merged)}
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-stone-950 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Đang lưu...' : 'Lưu & Đồng bộ Live'}
              </button>
            </div>
          </div>

          <SkillEditorForm draft={draft} setDraft={setDraft} mobsForSummon={mobsForSummon} />
        </div>
      </div>
    </div>
  );
}
