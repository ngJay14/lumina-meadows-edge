import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  Droplets,
  Flame,
  Footprints,
  Leaf,
  Plus,
  RotateCcw,
  Save,
  Snowflake,
  Sparkles,
  Trash2,
  Upload,
  Wind,
  Zap,
} from 'lucide-react';
import {
  sanitizeWeatherPreset,
  WEATHER_CATEGORIES,
  WEATHER_CATEGORY_META,
  WEATHER_ICON_KEYS,
  WeatherCategory,
  WeatherIconKey,
  WeatherPresetDefinition,
} from '../../../shared/weatherTypes.mjs';
import {
  deleteAdminWeatherPreset,
  downloadAdminGltfTemplate,
  fetchAdminWeatherPresets,
  resetAdminWeatherPresets,
  saveAdminWeatherPreset,
  uploadAdminWeatherModel,
} from '../../net/adminClient';
import { useWeatherStore } from '../../store/useWeatherStore';
import { AdminNumericInput } from './AdminNumericInput';
import { AdminRegionWeatherMatrix } from './AdminRegionWeatherMatrix';
import { GlbPreview3D } from './GlbPreview3D';
import { ModelDownloadButtons } from './ModelDownloadButtons';

function WeatherIcon({ iconKey, className = 'w-4 h-4' }: { iconKey: WeatherIconKey; className?: string }) {
  switch (iconKey) {
    case 'snow':
    case 'blizzard':
      return <Snowflake className={`${className} text-sky-300`} />;
    case 'rain':
      return <Droplets className={`${className} text-cyan-300`} />;
    case 'storm':
      return <Zap className={`${className} text-amber-300`} />;
    case 'sand':
      return <Wind className={`${className} text-amber-400`} />;
    case 'heat':
      return <Flame className={`${className} text-orange-400`} />;
    case 'sakura':
    case 'spore':
      return <Sparkles className={`${className} text-pink-300`} />;
    case 'leaf':
      return <Leaf className={`${className} text-orange-300`} />;
    default:
      return <Cloud className={`${className} text-slate-300`} />;
  }
}

