import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  HardDrive,
  Info,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  type AdminAssetBlobItem,
  type AdminAssetsListResponse,
  type AdminMapAssetStorageStats,
  deleteAdminBlob,
  fetchAdminBlobStorage,
  pruneAdminInactiveSkins,
  pruneAdminOrphanBlobs,
} from '../../net/adminClient';
import type { AssetKey } from '../../data/assetCatalog';
import { GlbPreview3D } from './GlbPreview3D';

interface AdminBlobStorageTabProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const SOURCE_LABELS: Record<string, { label: string; cls: string }> = {
  MAP_ASSET: { label: 'Kho Asset Bản Đồ', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  CREATURE: { label: 'Kho Quái & Boss', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
  TERRAIN: { label: 'Vật Liệu Địa Hình', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
};

export function AdminBlobStorageTab({ pushToast }: AdminBlobStorageTabProps) {
  const [blobs, setBlobs] = useState<AdminAssetBlobItem[]>([]);
  const [storage, setStorage] = useState<AdminMapAssetStorageStats | null>(null);
  const [skinStats, setSkinStats] = useState<AdminAssetsListResponse['stats'] | null>(null);
  const [skinCatalog, setSkinCatalog] = useState<AdminAssetsListResponse['catalog']>([]);
  const [skinVersionsByAsset, setSkinVersionsByAsset] = useState<
    AdminAssetsListResponse['versionsByAsset']
  >({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ORPHAN' | 'ALL'>('ORPHAN');
  const [previewBlob, setPreviewBlob] = useState<AdminAssetBlobItem | null>(null);
  const [busySha, setBusySha] = useState<string | null>(null);
  const [pruningBlobs, setPruningBlobs] = useState(false);
  const [pruningSkins, setPruningSkins] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    const res = await fetchAdminBlobStorage();
    if (res?.ok) {
      setBlobs(res.blobs || []);
      setStorage(res.storage || null);
      setSkinStats(res.skinStats || null);
      setSkinCatalog(res.skinCatalog || []);
      setSkinVersionsByAsset(res.skinVersionsByAsset || {});
    } else {
      pushToast('err', res?.error || 'Không tải được dữ liệu Kho Lưu Trữ.');
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const orphanBlobs = useMemo(() => blobs.filter((b) => b.isOrphan), [blobs]);
  const visibleBlobs = filter === 'ORPHAN' ? orphanBlobs : blobs;
  const orphanBytes = useMemo(
    () => orphanBlobs.reduce((sum, b) => sum + (b.byteSize || 0), 0),
    [orphanBlobs]
  );

  const inactiveSkinCount = Math.max(
    0,
    (skinStats?.totalVersions ?? 0) - (skinStats?.activeCount ?? 0)
  );

  const inactiveSkins = useMemo(() => {
    const out: { assetKey: AssetKey; label: string; inactiveCount: number; inactiveBytes: number }[] = [];
    const labelByKey = new Map(skinCatalog.map((c) => [c.key, c.label]));
    for (const [key, versions] of Object.entries(skinVersionsByAsset)) {
      const inactive = (versions || []).filter((v) => !v.isActive);
      if (inactive.length > 0) {
        out.push({
          assetKey: key as AssetKey,
          label: labelByKey.get(key as AssetKey) || key,
          inactiveCount: inactive.length,
          inactiveBytes: inactive.reduce((s, v) => s + (v.sizeBytes || 0), 0),
        });
      }
    }
    return out;
  }, [skinCatalog, skinVersionsByAsset]);

  const handleDeleteOne = async (blob: AdminAssetBlobItem) => {
    if (!blob.isOrphan) return;
    if (!window.confirm(`Xoá vĩnh viễn file thừa "${blob.filename}" (${formatBytes(blob.byteSize)})?`)) {
      return;
    }
    setBusySha(blob.sha256);
    const res = await deleteAdminBlob(blob.sha256);
    setBusySha(null);
    if (!res.ok) {
      pushToast('err', res.error || 'Không thể xoá blob.');
      return;
    }
    if (res.blobs) setBlobs(res.blobs);
    if (res.storage) setStorage(res.storage);
    if (previewBlob?.sha256 === blob.sha256) setPreviewBlob(null);
    pushToast('ok', `Đã xoá "${blob.filename}" (giải phóng ${formatBytes(res.freedBytes || blob.byteSize)}).`);
  };

  const handlePruneAllBlobs = async () => {
    if (orphanBlobs.length === 0) return;
    if (
      !window.confirm(
        `Xoá toàn bộ ${orphanBlobs.length} blob thừa (${formatBytes(orphanBytes)})? Các file đang được dùng bởi Asset/Quái/Địa hình sẽ được giữ nguyên.`
      )
    ) {
      return;
    }
    setPruningBlobs(true);
    const res = await pruneAdminOrphanBlobs();
    setPruningBlobs(false);
    if (!res.ok) {
      pushToast('err', res.error || 'Dọn blob thừa thất bại.');
      return;
    }
    if (res.blobs) setBlobs(res.blobs);
    if (res.storage) setStorage(res.storage);
    setPreviewBlob(null);
    pushToast(
      'ok',
      `Đã dọn ${res.deletedCount || 0} blob thừa (giải phóng ${formatBytes(res.freedBytes || 0)}).`
    );
  };

  const handlePruneSkins = async (assetKey?: AssetKey) => {
    const label = assetKey ? `các bản cũ của Skin "${assetKey}"` : 'toàn bộ bản lưu cũ của Skin 3D';
    if (!window.confirm(`Xoá ${label}? Các bản Skin đang kích hoạt (Active) sẽ không bị ảnh hưởng.`)) {
      return;
    }
    setPruningSkins(true);
    const res = await pruneAdminInactiveSkins(assetKey);
    setPruningSkins(false);
    if (!res.ok) {
      pushToast('err', res.error || 'Dọn bản cũ Skin thất bại.');
      return;
    }
    pushToast(
      'ok',
      `Đã dọn ${res.deletedCount || 0} bản cũ Skin 3D (giải phóng ${formatBytes(res.freedBytes || 0)}).`
    );
    await loadAll();
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 p-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-amber-200">
            <HardDrive className="h-5 w-5 text-sky-400" />
            Kho Lưu Trữ &amp; Dọn Dẹp File Thừa (Blob / Skin Cũ)
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            Kiểm tra chi tiết mọi file .glb đang lưu trong PostgreSQL, xem trước 3D trước khi xoá và giải phóng dung lượng an toàn.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-700 bg-stone-800 px-3 py-2 text-xs font-semibold text-stone-200 hover:bg-stone-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Tải lại
        </button>
      </div>

      {/* Explanation Card */}
      <div className="rounded-2xl border border-sky-500/30 bg-sky-950/25 p-4 text-xs text-sky-100/90 space-y-2">
        <div className="flex items-center gap-2 font-bold text-sky-300">
          <Info className="h-4 w-4 shrink-0" />
          Giải thích: &ldquo;Blob thừa&rdquo; là gì và xoá có an toàn không?
        </div>
        <ul className="list-disc pl-5 space-y-1 text-[11px] leading-relaxed text-stone-300">
          <li>
            <strong className="text-stone-100">Blob (.glb)</strong> là dữ liệu nhị phân 3D được lưu chung trong bảng{' '}
            <code className="rounded bg-stone-900 px-1 py-0.5 text-sky-300">asset_blobs</code> (khử trùng lặp bằng mã SHA-256) dùng cho{' '}
            <strong>Kho Asset Bản Đồ</strong>, <strong>Kho Quái &amp; Boss</strong> và <strong>Kho Vật Liệu Địa Hình</strong>.
          </li>
          <li>
            <strong className="text-amber-300">Blob thừa (Orphan Blob)</strong> sinh ra khi bạn{' '}
            <em>upload file .glb mới đè lên file cũ</em>, <em>gỡ .glb về mặc định</em>, hoặc <em>xoá một Asset</em> — file nhị phân cũ không còn mục nào tham chiếu tới nhưng vẫn nằm trong database.
          </li>
          <li>
            <strong className="text-emerald-300">100% an toàn khi dọn:</strong> Máy chủ tự động đối chiếu với toàn bộ Map Assets, Quái/Boss và Vật Liệu Địa Hình. Các file <strong>Đang sử dụng</strong> bị khoá cứng nút xoá, chỉ cho phép xoá các file thực sự không còn dùng.
          </li>
        </ul>
      </div>

      {/* Summary stats cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-800 bg-stone-900/70 p-3.5">
          <div className="text-[11px] text-stone-400">Tổng file .glb (asset_blobs)</div>
          <div className="mt-1 text-lg font-bold text-stone-100">
            {storage?.totalBlobs ?? blobs.length} file{' '}
            <span className="text-xs font-normal text-stone-400">
              • {formatBytes(storage?.totalBytes ?? 0)}
            </span>
          </div>
        </div>
        <div className="rounded-2xl border border-amber-500/35 bg-amber-950/20 p-3.5">
          <div className="text-[11px] text-amber-300">Blob thừa có thể dọn</div>
          <div className="mt-1 text-lg font-bold text-amber-200">
            {orphanBlobs.length} file{' '}
            <span className="text-xs font-normal text-amber-300/80">• {formatBytes(orphanBytes)}</span>
          </div>
        </div>
        <div className="rounded-2xl border border-purple-500/35 bg-purple-950/20 p-3.5">
          <div className="text-[11px] text-purple-300">Bản lưu cũ Skin 3D (không kích hoạt)</div>
          <div className="mt-1 text-lg font-bold text-purple-200">
            {inactiveSkinCount} bản{' '}
            <span className="text-xs font-normal text-purple-300/80">
              • {formatBytes(skinStats?.inactiveBytes ?? 0)}
            </span>
          </div>
        </div>
      </div>

      {/* Live 3D Preview Drawer for inspecting a blob before deleting */}
      {previewBlob && (
        <div className="rounded-2xl border border-sky-500/40 bg-stone-900/90 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-sky-200">
              Xem trước 3D: {previewBlob.filename} ({formatBytes(previewBlob.byteSize)})
            </div>
            <button
              type="button"
              onClick={() => setPreviewBlob(null)}
              className="rounded-lg border border-stone-700 bg-stone-800 p-1 text-stone-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <GlbPreview3D
            url={`/api/blobs/${previewBlob.sha256}`}
            scale={1}
            offsetY={0}
            rotationYDeg={0}
            label={previewBlob.filename}
            className="h-60"
          />
        </div>
      )}

      {/* Section 1: asset_blobs review table */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/75 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-bold text-stone-100">1. Danh sách file .glb (asset_blobs)</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter('ORPHAN')}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                filter === 'ORPHAN'
                  ? 'bg-amber-500 text-stone-950'
                  : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
              }`}
            >
              Chỉ Blob thừa ({orphanBlobs.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                filter === 'ALL'
                  ? 'bg-amber-500 text-stone-950'
                  : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
              }`}
            >
              Tất cả ({blobs.length})
            </button>
            <button
              type="button"
              disabled={pruningBlobs || orphanBlobs.length === 0}
              onClick={handlePruneAllBlobs}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {pruningBlobs ? 'Đang dọn...' : `Dọn tất cả blob thừa (${orphanBlobs.length})`}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-stone-400">Đang tải danh sách blob...</div>
        ) : visibleBlobs.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 py-6 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            {filter === 'ORPHAN'
              ? 'Không có blob thừa nào — kho lưu trữ đang sạch sẽ!'
              : 'Chưa có file .glb nào được upload vào asset_blobs.'}
          </div>
        ) : (
          <div className="divide-y divide-stone-800 rounded-xl border border-stone-800 bg-stone-950/60">
            {visibleBlobs.map((b) => (
              <div
                key={b.sha256}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-stone-100 truncate">{b.filename}</span>
                    <span className="font-mono text-[10px] text-stone-500">
                      {b.sha256.slice(0, 12)}…
                    </span>
                    <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold text-stone-300">
                      {formatBytes(b.byteSize)}
                    </span>
                    {b.createdAt && (
                      <span className="text-[10px] text-stone-500">
                        {new Date(b.createdAt).toLocaleString('vi-VN')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {b.isOrphan ? (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        Blob thừa — Không còn Asset nào tham chiếu
                      </span>
                    ) : (
                      b.usedBy.map((u, idx) => {
                        const meta = SOURCE_LABELS[u.source] || SOURCE_LABELS.MAP_ASSET;
                        return (
                          <span
                            key={`${u.source}-${u.id}-${idx}`}
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${meta.cls}`}
                          >
                            <ShieldCheck className="h-3 w-3" />
                            {meta.label}: {u.name}
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewBlob(b)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-800 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-stone-700"
                  >
                    <Eye className="h-3.5 w-3.5" /> Xem 3D
                  </button>
                  <button
                    type="button"
                    disabled={!b.isOrphan || busySha === b.sha256}
                    onClick={() => handleDeleteOne(b)}
                    title={b.isOrphan ? 'Xoá file thừa này' : 'Đang được sử dụng — không thể xoá'}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      b.isOrphan
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                        : 'border-stone-800 bg-stone-900 text-stone-600 cursor-not-allowed'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {busySha === b.sha256 ? 'Đang xoá...' : 'Xoá'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 2: Inactive 3D Skin versions */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/75 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-purple-200">
              2. Bản lưu cũ của Skin 3D (không còn kích hoạt)
            </h3>
            <p className="text-[11px] text-stone-400 mt-0.5">
              Mỗi lần upload phiên bản mới cho Skin 3D, bản cũ được giữ lại để dự phòng rollback. Dọn các bản này không ảnh hưởng Skin đang bật.
            </p>
          </div>
          <button
            type="button"
            disabled={pruningSkins || inactiveSkinCount === 0}
            onClick={() => handlePruneSkins(undefined)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {pruningSkins
              ? 'Đang dọn...'
              : `Dọn tất cả bản cũ Skin (${inactiveSkinCount})`}
          </button>
        </div>

        {inactiveSkins.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 py-5 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            Không có phiên bản Skin 3D cũ nào cần dọn.
          </div>
        ) : (
          <div className="divide-y divide-stone-800 rounded-xl border border-stone-800 bg-stone-950/60">
            {inactiveSkins.map((sk) => (
              <div
                key={sk.assetKey}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-bold text-stone-100">{sk.label}</span>{' '}
                  <span className="font-mono text-[10px] text-stone-500">({sk.assetKey})</span>
                  <div className="text-[11px] text-purple-300/90 mt-0.5">
                    {sk.inactiveCount} phiên bản cũ • {formatBytes(sk.inactiveBytes)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={pruningSkins}
                  onClick={() => handlePruneSkins(sk.assetKey)}
                  className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-purple-200 hover:bg-purple-500/25"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Dọn bản cũ
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
