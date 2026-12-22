import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Music,
  Play,
  Plus,
  RotateCcw,
  Save,
  Shuffle,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  BGM_CONTEXTS,
  BGM_CONTEXT_META,
  buildDefaultAudioBgmConfig,
  sanitizeAudioBgmConfig,
  type AudioBgmConfig,
  type BgmContext,
  type BgmTrackEntry,
} from '../../../shared/bgmCatalog.mjs';
import { soundEngine } from '../../utils/audio';
import { adminUploadAudioBlob } from '../../net/adminClient';
import { AdminJsonToolkit } from './AdminJsonToolkit';

interface AdminBgmTabProps {
  audioConfig: AudioBgmConfig;
  saving: boolean;
  onChange: (next: AudioBgmConfig) => void;
  onSave: (next: AudioBgmConfig) => Promise<void>;
}

export function AdminBgmTab({ audioConfig, saving, onChange, onSave }: AdminBgmTabProps) {
  const [selectedCtx, setSelectedCtx] = useState<BgmContext>('EXPLORE_DAY');
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      soundEngine.stopPreview();
    };
  }, []);

  const ctxPlaylist = audioConfig.contexts[selectedCtx];
  const ctxMeta = BGM_CONTEXT_META[selectedCtx];

  const updateContext = (ctx: BgmContext, patch: Partial<AudioBgmConfig['contexts'][BgmContext]>) => {
    onChange({
      ...audioConfig,
      contexts: {
        ...audioConfig.contexts,
        [ctx]: {
          ...audioConfig.contexts[ctx],
          ...patch,
        },
      },
    });
  };

  const handleTogglePreview = (track: BgmTrackEntry) => {
    if (playingTrackId === track.id) {
      soundEngine.stopPreview();
      setPlayingTrackId(null);
      return;
    }
    const vol = Math.min(1, Math.max(0.1, ctxPlaylist.volume * audioConfig.masterBgmVolume));
    const started = soundEngine.previewBgmTrack(track, vol);
    if (started) {
      setPlayingTrackId(track.id);
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setStatusMsg(null);
    try {
      const res = await adminUploadAudioBlob(file);
      if (!res.ok || !res.sha256) {
        setStatusMsg({ ok: false, text: res.error || 'Upload audio thất bại.' });
        return;
      }
      const baseTitle = file.name.replace(/\.(mp3|ogg|wav)$/i, '').slice(0, 60) || 'Custom BGM';
      const newTrack: BgmTrackEntry = {
        id: `custom_${res.sha256.slice(0, 12)}`,
        title: { vi: baseTitle, en: baseTitle },
        moodTag: 'Upload DB',
        sourceType: 'BLOB',
        presetKey: null,
        blobSha256: res.sha256,
        url: null,
        enabled: true,
      };
      const exists = ctxPlaylist.tracks.some((t) => t.id === newTrack.id);
      const nextTracks = exists ? ctxPlaylist.tracks : [newTrack, ...ctxPlaylist.tracks];
      updateContext(selectedCtx, {
        tracks: nextTracks,
        activeTrackId: newTrack.id,
      });
      setStatusMsg({ ok: true, text: `Đã lưu "${file.name}" vào PostgreSQL (asset_blobs). Nhấn Lưu để áp dụng!` });
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
    } finally {
      setUploading(false);
    }
  };

  const handleResetDefaults = () => {
    soundEngine.stopPreview();
    setPlayingTrackId(null);
    onChange(buildDefaultAudioBgmConfig());
    setStatusMsg({ ok: true, text: 'Đã khôi phục danh sách 50 bản nhạc mặc định (chưa lưu).' });
  };

  return (
    <div className="space-y-4">
      {/* Compact Header Bar */}
      <div className="p-3.5 rounded-2xl bg-[#16100c] border border-[#7c5a3a]/75 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-center">
            <Music className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-amber-100">
              Quản Lý Nhạc Nền (BGM — 8 Ngữ Cảnh)
            </h2>
            <p className="text-[11px] text-stone-400">
              50 bản nhạc dựng sẵn + Upload .mp3/.ogg/.wav lưu trực tiếp PostgreSQL
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <AdminJsonToolkit<AudioBgmConfig>
            sectionName="Nhạc Nền BGM"
            filePrefix="audio_bgm"
            sampleData={buildDefaultAudioBgmConfig()}
            currentData={audioConfig}
            compact
            validate={(parsed) => {
              if (!parsed || typeof parsed !== 'object') {
                return { ok: false, error: 'Dữ liệu phải là object AudioBgmConfig.' };
              }
              const clean = sanitizeAudioBgmConfig(parsed);
              return {
                ok: true,
                data: clean,
                summary: `Hợp lệ — 8 ngữ cảnh BGM, Master ${Math.round(clean.masterBgmVolume * 100)}%, Crossfade ${clean.crossfadeMs}ms`,
              };
            }}
            onApply={(clean) => {
              onChange(clean);
            }}
          />
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-[11px] font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Mặc định
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSave(audioConfig)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 hover:brightness-110 border border-amber-300/70 text-amber-50 text-xs font-extrabold shadow transition disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Đang lưu...' : 'Lưu & Phát Sóng'}
          </button>
        </div>
      </div>

      {/* Global Master Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="p-3 rounded-xl bg-[#16100c] border border-[#5b4129]/60 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-amber-400" />
            Âm lượng tổng
          </span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={audioConfig.masterBgmVolume}
              onChange={(e) => onChange({ ...audioConfig, masterBgmVolume: Number(e.target.value) })}
              className="w-24 accent-amber-400"
            />
            <span className="text-xs font-mono text-amber-300 w-10 text-right">
              {Math.round(audioConfig.masterBgmVolume * 100)}%
            </span>
          </div>
        </div>
        <div className="p-3 rounded-xl bg-[#16100c] border border-[#5b4129]/60 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-amber-200">Crossfade (ms)</span>
          <input
            type="number"
            min={100}
            max={4000}
            step={100}
            value={audioConfig.crossfadeMs}
            onChange={(e) => onChange({ ...audioConfig, crossfadeMs: Math.max(100, Number(e.target.value) || 800) })}
            className="w-24 px-2 py-1 rounded-lg bg-[#0d0907] border border-[#5b4129] text-xs font-mono text-amber-100 text-right"
          />
        </div>
        <div className="p-3 rounded-xl bg-[#16100c] border border-[#5b4129]/60 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-amber-200">Giữ nhạc đánh quái (s)</span>
          <input
            type="number"
            min={2}
            max={20}
            step={1}
            value={audioConfig.combatHoldSec}
            onChange={(e) => onChange({ ...audioConfig, combatHoldSec: Math.max(2, Number(e.target.value) || 6) })}
            className="w-20 px-2 py-1 rounded-lg bg-[#0d0907] border border-[#5b4129] text-xs font-mono text-amber-100 text-right"
          />
        </div>
      </div>

      {statusMsg && (
        <div
          className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
            statusMsg.ok
              ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/50 text-rose-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Master-Detail Layout: 8 Context Cards (Left) + Track Playlist (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className="lg:col-span-4 space-y-1.5">
          {BGM_CONTEXTS.map((ctx) => {
            const meta = BGM_CONTEXT_META[ctx];
            const pl = audioConfig.contexts[ctx];
            const activeTrack = pl.tracks.find((t) => t.id === pl.activeTrackId) || pl.tracks[0];
            const isSel = selectedCtx === ctx;
            return (
              <button
                key={ctx}
                type="button"
                onClick={() => setSelectedCtx(ctx)}
                className={`w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                  isSel
                    ? 'bg-amber-950/45 border-amber-400 shadow-md'
                    : 'bg-[#16100c] border-[#5b4129]/55 hover:border-amber-500/50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-lg shrink-0">{meta.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-100 truncate">{meta.label.vi}</div>
                    <div className="text-[10px] text-stone-400 truncate">
                      {pl.playMode === 'SHUFFLE' ? '🔀 Ngẫu nhiên' : `♪ ${activeTrack?.title.vi || '—'}`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 text-[10px] font-mono text-amber-300">
                    {pl.tracks.filter((t) => t.enabled).length}/{pl.tracks.length}
                  </span>
                  <span
                    className={`w-2 h-2 rounded-full ${pl.enabled ? 'bg-emerald-400' : 'bg-stone-600'}`}
                    title={pl.enabled ? 'Đang bật' : 'Đang tắt'}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-8 rounded-2xl bg-[#16100c] border border-[#7c5a3a]/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#5b4129]/50 pb-3">
            <div className="flex items-center gap-2">
              <span className="text-xl">{ctxMeta.icon}</span>
              <div>
                <h3 className="font-display font-bold text-sm text-amber-100">{ctxMeta.label.vi}</h3>
                <p className="text-[11px] text-stone-400">{ctxMeta.description.vi}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0f0b08] border border-stone-700 text-[11px] text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ctxPlaylist.enabled}
                  onChange={(e) => updateContext(selectedCtx, { enabled: e.target.checked })}
                  className="accent-amber-400"
                />
                Bật nhạc
              </label>
              <button
                type="button"
                onClick={() =>
                  updateContext(selectedCtx, {
                    playMode: ctxPlaylist.playMode === 'SHUFFLE' ? 'SINGLE' : 'SHUFFLE',
                  })
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                  ctxPlaylist.playMode === 'SHUFFLE'
                    ? 'bg-purple-950/70 border-purple-400 text-purple-200'
                    : 'bg-[#0f0b08] border-stone-700 text-stone-300'
                }`}
              >
                <Shuffle className="w-3 h-3" />
                {ctxPlaylist.playMode === 'SHUFFLE' ? 'Phát ngẫu nhiên' : 'Lặp 1 bài chọn'}
              </button>
              <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0f0b08] border border-stone-700">
                <Volume2 className="w-3.5 h-3.5 text-amber-300" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={ctxPlaylist.volume}
                  onChange={(e) => updateContext(selectedCtx, { volume: Number(e.target.value) })}
                  className="w-16 accent-amber-400"
                />
                <span className="text-[10px] font-mono text-amber-200 w-7">
                  {Math.round(ctxPlaylist.volume * 100)}%
                </span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.ogg,.wav,audio/mpeg,audio/ogg,audio/wav"
                onChange={handleUploadAudio}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-500/60 text-emerald-200 text-[11px] font-bold"
              >
                {uploading ? <Upload className="w-3 h-3 animate-bounce" /> : <Plus className="w-3 h-3" />}
                {uploading ? 'Đang tải...' : 'Upload Audio (DB)'}
              </button>
            </div>
          </div>

          {/* Shuffle Auto-Switch Interval Controls (only shown when playMode === 'SHUFFLE') */}
          {ctxPlaylist.playMode === 'SHUFFLE' && (
            <div className="p-2.5 rounded-xl bg-purple-950/30 border border-purple-500/40 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-purple-100 font-semibold flex items-center gap-1.5">
                <Shuffle className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                <span>Tự động chuyển bài ngẫu nhiên:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { sec: 0, label: 'Không tự chuyển (đổi khi vào lại game)' },
                  { sec: 60, label: '1 phút' },
                  { sec: 120, label: '2 phút' },
                  { sec: 180, label: '3 phút' },
                  { sec: 300, label: '5 phút' },
                  { sec: 600, label: '10 phút' },
                ].map((opt) => {
                  const active = (ctxPlaylist.shuffleIntervalSec ?? 0) === opt.sec;
                  return (
                    <button
                      key={opt.sec}
                      type="button"
                      onClick={() => updateContext(selectedCtx, { shuffleIntervalSec: opt.sec })}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                        active
                          ? 'bg-purple-500/35 border-purple-300 text-purple-100'
                          : 'bg-[#0f0b08] border-stone-700 text-stone-300 hover:border-purple-400/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0f0b08] border border-stone-700">
                  <input
                    type="number"
                    min={0}
                    max={3600}
                    step={10}
                    value={ctxPlaylist.shuffleIntervalSec ?? 0}
                    onChange={(e) =>
                      updateContext(selectedCtx, {
                        shuffleIntervalSec: Math.max(0, Math.min(3600, Math.round(Number(e.target.value) || 0))),
                      })
                    }
                    className="w-14 bg-transparent text-[11px] font-mono text-purple-200 text-right outline-none"
                    title="Số giây tự động chuyển bài (0 = không tự chuyển)"
                  />
                  <span className="text-[10px] text-stone-400">giây</span>
                </div>
              </div>
            </div>
          )}

          {/* Compact Track List */}
          <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
            {ctxPlaylist.tracks.map((track) => {
              const isSelected = ctxPlaylist.activeTrackId === track.id;
              const isPlaying = playingTrackId === track.id;
              return (
                <div
                  key={track.id}
                  className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition ${
                    isSelected
                      ? 'bg-amber-950/40 border-amber-400/75'
                      : 'bg-[#0f0b08]/90 border-stone-800 hover:border-stone-600'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePreview(track)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border transition ${
                        isPlaying
                          ? 'bg-amber-500 text-stone-950 border-amber-300'
                          : 'bg-stone-900 hover:bg-stone-800 text-amber-300 border-stone-700'
                      }`}
                      title={isPlaying ? 'Dừng nghe thử' : 'Nghe thử'}
                    >
                      {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-amber-100 truncate">{track.title.vi}</span>
                        <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-700 text-[9px] font-mono text-stone-400 shrink-0">
                          {track.moodTag}
                        </span>
                        {track.sourceType === 'BLOB' && (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-950 border border-emerald-500/40 text-[9px] font-mono text-emerald-300 shrink-0">
                            DB
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="text-[10px] text-stone-400 inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={track.enabled}
                        onChange={(e) => {
                          const nextTracks = ctxPlaylist.tracks.map((t) =>
                            t.id === track.id ? { ...t, enabled: e.target.checked } : t
                          );
                          updateContext(selectedCtx, { tracks: nextTracks });
                        }}
                        className="accent-amber-400"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => updateContext(selectedCtx, { activeTrackId: track.id })}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition inline-flex items-center gap-1 ${
                        isSelected
                          ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                          : 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-300'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                      {isSelected ? 'Đang chọn' : 'Chọn'}
                    </button>
                    {track.sourceType !== 'PRESET' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (playingTrackId === track.id) {
                            soundEngine.stopPreview();
                            setPlayingTrackId(null);
                          }
                          const nextTracks = ctxPlaylist.tracks.filter((t) => t.id !== track.id);
                          updateContext(selectedCtx, {
                            tracks: nextTracks,
                            activeTrackId:
                              ctxPlaylist.activeTrackId === track.id
                                ? nextTracks[0]?.id || ''
                                : ctxPlaylist.activeTrackId,
                          });
                        }}
                        className="p-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-rose-300"
                        title="Xoá khỏi playlist"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
