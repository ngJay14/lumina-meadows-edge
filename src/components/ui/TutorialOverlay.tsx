import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  GraduationCap,
  LogOut,
  Moon,
  Sparkles,
  Swords,
  Target,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { TUTORIAL_STEPS, tr } from '../../i18n/translations';
import { useMobileEnv } from '../../utils/mobile';

interface HighlightBox {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  shape: 'circle' | 'rect';
}

/**
 * Interactive Newbie Tutorial Coach & Spotlight Overlay
 * - Highlights UI buttons/HUD (`data-tour="..."`) OR live 3D world objects
 *   with an SVG cutout spotlight + glowing pulsing ring + floating step card.
 * - On Mobile / Compact Landscape: automatically docks the compact scrollable
 *   coach card on the opposite side rail from the highlighted button or 3D object
 *   so text is NEVER clipped and target objects/buttons are NEVER obscured!
 */
export function TutorialOverlay() {
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const tutorialStep = useGameStore((s) => s.tutorialStep);
  const language = useGameStore((s) => s.language);
  const setTutorialStep = useGameStore((s) => s.setTutorialStep);
  const exitTutorial = useGameStore((s) => s.exitTutorial);
  const inventoryOpen = useGameStore((s) => s.inventoryOpen);
  const forgeOpen = useGameStore((s) => s.forgeOpen);
  const pauseOpen = useGameStore((s) => s.pauseOpen);

  const { isTouchDevice, isCompactLandscape } = useMobileEnv();
  const isMobileUi = isTouchDevice || isCompactLandscape;
  const [uiBox, setUiBox] = useState<HighlightBox | null>(null);
  const [worldSide, setWorldSide] = useState<'LEFT' | 'RIGHT'>('RIGHT');
  const worldRingRef = useRef<HTMLDivElement>(null);

  const step = TUTORIAL_STEPS[tutorialStep] ?? TUTORIAL_STEPS[0];
  const isFirst = tutorialStep === 0;
  const isLast = tutorialStep >= TUTORIAL_STEPS.length - 1;
  const targetSelector = isTouchDevice
    ? step.uiTargetMobile ?? step.uiTargetPc
    : step.uiTargetPc;

  // Measure DOM `data-tour` element for UI spotlight cutout
  useEffect(() => {
    if (!tutorialMode) return;
    if (!targetSelector) {
      setUiBox(null);
      return;
    }

    const measure = () => {
      const el = document.querySelector(`[data-tour="${targetSelector}"]`) as HTMLElement | null;
      if (!el) {
        setUiBox(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setUiBox(null);
        return;
      }
      const pad = isMobileUi ? (step.shape === 'circle' ? 8 : 6) : step.shape === 'circle' ? 12 : 10;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (step.shape === 'circle') {
        const rad = Math.max(r.width, r.height) / 2 + pad;
        setUiBox({ cx, cy, rx: rad, ry: rad, shape: 'circle' });
      } else {
        setUiBox({
          cx,
          cy,
          rx: r.width / 2 + pad,
          ry: r.height / 2 + pad,
          shape: 'rect',
        });
      }
    };

    measure();
    const id = window.setInterval(measure, 250);
    window.addEventListener('resize', measure);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('resize', measure);
    };
  }, [tutorialMode, targetSelector, step.shape, tutorialStep, isMobileUi]);

  // Live 60fps DOM transform for 3D World Object Spotlight Ring (ZERO React setState per frame!)
  useEffect(() => {
    if (!tutorialMode || !step.worldPos) return;
    let rafId = 0;
    let lastSideCheck = 0;
    const ringHalf = isMobileUi ? 42 : 58;

    const tick = () => {
      const el = worldRingRef.current;
      const st = gameRefs.tutorialScreenTarget;
      if (el) {
        if (st.visible) {
          el.style.opacity = '1';
          el.style.transform = `translate3d(${st.x - ringHalf}px, ${st.y - ringHalf}px, 0)`;
        } else {
          el.style.opacity = '0';
        }
      }
      // Periodically (4Hz) update which screen side the 3D target is on so mobile card docks opposite it
      const now = performance.now();
      if (isMobileUi && st.visible && now - lastSideCheck > 260) {
        lastSideCheck = now;
        const side: 'LEFT' | 'RIGHT' = st.x < window.innerWidth * 0.5 ? 'LEFT' : 'RIGHT';
        setWorldSide((prev) => (prev === side ? prev : side));
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [tutorialMode, step.worldPos, tutorialStep, isMobileUi]);

  // Keyboard navigation for tutorial (Right/Enter = Next, Left = Prev)
  useEffect(() => {
    if (!tutorialMode || inventoryOpen || forgeOpen || pauseOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowRight' || e.code === 'Enter') {
        if (!isLast) setTutorialStep(tutorialStep + 1);
      } else if (e.code === 'ArrowLeft') {
        if (!isFirst) setTutorialStep(tutorialStep - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tutorialMode, tutorialStep, isFirst, isLast, setTutorialStep, inventoryOpen, forgeOpen, pauseOpen]);

  if (!tutorialMode) return null;

  // Don't obscure Forge, Inventory, or Pause Menu when opened!
  const hideCoachCard = inventoryOpen || forgeOpen || pauseOpen;

  const categoryMeta = {
    CONTROLS: {
      label: tr(language, 'ĐIỀU KHIỂN', 'CONTROLS'),
      icon: Compass,
      cls: 'bg-sky-500/20 border-sky-400/60 text-sky-200',
    },
    COMBAT: {
      label: tr(language, 'CHIẾN ĐẤU & VŨ KHÍ', 'COMBAT & WEAPONS'),
      icon: Swords,
      cls: 'bg-rose-500/20 border-rose-400/60 text-rose-200',
    },
    WORLD: {
      label: tr(language, 'VẬT THỂ BẢN ĐỒ', 'WORLD OBJECTS'),
      icon: Target,
      cls: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200',
    },
    NIGHT: {
      label: tr(language, 'BAN ĐÊM & ĐUỐC', 'NIGHT & TORCH'),
      icon: Moon,
      cls: 'bg-indigo-500/25 border-indigo-400/60 text-indigo-200',
    },
    MODES: {
      label: tr(language, 'BOSS & CHẾ ĐỘ CHƠI', 'BOSS & GAME MODES'),
      icon: Sparkles,
      cls: 'bg-amber-500/25 border-amber-400/60 text-amber-200',
    },
  }[step.category];

  const CategoryIcon = categoryMeta.icon;
  const bodyText =
    isTouchDevice && step.bodyMobile ? step.bodyMobile[language] : step.body[language];

  // Smart non-overlapping placement:
  // - On Mobile/Compact Landscape: dock on LEFT or RIGHT edge strictly opposite the active spotlight!
  //   - If highlighting left UI (player-vitals, mobile-joystick) -> dock RIGHT-TOP (above right combat cluster)
  //   - If highlighting right UI (attack, bow, skill, torch, hud-forge, minimap) -> dock LEFT-TOP (above left joystick)
  //   - If highlighting 3D world object -> dock on the edge opposite `worldSide` (and CameraRig offsets target cleanly!)
  // - On Desktop: center top or center bottom opposite UI spotlight.
  let cardPositionClass: string;
  if (isMobileUi) {
    if (uiBox) {
      const targetOnLeft = uiBox.cx < window.innerWidth * 0.48;
      cardPositionClass = targetOnLeft
        ? 'top-11 right-2.5'
        : 'top-11 left-2.5';
    } else if (step.worldPos) {
      cardPositionClass = worldSide === 'LEFT' ? 'top-11 right-2.5' : 'top-11 left-2.5';
    } else {
      cardPositionClass = 'top-11 left-2.5';
    }
  } else {
    const spotlightInLowerHalf = uiBox ? uiBox.cy > window.innerHeight * 0.55 : false;
    cardPositionClass = spotlightInLowerHalf
      ? 'top-16 left-1/2 -translate-x-1/2'
      : 'bottom-24 left-1/2 -translate-x-1/2';
  }

  return (
    <div className="fixed inset-0 pointer-events-none z-40 select-none">
      {/* 1. SVG Spotlight Mask Cutout around Highlighted UI Element */}
      {!hideCoachCard && uiBox && (
        <svg className="fixed inset-0 w-full h-full pointer-events-none">
          <defs>
            <mask id="lumina-tutorial-mask">
              <rect x="0" y="0" width="100%" height="100%" fill="white" />
              {uiBox.shape === 'circle' ? (
                <circle cx={uiBox.cx} cy={uiBox.cy} r={uiBox.rx} fill="black" />
              ) : (
                <rect
                  x={uiBox.cx - uiBox.rx}
                  y={uiBox.cy - uiBox.ry}
                  width={uiBox.rx * 2}
                  height={uiBox.ry * 2}
                  rx={16}
                  ry={16}
                  fill="black"
                />
              )}
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill={isMobileUi ? 'rgba(7, 8, 12, 0.32)' : 'rgba(7, 8, 12, 0.42)'}
            mask="url(#lumina-tutorial-mask)"
          />
          {uiBox.shape === 'circle' ? (
            <>
              <circle
                cx={uiBox.cx}
                cy={uiBox.cy}
                r={uiBox.rx + 2}
                fill="none"
                stroke="#facc15"
                strokeWidth={isMobileUi ? '2.5' : '3'}
                strokeDasharray="8 5"
                className="animate-pulse"
              />
              <circle
                cx={uiBox.cx}
                cy={uiBox.cy}
                r={uiBox.rx + 8}
                fill="none"
                stroke="rgba(250, 204, 21, 0.45)"
                strokeWidth="1.8"
              />
            </>
          ) : (
            <rect
              x={uiBox.cx - uiBox.rx - 2}
              y={uiBox.cy - uiBox.ry - 2}
              width={uiBox.rx * 2 + 4}
              height={uiBox.ry * 2 + 4}
              rx={16}
              ry={16}
              fill="none"
              stroke="#facc15"
              strokeWidth={isMobileUi ? '2.5' : '3'}
              strokeDasharray="8 5"
              className="animate-pulse"
            />
          )}
        </svg>
      )}

      {/* 2. Live 3D World Object Spotlight Ring (screen-projected at 60fps via ref!) */}
      {!hideCoachCard && step.worldPos && (
        <div
          ref={worldRingRef}
          style={{ opacity: 0 }}
          className={`fixed top-0 left-0 pointer-events-none transition-opacity duration-150 ${
            isMobileUi ? 'w-[84px] h-[84px]' : 'w-[116px] h-[116px]'
          }`}
        >
          <div className="w-full h-full rounded-full border-[3px] border-dashed border-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.85),inset_0_0_12px_rgba(250,204,21,0.35)] animate-[spin_9s_linear_infinite]" />
          <div className="absolute inset-2 rounded-full border-2 border-yellow-200/80 animate-ping opacity-45" />
          <div
            className={`absolute left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-amber-400 text-stone-950 font-extrabold whitespace-nowrap shadow-lg ${
              isMobileUi ? '-top-5 text-[8px]' : '-top-7 text-[10px]'
            }`}
          >
            ▼ {tr(language, 'ĐÂY NÈ!', 'LOOK HERE!')}
          </div>
        </div>
      )}

      {/* 3. Persistent Top-Center Tutorial Mode Banner & Exit Button */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 pointer-events-auto flex items-center rounded-full bg-stone-950/92 border border-amber-400/65 shadow-xl ${
          isMobileUi ? 'top-1.5 gap-1.5 px-2.5 py-1' : 'top-2 gap-2 px-3 py-1.5'
        }`}
      >
        <GraduationCap className={isMobileUi ? 'w-3.5 h-3.5 text-amber-300 shrink-0' : 'w-4 h-4 text-amber-300 shrink-0'} />
        <span
          className={`font-extrabold tracking-wide text-amber-200 whitespace-nowrap ${
            isMobileUi ? 'text-[10px]' : 'text-[11px] sm:text-xs'
          }`}
        >
          {isMobileUi
            ? tr(language, 'HƯỚNG DẪN', 'TUTORIAL')
            : tr(language, 'CHẾ ĐỘ HƯỚNG DẪN TÂN THỦ', 'NEWBIE TUTORIAL MODE')}
        </span>
        <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 font-mono text-[9px] sm:text-[10px] font-bold text-amber-200">
          {tutorialStep + 1}/{TUTORIAL_STEPS.length}
        </span>
        <button
          type="button"
          onClick={() => exitTutorial(false)}
          className="ml-0.5 px-2 py-0.5 rounded-full bg-rose-950/85 hover:bg-rose-800 border border-rose-400/60 text-rose-100 text-[9px] sm:text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
        >
          <LogOut className="w-3 h-3" />
          {isMobileUi
            ? tr(language, 'Thoát', 'Exit')
            : tr(language, 'Thoát & Chọn Mode', 'Exit to Modes')}
        </button>
      </div>

      {/* 4. Floating Interactive Coach Card (Compact & Scroll-Safe on Mobile!) */}
      {!hideCoachCard && (
        <div
          className={`fixed ${cardPositionClass} pointer-events-auto flex flex-col rounded-2xl bg-stone-950/93 border-2 border-amber-400/75 shadow-[0_12px_40px_rgba(0,0,0,0.85)] ${
            isMobileUi
              ? 'w-[min(300px,45vw)] max-h-[calc(100dvh-136px)] p-2.5'
              : 'w-[92vw] max-w-[520px] max-h-[60dvh] p-4'
          }`}
        >
          {/* Header Row */}
          <div className="flex items-center justify-between gap-1.5 mb-1 shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border font-extrabold tracking-wider shrink-0 ${
                isMobileUi ? 'text-[8px]' : 'text-[10px]'
              } ${categoryMeta.cls}`}
            >
              <CategoryIcon className={isMobileUi ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
              {categoryMeta.label}
            </span>

            {/* Clickable progress dots */}
            <div className="flex items-center gap-0.5 sm:gap-1 overflow-hidden">
              {TUTORIAL_STEPS.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  title={s.title[language]}
                  onClick={() => setTutorialStep(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === tutorialStep
                      ? isMobileUi
                        ? 'w-3.5 bg-amber-400'
                        : 'w-5 bg-amber-400 shadow-[0_0_8px_#facc15]'
                      : idx < tutorialStep
                      ? 'w-1.5 bg-emerald-400/80'
                      : 'w-1.5 bg-stone-600 hover:bg-stone-400'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Scrollable Body Section (Guarantees ZERO text clipping on small phone screens!) */}
          <div className="overflow-y-auto min-h-0 pr-0.5">
            <h3
              className={`font-display font-extrabold text-amber-200 leading-snug ${
                isMobileUi ? 'text-xs' : 'text-base sm:text-lg'
              }`}
            >
              {step.title[language]}
            </h3>
            <p
              className={`mt-1 text-stone-100/95 leading-snug ${
                isMobileUi ? 'text-[10px]' : 'text-xs sm:text-[13px] leading-relaxed'
              }`}
            >
              {bodyText}
            </p>

            {/* Practical Tip Strip */}
            <div
              className={`mt-1.5 px-2 py-1 rounded-lg bg-amber-500/12 border border-amber-400/35 text-amber-200/95 leading-snug ${
                isMobileUi ? 'text-[9.5px]' : 'text-[11px]'
              }`}
            >
              <strong className="text-amber-300">{tr(language, '💡 Mẹo:', '💡 Tip:')}</strong>{' '}
              {step.tip[language]}
            </div>
          </div>

          {/* Action Footer */}
          <div className={`flex items-center justify-between gap-1.5 shrink-0 ${isMobileUi ? 'mt-2' : 'mt-2.5'}`}>
            <button
              type="button"
              disabled={isFirst}
              onClick={() => setTutorialStep(tutorialStep - 1)}
              className={`rounded-xl bg-stone-800/90 hover:bg-stone-700 disabled:opacity-35 disabled:cursor-not-allowed border border-stone-600 text-stone-200 font-bold inline-flex items-center gap-0.5 active:scale-95 transition ${
                isMobileUi ? 'px-2 py-1 text-[10px]' : 'px-3 py-1.5 text-xs'
              }`}
            >
              <ChevronLeft className={isMobileUi ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              {tr(language, 'Trước', 'Back')}
            </button>

            {isLast ? (
              <button
                type="button"
                onClick={() => exitTutorial(true)}
                className={`flex-1 rounded-xl bg-gradient-to-r from-emerald-500 via-amber-400 to-orange-500 hover:brightness-110 text-stone-950 font-display font-extrabold tracking-wide inline-flex items-center justify-center gap-1 shadow-lg active:scale-95 transition ${
                  isMobileUi ? 'py-1.5 px-2 text-[10px]' : 'py-2 px-4 text-xs sm:text-sm'
                }`}
              >
                <CheckCircle2 className={isMobileUi ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
                <span className="truncate">
                  {isMobileUi
                    ? tr(language, 'CHỌN MODE CHƠI', 'CHOOSE MODE')
                    : tr(language, 'HOÀN TẤT & CHỌN CHẾ ĐỘ CHƠI', 'FINISH & CHOOSE GAME MODE')}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTutorialStep(tutorialStep + 1)}
                className={`rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-stone-950 font-extrabold inline-flex items-center gap-0.5 shadow-md active:scale-95 transition ${
                  isMobileUi ? 'px-3 py-1 text-[10px]' : 'px-4 py-1.5 text-xs sm:text-sm'
                }`}
              >
                {tr(language, 'Tiếp theo', 'Next')}
                <ChevronRight className={isMobileUi ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
