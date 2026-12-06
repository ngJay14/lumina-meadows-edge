import { AlertTriangle, RefreshCw, X } from 'lucide-react';

export interface OptimisticLockConflictState {
  entityLabel: string;
  message: string;
  currentUpdatedAt?: string | null;
}

export function isOptimisticLockConflict(res: {
  ok?: boolean;
  status?: number;
  code?: string;
} | null | undefined): boolean {
  if (!res || res.ok) return false;
  return res.status === 409 || res.code === 'OPTIMISTIC_LOCK_CONFLICT';
}

interface OptimisticLockAlertProps {
  conflict: OptimisticLockConflictState | null;
  onReload: () => void;
  onDismiss: () => void;
  reloading?: boolean;
}

export function OptimisticLockAlert({
  conflict,
  onReload,
  onDismiss,
  reloading = false,
}: OptimisticLockAlertProps) {
  if (!conflict) return null;

  const formattedTs = conflict.currentUpdatedAt
    ? (() => {
        try {
          return new Date(conflict.currentUpdatedAt).toLocaleString('vi-VN', {
            hour12: false,
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
        } catch {
          return conflict.currentUpdatedAt;
        }
      })()
    : null;

  return (
    <div
      role="alert"
      data-testid="optimistic-lock-alert"
      className="rounded-2xl border-2 border-amber-400/80 bg-amber-950/90 px-4 py-3.5 text-amber-100 shadow-xl"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="mt-0.5 rounded-xl bg-amber-500/20 border border-amber-400/50 p-2 shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-sm text-amber-200">
                Xung đột chỉnh sửa đồng thời (409 Optimistic Locking)
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/50 text-[11px] font-mono font-bold text-amber-200">
                {conflict.entityLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-amber-100/90 leading-relaxed">
              {conflict.message ||
                'Bản ghi này vừa được chỉnh sửa bởi một tab hoặc quản trị viên khác. Hệ thống đã chặn ghi đè để bảo vệ dữ liệu mới nhất.'}
            </p>
            {formattedTs && (
              <p className="mt-1 text-[11px] font-mono text-amber-300/90">
                Phiên bản mới nhất trên server lúc: {formattedTs}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onReload}
            disabled={reloading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-xs shadow transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
            {reloading ? 'Đang tải lại...' : 'Tải lại bản mới nhất'}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Đóng cảnh báo"
            className="p-2 rounded-xl bg-stone-900/80 hover:bg-stone-800 border border-amber-500/30 text-amber-200 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
