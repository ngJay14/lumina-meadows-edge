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
import { GlbInspectStats, GlbPreview3D } from './GlbPreview3D';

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
    <section className="space-y-4">
      {/* DB Storage & Optimization Bar */}
      <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 shadow-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-400/50 flex items-center justify-center">
              <HardDrive className="w-5 h-5 text-purple-300" />
            </div>
            <div>
              <div className="text-xs text-stone-400 font-semibold">Dung lượng Skin trong DB</div>
              <div className="text-lg font-mono font-extrabold text-amber-200 leading-tight">
                {formatBytes(stats.totalBytes)}{' '}
                <span className="text-xs font-normal text-stone-400">
                  ({stats.totalVersions} phiên bản • {stats.activeCount} đang dùng)
                </span>
              </div>
            </div>
          </div>

          <div className="h-8 w-px bg-stone-800 hidden sm:block" />

          <div className="text-xs space-y-0.5 font-mono">
            <div className="text-emerald-300">
              Đang áp dụng: <strong>{formatBytes(stats.activeBytes)}</strong>
            </div>
            <div className="text-stone-400">
              Bản cũ có thể dọn:{' '}
              <strong className={stats.inactiveBytes > 0 ? 'text-amber-300' : 'text-stone-500'}>
                {formatBytes(stats.inactiveBytes)}
              </strong>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy || stats.inactiveBytes === 0}
            onClick={() => void handlePruneInactive(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-950/80 hover:bg-rose-900/80 border border-rose-500/60 text-xs font-extrabold text-rose-200 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Dọn toàn bộ bản cũ ({formatBytes(stats.inactiveBytes)})
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout: Asset List + Selected Asset 3D Inspector & Version Manager */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Asset Selector Catalog */}
        <div className="lg:col-span-5 rounded-2xl bg-stone-900/85 border border-stone-800 p-3.5 shadow-xl space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm asset 3D (VD: player, slime, tree, sword)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950 border border-stone-700 focus:border-amber-400 focus:outline-none text-xs text-stone-100"
            />
          </div>

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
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
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  categoryFilter === cat
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
              >
                {ASSET_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="max-h-[600px] overflow-y-auto space-y-1.5 pr-1">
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
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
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
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-extrabold text-emerald-300">
                          v{active.versionNum}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-stone-800/80 text-[10px] text-stone-400">
                          Gốc
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: 3D Preview + Upload Form + Version History */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 sm:p-5 shadow-xl space-y-4">
            {/* Asset Header */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-amber-100">
                    {selectedAsset.label}
                  </h2>
                  <span className="px-2 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-stone-300">
                    {selectedAsset.key}
                  </span>
                </div>
                {'rigHint' in selectedAsset && selectedAsset.rigHint && (
                  <p className="text-[11px] text-amber-300/85 mt-1">{selectedAsset.rigHint}</p>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <a
                  href={selectedAsset.defaultPath}
                  download={`${selectedAsset.key}_default.glb`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-[11px] font-bold text-stone-200 transition"
                >
                  <Download className="w-3.5 h-3.5 text-sky-300" />
                  Tải .glb gốc
                </a>
                {activeVersion && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleResetToDefault()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/50 text-[11px] font-bold text-amber-200 transition disabled:opacity-40"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Dùng bản gốc
                  </button>
                )}
              </div>
            </div>

            {/* Interactive 3D Viewer */}
            <GlbPreview3D
              url={previewTarget.url}
              scale={scaleInput}
              offsetY={offsetYInput}
              rotationYDeg={rotYInput}
              label={previewTarget.label}
              onStats={setPreviewStats}
            />

            {/* Geometry Stats & Preview Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-stone-950/70 border border-stone-800 rounded-xl px-3 py-2">
              <div className="flex items-center gap-3 font-mono text-stone-300">
                {previewStats ? (
                  <>
                    <span>
                      Meshes: <strong className="text-amber-300">{previewStats.meshCount}</strong>
                    </span>
                    <span>
                      Triangles:{' '}
                      <strong className={previewStats.triangleCount > 25000 ? 'text-rose-300' : 'text-emerald-300'}>
                        {previewStats.triangleCount.toLocaleString()}
                      </strong>
                    </span>
                  </>
                ) : (
                  <span className="text-stone-500">Chưa có thông số lưới 3D</span>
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

            {/* Live Scale / OffsetY / RotationY Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-stone-950/60 border border-stone-800 rounded-xl p-3">
              <label className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-stone-300">Tỉ lệ (Scale)</span>
                  <span className="font-mono font-bold text-amber-300">{scaleInput.toFixed(2)}×</span>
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
              </label>

              <label className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-stone-300">Độ cao Y</span>
                  <span className="font-mono font-bold text-amber-300">{offsetYInput.toFixed(2)}m</span>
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
              </label>

              <label className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-stone-300">Xoay hướng Y</span>
                  <span className="font-mono font-bold text-amber-300">{rotYInput}°</span>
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
              </label>

              {previewTarget.version && (
                <div className="sm:col-span-3 flex justify-end pt-1 border-t border-stone-800/80">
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

            {/* Upload New GLB Skin Version Form */}
            <form
              onSubmit={handleUploadSubmit}
              className="rounded-xl bg-stone-950/75 border border-amber-500/30 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-amber-200 flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-amber-300" />
                  Import file .glb thành Version mới
                </span>
                <span className="text-[10px] font-mono text-stone-400">
                  Tối đa {formatBytes(MAX_GLB_UPLOAD_BYTES)} / file
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-amber-500/50 hover:border-amber-400 bg-stone-900/70 cursor-pointer text-xs font-semibold text-amber-100 transition">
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

                <input
                  type="text"
                  value={uploadLabel}
                  onChange={(e) => setUploadLabel(e.target.value)}
                  maxLength={60}
                  placeholder="Tên phiên bản (VD: Skin Noel, Kiếm Lửa...)"
                  className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 focus:border-amber-400 focus:outline-none text-xs text-stone-100"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activateOnUpload}
                    onChange={(e) => setActivateOnUpload(e.target.checked)}
                    className="rounded accent-amber-400"
                  />
                  <span>Áp dụng ngay vào game sau khi upload</span>
                </label>

                <button
                  type="submit"
                  disabled={busy || !pickedFile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-stone-950 text-xs font-extrabold shadow transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {busy ? 'Đang xử lý...' : 'Upload & Lưu Version'}
                </button>
              </div>
            </form>
          </div>

          {/* Version History List for Selected Asset */}
          <div className="rounded-2xl bg-stone-900/90 border border-stone-800 p-4 sm:p-5 shadow-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-800">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-300" />
                <h3 className="font-display font-bold text-sm text-amber-100">
                  Các phiên bản Skin đã lưu ({selectedVersions.length})
                </h3>
              </div>

              {selectedVersions.some((v) => !v.isActive) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePruneInactive(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-[11px] font-bold text-rose-200 transition disabled:opacity-40"
                >
                  <Trash2 className="w-3 h-3" />
                  Xóa các bản cũ của mục này
                </button>
              )}
            </div>

            {selectedVersions.length === 0 ? (
              <div className="py-6 text-center text-xs text-stone-500">
                Chưa có phiên bản skin tùy chỉnh nào cho <strong>{selectedAsset.label}</strong> (đang dùng model gốc tích hợp sẵn).
              </div>
            ) : (
              <div className="space-y-2">
                {selectedVersions.map((v) => {
                  const isPreviewing = previewMode === v.versionId;
                  return (
                    <div
                      key={v.versionId}
                      className={`rounded-xl border p-3 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        v.isActive
                          ? 'bg-emerald-950/25 border-emerald-500/60'
                          : isPreviewing
                          ? 'bg-amber-950/20 border-amber-500/50'
                          : 'bg-stone-950/65 border-stone-800'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-stone-800 font-mono text-[11px] font-extrabold text-amber-300">
                            v{v.versionNum}
                          </span>
                          <span className="text-xs font-bold text-stone-100 truncate">
                            {v.label}
                          </span>
                          {v.isActive && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/70 text-[10px] font-extrabold text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              ĐANG ÁP DỤNG LIVE
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-stone-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          <span className="inline-flex items-center gap-1 text-purple-300">
                            <Database className="w-3 h-3" />
                            {formatBytes(v.sizeBytes)}
                          </span>
                          <span>{v.filename}</span>
                          <span>
                            Scale {v.scale}× • Y {v.offsetY} • Rot {v.rotationY}°
                          </span>
                          <span>
                            {formatTime(v.createdAt)} ({v.uploadedBy})
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewMode(v.versionId);
                            setScaleInput(v.scale);
                            setOffsetYInput(v.offsetY);
                            setRotYInput(v.rotationY);
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition ${
                            isPreviewing
                              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                              : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-200'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Xem 3D
                        </button>

                        {!v.isActive && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleActivateVersion(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-stone-950 text-[11px] font-extrabold transition disabled:opacity-40"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Áp dụng
                          </button>
                        )}

                        <a
                          href={v.url}
                          download={v.filename}
                          title="Tải file .glb của phiên bản này"
                          className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-sky-300 transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteVersion(v)}
                          title="Xóa phiên bản này khỏi DB để giải phóng dung lượng"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/60 text-rose-200 text-[11px] font-bold transition disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Xóa
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
