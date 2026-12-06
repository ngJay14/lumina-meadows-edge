import { useEffect, useState } from 'react';
import { AlertTriangle, Plus, RefreshCw, Save, Sparkles, Trash2 } from 'lucide-react';
import type { SkillDefinition } from '../../data/worldManifest';
import {
  deleteAdminSkill,
  fetchAdminSkills,
  fetchAdminVfxList,
  saveAdminSkill,
  type VfxDefinitionRecord,
} from '../../net/adminClient';

interface Props {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

const OWNER_SCOPES: SkillDefinition['ownerScope'][] = [
  'UNIVERSAL',
  'CHARACTER',
  'MOB',
  'BOSS',
  'WEAPON',
  'ITEM',
  'ASSET',
];

const DELIVERY_TYPES: SkillDefinition['deliveryType'][] = [
  'MELEE_ARC',
  'PROJECTILE',
  'AOE_RING',
  'AOE_ZONE',
  'DASH_STRIKE',
  'BEAM',
  'SUMMON',
  'BUFF_SELF',
  'DEBUFF_TARGET',
];

export function AdminSkillsTab({ pushToast }: Props) {
  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [vfxList, setVfxList] = useState<VfxDefinitionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const [editSkill, setEditSkill] = useState<SkillDefinition | null>(null);
  const [isExisting, setIsExisting] = useState(false);
  const [statusEffectsText, setStatusEffectsText] = useState('[]');
  const [telegraphText, setTelegraphText] = useState('{}');

  const reloadAll = async () => {
    setLoading(true);
    setConflictMsg(null);
    const [sk, vfxRes] = await Promise.all([fetchAdminSkills(), fetchAdminVfxList()]);
    setSkills(sk);
    setVfxList(vfxRes?.vfx ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void reloadAll();
  }, []);

  const createBlankSkill = () => {
    setIsExisting(false);
    setConflictMsg(null);
    const fresh: SkillDefinition = {
      id: `skill_${Date.now().toString(36)}`,
      name: { vi: 'Kỹ năng mới', en: 'New Skill' },
      description: { vi: '', en: '' },
      ownerScope: 'UNIVERSAL',
      deliveryType: 'MELEE_ARC',
      cooldownMs: 1500,
      castTimeMs: 250,
      rangeM: 4,
      areaRadiusM: 2.5,
      arcDeg: 110,
      scaleWithEntity: true,
      damageMultiplier: 1.2,
      flatDamage: 10,
      statusEffects: [],
      staminaCostFlat: 12,
      staminaCostPerSec: 0,
      animationSlotKey: 'attack_primary',
      castVfxId: null,
      projectileVfxId: null,
      impactVfxId: null,
      telegraphConfig: { shape: 'ARC', color: '#f59e0b', opacity: 0.45 },
    };
    setEditSkill(fresh);
    setStatusEffectsText('[]');
    setTelegraphText(JSON.stringify(fresh.telegraphConfig, null, 2));
  };

  const handleSave = async () => {
    if (!editSkill) return;
    let parsedEffects: Array<Record<string, unknown>> = [];
    let parsedTelegraph: Record<string, unknown> = {};
    try {
      const se = JSON.parse(statusEffectsText);
      if (!Array.isArray(se)) throw new Error('status_effects phải là mảng JSON');
      parsedEffects = se;
    } catch (err) {
      pushToast('err', `Lỗi JSON status_effects: ${err instanceof Error ? err.message : ''}`);
      return;
    }
    try {
      const tg = JSON.parse(telegraphText);
      if (!tg || typeof tg !== 'object' || Array.isArray(tg)) {
        throw new Error('telegraph_config phải là JSON object');
      }
      parsedTelegraph = tg;
    } catch (err) {
      pushToast('err', `Lỗi JSON telegraph_config: ${err instanceof Error ? err.message : ''}`);
      return;
    }

    setConflictMsg(null);
    const res = await saveAdminSkill(
      {
        ...editSkill,
        statusEffects: parsedEffects,
        telegraphConfig: parsedTelegraph,
        expectedUpdatedAt: isExisting ? editSkill.updatedAt ?? null : null,
      },
      isExisting
    );

    if (res.status === 409 || res.code === 'OPTIMISTIC_LOCK_CONFLICT') {
      const msg = res.error || '409 Conflict: Kỹ năng đã bị chỉnh sửa bởi phiên khác. Hãy tải lại.';
      setConflictMsg(msg);
      pushToast('err', msg);
      return;
    }
    if (!res.ok) {
      pushToast('err', res.error || 'Lưu kỹ năng thất bại.');
      return;
    }

    pushToast('ok', `Đã lưu kỹ năng "${res.data?.id ?? editSkill.id}".`);
    if (res.data) {
      setEditSkill(res.data);
      setIsExisting(true);
      setStatusEffectsText(JSON.stringify(res.data.statusEffects ?? [], null, 2));
      setTelegraphText(JSON.stringify(res.data.telegraphConfig ?? {}, null, 2));
    }
    void reloadAll();
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-900/90 border border-stone-800 rounded-2xl p-3">
        <div className="flex items-center gap-2 text-amber-200 font-bold text-sm">
          <Sparkles className="w-4 h-4 text-amber-400" />
          Động cơ Kỹ năng Hướng Dữ liệu ({skills.length} skills — đủ 9 delivery_type)
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void reloadAll()}
            disabled={loading}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Tải lại
          </button>
          <button
            type="button"
            onClick={createBlankSkill}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            Thêm Kỹ năng
          </button>
        </div>
      </div>

      {conflictMsg && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-950/70 border border-rose-500/60 text-rose-200 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{conflictMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 rounded-2xl bg-stone-900/90 border border-stone-800 p-3 space-y-2 max-h-[640px] overflow-y-auto">
          {skills.map((sk) => (
            <div
              key={sk.id}
              onClick={() => {
                setEditSkill({ ...sk });
                setIsExisting(true);
                setStatusEffectsText(JSON.stringify(sk.statusEffects ?? [], null, 2));
                setTelegraphText(JSON.stringify(sk.telegraphConfig ?? {}, null, 2));
                setConflictMsg(null);
              }}
              className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 ${
                editSkill?.id === sk.id
                  ? 'bg-amber-950/40 border-amber-500/60'
                  : 'bg-stone-950/70 border-stone-800 hover:border-stone-700'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-100 truncate">
                  {sk.name.vi} <span className="text-stone-400">({sk.id})</span>
                </div>
                <div className="text-[11px] text-amber-300/90">
                  {sk.deliveryType} • {sk.ownerScope}
                  {sk.scaleWithEntity ? ' • scale×' : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  const res = await deleteAdminSkill(sk.id);
                  if (res.ok) {
                    pushToast('ok', `Đã xóa kỹ năng "${sk.id}".`);
                    if (editSkill?.id === sk.id) setEditSkill(null);
                    void reloadAll();
                  } else {
                    pushToast('err', res.error || 'Xóa thất bại.');
                  }
                }}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-rose-400 hover:bg-rose-950/50 rounded-lg"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="lg:col-span-8 rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3">
          {!editSkill ? (
            <div className="text-xs text-stone-400 py-10 text-center">
              Chọn một Kỹ năng bên trái hoặc bấm &ldquo;Thêm Kỹ năng&rdquo; để cấu hình.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-amber-300">
                  {isExisting ? `Chỉnh sửa Kỹ năng: ${editSkill.id}` : 'Tạo Kỹ năng mới'}
                </h4>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold"
                >
                  <Save className="w-4 h-4" /> Lưu Kỹ năng
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-stone-400">Skill ID</span>
                  <input
                    value={editSkill.id}
                    disabled={isExisting}
                    onChange={(e) => setEditSkill({ ...editSkill, id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">owner_scope</span>
                  <select
                    value={editSkill.ownerScope}
                    onChange={(e) =>
                      setEditSkill({
                        ...editSkill,
                        ownerScope: e.target.value as SkillDefinition['ownerScope'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  >
                    {OWNER_SCOPES.map((sc) => (
                      <option key={sc} value={sc}>
                        {sc}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">delivery_type (9 loại)</span>
                  <select
                    value={editSkill.deliveryType}
                    onChange={(e) =>
                      setEditSkill({
                        ...editSkill,
                        deliveryType: e.target.value as SkillDefinition['deliveryType'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-amber-200 font-bold"
                  >
                    {DELIVERY_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400">Tên (VI)</span>
                  <input
                    value={editSkill.name.vi}
                    onChange={(e) =>
                      setEditSkill({ ...editSkill, name: { ...editSkill.name, vi: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">Name (EN)</span>
                  <input
                    value={editSkill.name.en}
                    onChange={(e) =>
                      setEditSkill({ ...editSkill, name: { ...editSkill.name, en: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>
                <label className="flex items-center gap-2 pt-5">
                  <input
                    type="checkbox"
                    checked={editSkill.scaleWithEntity}
                    onChange={(e) => setEditSkill({ ...editSkill, scaleWithEntity: e.target.checked })}
                  />
                  <span className="text-emerald-300 font-semibold">scale_with_entity</span>
                </label>

                <label className="space-y-1 sm:col-span-2 lg:col-span-3">
                  <span className="text-stone-400">Mô tả (VI) / Description (EN)</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      placeholder="Mô tả tiếng Việt..."
                      value={editSkill.description.vi}
                      onChange={(e) =>
                        setEditSkill({
                          ...editSkill,
                          description: { ...editSkill.description, vi: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                    <input
                      placeholder="English description..."
                      value={editSkill.description.en}
                      onChange={(e) =>
                        setEditSkill({
                          ...editSkill,
                          description: { ...editSkill.description, en: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </div>
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400">cooldown_ms</span>
                  <input
                    type="number"
                    min={0}
                    value={editSkill.cooldownMs}
                    onChange={(e) => setEditSkill({ ...editSkill, cooldownMs: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">cast_time_ms</span>
                  <input
                    type="number"
                    min={0}
                    value={editSkill.castTimeMs}
                    onChange={(e) => setEditSkill({ ...editSkill, castTimeMs: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">animation_slot_key</span>
                  <input
                    value={editSkill.animationSlotKey}
                    onChange={(e) => setEditSkill({ ...editSkill, animationSlotKey: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400">range_m</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={editSkill.rangeM}
                    onChange={(e) => setEditSkill({ ...editSkill, rangeM: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">area_radius_m</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={editSkill.areaRadiusM}
                    onChange={(e) => setEditSkill({ ...editSkill, areaRadiusM: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">arc_deg</span>
                  <input
                    type="number"
                    min={0}
                    max={360}
                    value={editSkill.arcDeg}
                    onChange={(e) => setEditSkill({ ...editSkill, arcDeg: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400">damage_multiplier</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    value={editSkill.damageMultiplier}
                    onChange={(e) => setEditSkill({ ...editSkill, damageMultiplier: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">flat_damage</span>
                  <input
                    type="number"
                    min={0}
                    value={editSkill.flatDamage}
                    onChange={(e) => setEditSkill({ ...editSkill, flatDamage: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">stamina_cost_flat / per_sec</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={editSkill.staminaCostFlat}
                      onChange={(e) =>
                        setEditSkill({ ...editSkill, staminaCostFlat: Number(e.target.value) })
                      }
                      className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                    <input
                      type="number"
                      min={0}
                      value={editSkill.staminaCostPerSec}
                      onChange={(e) =>
                        setEditSkill({ ...editSkill, staminaCostPerSec: Number(e.target.value) })
                      }
                      className="w-full px-2 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                    />
                  </div>
                </label>

                {/* 3 VFX Slots */}
                <label className="space-y-1">
                  <span className="text-stone-400">cast_vfx_id</span>
                  <select
                    value={editSkill.castVfxId ?? ''}
                    onChange={(e) => setEditSkill({ ...editSkill, castVfxId: e.target.value || null })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  >
                    <option value="">— Không gắn VFX —</option>
                    {vfxList.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nameI18n?.vi || v.id} ({v.id})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">projectile_vfx_id</span>
                  <select
                    value={editSkill.projectileVfxId ?? ''}
                    onChange={(e) =>
                      setEditSkill({ ...editSkill, projectileVfxId: e.target.value || null })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  >
                    <option value="">— Không gắn VFX —</option>
                    {vfxList.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nameI18n?.vi || v.id} ({v.id})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-stone-400">impact_vfx_id</span>
                  <select
                    value={editSkill.impactVfxId ?? ''}
                    onChange={(e) => setEditSkill({ ...editSkill, impactVfxId: e.target.value || null })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                  >
                    <option value="">— Không gắn VFX —</option>
                    {vfxList.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nameI18n?.vi || v.id} ({v.id})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <label className="block space-y-1">
                  <span className="text-stone-400">telegraph_config JSON</span>
                  <textarea
                    rows={4}
                    value={telegraphText}
                    onChange={(e) => setTelegraphText(e.target.value)}
                    className="w-full font-mono text-[11px] px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-amber-200"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-stone-400">status_effects JSON</span>
                  <textarea
                    rows={4}
                    value={statusEffectsText}
                    onChange={(e) => setStatusEffectsText(e.target.value)}
                    className="w-full font-mono text-[11px] px-3 py-2 rounded-lg bg-stone-950 border border-stone-700 text-emerald-200"
                  />
                </label>
              </div>

              {editSkill.updatedAt && (
                <div className="text-[11px] text-stone-500">
                  Optimistic Lock `updated_at`: <span className="font-mono">{editSkill.updatedAt}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
