import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check, CopyCheck, MapPin, Save } from 'lucide-react';
import {
  buildDefaultRegionWeatherConfig,
  simulateRegionWeatherTimeline,
  WeatherPresetDefinition,
} from '../../../shared/weatherTypes.mjs';
import type { WorldRegionsConfig } from '../../../shared/worldRegions.mjs';
import { fetchAdminWorldRegions, saveAdminWorldRegions } from '../../net/adminClient';
import { applyLiveWorldRegions } from '../../data/worldRegionsStore';
import { AdminNumericInput } from './AdminNumericInput';

function formatMinRange(minSec: number, maxSec: number): string {
  const a = Math.round((minSec / 60) * 10) / 10;
  const b = Math.round((maxSec / 60) * 10) / 10;
  return a === b ? `${a}p` : `${a}–${b}p`;
}

export function AdminRegionWeatherMatrix({
  weatherPresets,
  pushToast,
}: {
  weatherPresets: WeatherPresetDefinition[];
  pushToast: (type: 'ok' | 'err', text: string) => void;
}) {
  const [worldConfig, setWorldConfig] = useState<WorldRegionsConfig | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<string>('the_greenwood');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const presetsById = useMemo(() => {
    const map: Record<string, WeatherPresetDefinition> = {};
    for (const p of weatherPresets) map[p.id] = p;
    return map;
  }, [weatherPresets]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      const res = await fetchAdminWorldRegions();
      if (!mounted) return;
      if (res?.ok && res.config) {
        setWorldConfig(structuredClone(res.config));
        if (res.config.regions.length > 0) {
          setSelectedRegionId((prev) =>
            res.config!.regions.some((r) => r.id === prev) ? prev : res.config!.regions[0].id
          );
        }
      }
      setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const selectedRegion = useMemo(
    () => worldConfig?.regions.find((r) => r.id === selectedRegionId) || null,
    [worldConfig, selectedRegionId]
  );

  const selectedWeather = useMemo(
    () => (selectedRegion ? buildDefaultRegionWeatherConfig(selectedRegion.weather) : null),
    [selectedRegion]
  );

  const timelineSegments = useMemo(() => {
    if (!selectedRegion) return [];
    return simulateRegionWeatherTimeline(selectedRegion, 1337, 3600);
  }, [selectedRegion]);

  const patchRegionWeather = (
    regionId: string,
    updater: (cur: ReturnType<typeof buildDefaultRegionWeatherConfig>) => ReturnType<typeof buildDefaultRegionWeatherConfig>
  ) => {
    setWorldConfig((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      const reg = next.regions.find((r) => r.id === regionId);
      if (reg) {
        reg.weather = updater(buildDefaultRegionWeatherConfig(reg.weather));
      }
      return next;
    });
    setDirty(true);
  };

  const handleBulkApplyTiming = () => {
    if (!selectedWeather || !worldConfig) return;
    setWorldConfig((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      for (const reg of next.regions) {
        const cur = buildDefaultRegionWeatherConfig(reg.weather);
        reg.weather = {
          ...cur,
          mode: selectedWeather.mode,
          baseWeatherId: selectedWeather.baseWeatherId,
          intervalMinSec: selectedWeather.intervalMinSec,
          intervalMaxSec: selectedWeather.intervalMaxSec,
          durationMinSec: selectedWeather.durationMinSec,
          durationMaxSec: selectedWeather.durationMaxSec,
          transitionFadeSec: selectedWeather.transitionFadeSec,
        };
      }
      return next;
    });
    setDirty(true);
    pushToast(
      'ok',
      `Đã áp dụng khung giờ (${formatMinRange(selectedWeather.intervalMinSec, selectedWeather.intervalMaxSec)} nghỉ / ${formatMinRange(selectedWeather.durationMinSec, selectedWeather.durationMaxSec)} rơi) cho toàn bộ ${worldConfig.regions.length} khu vực.`
    );
  };

  const handleSave = async () => {
    if (!worldConfig) return;
    setSaving(true);
    const res = await saveAdminWorldRegions(worldConfig);
    setSaving(false);
    if (res?.ok && res.config) {
      setWorldConfig(structuredClone(res.config));
      applyLiveWorldRegions(res.config, res.version);
      setDirty(false);
      pushToast('ok', 'Đã lưu lịch trình & phân bổ thời tiết cho toàn bộ khu vực!');
    } else {
      pushToast('err', res?.error || 'Lưu cấu hình thời tiết khu vực thất bại.');
    }
  };

  if (loading || !worldConfig) {
    return (
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-6 text-center text-xs text-stone-400">
        Đang tải danh sách khu vực bản đồ...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-950/20 px-4 py-3">
        <div>
          <div className="text-sm font-extrabold text-sky-200 flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-sky-400" />
            Phân Bổ Thời Tiết & Chu Kỳ Rơi Theo Khu Vực (Dynamic Schedule)
          </div>
          <p className="text-[11px] text-stone-400 mt-0.5">
            Thiết lập động khoảng nghỉ (VD: 5–10 phút), thời lượng rơi/bão (VD: 7–10 phút), chuyển mượt và loại thời tiết riêng cho từng khu vực trên bản đồ.
          </p>
        </div>
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 px-3.5 py-2 text-xs font-extrabold text-white shadow"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Đang lưu...' : dirty ? 'Lưu Lịch Thời Tiết Khu Vực' : 'Đã đồng bộ'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: All Regions Overview List */}
        <div className="lg:col-span-5 rounded-xl border border-stone-800 bg-stone-900/70 p-3 space-y-2 max-h-[680px] overflow-y-auto">
          <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400 px-1">
            Danh Sách Khu Vực ({worldConfig.regions.length})
          </div>
          {worldConfig.regions.map((reg) => {
            const w = buildDefaultRegionWeatherConfig(reg.weather);
            const isSel = reg.id === selectedRegionId;
            const activeList = w.allowedWeatherIds.filter((id) => id !== w.baseWeatherId);
            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => setSelectedRegionId(reg.id)}
                className={`w-full text-left rounded-xl border p-2.5 transition-all ${
                  isSel
                    ? 'bg-sky-950/50 border-sky-400/70 shadow'
                    : 'bg-stone-950/60 border-stone-800 hover:border-stone-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0 border border-white/30"
                      style={{ backgroundColor: reg.theme.mapColor }}
                    />
                    <span className="text-xs font-extrabold text-white truncate">{reg.name.vi}</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      w.mode === 'FIXED'
                        ? 'bg-stone-800 border-stone-700 text-stone-300'
                        : 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    }`}
                  >
                    {w.mode === 'FIXED'
                      ? 'Cố định'
                      : `Nghỉ ${formatMinRange(w.intervalMinSec, w.intervalMaxSec)} • Rơi ${formatMinRange(w.durationMinSec, w.durationMaxSec)}`}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {w.mode === 'FIXED' ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-800 text-stone-300">
                      {presetsById[w.defaultWeatherId]?.name.vi || w.defaultWeatherId}
                    </span>
                  ) : activeList.length > 0 ? (
                    activeList.map((wid) => (
                      <span
                        key={wid}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-sky-900/50 border border-sky-500/30 text-sky-200"
                      >
                        {presetsById[wid]?.name.vi || wid}
                      </span>
                    ))
                  ) : (
                    <span className="text-[10px] text-stone-500 italic">Chỉ quang đãng (chưa chọn đợt rơi)</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Selected Region Weather Schedule Editor */}
        {selectedRegion && selectedWeather && (
          <div className="lg:col-span-7 rounded-xl border border-stone-800 bg-stone-900/70 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-3">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-sky-400" />
                <div>
                  <div className="text-sm font-extrabold text-white">{selectedRegion.name.vi}</div>
                  <div className="text-[11px] text-stone-400">{selectedRegion.name.en} • ID: {selectedRegion.id}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleBulkApplyTiming}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 px-2.5 py-1.5 text-[11px] font-bold text-white"
              >
                <CopyCheck className="w-3.5 h-3.5" />
                Áp dụng khung giờ cho tất cả khu vực
              </button>
            </div>

            {/* Mode + Base Weather + Intensity */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-stone-300">Chế độ lịch thời tiết</label>
                <select
                  value={selectedWeather.mode === 'FIXED' ? 'FIXED' : 'SCHEDULED_EVENTS'}
                  onChange={(e) =>
                    patchRegionWeather(selectedRegion.id, (cur) => ({
                      ...cur,
                      mode: e.target.value === 'FIXED' ? 'FIXED' : 'SCHEDULED_EVENTS',
                    }))
                  }
                  className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="SCHEDULED_EVENTS">Theo chu kỳ Nghỉ ↔ Rơi</option>
                  <option value="FIXED">Cố định 1 loại liên tục</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-300">
                  {selectedWeather.mode === 'FIXED' ? 'Thời tiết cố định' : 'Thời tiết nền lúc nghỉ'}
                </label>
                <select
                  value={selectedWeather.mode === 'FIXED' ? selectedWeather.defaultWeatherId : selectedWeather.baseWeatherId}
                  onChange={(e) => {
                    const wid = e.target.value;
                    patchRegionWeather(selectedRegion.id, (cur) =>
                      cur.mode === 'FIXED'
                        ? { ...cur, defaultWeatherId: wid }
                        : { ...cur, baseWeatherId: wid }
                    );
                  }}
                  className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                >
                  {weatherPresets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name.vi}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-300">Cường độ hạt (0.2–2.0×)</label>
                <AdminNumericInput
                  value={selectedWeather.intensityMult}
                  min={0.2}
                  max={2.0}
                  step={0.1}
                  onChange={(v) =>
                    patchRegionWeather(selectedRegion.id, (cur) => ({ ...cur, intensityMult: v }))
                  }
                  className="mt-1 w-full rounded-lg bg-stone-950 border border-stone-700 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
            </div>

            {selectedWeather.mode !== 'FIXED' && (
              <>
                {/* Region Weather Multi-Select */}
                <div className="rounded-xl border border-stone-800 bg-stone-950/60 p-3 space-y-2">
                  <div className="text-xs font-bold text-sky-200">
                    Các loại thời tiết được phép xảy ra tại "{selectedRegion.name.vi}"
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {weatherPresets
                      .filter((w) => w.id !== selectedWeather.baseWeatherId)
                      .map((w) => {
                        const active = selectedWeather.allowedWeatherIds.includes(w.id);
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() =>
                              patchRegionWeather(selectedRegion.id, (cur) => {
                                const nextAllowed = active
                                  ? cur.allowedWeatherIds.filter((id) => id !== w.id)
                                  : [...cur.allowedWeatherIds, w.id];
                                return {
                                  ...cur,
                                  allowedWeatherIds: nextAllowed.length > 0 ? nextAllowed : [cur.baseWeatherId],
                                };
                              })
                            }
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold border transition-colors ${
                              active
                                ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                                : 'bg-stone-900 border-stone-700 text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            {active && <Check className="w-3 h-3 text-sky-300" />}
                            {w.name.vi}
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Dynamic Timing Controls (Minutes & Fade Seconds) */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 rounded-xl border border-stone-800 bg-stone-950/60 p-3">
                  <div>
                    <label className="text-[10px] font-bold text-stone-400 block">Nghỉ tối thiểu (phút)</label>
                    <AdminNumericInput
                      value={Math.round((selectedWeather.intervalMinSec / 60) * 10) / 10}
                      min={0.25}
                      max={60}
                      step={0.5}
                      onChange={(minVal) => {
                        const sec = Math.max(15, Math.round(minVal * 60));
                        patchRegionWeather(selectedRegion.id, (cur) => ({
                          ...cur,
                          intervalMinSec: sec,
                          intervalMaxSec: Math.max(sec, cur.intervalMaxSec),
                        }));
                      }}
                      className="mt-1 w-full rounded bg-stone-900 border border-stone-700 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-stone-400 block">Nghỉ tối đa (phút)</label>
                    <AdminNumericInput
                      value={Math.round((selectedWeather.intervalMaxSec / 60) * 10) / 10}
                      min={0.25}
                      max={60}
                      step={0.5}
                      onChange={(minVal) => {
                        const sec = Math.max(selectedWeather.intervalMinSec, Math.round(minVal * 60));
                        patchRegionWeather(selectedRegion.id, (cur) => ({
                          ...cur,
                          intervalMaxSec: sec,
                        }));
                      }}
                      className="mt-1 w-full rounded bg-stone-900 border border-stone-700 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-sky-300 block">Rơi tối thiểu (phút)</label>
                    <AdminNumericInput
                      value={Math.round((selectedWeather.durationMinSec / 60) * 10) / 10}
                      min={0.25}
                      max={60}
                      step={0.5}
                      onChange={(minVal) => {
                        const sec = Math.max(15, Math.round(minVal * 60));
                        patchRegionWeather(selectedRegion.id, (cur) => ({
                          ...cur,
                          durationMinSec: sec,
                          durationMaxSec: Math.max(sec, cur.durationMaxSec),
                        }));
                      }}
                      className="mt-1 w-full rounded bg-stone-900 border border-sky-700/70 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-sky-300 block">Rơi tối đa (phút)</label>
                    <AdminNumericInput
                      value={Math.round((selectedWeather.durationMaxSec / 60) * 10) / 10}
                      min={0.25}
                      max={60}
                      step={0.5}
                      onChange={(minVal) => {
                        const sec = Math.max(selectedWeather.durationMinSec, Math.round(minVal * 60));
                        patchRegionWeather(selectedRegion.id, (cur) => ({
                          ...cur,
                          durationMaxSec: sec,
                        }));
                      }}
                      className="mt-1 w-full rounded bg-stone-900 border border-sky-700/70 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-amber-300 block">Chuyển mượt (giây)</label>
                    <AdminNumericInput
                      value={selectedWeather.transitionFadeSec}
                      min={2}
                      max={60}
                      step={1}
                      onChange={(v) =>
                        patchRegionWeather(selectedRegion.id, (cur) => ({
                          ...cur,
                          transitionFadeSec: Math.round(v),
                        }))
                      }
                      className="mt-1 w-full rounded bg-stone-900 border border-amber-700/60 px-2 py-1 text-xs text-white"
                    />
                  </div>
                </div>

                {/* Live 60-Minute Visual Timeline Preview */}
                <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-stone-300">Mô phỏng lịch trình 60 phút</span>
                    <span className="text-stone-400">
                      Nghỉ: <b className="text-emerald-300">{formatMinRange(selectedWeather.intervalMinSec, selectedWeather.intervalMaxSec)}</b> •
                      Rơi: <b className="text-sky-300">{formatMinRange(selectedWeather.durationMinSec, selectedWeather.durationMaxSec)}</b>
                    </span>
                  </div>
                  <div className="flex h-7 w-full overflow-hidden rounded-lg border border-stone-800 bg-stone-900">
                    {timelineSegments.map((seg, idx) => {
                      const pct = Math.max(1, ((seg.endSec - seg.startSec) / 3600) * 100);
                      const isActive = seg.phase === 'ACTIVE';
                      const label = presetsById[seg.weatherId]?.name.vi || seg.weatherId;
                      const mins = Math.round(((seg.endSec - seg.startSec) / 60) * 10) / 10;
                      return (
                        <div
                          key={idx}
                          style={{ width: `${pct}%` }}
                          title={`${isActive ? 'Đợt thời tiết' : 'Nghỉ'}: ${label} (${mins} phút)`}
                          className={`flex items-center justify-center overflow-hidden px-1 text-[9px] font-bold truncate border-r border-stone-950/60 ${
                            isActive
                              ? 'bg-sky-500/35 text-sky-100'
                              : 'bg-emerald-950/50 text-emerald-300/80'
                          }`}
                        >
                          {pct >= 11 ? `${label} (${mins}p)` : ''}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[9px] font-mono text-stone-500">
                    <span>0p</span>
                    <span>15p</span>
                    <span>30p</span>
                    <span>45p</span>
                    <span>60p</span>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
