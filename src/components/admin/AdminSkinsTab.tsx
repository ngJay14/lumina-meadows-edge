import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Database,
  Download,
  Eye,
  HardDrive,
  Layers,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  activateAdminSkinVersion,
  AdminAssetsListResponse,
  AdminSkinVersionMeta,
  deleteAdminSkinVersion,
  fetchAdminAssets,
  pruneAdminInactiveSkins,
  resetAdminAssetSkin,
  updateAdminSkinTransform,
  uploadAdminAssetSkin,
} from '../../net/adminClient';
import {
  ASSET_CATALOG,
  ASSET_CATEGORY_LABELS,
  AssetCategory,
  AssetKey,
  MAX_GLB_UPLOAD_BYTES,
} from '../../data/assetCatalog';
import { applyAssetManifest } from '../../store/useAssetStore';
import {
  ASSET_AMBIENT_VFX_META,
  ASSET_AMBIENT_VFX_PRESETS,
  AssetAmbientVfxPreset,
  PLAYER_EFFECT_PRESET_META,
  PLAYER_EFFECT_PRESETS,
  PlayerEffectPreset,
} from '../../../shared/mapAssetTypes.mjs';
import { GlbInspectStats, GlbPreview3D } from './GlbPreview3D';
import { ModelAnimationListPanel, SelectedModelAnimation } from './ModelAnimationListPanel';
import { FieldHelpLabel } from './FieldHelpLabel';
import { getProceduralAnimationsForSkin } from './skinPreviewAnimations';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour12: false,
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

interface AdminSkinsTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