export function AdminWeatherTab({
  pushToast,
}: {
  pushToast: (type: 'ok' | 'err', text: string) => void;
}) {
  const [presets, setPresets] = useState<WeatherPresetDefinition[]>([]);
  const [subView, setSubView] = useState<'SCHEDULE' | 'PRESETS'>('SCHEDULE');
  const [selectedId, setSelectedId] = useState<string>('weather_snow');
  const [draft, setDraft] = useState<WeatherPresetDefinition | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<'particle' | 'footprint' | null>(null);
  const [dirty, setDirty] = useState(false);

  const particleInputRef = useRef<HTMLInputElement | null>(null);
  const footprintInputRef = useRef<HTMLInputElement | null>(null);

  const loadPresets = async (keepSelection = true) => {
    setLoading(true);
    const res = await fetchAdminWeatherPresets();
    if (res?.ok && Array.isArray(res.presets)) {
      setPresets(res.presets);
      useWeatherStore.getState().setPresets(res.presets, res.version);
      const nextSel =
        keepSelection && res.presets.some((p) => p.id === selectedId)
          ? selectedId
          : res.presets[0]?.id || '';
      setSelectedId(nextSel);
      const found = res.presets.find((p) => p.id === nextSel) || null;
      setDraft(found ? structuredClone(found) : null);
      setDirty(false);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadPresets(false);
  }, []);

  const handleSelect = (p: WeatherPresetDefinition) => {
    setSelectedId(p.id);
    setDraft(structuredClone(p));
    setDirty(false);
  };

  const patchDraft = (updater: (prev: WeatherPresetDefinition) => WeatherPresetDefinition) => {
    setDraft((prev) => (prev ? updater(structuredClone(prev)) : prev));
    setDirty(true);
  };

  const handleCreateNew = () => {
    const id = `weather_custom_${Date.now().toString(36).slice(-4)}`;
    const fresh = sanitizeWeatherPreset({
      id,
      slug: id,
      name: { vi: 'Thời tiết tùy chỉnh', en: 'Custom Weather' },
      description: { vi: 'Hiệu ứng thời tiết mới.', en: 'New custom weather effect.' },
      category: 'PRECIPITATION',
      iconKey: 'snow',
      defaultParticleModelPath: '/models/weather/weather_snowflake.glb',
      particles: { enabled: true },
      footprints: {
        enabled: true,
        defaultModelPath: '/models/weather/weather_footprint_snow.glb',
        fadeDurationSec: 8,
      },
      isBuiltin: false,
    });
    setSelectedId(fresh.id);
    setDraft(fresh);
    setDirty(true);
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    const exists = presets.some((p) => p.id === draft.id);
    const res = await saveAdminWeatherPreset(draft, !exists);
    setSaving(false);
    if (res?.ok && Array.isArray(res.presets)) {
      setPresets(res.presets);
      useWeatherStore.getState().setPresets(res.presets, res.version);
      const saved = res.presets.find((p) => p.id === draft.id) || res.preset || draft;
      setDraft(structuredClone(saved));
      setDirty(false);
      pushToast('ok', `Đã lưu thời tiết "${saved.name.vi}"`);
    } else {
      pushToast('err', res?.error || 'Lưu thời tiết thất bại.');
    }
  };

  const handleDelete = async () => {
    if (!draft || draft.isBuiltin) return;
    if (!window.confirm(`Xóa thời tiết tùy chỉnh "${draft.name.vi}"?`)) return;
    const res = await deleteAdminWeatherPreset(draft.id);
    if (res?.ok && Array.isArray(res.presets)) {
      setPresets(res.presets);
      useWeatherStore.getState().setPresets(res.presets, res.version);
      const next = res.presets[0] || null;
      setSelectedId(next?.id || '');
      setDraft(next ? structuredClone(next) : null);
      setDirty(false);
      pushToast('ok', 'Đã xóa thời tiết tùy chỉnh.');
    } else {
      pushToast('err', res?.error || 'Không thể xóa thời tiết.');
    }
  };

  const handleResetDefaults = async () => {
    if (!window.confirm('Khôi phục toàn bộ 10 thời tiết mặc định về thông số chuẩn ban đầu?')) return;
    const res = await resetAdminWeatherPresets();
    if (res?.ok && Array.isArray(res.presets)) {
      setPresets(res.presets);
      useWeatherStore.getState().setPresets(res.presets, res.version);
      const found = res.presets.find((p) => p.id === selectedId) || res.presets[0] || null;
      setDraft(found ? structuredClone(found) : null);
      setDirty(false);
      pushToast('ok', 'Đã khôi phục 10 loại thời tiết mặc định.');
    } else {
      pushToast('err', res?.error || 'Khôi phục thất bại.');
    }
  };

  const handleUploadGlb = async (slot: 'particle' | 'footprint', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !draft) return;

    // Ensure preset exists in DB before uploading a model to it
    if (!presets.some((p) => p.id === draft.id)) {
      const pre = await saveAdminWeatherPreset(draft, true);
      if (!pre?.ok) {
        pushToast('err', pre?.error || 'Cần lưu thời tiết trước khi tải file .glb.');
        return;
      }
    }

    setUploadingSlot(slot);
    const res = await uploadAdminWeatherModel(draft.id, slot, file);
    setUploadingSlot(null);
    if (res?.ok && Array.isArray(res.presets)) {
      setPresets(res.presets);
      useWeatherStore.getState().setPresets(res.presets, res.version);
      const updated = res.presets.find((p) => p.id === draft.id) || res.preset;
      if (updated) setDraft(structuredClone(updated));
      setDirty(false);
      pushToast('ok', `Đã tải lên model 3D (${slot === 'particle' ? 'Hạt' : 'Dấu chân'}) thành công!`);
    } else {
      pushToast('err', res?.error || 'Upload .glb thất bại.');
    }
  };

  const particlePreviewUrl = useMemo(
    () => draft?.particleModelUrl || draft?.defaultParticleModelPath || '',
    [draft]
  );
  const footprintPreviewUrl = useMemo(
    () => draft?.footprints?.modelUrl || draft?.footprints?.defaultModelPath || '',
    [draft]
  );

  if (loading) {
    return (
      <div className="rounded-2xl bg-stone-900/80 border border-stone-800 p-10 text-center text-xs text-sky-200 font-semibold">
        Đang tải Kho Thời Tiết & Hiệu Ứng 3D...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-white flex items-center gap-2">
            <Snowflake className="w-4 h-4 text-sky-400" />
            Thời Tiết Động, Dấu Chân 3D & Tương Tác Gameplay
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            Thiết lập hạt 3D, dấu chân mờ dần theo thời gian, sương mù, lực đẩy gió & tốc độ di chuyển. Mọi hiệu ứng 3D đều có file mẫu .GLB/.GLTF tải xuống chỉnh sửa trong Blender.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadAdminGltfTemplate('weather_particle', 'lumina_weather_particle_template.gltf')}
            className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Mẫu Hạt (.GLTF)
          </button>
          <button
            type="button"
            onClick={() => void downloadAdminGltfTemplate('weather_footprint', 'lumina_weather_footprint_template.gltf')}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Mẫu Dấu Chân (.GLTF)
          </button>
          <button
            type="button"
            onClick={handleCreateNew}
            className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Tạo Thời Tiết Mới
          </button>
          <button
            type="button"
            onClick={() => void handleResetDefaults()}
            className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-300 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset 10 Mẫu Gốc
          </button>
        </div>
      </div>

      {/* Sub-view Switcher: Region Schedule Matrix vs Weather Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubView('SCHEDULE')}
          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
            subView === 'SCHEDULE'
              ? 'bg-sky-600/25 border-sky-400 text-sky-100 shadow'
              : 'bg-stone-900/70 border-stone-800 text-stone-400 hover:text-stone-200'
          }`}
        >
          🗓️ Lịch Rơi & Phân Bổ Khu Vực (Dynamic Schedule)
        </button>
        <button
          type="button"
          onClick={() => setSubView('PRESETS')}
          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
            subView === 'PRESETS'
              ? 'bg-sky-600/25 border-sky-400 text-sky-100 shadow'
              : 'bg-stone-900/70 border-stone-800 text-stone-400 hover:text-stone-200'
          }`}
        >
          ❄️ Kho Preset Thời Tiết & Model 3D ({presets.length})
        </button>
      </div>

      {subView === 'SCHEDULE' ? (
        <AdminRegionWeatherMatrix weatherPresets={presets} pushToast={pushToast} />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left List */}
        <div className="lg:col-span-4 rounded-2xl bg-stone-900/85 border border-stone-800 p-3 space-y-2 max-h-[76vh] overflow-y-auto">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400 px-1">
            Danh sách Thời Tiết ({presets.length})
          </div>
          {presets.map((p) => {
            const active = draft?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelect(p)}
                className={`w-full text-left p-3 rounded-xl border transition-all ${
                  active
                    ? 'bg-sky-500/15 border-sky-400/60 shadow-md'
                    : 'bg-stone-950/60 border-stone-800/80 hover:border-stone-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <WeatherIcon iconKey={p.iconKey} className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-extrabold text-white truncate">{p.name.vi}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {p.footprints.enabled && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[9px] text-emerald-200 font-bold">
                        Dấu chân
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[9px] text-stone-300 font-mono">
                      {Math.round(p.playerEffects.moveSpeedMult * 100)}% SPD
                    </span>
                  </div>
                </div>
                <div className="text-[11px] text-stone-400 mt-1 line-clamp-1">
                  {p.playerEffects.statusLabel.vi}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Inspector */}
        {draft && (
          <div className="lg:col-span-8 space-y-4">
            {/* Save Bar */}
            <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <WeatherIcon iconKey={draft.iconKey} className="w-5 h-5" />
                <div>
                  <div className="text-sm font-extrabold text-white">{draft.name.vi}</div>
                  <div className="text-[11px] text-stone-400 font-mono">{draft.id}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!draft.isBuiltin && (
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className={`px-4 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                    dirty
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
                      : 'bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Đang lưu...' : dirty ? 'Lưu Thay Đổi' : 'Đã Lưu'}
                </button>
              </div>
            </div>

            {/* 3D Models Preview + Upload / Download (.GLB & .GLTF) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Particle 3D Model Card */}
              <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-sky-200">Model Hạt Thời Tiết 3D (.GLB)</div>
                  <ModelDownloadButtons
                    modelUrl={particlePreviewUrl}
                    filenameBase={`${draft.id}_particle`}
                    compact
                  />
                </div>
                <div className="h-44 rounded-xl overflow-hidden bg-stone-950 border border-stone-800">
                  {particlePreviewUrl ? (
                    <GlbPreview3D url={particlePreviewUrl} scale={1} offsetY={0} rotationYDeg={0} />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-stone-500">
                      Không dùng hạt 3D (Quang đãng)
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <input
                    ref={particleInputRef}
                    type="file"
                    accept=".glb"
                    className="hidden"
                    onChange={(e) => void handleUploadGlb('particle', e)}
                  />
                  <button
                    type="button"
                    disabled={uploadingSlot !== null}
                    onClick={() => particleInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingSlot === 'particle' ? 'Đang tải...' : 'Upload Hạt .GLB'}
                  </button>
                  <span className="text-[10px] text-stone-400 truncate max-w-[160px]" title={particlePreviewUrl}>
                    {particlePreviewUrl || '—'}
                  </span>
                </div>
              </div>

              {/* Footprint 3D Model Card */}
              <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-emerald-200 flex items-center gap-1.5">
                    <Footprints className="w-3.5 h-3.5" />
                    Model Dấu Chân 3D (.GLB)
                  </div>
                  <ModelDownloadButtons
                    modelUrl={footprintPreviewUrl}
                    filenameBase={`${draft.id}_footprint`}
                    compact
                  />
                </div>
                <div className="h-44 rounded-xl overflow-hidden bg-stone-950 border border-stone-800">
                  {footprintPreviewUrl ? (
                    <GlbPreview3D url={footprintPreviewUrl} scale={1} offsetY={0} rotationYDeg={0} />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-stone-500">
                      Chưa gắn model dấu chân 3D
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <input
                    ref={footprintInputRef}
                    type="file"
                    accept=".glb"
                    className="hidden"
                    onChange={(e) => void handleUploadGlb('footprint', e)}
                  />
                  <button
                    type="button"
                    disabled={uploadingSlot !== null}
                    onClick={() => footprintInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingSlot === 'footprint' ? 'Đang tải...' : 'Upload Dấu Chân .GLB'}
                  </button>
                  <span className="text-[10px] text-stone-400 truncate max-w-[160px]" title={footprintPreviewUrl}>
                    {footprintPreviewUrl || '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Basic Metadata */}
            <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-stone-300">Tên Tiếng Việt</label>
                <input
                  value={draft.name.vi}
                  onChange={(e) => patchDraft((d) => ({ ...d, name: { ...d.name, vi: e.target.value } }))}
                  className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-stone-300">Tên Tiếng Anh</label>
                <input
                  value={draft.name.en}
                  onChange={(e) => patchDraft((d) => ({ ...d, name: { ...d.name, en: e.target.value } }))}
                  className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-stone-300">Phân loại</label>
                <select
                  value={draft.category}
                  onChange={(e) => patchDraft((d) => ({ ...d, category: e.target.value as WeatherCategory }))}
                  className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                >
                  {WEATHER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {WEATHER_CATEGORY_META[c].name.vi}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-stone-300">Biểu tượng HUD</label>
                <select
                  value={draft.iconKey}
                  onChange={(e) => patchDraft((d) => ({ ...d, iconKey: e.target.value as WeatherIconKey }))}
                  className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                >
                  {WEATHER_ICON_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Player Gameplay Interaction Settings */}
            <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-4 space-y-3">
              <div className="text-xs font-extrabold text-amber-300 uppercase tracking-wider">
                Tương Tác Với Player (Gameplay)
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Hệ số Tốc độ (0.45–1.45)</label>
                  <AdminNumericInput
                    value={draft.playerEffects.moveSpeedMult}
                    step={0.02}
                    min={0.45}
                    max={1.45}
                    onChange={(v) => patchDraft((d) => ({ ...d, playerEffects: { ...d.playerEffects, moveSpeedMult: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Hao Stamina (0.5–2.5)</label>
                  <AdminNumericInput
                    value={draft.playerEffects.staminaDrainMult}
                    step={0.05}
                    min={0.5}
                    max={2.5}
                    onChange={(v) => patchDraft((d) => ({ ...d, playerEffects: { ...d.playerEffects, staminaDrainMult: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Hồi Stamina (0.35–2.0)</label>
                  <AdminNumericInput
                    value={draft.playerEffects.staminaRegenMult}
                    step={0.05}
                    min={0.35}
                    max={2.0}
                    onChange={(v) => patchDraft((d) => ({ ...d, playerEffects: { ...d.playerEffects, staminaRegenMult: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Lực đẩy gió (m/s)</label>
                  <AdminNumericInput
                    value={draft.playerEffects.windPushForce}
                    step={0.1}
                    min={0}
                    max={4}
                    onChange={(v) => patchDraft((d) => ({ ...d, playerEffects: { ...d.playerEffects, windPushForce: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Sát thương môi trường / giây</label>
                  <AdminNumericInput
                    value={draft.playerEffects.dotDamagePerSec}
                    step={0.5}
                    min={0}
                    max={25}
                    onChange={(v) => patchDraft((d) => ({ ...d, playerEffects: { ...d.playerEffects, dotDamagePerSec: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Sát thương Sét đánh</label>
                  <AdminNumericInput
                    value={draft.playerEffects.lightningHazardDamage}
                    step={1}
                    min={0}
                    max={150}
                    onChange={(v) =>
                      patchDraft((d) => ({ ...d, playerEffects: { ...d.playerEffects, lightningHazardDamage: Math.round(v) } }))
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Nhãn hiệu ứng HUD (VI)</label>
                  <input
                    value={draft.playerEffects.statusLabel.vi}
                    onChange={(e) =>
                      patchDraft((d) => ({
                        ...d,
                        playerEffects: {
                          ...d.playerEffects,
                          statusLabel: { ...d.playerEffects.statusLabel, vi: e.target.value },
                        },
                      }))
                    }
                    className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Nhãn hiệu ứng HUD (EN)</label>
                  <input
                    value={draft.playerEffects.statusLabel.en}
                    onChange={(e) =>
                      patchDraft((d) => ({
                        ...d,
                        playerEffects: {
                          ...d.playerEffects,
                          statusLabel: { ...d.playerEffects.statusLabel, en: e.target.value },
                        },
                      }))
                    }
                    className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.playerEffects.lightningHazardEnabled}
                  onChange={(e) =>
                    patchDraft((d) => ({
                      ...d,
                      atmosphere: { ...d.atmosphere, lightningEnabled: e.target.checked || d.atmosphere.lightningEnabled },
                      playerEffects: { ...d.playerEffects, lightningHazardEnabled: e.target.checked },
                    }))
                  }
                />
                Bật vùng sét đánh báo trước gây sát thương
              </label>
            </div>

            {/* Footprints Settings */}
            <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold text-emerald-300 uppercase tracking-wider">
                  Dấu Chân 3D Mờ Dần Theo Thời Gian
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.footprints.enabled}
                    onChange={(e) =>
                      patchDraft((d) => ({ ...d, footprints: { ...d.footprints, enabled: e.target.checked } }))
                    }
                  />
                  Bật Dấu Chân
                </label>
              </div>
              {draft.footprints.enabled && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[11px] text-stone-300 font-semibold">Thời gian biến mất (s)</label>
                    <AdminNumericInput
                      value={draft.footprints.fadeDurationSec}
                      step={0.5}
                      min={1.5}
                      max={45}
                      onChange={(v) => patchDraft((d) => ({ ...d, footprints: { ...d.footprints, fadeDurationSec: v } }))}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-stone-300 font-semibold">Khoảng cách bước (m)</label>
                    <AdminNumericInput
                      value={draft.footprints.strideDistanceM}
                      step={0.05}
                      min={0.35}
                      max={2.5}
                      onChange={(v) => patchDraft((d) => ({ ...d, footprints: { ...d.footprints, strideDistanceM: v } }))}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-stone-300 font-semibold">Tỉ lệ dấu chân</label>
                    <AdminNumericInput
                      value={draft.footprints.scale}
                      step={0.05}
                      min={0.3}
                      max={3.0}
                      onChange={(v) => patchDraft((d) => ({ ...d, footprints: { ...d.footprints, scale: v } }))}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-stone-300 font-semibold">Màu dấu chân</label>
                    <input
                      type="color"
                      value={draft.footprints.color}
                      onChange={(e) => patchDraft((d) => ({ ...d, footprints: { ...d.footprints, color: e.target.value } }))}
                      className="mt-1 w-full h-8 rounded bg-stone-950 border border-stone-700 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 3D Particles & Atmosphere Settings */}
            <div className="rounded-2xl bg-stone-900/85 border border-stone-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold text-sky-300 uppercase tracking-wider">
                  Thông Số Hạt 3D & Bầu Không Khí
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.particles.enabled}
                    onChange={(e) =>
                      patchDraft((d) => ({ ...d, particles: { ...d.particles, enabled: e.target.checked } }))
                    }
                  />
                  Bật Hạt 3D
                </label>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Số hạt (HIGH)</label>
                  <AdminNumericInput
                    value={draft.particles.countHigh}
                    step={20}
                    min={0}
                    max={1200}
                    onChange={(v) => patchDraft((d) => ({ ...d, particles: { ...d.particles, countHigh: Math.round(v) } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Số hạt (BALANCED)</label>
                  <AdminNumericInput
                    value={draft.particles.countBalanced}
                    step={10}
                    min={0}
                    max={800}
                    onChange={(v) => patchDraft((d) => ({ ...d, particles: { ...d.particles, countBalanced: Math.round(v) } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Tốc độ rơi (m/s)</label>
                  <AdminNumericInput
                    value={draft.particles.fallSpeed}
                    step={0.5}
                    min={0}
                    max={40}
                    onChange={(v) => patchDraft((d) => ({ ...d, particles: { ...d.particles, fallSpeed: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Gió X (m/s)</label>
                  <AdminNumericInput
                    value={draft.particles.windX}
                    step={0.5}
                    min={-30}
                    max={30}
                    onChange={(v) => patchDraft((d) => ({ ...d, particles: { ...d.particles, windX: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Mật độ sương mù</label>
                  <AdminNumericInput
                    value={draft.atmosphere.fogDensityMult}
                    step={0.05}
                    min={0.6}
                    max={2.5}
                    onChange={(v) => patchDraft((d) => ({ ...d, atmosphere: { ...d.atmosphere, fogDensityMult: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Cường độ mặt trời</label>
                  <AdminNumericInput
                    value={draft.atmosphere.sunIntensityMult}
                    step={0.05}
                    min={0.25}
                    max={1.4}
                    onChange={(v) => patchDraft((d) => ({ ...d, atmosphere: { ...d.atmosphere, sunIntensityMult: v } }))}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Màu Hạt</label>
                  <input
                    type="color"
                    value={draft.particles.color}
                    onChange={(e) => patchDraft((d) => ({ ...d, particles: { ...d.particles, color: e.target.value } }))}
                    className="mt-1 w-full h-8 rounded bg-stone-950 border border-stone-700 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-stone-300 font-semibold">Màu Sương Mù</label>
                  <input
                    type="color"
                    value={draft.atmosphere.fogTint}
                    onChange={(e) => patchDraft((d) => ({ ...d, atmosphere: { ...d.atmosphere, fogTint: e.target.value } }))}
                    className="mt-1 w-full h-8 rounded bg-stone-950 border border-stone-700 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
