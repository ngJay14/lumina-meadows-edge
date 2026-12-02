import { useState } from 'react';
import { Maximize2, RotateCw, Smartphone } from 'lucide-react';
import { requestFullscreenLandscape, useMobileEnv } from '../../utils/mobile';
import { useGameStore } from '../../store/useGameStore';
import { tr } from '../../i18n/translations';

/**
 * Mandatory Landscape Orientation Gate for Mobile Devices.
 */
export function LandscapeGate() {
  const { mustRotateToLandscape } = useMobileEnv();
  const language = useGameStore((s) => s.language);
  const [hint, setHint] = useState<string | null>(null);

  if (!mustRotateToLandscape) return null;

  const handleTryLock = async () => {
    const ok = await requestFullscreenLandscape();
    if (!ok) {
      setHint(
        tr(
          language,
          'Hãy tắt khóa xoay màn hình trên điện thoại và xoay ngang thiết bị.',
          'Please unlock screen rotation on your device and rotate horizontally.'
        )
      );
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-stone-950/98 p-6 text-center select-none">
      <div className="max-w-sm w-full rounded-3xl bg-stone-900/95 border-2 border-amber-500/60 p-7 shadow-[0_20px_70px_rgba(0,0,0,0.85)]">
        <div className="w-20 h-20 mx-auto rounded-2xl bg-amber-500/15 border-2 border-amber-400/60 flex items-center justify-center mb-5 relative">
          <Smartphone className="w-10 h-10 text-amber-300 animate-phone-rotate" />
          <RotateCw className="w-4 h-4 text-emerald-300 absolute -top-2 -right-2 bg-stone-950 rounded-full p-0.5 border border-emerald-400" />
        </div>

        <div className="text-[11px] uppercase tracking-[0.22em] text-amber-300/90 font-bold">
          LUMINA: MEADOW&apos;S EDGE
        </div>
        <h2 className="font-display text-2xl font-extrabold tracking-wider text-amber-100 mt-1.5">
          {tr(language, 'VUI LÒNG XOAY NGANG ĐIỆN THOẠI', 'PLEASE ROTATE TO LANDSCAPE')}
        </h2>
        <p className="mt-2.5 text-xs text-stone-300 leading-relaxed">
          {language === 'en' ? (
            <>
              This game <span className="text-amber-200 font-semibold">requires Landscape mode</span>{' '}
              for full 3D meadow visibility and dual-thumb controls.
            </>
          ) : (
            <>
              Trò chơi{' '}
              <span className="text-amber-200 font-semibold">
                bắt buộc chế độ màn hình ngang (Landscape)
              </span>{' '}
              để hiển thị trọn bản đồ 3D và cụm phím điều khiển 2 ngón tay.
            </>
          )}
        </p>

        <button
          type="button"
          onClick={handleTryLock}
          className="mt-5 w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 active:scale-95 text-stone-950 font-display font-extrabold text-sm tracking-wider flex items-center justify-center gap-2 shadow-lg transition"
        >
          <Maximize2 className="w-4 h-4" />
          {tr(language, 'TOÀN MÀN HÌNH & XOAY NGANG', 'FULLSCREEN & LANDSCAPE')}
        </button>

        {hint && <p className="mt-3 text-[11px] text-amber-300/90 leading-snug">{hint}</p>}
      </div>
    </div>
  );
}
