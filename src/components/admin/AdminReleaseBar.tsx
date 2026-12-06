import { ChangeEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  History,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  AdminReleaseRecord,
  AdminReleasesResponse,
  exportAdminDraftJson,
  fetchAdminMaps,
  fetchAdminReleases,
  importAdminDraftJson,
  publishAdminRelease,
  rollbackAdminRelease,
  validateAdminWorldDraft,
  WorldValidationIssue,
} from '../../net/adminClient';
import type { WorldMapDefinition } from '../../data/worldManifest';

interface AdminReleaseBarProps {
  pushToast: (kind: 'ok' | 'err', text: string) => void;
  refreshSignal: number;
  onDraftChanged: () => void;
  onJumpToValidationIssue?: (issue: WorldValidationIssue) => void;
}

function formatTs(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour12: false,
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function AdminReleaseBar({
  pushToast,
  refreshSignal,
  onDraftChanged,
  onJumpToValidationIssue,
}: AdminReleaseBarProps) {
  const [status, setStatus] = useState<AdminReleasesResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Publish modal state
  const [publishOpen, setPublishOpen] = useState(false);
  const [validating, setValidating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishNotes, setPublishNotes] = useState('');
  const [validationErrors, setValidationErrors] = useState<WorldValidationIssue[]>([]);
  const [validationWarnings, setValidationWarnings] = useState<WorldValidationIssue[]>([]);

  // History / Rollback modal state
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<number | null>(null);

  // Export / Import JSON modal state
  const [ioOpen, setIoOpen] = useState(false);
  const [maps, setMaps] = useState<WorldMapDefinition[]>([]);
  const [exportMapId, setExportMapId] = useState<string>('');
  const [exportBusy, setExportBusy] = useState(false);
  const [importText, setImportText] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importErrors, setImportErrors] = useState<WorldValidationIssue[]>([]);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    const data = await fetchAdminReleases(30, 0);
    setLoading(false);
    if (data?.ok) {
      setStatus(data);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus, refreshSignal]);

  const handlePlaytestDraft = () => {
    window.open('/?preview=draft', '_blank', 'noopener');
    pushToast('ok', 'Đã mở tab Playtest Draft (/?preview=draft) với phiên Quản trị viên.');
  };

  const handleOpenPublish = async () => {
    setPublishOpen(true);
    setValidating(true);
    setValidationErrors([]);
    setValidationWarnings([]);
    const res = await validateAdminWorldDraft();
    setValidating(false);
    if (res.ok && res.validation) {
      setValidationErrors(res.validation.errors || []);
      setValidationWarnings(res.validation.warnings || []);
    } else {
      setValidationErrors([
        { code: 'VALIDATE_FAILED', path: 'root', message: res.error || 'Không thể chạy worldValidator.' },
      ]);
    }
  };

  const handleConfirmPublish = async () => {
    if (validationErrors.length > 0) return;
    setPublishing(true);
    const res = await publishAdminRelease(publishNotes.trim());
    setPublishing(false);
    if (res.ok && res.release) {
      pushToast('ok', `Đã xuất bản bản Release v${res.release.versionNumber} thành công!`);
      setPublishNotes('');
      setPublishOpen(false);
      await loadStatus();
      onDraftChanged();
    } else {
      if (res.validation?.errors?.length) {
        setValidationErrors(res.validation.errors);
      }
      pushToast('err', res.error || 'Xuất bản thất bại.');
    }
  };

  const handleRollback = async (rel: AdminReleaseRecord) => {
    if (!window.confirm(`Quay lui (Rollback) thế giới về Release v${rel.versionNumber} (${rel.notes || 'không ghi chú'})?`)) {
      return;
    }
    setRollingBackId(rel.id);
    const res = await rollbackAdminRelease(rel.id, `Rollback từ Admin Release Bar về v${rel.versionNumber}`);
    setRollingBackId(null);
    if (res.ok) {
      pushToast('ok', `Đã Rollback thành công về Release v${rel.versionNumber}!`);
      await loadStatus();
      onDraftChanged();
    } else {
      pushToast('err', res.error || 'Rollback thất bại.');
    }
  };

  const handleOpenIo = async () => {
    setIoOpen(true);
    setImportErrors([]);
    const list = await fetchAdminMaps();
    setMaps(list);
  };

  const handleExportJson = async () => {
    setExportBusy(true);
    const res = await exportAdminDraftJson(exportMapId || null);
    setExportBusy(false);
    if (!res.ok || !res.exportData) {
      pushToast('err', res.error || 'Xuất JSON thất bại.');
      return;
    }
    const blob = new Blob([JSON.stringify(res.exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportMapId
      ? `lumina-map-${exportMapId}-${Date.now()}.json`
      : `lumina-world-draft-full-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('ok', exportMapId ? `Đã xuất JSON bản đồ "${exportMapId}".` : 'Đã xuất JSON toàn bộ Working Draft.');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
        setImportErrors([]);
      }
    };
    reader.readAsText(file);
  };

  const handleImportJson = async () => {
    if (!importText.trim()) {
      pushToast('err', 'Vui lòng chọn file .json hoặc dán nội dung JSON trước khi nhập.');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch (err) {
      pushToast('err', `JSON sai cú pháp: ${(err as Error).message}`);
      return;
    }
    setImportBusy(true);
    setImportErrors([]);
    const res = await importAdminDraftJson(parsed);
    setImportBusy(false);
    if (res.ok) {
      pushToast('ok', res.summary || 'Đã Import JSON vào Working Draft thành công!');
      setImportText('');
      setIoOpen(false);
      await loadStatus();
      onDraftChanged();
    } else {
      if (res.validation?.errors?.length) {
        setImportErrors(res.validation.errors);
      }
      pushToast('err', res.error || 'Import JSON thất bại.');
    }
  };

  const activeVer = status?.activeRelease?.versionNumber ?? 0;
  const hasUnpublished = Boolean(status?.hasUnpublishedChanges);

  return (
    <>
      <div
        data-testid="admin-release-bar"
        className="sticky top-[61px] z-20 bg-stone-900/95 backdrop-blur-md border-b border-amber-500/25 shadow-lg"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono font-bold text-amber-200">
              <Rocket className="w-3.5 h-3.5 text-amber-400" />
              Active: v{activeVer}
            </span>

            {hasUnpublished ? (
              <span
                data-testid="unpublished-changes-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/70 text-[11px] font-extrabold text-amber-200 animate-pulse"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                Unpublished Changes
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Draft khớp Active Release
              </span>
            )}

            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loading}
              title="Kiểm tra lại trạng thái Release"
              className="p-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlaytestDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-950/80 hover:bg-sky-900/80 border border-sky-400/50 text-xs font-bold text-sky-200 transition"
            >
              <Play className="w-3.5 h-3.5" />
              Playtest Draft
              <ExternalLink className="w-3 h-3 opacity-75" />
            </button>

            <button
              type="button"
              onClick={() => void handleOpenPublish()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-stone-950 font-extrabold text-xs shadow transition"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Validate &amp; Publish
            </button>

            <button
              type="button"
              onClick={() => {
                setHistoryOpen(true);
                void loadStatus();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 transition"
            >
              <History className="w-3.5 h-3.5 text-amber-300" />
              Release History / Rollback
            </button>

            <button
              type="button"
              onClick={() => void handleOpenIo()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 transition"
            >
              <Download className="w-3.5 h-3.5 text-emerald-300" />
              Export / Import JSON
            </button>
          </div>
        </div>
      </div>

      {/* Validate & Publish Modal */}
      {publishOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-stone-900 border border-amber-500/40 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-sm text-amber-100">
                  Validate &amp; Publish World Release (v{activeVer + 1})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {validating ? (
                <div className="py-6 text-center text-xs text-stone-300">
                  Đang chạy <code className="text-amber-300">worldValidator.mjs</code> kiểm tra toàn bộ bản nháp...
                </div>
              ) : validationErrors.length > 0 ? (
                <div className="rounded-xl bg-rose-950/70 border border-rose-500/60 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-rose-200">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    Phát hiện {validationErrors.length} lỗi nghiêm trọng — Không thể Publish!
                  </div>
                  <ul className="space-y-1.5 max-h-56 overflow-y-auto">
                    {validationErrors.map((err, idx) => (
                      <li
                        key={`${err.code}_${idx}`}
                        className="rounded-lg bg-stone-950/80 border border-rose-500/30 px-2.5 py-2 text-[11px] flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-rose-300 font-bold">{err.path}</div>
                          <div className="text-stone-200 mt-0.5">{err.message}</div>
                        </div>
                        {onJumpToValidationIssue && err.entityType && err.entityId && (
                          <button
                            type="button"
                            onClick={() => {
                              setPublishOpen(false);
                              onJumpToValidationIssue(err);
                            }}
                            className="shrink-0 px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[10px] font-bold text-amber-200"
                          >
                            Highlight lỗi
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/50 p-3.5 flex items-center gap-2.5 text-xs text-emerald-200 font-semibold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>
                    Bản nháp hợp lệ 100% ({validationWarnings.length} cảnh báo nhẹ). Sẵn sàng biên dịch manifest bất biến!
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-300 mb-1.5">
                  Ghi chú phát hành (Release Notes)
                </label>
                <textarea
                  rows={3}
                  value={publishNotes}
                  onChange={(e) => setPublishNotes(e.target.value)}
                  placeholder="Ví dụ: Thêm vùng Rừng Ánh Sáng, Boss mới & NPC đi dạo..."
                  className="w-full rounded-xl bg-stone-950 border border-stone-700 px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={validating || publishing || validationErrors.length > 0}
                  onClick={() => void handleConfirmPublish()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-extrabold text-xs disabled:opacity-50"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  {publishing ? 'Đang xuất bản...' : `Xuất bản v${activeVer + 1}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Release History & Rollback Modal */}
      {historyOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-stone-900 border border-amber-500/40 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-sm text-amber-100">Lịch sử phát hành &amp; Rollback 1 cú click</h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-[70vh] overflow-y-auto space-y-2">
              {(status?.releases || []).map((rel) => (
                <div
                  key={rel.id}
                  className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                    rel.isActive
                      ? 'bg-emerald-950/40 border-emerald-500/60'
                      : 'bg-stone-950/70 border-stone-800'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-sm text-amber-200">
                        v{rel.versionNumber}
                      </span>
                      {rel.isActive ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-extrabold text-emerald-300">
                          ACTIVE
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-stone-800 text-[10px] font-semibold text-stone-400">
                          {rel.status}
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-stone-500">
                        #{rel.manifestHash?.slice(0, 10)}
                      </span>
                    </div>
                    <div className="text-xs text-stone-200 mt-0.5">
                      {rel.notes || <span className="italic text-stone-500">Không có ghi chú</span>}
                    </div>
                    <div className="text-[10px] text-stone-400 mt-0.5">
                      Bởi <strong>{rel.publishedBy}</strong> • {formatTs(rel.publishedAt)}
                    </div>
                  </div>
                  {!rel.isActive && (
                    <button
                      type="button"
                      disabled={rollingBackId === rel.id}
                      onClick={() => void handleRollback(rel)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-xs font-bold text-amber-200 transition disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {rollingBackId === rel.id ? 'Đang Rollback...' : 'Rollback về bản này'}
                    </button>
                  )}
                </div>
              ))}
              {(!status?.releases || status.releases.length === 0) && (
                <div className="py-8 text-center text-xs text-stone-500">Chưa có bản phát hành nào.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Export / Import JSON Modal */}
      {ioOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-stone-900 border border-amber-500/40 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Download className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-sm text-amber-100">Export / Import JSON Working Draft</h3>
              </div>
              <button
                type="button"
                onClick={() => setIoOpen(false)}
                className="text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
              {/* Export section */}
              <div className="rounded-xl bg-stone-950/70 border border-stone-800 p-4 space-y-3">
                <div className="text-xs font-extrabold text-emerald-300 uppercase tracking-wider">
                  1. Export JSON
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={exportMapId}
                    onChange={(e) => setExportMapId(e.target.value)}
                    className="flex-1 min-w-[200px] rounded-xl bg-stone-900 border border-stone-700 px-3 py-2 text-xs text-stone-100"
                  >
                    <option value="">Toàn bộ Working Draft (Tất cả Map, Zone, Spawn, NPC, Store, Portal)</option>
                    {maps.map((m) => (
                      <option key={m.id} value={m.id}>
                        Chỉ Map: {m.name?.vi || m.id} ({m.id})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={exportBusy}
                    onClick={() => void handleExportJson()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-stone-950 font-extrabold text-xs transition disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportBusy ? 'Đang xuất...' : 'Tải xuống .JSON'}
                  </button>
                </div>
              </div>

              {/* Import section */}
              <div className="rounded-xl bg-stone-950/70 border border-stone-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-amber-300 uppercase tracking-wider">
                    2. Import JSON (Transaction An toàn + Ghi Audit Log)
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[11px] font-bold text-stone-200">
                    <Upload className="w-3.5 h-3.5 text-amber-300" />
                    Chọn file .json
                    <input type="file" accept=".json,application/json" onChange={handleFileChange} className="hidden" />
                  </label>
                </div>
                <textarea
                  rows={7}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder='Dán nội dung JSON định dạng "lumina-world-draft-v1" hoặc chọn file ở trên...'
                  className="w-full rounded-xl bg-stone-900 border border-stone-700 px-3 py-2 text-[11px] font-mono text-stone-100 focus:outline-none focus:border-amber-400"
                />
                {importErrors.length > 0 && (
                  <div className="rounded-xl bg-rose-950/70 border border-rose-500/50 p-3 space-y-1">
                    <div className="text-xs font-bold text-rose-200">
                      Lỗi cấu trúc / validation ({importErrors.length}) — Transaction chưa thực thi:
                    </div>
                    {importErrors.slice(0, 8).map((err, i) => (
                      <div key={i} className="text-[11px] text-rose-200/90 font-mono">
                        • {err.path}: {err.message}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-stone-400">
                    Bản Active Release đang chạy không bị ảnh hưởng cho tới khi bạn bấm Publish.
                  </span>
                  <button
                    type="button"
                    disabled={importBusy || !importText.trim()}
                    onClick={() => void handleImportJson()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs transition disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {importBusy ? 'Đang kiểm tra & Import...' : 'Import vào Working Draft'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
