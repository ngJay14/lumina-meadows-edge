import { useState } from 'react';
import { Pencil, Plus, Save, Skull, Trash2, X } from 'lucide-react';
import type {
  ChestDefinition,
  EntitySkillConfigEntry,
  LootTableDefinition,
  MobDefinition,
  SkillDefinition,
  WorldZoneDefinition,
  ZoneMobSpawnDefinition,
} from '../../../data/worldManifest';
import type { ModelSkinRecord } from '../../../net/adminClient';

interface MobOverrideModalProps {
  zone: WorldZoneDefinition;
  spawn: ZoneMobSpawnDefinition;
  isNew: boolean;
  mobs: MobDefinition[];
  skins: ModelSkinRecord[];
  skills: SkillDefinition[];
  lootTables: LootTableDefinition[];
  chests: ChestDefinition[];
  onClose: () => void;
  onSave: (updated: ZoneMobSpawnDefinition) => void;
  onDelete?: (spawnId: string) => void;
  onStartDrawSpawnPolygon: (draftSpawn: ZoneMobSpawnDefinition) => void;
}

export function MobOverrideModal({
  zone,
  spawn,
  isNew,
  mobs,
  skins,
  skills,
  lootTables,
  chests,
  onClose,
  onSave,
  onDelete,
  onStartDrawSpawnPolygon,
}: MobOverrideModalProps) {
  const [form, setForm] = useState<ZoneMobSpawnDefinition>(() => structuredClone(spawn));
  const selectedBaseMob = mobs.find((m) => m.id === form.mobId) || null;
  const creatureSkins = skins.filter(
    (s) => s.category === 'mob' || s.category === 'boss' || s.category === 'character'
  );

  const updateLocalized = (
    field: 'overrideName' | 'overrideDescription' | 'overrideLore',
    lang: 'vi' | 'en',
    value: string
  ) => {
    setForm((prev) => {
      const current = prev[field] || { vi: '', en: '' };
      const next = { ...current, [lang]: value };
      const isEmpty = !next.vi.trim() && !next.en.trim();
      return { ...prev, [field]: isEmpty ? null : next };
    });
  };

  const addSkillRow = () => {
    const firstSkillId = skills[0]?.id || '';
    const nextRow: EntitySkillConfigEntry = {
      skillId: firstSkillId,
      weight: 1,
      damage: form.baseDamage ?? selectedBaseMob?.baseAtk ?? 15,
      cooldownOverrideMs: 2000,
    };
    setForm((prev) => ({
      ...prev,
      skillsConfig: [...(prev.skillsConfig || []), nextRow],
    }));
  };

  const updateSkillRow = (idx: number, patch: Partial<EntitySkillConfigEntry>) => {
    setForm((prev) => ({
      ...prev,
      skillsConfig: prev.skillsConfig.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    }));
  };

  const removeSkillRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      skillsConfig: prev.skillsConfig.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = () => {
    const cleaned: ZoneMobSpawnDefinition = {
      ...form,
      id: form.id.trim() || `spawn_${Date.now().toString(36)}`,
      zoneId: zone.id,
      levelMin: Math.max(1, Number(form.levelMin) || 1),
      levelMax: Math.max(Math.max(1, Number(form.levelMin) || 1), Number(form.levelMax) || 1),
      hp: form.hp !== null && form.hp !== undefined && String(form.hp) !== '' ? Math.max(1, Number(form.hp)) : null,
      baseDamage:
        form.baseDamage !== null && form.baseDamage !== undefined && String(form.baseDamage) !== ''
          ? Math.max(0, Number(form.baseDamage))
          : null,
      spawnCount: Math.max(0, Number(form.spawnCount) || 0),
      respawnSec: Math.max(0, Number(form.respawnSec) || 0),
      chestId: form.rewardMode === 'CHEST_SPAWN' ? form.chestId || null : null,
    };
    onSave(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto"
      data-testid="mob-override-modal"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-stone-950 border border-amber-500/40 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-stone-900/90 border-b border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center">
              <Skull className="w-4 h-4 text-rose-300" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-amber-100">
                {isNew ? 'Thêm Quái vào Zone (Mob Override)' : `Cấu hình Mob Override: ${form.id}`}
              </h3>
              <p className="text-[11px] text-stone-400">
                Zone: <span className="text-emerald-300 font-semibold">{zone.name.vi || zone.id}</span> ({zone.id})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng modal Mob Override"
            className="p-2 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Row 1: ID, Base Mob, Skin */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-stone-400 font-semibold">Spawn ID</span>
              <input
                type="text"
                value={form.id}
                disabled={!isNew}
                onChange={(e) => setForm((p) => ({ ...p, id: e.target.value }))}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-stone-100 disabled:opacity-60"
              />
            </label>

            <label className="space-y-1">
              <span className="text-stone-400 font-semibold">Quái gốc (Base Mob)</span>
              <select
                value={form.mobId}
                onChange={(e) => {
                  const mob = mobs.find((m) => m.id === e.target.value);
                  setForm((p) => ({
                    ...p,
                    mobId: e.target.value,
                    hp: p.hp ?? mob?.baseHp ?? 80,
                    baseDamage: p.baseDamage ?? mob?.baseAtk ?? 12,
                  }));
                }}
                data-testid="mob-override-mob-select"
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-stone-100"
              >
                {mobs.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name.vi || m.id} ({m.id})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-stone-400 font-semibold">Skin 3D ghi đè (tùy chọn)</span>
              <select
                value={form.skinId || ''}
                onChange={(e) => setForm((p) => ({ ...p, skinId: e.target.value || null }))}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-stone-100"
              >
                <option value="">— Dùng skin mặc định của Base Mob —</option>
                {(creatureSkins.length > 0 ? creatureSkins : skins).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameI18n?.vi || s.id} [{s.category}]
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Row 2: Bilingual Override Metadata */}
          <div className="rounded-xl bg-stone-900/70 border border-stone-800 p-3.5 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Ghi đè Tên / Mô tả / Lore song ngữ (VI / EN)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-stone-400">Tên hiển thị (VI)</span>
                <input
                  type="text"
                  placeholder={selectedBaseMob?.name.vi || 'Để trống để dùng tên gốc'}
                  value={form.overrideName?.vi || ''}
                  onChange={(e) => updateLocalized('overrideName', 'vi', e.target.value)}
                  data-testid="mob-override-name-vi"
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-stone-400">Display Name (EN)</span>
                <input
                  type="text"
                  placeholder={selectedBaseMob?.name.en || 'Leave blank for base name'}
                  value={form.overrideName?.en || ''}
                  onChange={(e) => updateLocalized('overrideName', 'en', e.target.value)}
                  data-testid="mob-override-name-en"
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-stone-400">Mô tả (VI)</span>
                <input
                  type="text"
                  value={form.overrideDescription?.vi || ''}
                  onChange={(e) => updateLocalized('overrideDescription', 'vi', e.target.value)}
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-stone-400">Description (EN)</span>
                <input
                  type="text"
                  value={form.overrideDescription?.en || ''}
                  onChange={(e) => updateLocalized('overrideDescription', 'en', e.target.value)}
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-stone-400">Cốt truyện / Lore (VI)</span>
                <input
                  type="text"
                  value={form.overrideLore?.vi || ''}
                  onChange={(e) => updateLocalized('overrideLore', 'vi', e.target.value)}
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-stone-400">Lore (EN)</span>
                <input
                  type="text"
                  value={form.overrideLore?.en || ''}
                  onChange={(e) => updateLocalized('overrideLore', 'en', e.target.value)}
                  className="w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-stone-100"
                />
              </label>
            </div>
          </div>

          {/* Row 3: Combat & Spawn Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <label className="space-y-1">
              <span className="text-stone-400">Lv Min</span>
              <input
                type="number"
                min={1}
                value={form.levelMin}
                onChange={(e) => setForm((p) => ({ ...p, levelMin: Number(e.target.value) }))}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-1.5 text-stone-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-stone-400">Lv Max</span>
              <input
                type="number"
                min={1}
                value={form.levelMax}
                onChange={(e) => setForm((p) => ({ ...p, levelMax: Number(e.target.value) }))}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-1.5 text-stone-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-stone-400">HP ghi đè</span>
              <input
                type="number"
                min={1}
                value={form.hp ?? ''}
                placeholder={String(selectedBaseMob?.baseHp ?? 60)}
                onChange={(e) =>
                  setForm((p) => ({ ...p, hp: e.target.value === '' ? null : Number(e.target.value) }))
                }
                data-testid="mob-override-hp"
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-1.5 text-stone-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-stone-400">Sát thương</span>
              <input
                type="number"
                min={0}
                value={form.baseDamage ?? ''}
                placeholder={String(selectedBaseMob?.baseAtk ?? 12)}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    baseDamage: e.target.value === '' ? null : Number(e.target.value),
                  }))
                }
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-1.5 text-stone-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-stone-400">Số lượng</span>
              <input
                type="number"
                min={0}
                value={form.spawnCount}
                onChange={(e) => setForm((p) => ({ ...p, spawnCount: Number(e.target.value) }))}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-1.5 text-stone-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-stone-400">Hồi sinh (s)</span>
              <input
                type="number"
                min={0}
                value={form.respawnSec}
                onChange={(e) => setForm((p) => ({ ...p, respawnSec: Number(e.target.value) }))}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-1.5 text-stone-100"
              />
            </label>
          </div>

          {/* Row 4: Skills Override Table */}
          <div className="rounded-xl bg-stone-900/70 border border-stone-800 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Cấu hình Kỹ năng (Weight / Damage / Cooldown Override)
              </span>
              <button
                type="button"
                onClick={addSkillRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 hover:bg-amber-500/30 font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm Skill
              </button>
            </div>
            {form.skillsConfig.length === 0 ? (
              <p className="text-stone-500 italic">Chưa có kỹ năng ghi đè (sẽ dùng bộ skill mặc định của Base Mob).</p>
            ) : (
              <div className="space-y-2">
                {form.skillsConfig.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={row.skillId}
                      onChange={(e) => updateSkillRow(idx, { skillId: e.target.value })}
                      className="col-span-5 rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                    >
                      {skills.map((sk) => (
                        <option key={sk.id} value={sk.id}>
                          {sk.name.vi || sk.id} ({sk.deliveryType})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      placeholder="Weight"
                      title="Trọng số ưu tiên (Weight)"
                      value={row.weight ?? 1}
                      onChange={(e) => updateSkillRow(idx, { weight: Number(e.target.value) })}
                      className="col-span-2 rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Damage"
                      title="Sát thương ghi đè"
                      value={row.damage ?? 0}
                      onChange={(e) => updateSkillRow(idx, { damage: Number(e.target.value) })}
                      className="col-span-2 rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                    />
                    <input
                      type="number"
                      min={0}
                      step={100}
                      placeholder="CD (ms)"
                      title="Cooldown override (ms)"
                      value={row.cooldownOverrideMs ?? 2000}
                      onChange={(e) =>
                        updateSkillRow(idx, { cooldownOverrideMs: Number(e.target.value) })
                      }
                      className="col-span-2 rounded-lg bg-stone-950 border border-stone-700 px-2 py-1.5 text-stone-100"
                    />
                    <button
                      type="button"
                      onClick={() => removeSkillRow(idx)}
                      className="col-span-1 p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Row 5: Reward Mode + Loot/Chest */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-stone-400 font-semibold">Cơ chế Rơi đồ (Reward Mode)</span>
              <select
                value={form.rewardMode}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    rewardMode: e.target.value as 'DIRECT_DROP' | 'CHEST_SPAWN',
                  }))
                }
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-stone-100"
              >
                <option value="DIRECT_DROP">DIRECT_DROP (Rơi thẳng ra đất)</option>
                <option value="CHEST_SPAWN">CHEST_SPAWN (Sinh Rương Shared FFA)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-stone-400 font-semibold">Bảng Loot (loot_table_id)</span>
              <select
                value={form.lootTableId || ''}
                onChange={(e) => setForm((p) => ({ ...p, lootTableId: e.target.value || null }))}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-stone-100"
              >
                <option value="">— Không rơi đồ —</option>
                {lootTables.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {lt.name.vi || lt.id} ({lt.id})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-stone-400 font-semibold">Rương (chest_id)</span>
              <select
                value={form.chestId || ''}
                disabled={form.rewardMode !== 'CHEST_SPAWN'}
                onChange={(e) => setForm((p) => ({ ...p, chestId: e.target.value || null }))}
                className="w-full rounded-lg bg-stone-900 border border-stone-700 px-2.5 py-2 text-stone-100 disabled:opacity-50"
              >
                <option value="">— Chọn Rương —</option>
                {chests.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name.vi || c.id} [{c.rarity}]
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Row 6: Spawn Area Polygon on Canvas */}
          <div className="rounded-xl bg-stone-900/70 border border-stone-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-stone-200">
                Vùng sinh quái tùy chỉnh (`spawn_area_polygon`)
              </div>
              <div className="text-[11px] text-stone-400">
                {form.spawnAreaPolygon.length >= 3
                  ? `Đang dùng đa giác ${form.spawnAreaPolygon.length} đỉnh bên trong Zone.`
                  : 'Chưa vẽ đa giác riêng — quái sẽ sinh phân bố toàn Zone.'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onStartDrawSpawnPolygon(form)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 font-semibold"
              >
                <Pencil className="w-3.5 h-3.5" /> Vẽ trên 2D Canvas
              </button>
              {form.spawnAreaPolygon.length > 0 && (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, spawnAreaPolygon: [] }))}
                  className="px-2.5 py-1.5 rounded-lg bg-stone-800 border border-stone-700 text-stone-300 hover:text-white"
                >
                  Xóa đa giác
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-5 py-3.5 bg-stone-900/90 border-t border-stone-800">
          <div>
            {!isNew && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(form.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25 text-xs font-bold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Xóa Spawn
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-stone-800 border border-stone-700 text-stone-300 hover:text-white text-xs font-bold"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSave}
              data-testid="mob-override-save-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold shadow"
            >
              <Save className="w-3.5 h-3.5" /> Áp dụng Mob Override
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
