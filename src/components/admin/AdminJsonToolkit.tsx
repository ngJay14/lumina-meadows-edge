import { useRef, useState } from 'react';
import { Check, Download, FileJson, Upload, X, AlertTriangle } from 'lucide-react';

export interface AdminJsonToolkitProps<T = unknown> {
  sectionName: string;
  filePrefix: string;
  sampleData: unknown;
  currentData: unknown;
  guideText?: string;
  validate?: (parsed: unknown) => { ok: true; data: T; summary: string; warnings?: string[] } | { ok: false; error: string };
  onApply: (data: T) => void | Promise<void>;
  compact?: boolean;
}

function triggerJsonDownload(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AdminJsonToolkit<T = unknown>({
  sectionName,
  filePrefix,
  sampleData,
  currentData,
  guideText,
  validate,
  onApply,
  compact = false,
}: AdminJsonToolkitProps<T>) {
  const [modalOpen, setModalOpen] = useState(false);
  const [rawText, setRawText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ data: T; summary: string; warnings: string[] } | null>(null);
  const [applying, setApplying] = useState(false);
  const [appliedToast, setAppliedToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleDownloadSample = () => {
    const payload = {
      _schema: `lumina.${filePrefix}.v1`,
      _guide:
        guideText ||
        `File mẫu JSON cho "${sectionName}". Chỉnh thông số rồi dùng nút Import JSON trong trang Admin để áp dụng nhanh.`,
      data: sampleData,
    };
    triggerJsonDownload(`sample_${filePrefix}.json`, payload);
  };

  const handleExportCurrent = () => {
    const payload = {
      _schema: `lumina.${filePrefix}.v1`,
      _exportedAt: new Date().toISOString(),
      data: currentData,
    };
    triggerJsonDownload(`current_${filePrefix}.json`, payload);
  };

  const parseAndValidate = (text: string) => {
    setRawText(text);
    setError(null);
    setPreview(null);
    const trimmed = text.trim();
    if (!trimmed) return;
    try {
      const parsedRaw = JSON.parse(trimmed) as Record<string, unknown>;
      // Unwrap `{ _schema, data }` envelope automatically if present
      const unwrapped =
        parsedRaw &&
        typeof parsedRaw === 'object' &&
        !Array.isArray(parsedRaw) &&
        'data' in parsedRaw &&
        ('_schema' in parsedRaw || '_guide' in parsedRaw || '_exportedAt' in parsedRaw)
          ? parsedRaw.data
          : parsedRaw;

      if (validate) {
        const res = validate(unwrapped);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setPreview({ data: res.data, summary: res.summary, warnings: res.warnings || [] });
      } else {
        const keys =
          unwrapped && typeof unwrapped === 'object'
            ? Array.isArray(unwrapped)
              ? `${unwrapped.length} mục (mảng)`
              : `${Object.keys(unwrapped as Record<string, unknown>).length} trường cấu hình`
            : '1 giá trị';
        setPreview({ data: unwrapped as T, summary: `JSON hợp lệ — ${keys}`, warnings: [] });
      }
    } catch (err) {
      setError(`JSON không hợp lệ: ${(err as Error).message}`);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      parseAndValidate(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmApply = async () => {
    if (!preview) return;
    setApplying(true);
    try {
      await onApply(preview.data);
      setModalOpen(false);
      setRawText('');
      setPreview(null);
      setAppliedToast(`Đã nạp JSON vào ${sectionName}!`);
      setTimeout(() => setAppliedToast(null), 3500);
    } catch (err) {
      setError(`Lỗi khi áp dụng: ${(err as Error).message}`);
    } finally {
      setApplying(false);
    }
  };

  return (
    <>
      <div className="inline-flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={handleDownloadSample}
          title={`Tải file JSON mẫu cho ${sectionName}`}
          className={`inline-flex items-center gap-1 rounded-lg bg-[#1d140e] hover:bg-[#2a1d14] border border-[#6e5034]/75 text-amber-200 font-semibold transition ${
            compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'
          }`}
        >
          <Download className="w-3.5 h-3.5 text-amber-400" />
          <span>File mẫu</span>
        </button>
        <button
          type="button"
          onClick={handleExportCurrent}
          title={`Xuất JSON hiện tại của ${sectionName}`}
          className={`inline-flex items-center gap-1 rounded-lg bg-[#1d140e] hover:bg-[#2a1d14] border border-stone-700 text-stone-200 font-semibold transition ${
            compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'
          }`}
        >
          <FileJson className="w-3.5 h-3.5 text-sky-400" />
          <span>Xuất JSON</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setPreview(null);
            setModalOpen(true);
          }}
          title={`Import nhanh file JSON cho ${sectionName}`}
          className={`inline-flex items-center gap-1 rounded-lg bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-500/60 text-emerald-200 font-bold transition ${
            compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'
          }`}
        >
          <Upload className="w-3.5 h-3.5 text-emerald-300" />
          <span>Import JSON</span>
        </button>
        {appliedToast && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-950/90 border border-emerald-400/60 text-[10px] font-bold text-emerald-200">
            <Check className="w-3 h-3" />
            {appliedToast}
          </span>
        )}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-[600px] rounded-2xl bg-[#16100c] border-2 border-[#7c5a3a]/85 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#1f150e] border-b border-[#5b4129]/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileJson className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 className="font-display font-bold text-sm text-amber-100 truncate">
                  Import JSON — {sectionName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/70 text-amber-100 text-xs font-bold transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Chọn file .json từ máy
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSample}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5 text-amber-300" />
                  Tải file mẫu
                </button>
              </div>

              <textarea
                value={rawText}
                onChange={(e) => parseAndValidate(e.target.value)}
                rows={10}
                placeholder='Dán nội dung JSON vào đây hoặc chọn file .json ở trên...'
                className="w-full rounded-xl bg-[#0d0907] border border-[#5b4129]/80 focus:border-amber-400 focus:outline-none p-3 text-xs font-mono text-amber-100 placeholder:text-stone-600"
              />

              {error && (
                <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/60 text-xs text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {preview && (
                <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/50 text-xs text-emerald-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Check className="w-4 h-4 text-emerald-400" />
                    {preview.summary}
                  </div>
                  {preview.warnings.length > 0 && (
                    <ul className="list-disc pl-5 text-[11px] text-amber-300">
                      {preview.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-[#1a120c] border-t border-[#5b4129]/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={!preview || applying}
                onClick={handleConfirmApply}
                className={`px-4 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                  preview && !applying
                    ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white'
                    : 'bg-stone-900 border-stone-700 text-stone-500 cursor-not-allowed'
                }`}
              >
                {applying ? 'Đang áp dụng...' : 'Áp dụng JSON'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