export function AdminSkinsTab({ pushToast }: AdminSkinsTabProps) {
  const [data, setData] = useState<AdminAssetsListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<AssetCategory | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<AssetKey>('player');

  // Preview target: 'DEFAULT' | 'LOCAL' | versionId (number)
  const [previewMode, setPreviewMode] = useState<'DEFAULT' | 'LOCAL' | number>('DEFAULT');
  const [previewStats, setPreviewStats] = useState<GlbInspectStats | null>(null);
  const [selectedAnim, setSelectedAnim] = useState<SelectedModelAnimation>({ source: 'NONE', id: '' });
  const [animPlaying, setAnimPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);
  const [previewPlayerVfxPreset, setPreviewPlayerVfxPreset] = useState<PlayerEffectPreset>('NONE');
  const [previewAssetVfxPreset, setPreviewAssetVfxPreset] = useState<AssetAmbientVfxPreset>('NONE');
  const [inspectorTab, setInspectorTab] = useState<'TRANSFORM_VFX' | 'UPLOAD' | 'VERSIONS'>('TRANSFORM_VFX');

  // Local upload form state
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [pickedBlobUrl, setPickedBlobUrl] = useState<string | null>(null);
  const [uploadLabel, setUploadLabel] = useState('');
  const [scaleInput, setScaleInput] = useState(1.0);
  const [offsetYInput, setOffsetYInput] = useState(0.0);
  const [rotYInput, setRotYInput] = useState(0);
  const [activateOnUpload, setActivateOnUpload] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminAssets();
    setLoading(false);
    if (res?.ok) {
      setData(res);
      applyAssetManifest(res.activeOverrides);
    }
  }, []);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  // Cleanup temporary blob URL when replaced or unmounted
  useEffect(() => {
    return () => {
      if (pickedBlobUrl) URL.revokeObjectURL(pickedBlobUrl);
    };
  }, [pickedBlobUrl]);

  const selectedAsset = useMemo(
    () => ASSET_CATALOG.find((a) => a.key === selectedKey) ?? ASSET_CATALOG[0],
    [selectedKey]
  );

  const selectedVersions: AdminSkinVersionMeta[] = useMemo(
    () => data?.versionsByAsset?.[selectedKey] ?? [],
    [data, selectedKey]
  );

  const activeVersion = useMemo(
    () => selectedVersions.find((v) => v.isActive) ?? null,
    [selectedVersions]
  );

  // Sync preview & transform sliders when switching selected asset
  useEffect(() => {
    setPickedFile(null);
    setPickedBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setUploadLabel('');
    if (activeVersion) {
      setPreviewMode(activeVersion.versionId);
      setScaleInput(activeVersion.scale);
      setOffsetYInput(activeVersion.offsetY);
      setRotYInput(activeVersion.rotationY);
    } else {
      setPreviewMode('DEFAULT');
      setScaleInput(1.0);
      setOffsetYInput(0.0);
      setRotYInput(0);
    }
  }, [selectedKey, activeVersion?.versionId]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ASSET_CATALOG.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return item.label.toLowerCase().includes(q) || item.key.toLowerCase().includes(q);
    });
  }, [categoryFilter, search]);

  const previewTarget = useMemo(() => {
    if (previewMode === 'LOCAL' && pickedBlobUrl && pickedFile) {
      return {
        url: pickedBlobUrl,
        label: `File sắp tải lên: ${pickedFile.name}`,
        version: null as AdminSkinVersionMeta | null,
      };
    }
    if (typeof previewMode === 'number') {
      const v = selectedVersions.find((item) => item.versionId === previewMode);
      if (v) {
        return {
          url: v.url,
          label: `v${v.versionNum} • ${v.label}${v.isActive ? ' (ĐANG DÙNG)' : ''}`,
          version: v,
        };
      }
    }
    return {
      url: selectedAsset.defaultPath,
      label: `Mặc định gốc (${selectedAsset.defaultPath.split('/').pop()})`,
      version: null as AdminSkinVersionMeta | null,
    };
  }, [previewMode, pickedBlobUrl, pickedFile, selectedVersions, selectedAsset]);

  const glbClips = useMemo(() => previewStats?.animations ?? [], [previewStats?.animations]);
  const proceduralAnims = useMemo(
    () => getProceduralAnimationsForSkin(selectedKey, previewStats?.nodeNames ?? []),
    [selectedKey, previewStats?.nodeNames]
  );

  // Auto-select first GLB clip or first engine procedural animation & default VFX when switching skin/url
  useEffect(() => {
    if (glbClips.length > 0) {
      setSelectedAnim({ source: 'GLB', id: glbClips[0].name });
    } else if (proceduralAnims.length > 0) {
      setSelectedAnim({ source: 'PROCEDURAL', id: proceduralAnims[0].id });
    } else {
      setSelectedAnim({ source: 'NONE', id: '' });
    }
    setAnimPlaying(true);
    setPreviewPlayerVfxPreset('NONE');
    const defaultSkinVfx: Partial<Record<AssetKey, AssetAmbientVfxPreset>> = {
      prop_shrine: 'HEAL_MOTES',
      wind_shrine: 'WIND_SWIRL',
      torch: 'FIRE_EMBERS',
      forge_altar: 'GOLDEN_SPARKLE',
      teleport_portal: 'ARCANE_ORBS',
      mud_puddle: 'TOXIC_SPORES',
      explosive_pod: 'FIRE_EMBERS',
    };
    setPreviewAssetVfxPreset(defaultSkinVfx[selectedKey] ?? 'NONE');
  }, [selectedKey, previewTarget.url, glbClips.length, proceduralAnims]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.glb')) {
      pushToast('err', 'Chỉ hỗ trợ file 3D nhị phân định dạng .glb (glTF 2.0).');
      return;
    }
    if (file.size > MAX_GLB_UPLOAD_BYTES) {
      pushToast(
        'err',
        `File quá lớn (${formatBytes(file.size)}). Giới hạn tối đa là ${formatBytes(MAX_GLB_UPLOAD_BYTES)}.`
      );
      return;
    }
    if (pickedBlobUrl) URL.revokeObjectURL(pickedBlobUrl);
    const blobUrl = URL.createObjectURL(file);
    setPickedFile(file);
    setPickedBlobUrl(blobUrl);
    setUploadLabel(file.name.replace(/\.glb$/i, '').slice(0, 48));
    setScaleInput(1.0);
    setOffsetYInput(0.0);
    setRotYInput(0);
    setPreviewMode('LOCAL');
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pickedFile) {
      pushToast('err', 'Vui lòng chọn file .glb trước khi tải lên.');
      return;
    }
    setBusy(true);
    const res = await uploadAdminAssetSkin({
      assetKey: selectedKey,
      file: pickedFile,
      label: uploadLabel.trim() || pickedFile.name.replace(/\.glb$/i, ''),
      scale: scaleInput,
      offsetY: offsetYInput,
      rotationY: rotYInput,
      activate: activateOnUpload,
    });
    setBusy(false);

    if (res.ok && res.version) {
      pushToast(
        'ok',
        activateOnUpload
          ? `Đã tải lên v${res.version.versionNum} (${formatBytes(res.version.sizeBytes)}) & áp dụng LIVE ngay cho toàn bộ game!`
          : `Đã lưu bản nháp v${res.version.versionNum} (${formatBytes(res.version.sizeBytes)}) vào DB.`
      );
      setPickedFile(null);
      if (pickedBlobUrl) {
        URL.revokeObjectURL(pickedBlobUrl);
        setPickedBlobUrl(null);
      }
      setUploadLabel('');
      setPreviewMode(res.version.versionId);
      await loadAssets();
    } else {
      pushToast('err', res.error || 'Tải lên skin thất bại.');
    }
  };

  const handleActivateVersion = async (v: AdminSkinVersionMeta) => {
    setBusy(true);
    const res = await activateAdminSkinVersion(v.versionId);
    setBusy(false);
    if (res.ok) {
      pushToast('ok', `Đã áp dụng Skin v${v.versionNum} ("${v.label}") real-time cho tất cả người chơi!`);
      setPreviewMode(v.versionId);
      setScaleInput(v.scale);
      setOffsetYInput(v.offsetY);
      setRotYInput(v.rotationY);
      await loadAssets();
    } else {
      pushToast('err', res.error || 'Kích hoạt skin thất bại.');
    }
  };

  const handleSaveTransformForPreviewed = async () => {
    if (!previewTarget.version) return;
    setBusy(true);
    const res = await updateAdminSkinTransform(previewTarget.version.versionId, {
      scale: scaleInput,
      offsetY: offsetYInput,
      rotationY: rotYInput,
    });
    setBusy(false);
    if (res.ok) {
      pushToast(
        'ok',
        `Đã lưu thông số hiển thị cho v${previewTarget.version.versionNum} (Scale ${scaleInput}×, Y ${offsetYInput}, Rot ${rotYInput}°).`
      );
      await loadAssets();
    } else {
      pushToast('err', res.error || 'Cập nhật thông số thất bại.');
    }
  };

  const handleResetToDefault = async () => {
    setBusy(true);
    const res = await resetAdminAssetSkin(selectedKey);
    setBusy(false);
    if (res.ok) {
      pushToast('ok', `Đã chuyển "${selectedAsset.label}" về skin mặc định gốc.`);
      setPreviewMode('DEFAULT');
      setScaleInput(1.0);
      setOffsetYInput(0.0);
      setRotYInput(0);
      await loadAssets();
    } else {
      pushToast('err', res.error || 'Khôi phục mặc định thất bại.');
    }
  };

  const handleDeleteVersion = async (v: AdminSkinVersionMeta) => {
    const warn = v.isActive
      ? `Xóa v${v.versionNum} ("${v.label}", ${formatBytes(v.sizeBytes)}) khỏi Database?\nSkin này đang được dùng nên game sẽ tự chuyển về model mặc định.`
      : `Xóa vĩnh viễn v${v.versionNum} ("${v.label}", ${formatBytes(v.sizeBytes)}) khỏi Database để giải phóng dung lượng?`;
    if (!window.confirm(warn)) return;
    setBusy(true);
    const res = await deleteAdminSkinVersion(v.versionId);
    setBusy(false);
    if (res.ok) {
      pushToast('ok', `Đã xóa v${v.versionNum} & giải phóng ${formatBytes(res.freedBytes ?? v.sizeBytes)} dung lượng DB.`);
      if (previewMode === v.versionId) setPreviewMode('DEFAULT');
      await loadAssets();
    } else {
      pushToast('err', res.error || 'Xóa phiên bản thất bại.');
    }
  };

  const handlePruneInactive = async (onlySelected = false) => {
    const scopeLabel = onlySelected ? `của "${selectedAsset.label}"` : 'trên TOÀN BỘ database';
    if (!window.confirm(`Xóa toàn bộ các phiên bản skin KHÔNG SỬ DỤNG ${scopeLabel} để tiết kiệm dung lượng DB?`)) {
      return;
    }
    setBusy(true);
    const res = await pruneAdminInactiveSkins(onlySelected ? selectedKey : undefined);
    setBusy(false);
    if (res.ok) {
      pushToast(
        'ok',
        `Đã dọn dẹp ${res.deletedCount ?? 0} phiên bản cũ — giải phóng ${formatBytes(res.freedBytes ?? 0)} dung lượng DB!`
      );
      await loadAssets();
    } else {
      pushToast('err', res.error || 'Dọn dẹp thất bại.');
    }
  };

  const stats = data?.stats ?? {
    totalBytes: 0,
    activeBytes: 0,
    inactiveBytes: 0,
    totalVersions: 0,
    activeCount: 0,
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:h-[calc(100dvh-118px)] lg:min-h-[540px]">
      {/* PANE 1 (LEFT): Compact Asset Catalog + DB Storage Footer */}
      <aside className="lg:col-span-3 flex flex-col min-h-0 rounded-2xl bg-stone-900/85 border border-stone-800 p-2.5 shadow-xl gap-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm skin 3D (player, slime, sword)..."
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none text-xs text-stone-100"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
              categoryFilter === 'ALL'
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
            }`}
          >
            Tất cả ({ASSET_CATALOG.length})
          </button>
          {(Object.keys(ASSET_CATEGORY_LABELS) as AssetCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                categoryFilter === cat
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              {ASSET_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-0 max-h-[240px] lg:max-h-none overflow-y-auto space-y-1 pr-0.5">
          {loading && !data ? (
            <div className="py-10 text-center text-xs text-stone-400">Đang tải danh sách asset...</div>
          ) : (
            filteredCatalog.map((item) => {
              const versions = data?.versionsByAsset?.[item.key] ?? [];
              const active = versions.find((v) => v.isActive);
              const bytes = versions.reduce((acc, v) => acc + v.sizeBytes, 0);
              const isSelected = item.key === selectedKey;

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelectedKey(item.key)}
                  className={`w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-amber-500/15 border-amber-400/80 shadow'
                      : 'bg-stone-950/65 border-stone-800/90 hover:border-stone-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Box className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span className="text-xs font-bold text-stone-100 truncate">
                        {item.label}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-stone-500 truncate mt-0.5">
                      {item.key} {bytes > 0 ? `• ${formatBytes(bytes)}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {versions.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-[10px] font-mono text-stone-300">
                        {versions.length}v
                      </span>
                    )}
                    {active ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-extrabold text-emerald-300">
                        v{active.versionNum}
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded-full bg-stone-800/80 text-[10px] text-stone-400">
                        Gốc
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Compact DB Storage Footer (cleanup moved to dedicated Kho Lưu Trữ tab) */}
        <div className="pt-2 border-t border-stone-800 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <HardDrive className="w-3.5 h-3.5 text-purple-300 shrink-0" />
            <span className="font-mono font-bold text-amber-200 truncate">{formatBytes(stats.totalBytes)}</span>
            <span className="text-[10px] text-stone-500 shrink-0">({stats.activeCount}/{stats.totalVersions})</span>
          </div>
        </div>
      </aside>

      {/* PANE 2 (CENTER): Pinned 3D Viewport — ALWAYS IN VIEW */}
      <section className="lg:col-span-5 flex flex-col min-h-0 rounded-2xl bg-stone-900/90 border border-stone-800 p-3 shadow-xl gap-2.5 sticky top-[48px] z-20 lg:static">
        {/* Asset Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-amber-100 truncate">
                {selectedAsset.label}
              </h2>
              <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-stone-300">
                {selectedAsset.key}
              </span>
            </div>
            {'rigHint' in selectedAsset && selectedAsset.rigHint && (
              <p className="text-[10px] text-amber-300/85 truncate mt-0.5">{selectedAsset.rigHint}</p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <a
              href={selectedAsset.defaultPath}
              download={`${selectedAsset.key}_default.glb`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-[10px] font-bold text-stone-200 transition"
            >
              <Download className="w-3 h-3 text-sky-300" />
              .glb gốc
            </a>
            {activeVersion && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetToDefault()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/50 text-[10px] font-bold text-amber-200 transition disabled:opacity-40"
              >
                <RotateCcw className="w-3 h-3" />
                Bản gốc
              </button>
            )}
          </div>
        </div>

        {/* Interactive 3D Viewer (Stretches cleanly to fill viewport) */}
        <GlbPreview3D
          url={previewTarget.url}
          scale={scaleInput}
          offsetY={offsetYInput}
          rotationYDeg={rotYInput}
          label={previewTarget.label}
          preferredClipName={selectedAnim.source === 'GLB' ? selectedAnim.id : ''}
          proceduralAnimId={selectedAnim.source === 'PROCEDURAL' ? selectedAnim.id : null}
          isPlayingOverride={animPlaying}
          animSpeed={animSpeed}
          assetVfx={
            selectedKey !== 'player' && previewAssetVfxPreset !== 'NONE'
              ? {
                  preset: previewAssetVfxPreset,
                  color: ASSET_AMBIENT_VFX_META[previewAssetVfxPreset].defaultColor,
                  intensity: 1.1,
                  speed: 1.0,
                  radius: 1.45,
                }
              : null
          }
          playerVfx={
            selectedKey === 'player' && previewPlayerVfxPreset !== 'NONE'
              ? {
                  preset: previewPlayerVfxPreset,
                  color: PLAYER_EFFECT_PRESET_META[previewPlayerVfxPreset].defaultColor,
                  durationSec: 2.0,
                  intensity: 1.1,
                  bodyAnim: 'NONE',
                }
              : null
          }
          lightPreview={
            selectedKey === 'torch' || selectedKey === 'prop_shrine' || selectedKey === 'forge_altar'
              ? {
                  color: selectedKey === 'prop_shrine' ? '#34d399' : '#ffaa44',
                  intensity: 2.0,
                  distance: 14,
                }
              : null
          }
          hideBottomAnimBar
          className="h-[220px] sm:h-[260px] lg:h-auto lg:flex-1 lg:min-h-[260px]"
          onStats={setPreviewStats}
        />

        {/* Compact Animation Strip */}
        <ModelAnimationListPanel
          compact
          glbClips={glbClips}
          proceduralAnims={proceduralAnims}
          selected={selectedAnim}
          onSelect={(next) => {
            setSelectedAnim(next);
            if (next.source !== 'NONE') setAnimPlaying(true);
            if (selectedKey === 'player' && next.source === 'PROCEDURAL') {
              if (next.id === 'PLAYER_CHEER_LIFT') setPreviewPlayerVfxPreset('HEAL_AURA');
              else if (next.id === 'PLAYER_LEAP') setPreviewPlayerVfxPreset('BOUNCE_LAUNCH');
              else if (next.id === 'PLAYER_HARVEST_SWING') setPreviewPlayerVfxPreset('HARVEST_SPARKLE');
              else if (next.id === 'PLAYER_FLINCH') setPreviewPlayerVfxPreset('DAMAGE_BURN');
            }
          }}
          isPlaying={animPlaying}
          onTogglePlaying={() => setAnimPlaying((p) => !p)}
          speed={animSpeed}
          onSpeedChange={setAnimSpeed}
        />

        {/* Compact Geometry Stats & Preview Default Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-stone-950/75 border border-stone-800 rounded-xl px-2.5 py-1.5">
          <div className="flex items-center gap-3 font-mono text-stone-300">
            {previewStats ? (
              <>
                <span>
                  Meshes: <strong className="text-amber-300">{previewStats.meshCount}</strong>
                </span>
                <span>
                  Tris:{' '}
                  <strong className={previewStats.triangleCount > 25000 ? 'text-rose-300' : 'text-emerald-300'}>
                    {previewStats.triangleCount.toLocaleString()}
                  </strong>
                </span>
              </>
            ) : (
              <span className="text-stone-500">Chưa có thông số lưới</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setPreviewMode('DEFAULT');
              setScaleInput(1.0);
              setOffsetYInput(0.0);
              setRotYInput(0);
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold transition ${
              previewMode === 'DEFAULT'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Eye className="w-3 h-3" />
            Xem bản gốc
          </button>
        </div>
      </section>

      {/* PANE 3 (RIGHT): Tabbed Compact Inspector (Independent Scroll) */}
      <section className="lg:col-span-4 flex flex-col min-h-0 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-xl overflow-hidden">
        <div className="flex items-center gap-1 p-1.5 border-b border-stone-800 bg-stone-950/80 overflow-x-auto whitespace-nowrap shrink-0">
          {(
            [
              ['TRANSFORM_VFX', '3D & VFX'],
              ['UPLOAD', 'Tải lên .glb'],
              ['VERSIONS', `Phiên bản (${selectedVersions.length})`],
            ] as const
          ).map(([tabKey, tabLabel]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setInspectorTab(tabKey)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition shrink-0 ${
                inspectorTab === tabKey
                  ? 'bg-amber-500 text-stone-950 shadow'
                  : 'text-stone-400 hover:text-stone-100 hover:bg-stone-800/70'
              }`}
            >
              {tabLabel}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* TAB 1: Live Transform Sliders + VFX Chips */}
          {inspectorTab === 'TRANSFORM_VFX' && (
            <div className="space-y-3">
              {/* Live Scale / OffsetY / RotationY Controls */}
              <div className="space-y-2.5 bg-stone-950/60 border border-stone-800 rounded-xl p-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <FieldHelpLabel label="Tỉ lệ (Scale)" helpKey="skinScale" />
                    </div>
                    <span className="font-mono text-[11px] font-bold text-amber-300">{scaleInput.toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={4.0}
                    step={0.05}
                    value={scaleInput}
                    onChange={(e) => setScaleInput(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <FieldHelpLabel label="Độ cao Y" helpKey="skinOffsetY" />
                    </div>
                    <span className="font-mono text-[11px] font-bold text-amber-300">{offsetYInput.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={-2.5}
                    max={2.5}
                    step={0.05}
                    value={offsetYInput}
                    onChange={(e) => setOffsetYInput(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <FieldHelpLabel label="Xoay hướng Y" helpKey="skinRotationY" />
                    </div>
                    <span className="font-mono text-[11px] font-bold text-amber-300">{rotYInput}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={15}
                    value={rotYInput}
                    onChange={(e) => setRotYInput(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>

                {previewTarget.version && (
                  <div className="flex justify-end pt-2 border-t border-stone-800/80">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveTransformForPreviewed()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-stone-950 text-[11px] font-extrabold transition disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Lưu tỉ lệ/vị trí cho v{previewTarget.version.versionNum}
                    </button>
                  </div>
                )}
              </div>

              {/* Live VFX Preview Chips */}
              {selectedKey === 'player' ? (
                <div className="rounded-xl border border-stone-800 bg-stone-950/65 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-cyan-300">
                      <Sparkles className="w-3 h-3" />
                      Xem thử Hiệu ứng VFX lên Player
                    </span>
                    {previewPlayerVfxPreset !== 'NONE' && (
                      <span className="text-[10px] font-mono text-stone-400">
                        {previewPlayerVfxPreset}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PLAYER_EFFECT_PRESETS.map((preset) => {
                      const meta = PLAYER_EFFECT_PRESET_META[preset];
                      const active = previewPlayerVfxPreset === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setPreviewPlayerVfxPreset(preset)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                              : 'border-stone-800 bg-stone-900/80 text-stone-400 hover:border-stone-600 hover:text-stone-200'
                          }`}
                        >
                          {preset !== 'NONE' && (
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: meta.defaultColor }}
                            />
                          )}
                          {meta.name.vi.split(' (')[0]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-stone-800 bg-stone-950/65 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                      <Sparkles className="w-3 h-3" />
                      Xem thử Hiệu ứng Tự Thân (Ambient VFX)
                    </span>
                    {previewAssetVfxPreset !== 'NONE' && (
                      <span className="text-[10px] font-mono text-stone-400">
                        {previewAssetVfxPreset}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ASSET_AMBIENT_VFX_PRESETS.map((preset) => {
                      const meta = ASSET_AMBIENT_VFX_META[preset];
                      const active = previewAssetVfxPreset === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setPreviewAssetVfxPreset(preset)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                            active
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                              : 'border-stone-800 bg-stone-900/80 text-stone-400 hover:border-stone-600 hover:text-stone-200'
                          }`}
                        >
                          {preset !== 'NONE' && (
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: meta.defaultColor }}
                            />
                          )}
                          {meta.name.vi}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Upload New GLB Skin Version Form */}
          {inspectorTab === 'UPLOAD' && (
            <form
              onSubmit={handleUploadSubmit}
              className="rounded-xl bg-stone-950/75 border border-amber-500/30 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-amber-200 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-amber-300" />
                  Import .glb thành Version mới
                </span>
                <span className="text-[10px] font-mono text-stone-400">
                  ≤ {formatBytes(MAX_GLB_UPLOAD_BYTES)}
                </span>
              </div>

              <div className="space-y-2.5">
                <FieldHelpLabel label="File model 3D (.glb)" helpKey="skinGlbFile" />
                <label className="flex items-center justify-center gap-2 px-3 py-3 rounded-xl border border-dashed border-amber-500/50 hover:border-amber-400 bg-stone-900/70 cursor-pointer text-xs font-semibold text-amber-100 transition">
                  <Upload className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">
                    {pickedFile
                      ? `${pickedFile.name} (${formatBytes(pickedFile.size)})`
                      : 'Chọn file .glb từ máy...'}
                  </span>
                  <input
                    type="file"
                    accept=".glb,model/gltf-binary"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>

                <div className="space-y-1">
                  <FieldHelpLabel label="Tên phiên bản" helpKey="skinVersionLabel" />
                  <input
                    type="text"
                    value={uploadLabel}
                    onChange={(e) => setUploadLabel(e.target.value)}
                    maxLength={60}
                    placeholder="Tên phiên bản (VD: Skin Noel, Kiếm Lửa...)"
                    className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 focus:border-amber-400 focus:outline-none text-xs text-stone-100"
                  />
                </div>

                <div className="space-y-1">
                  <FieldHelpLabel label="Áp dụng ngay vào game sau khi upload" helpKey="skinActivateOnUpload" />
                  <label className="inline-flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activateOnUpload}
                      onChange={(e) => setActivateOnUpload(e.target.checked)}
                      className="rounded accent-amber-400"
                    />
                    <span>Kích hoạt ngay</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busy || !pickedFile}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-stone-950 text-xs font-extrabold shadow transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {busy ? 'Đang xử lý...' : 'Upload & Lưu Version'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: Version History List */}
          {inspectorTab === 'VERSIONS' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-800">
                <div className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-purple-300" />
                  <h3 className="font-display font-bold text-xs text-amber-100">
                    Các phiên bản đã lưu ({selectedVersions.length})
                  </h3>
                </div>

                {selectedVersions.some((v) => !v.isActive) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePruneInactive(true)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-[10px] font-bold text-rose-200 transition disabled:opacity-40"
                  >
                    <Trash2 className="w-3 h-3" />
                    Xóa bản cũ
                  </button>
                )}
              </div>

              {selectedVersions.length === 0 ? (
                <div className="py-8 text-center text-xs text-stone-500">
                  Chưa có phiên bản skin tùy chỉnh nào cho <strong>{selectedAsset.label}</strong>.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedVersions.map((v) => {
                    const isPreviewing = previewMode === v.versionId;
                    return (
                      <div
                        key={v.versionId}
                        className={`rounded-xl border p-2.5 transition space-y-2 ${
                          v.isActive
                            ? 'bg-emerald-950/25 border-emerald-500/60'
                            : isPreviewing
                            ? 'bg-amber-950/20 border-amber-500/50'
                            : 'bg-stone-950/65 border-stone-800'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-stone-800 font-mono text-[10px] font-extrabold text-amber-300">
                              v{v.versionNum}
                            </span>
                            <span className="text-xs font-bold text-stone-100 truncate">
                              {v.label}
                            </span>
                            {v.isActive && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/70 text-[9px] font-extrabold text-emerald-300">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                LIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="inline-flex items-center gap-1 text-purple-300">
                              <Database className="w-3 h-3" />
                              {formatBytes(v.sizeBytes)}
                            </span>
                            <span>
                              {v.scale}× • Y {v.offsetY} • {v.rotationY}°
                            </span>
                            <span>{formatTime(v.createdAt)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewMode(v.versionId);
                              setScaleInput(v.scale);
                              setOffsetYInput(v.offsetY);
                              setRotYInput(v.rotationY);
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
                              isPreviewing
                                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-200'
                            }`}
                          >
                            <Eye className="w-3 h-3" />
                            Xem 3D
                          </button>

                          {!v.isActive && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleActivateVersion(v)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-stone-950 text-[10px] font-extrabold transition disabled:opacity-40"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Áp dụng
                            </button>
                          )}

                          <a
                            href={v.url}
                            download={v.filename}
                            title="Tải file .glb của phiên bản này"
                            className="p-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-sky-300 transition"
                          >
                            <Download className="w-3 h-3" />
                          </a>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteVersion(v)}
                            title="Xóa phiên bản này khỏi DB"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/60 text-rose-200 text-[10px] font-bold transition disabled:opacity-40"
                          >
                            <Trash2 className="w-3 h-3" />
                            Xóa
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </section>
  );
}
