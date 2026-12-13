import { useEffect } from 'react';
import { AlertTriangle, LogOut, UserPlus, WifiOff, X } from 'lucide-react';
import { useGameStore, RoomToast } from '../../store/useGameStore';
import { useMobileEnv } from '../../utils/mobile';

function ToastStyle(kind: RoomToast['kind']) {
  switch (kind) {
    case 'SELF_DISCONNECT':
      return {
        wrap: 'bg-rose-950/95 border-rose-400/90 text-rose-50 shadow-[0_6px_24px_rgba(244,63,94,0.45)]',
        iconWrap: 'bg-rose-500/25 text-rose-300 border-rose-400/50',
        Icon: AlertTriangle,
      };
    case 'DISCONNECT':
      return {
        wrap: 'bg-stone-950/92 border-rose-500/75 text-rose-50 shadow-[0_4px_18px_rgba(244,63,94,0.3)]',
        iconWrap: 'bg-rose-500/20 text-rose-300 border-rose-400/40',
        Icon: WifiOff,
      };
    case 'LEAVE':
      return {
        wrap: 'bg-stone-950/92 border-amber-500/65 text-amber-50 shadow-[0_4px_18px_rgba(245,158,11,0.22)]',
        iconWrap: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
        Icon: LogOut,
      };
    case 'JOIN':
    default:
      return {
        wrap: 'bg-stone-950/90 border-emerald-500/55 text-emerald-50 shadow-[0_4px_16px_rgba(16,185,129,0.2)]',
        iconWrap: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
        Icon: UserPlus,
      };
  }
}

/**
 * Dedicated Room Activity Toast Stack (Lobby + In-Game Co-op/PvP).
 * Never hidden by Boss bars or compact mobile layouts, and uses zero timers when empty.
 */
export function RoomToastStack() {
  const roomToasts = useGameStore((s) => s.roomToasts);
  const dismissRoomToast = useGameStore((s) => s.dismissRoomToast);
  const { isCompactLandscape } = useMobileEnv();

  useEffect(() => {
    if (roomToasts.length === 0) return;
    const now = Date.now();
    const nextExpiry = Math.min(...roomToasts.map((t) => t.expiresAt));
    const delay = Math.max(80, nextExpiry - now + 40);
    const id = setTimeout(() => {
      const curr = Date.now();
      const s = useGameStore.getState();
      for (const t of s.roomToasts) {
        if (t.expiresAt <= curr) {
          s.dismissRoomToast(t.id);
        }
      }
    }, delay);
    return () => clearTimeout(id);
  }, [roomToasts]);

  if (roomToasts.length === 0) return null;

  return (
    <div
      className={`fixed z-50 pointer-events-none flex flex-col items-end gap-1.5 ${
        isCompactLandscape
          ? 'top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.5rem,env(safe-area-inset-right))] max-w-[260px]'
          : 'top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] max-w-[340px]'
      }`}
    >
      {roomToasts.map((toast) => {
        const { wrap, iconWrap, Icon } = ToastStyle(toast.kind);
        return (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={`pointer-events-auto w-full flex items-start gap-2 rounded-xl border backdrop-blur-md transition-all ${wrap} ${
              isCompactLandscape ? 'px-2.5 py-1.5' : 'px-3 py-2'
            }`}
          >
            <div
              className={`shrink-0 rounded-lg border flex items-center justify-center mt-0.5 ${iconWrap} ${
                isCompactLandscape ? 'w-6 h-6' : 'w-7 h-7'
              }`}
            >
              <Icon className={isCompactLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                {toast.cloakColor && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0 border border-white/50"
                    style={{ backgroundColor: toast.cloakColor }}
                  />
                )}
                <p
                  className={`font-bold leading-snug break-words ${
                    isCompactLandscape ? 'text-[10.5px]' : 'text-xs'
                  }`}
                >
                  {toast.title}
                </p>
              </div>
              {toast.subtitle && (
                <p
                  className={`text-stone-300/90 leading-tight mt-0.5 ${
                    isCompactLandscape ? 'text-[9.5px]' : 'text-[11px]'
                  }`}
                >
                  {toast.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissRoomToast(toast.id)}
              aria-label="Close"
              className="shrink-0 p-1 -mr-1 -mt-0.5 rounded-md text-stone-400 hover:text-white hover:bg-white/10 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
