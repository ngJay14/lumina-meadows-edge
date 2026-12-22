import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { getActiveCharacterDef, useCharacterStore } from '../../store/useCharacterStore';
import { gameRefs } from '../../store/gameRefs';
import { mobileInput } from '../../store/mobileInput';
import { useMobileEnv } from '../../utils/mobile';
import { useLiveKeybinds } from '../../data/gameConfig';
import { getKeybindLabel, type KeybindActionId } from '../../../shared/keybindsConfig.mjs';

const SKILL_KEYBIND_ACTIONS: KeybindActionId[] = ['skill1', 'skill2', 'skill3', 'skill4'];

const SKILL_AIM_DRAG_MAX = 46;

function findTouchById(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

export function CharacterSkillBar() {
  const { isCompactLandscape } = useMobileEnv();
  const started = useGameStore((s) => s.started);
  const gameOver = useGameStore((s) => s.gameOver);
  const isSpectating = useGameStore((s) => s.isSpectating);
  const pvpMatchEnded = useGameStore((s) => s.pvpMatchEnded);
  const isSwimming = useGameStore((s) => s.isSwimming);
  const language = useGameStore((s) => s.language);
  const keybinds = useLiveKeybinds();

  const selectedCharacterId = useCharacterStore((s) => s.selectedCharacterId);
  const characters = useCharacterStore((s) => s.characters);
  const skillCooldownUntil = useCharacterStore((s) => s.skillCooldownUntil);

  const [now, setNow] = useState(() => Date.now());
  const [staminaVal, setStaminaVal] = useState(100);
  const [aimingSlot, setAimingSlot] = useState<number | null>(null);

  const aimDotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const aimSessionRef = useRef<{
    touchId: number | null;
    pointerId: number | null;
    slotIdx: number;
    cx: number;
    cy: number;
  } | null>(null);

  const setAimDotVisual = (slotIdx: number | null, dx = 0, dy = 0) => {
    for (let i = 0; i < 4; i++) {
      const el = aimDotRefs.current[i];
      if (!el) continue;
      if (slotIdx === i) {
        el.style.display = 'block';
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      } else {
        el.style.display = 'none';
      }
    }
  };

  const cancelSkillAim = () => {
    const hadSession = aimSessionRef.current !== null;
    aimSessionRef.current = null;
    if (hadSession && mobileInput.aimKind === 'SKILL') {
      mobileInput.aimActive = false;
      mobileInput.aimHasDir = false;
    }
    setAimDotVisual(null);
    setAimingSlot(null);
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
      setStaminaVal(Math.round(gameRefs.staminaState.current));
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  // Native window touch watchdog for Hold-and-Drag Skill Aiming (independent of Joystick touch.identifier!)
  useEffect(() => {
    const updateAimCoords = (clientX: number, clientY: number) => {
      const cur = aimSessionRef.current;
      if (!cur) return;
      let dx = clientX - cur.cx;
      let dy = clientY - cur.cy;
      const dist = Math.hypot(dx, dy);
      if (dist > SKILL_AIM_DRAG_MAX) {
        dx = (dx / dist) * SKILL_AIM_DRAG_MAX;
        dy = (dy / dist) * SKILL_AIM_DRAG_MAX;
      }
      if (dist >= 10) {
        const nx = dx / Math.max(1, dist);
        const ny = -dy / Math.max(1, dist);
        const wx = (nx - ny) * Math.SQRT1_2;
        const wz = (-nx - ny) * Math.SQRT1_2;
        mobileInput.aimYaw = Math.atan2(wx, wz);
        mobileInput.aimHasDir = true;
      } else {
        mobileInput.aimHasDir = false;
      }
      setAimDotVisual(cur.slotIdx, dx, dy);
    };

    const finishAim = (fire: boolean) => {
      const cur = aimSessionRef.current;
      if (!cur) return;
      const slotIdx = cur.slotIdx;
      const finalYaw = mobileInput.aimHasDir ? mobileInput.aimYaw : gameRefs.aimPreview.yaw;
      cancelSkillAim();
      if (fire) {
        gameRefs.triggerCharacterSkill?.(slotIdx, finalYaw);
      }
    };

    const onWinTouchMove = (e: TouchEvent) => {
      const cur = aimSessionRef.current;
      if (!cur || cur.touchId === null) return;
      const match = findTouchById(e.touches, cur.touchId);
      if (!match) {
        cancelSkillAim();
        return;
      }
      updateAimCoords(match.clientX, match.clientY);
    };

    const onWinTouchEnd = (e: TouchEvent) => {
      const cur = aimSessionRef.current;
      if (!cur || cur.touchId === null) return;
      if (findTouchById(e.changedTouches, cur.touchId) !== null) {
        finishAim(true);
      } else if (findTouchById(e.touches, cur.touchId) === null) {
        cancelSkillAim();
      }
    };

    const onWinTouchCancel = (e: TouchEvent) => {
      const cur = aimSessionRef.current;
      if (!cur || cur.touchId === null) return;
      if (
        findTouchById(e.changedTouches, cur.touchId) !== null ||
        findTouchById(e.touches, cur.touchId) === null
      ) {
        cancelSkillAim();
      }
    };

    const onVisibility = () => {
      if (document.hidden) cancelSkillAim();
    };

    window.addEventListener('touchmove', onWinTouchMove, { passive: true });
    window.addEventListener('touchend', onWinTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onWinTouchCancel, { passive: true });
    window.addEventListener('blur', cancelSkillAim);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('touchmove', onWinTouchMove);
      window.removeEventListener('touchend', onWinTouchEnd);
      window.removeEventListener('touchcancel', onWinTouchCancel);
      window.removeEventListener('blur', cancelSkillAim);
      document.removeEventListener('visibilitychange', onVisibility);
      cancelSkillAim();
    };
  }, []);

  const visible = started && !gameOver && !isSpectating && !pvpMatchEnded;
  useEffect(() => {
    if (!visible) cancelSkillAim();
  }, [visible]);

  if (!visible) return null;

  const charDef = getActiveCharacterDef({ ...useCharacterStore.getState(), characters, selectedCharacterId });
  if (!charDef || charDef.skills.length === 0) return null;

  const beginSkillAimTouch = (slotIdx: number, e: React.TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!gameRefs.isCharacterSkillReady?.(slotIdx, true)) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const rect = e.currentTarget.getBoundingClientRect();
    aimSessionRef.current = {
      touchId: touch.identifier,
      pointerId: null,
      slotIdx,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    };
    mobileInput.aimActive = true;
    mobileInput.aimKind = 'SKILL';
    mobileInput.aimSkillSlot = slotIdx;
    mobileInput.aimHasDir = false;
    setAimDotVisual(slotIdx, 0, 0);
    setAimingSlot(slotIdx);
  };

  // Mouse-only hold-and-drag aiming for Desktop HUD clicks (touch devices use onTouchStart above)
  const beginSkillAimPointer = (slotIdx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    e.stopPropagation();
    if (!gameRefs.isCharacterSkillReady?.(slotIdx, true)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    aimSessionRef.current = {
      touchId: null,
      pointerId: e.pointerId,
      slotIdx,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    mobileInput.aimActive = true;
    mobileInput.aimKind = 'SKILL';
    mobileInput.aimSkillSlot = slotIdx;
    mobileInput.aimHasDir = false;
    setAimDotVisual(slotIdx, 0, 0);
    setAimingSlot(slotIdx);
  };

  const moveSkillAimPointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    const cur = aimSessionRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    e.stopPropagation();
    let dx = e.clientX - cur.cx;
    let dy = e.clientY - cur.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > SKILL_AIM_DRAG_MAX) {
      dx = (dx / dist) * SKILL_AIM_DRAG_MAX;
      dy = (dy / dist) * SKILL_AIM_DRAG_MAX;
    }
    if (dist >= 10) {
      const nx = dx / Math.max(1, dist);
      const ny = -dy / Math.max(1, dist);
      const wx = (nx - ny) * Math.SQRT1_2;
      const wz = (-nx - ny) * Math.SQRT1_2;
      mobileInput.aimYaw = Math.atan2(wx, wz);
      mobileInput.aimHasDir = true;
    } else {
      mobileInput.aimHasDir = false;
    }
    setAimDotVisual(cur.slotIdx, dx, dy);
  };

  const releaseSkillAimPointer = (e: React.PointerEvent<HTMLButtonElement>, fire: boolean) => {
    if (e.pointerType === 'touch') return;
    const cur = aimSessionRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const slotIdx = cur.slotIdx;
    const finalYaw = mobileInput.aimHasDir ? mobileInput.aimYaw : gameRefs.aimPreview.yaw;
    cancelSkillAim();
    if (fire) {
      gameRefs.triggerCharacterSkill?.(slotIdx, finalYaw);
    }
  };

  return (
    <div
      className={`pointer-events-auto fixed left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 ${
        isCompactLandscape ? 'bottom-16' : 'bottom-20'
      }`}
    >
      {/* 4 Active Character Skill Slots (Hold Keys 1..4 or Hold & Drag Button to Aim, Release to Cast)
          Hero/Skin Locker is now consolidated into Quick Utility Drawer [U] and hotkey [H] */}
      {charDef.skills.slice(0, 4).map((skill, idx) => {
        const cdRemMs = Math.max(0, (skillCooldownUntil[idx] || 0) - now);
        const cdRemSec = (cdRemMs / 1000).toFixed(1);
        const onCd = cdRemMs > 0;
        const lowStam = staminaVal < skill.staminaCost;
        const disabled = onCd || lowStam || isSwimming;
        const isAimingThis = aimingSlot === idx;
        const label = language === 'en' ? skill.name.en : skill.name.vi;
        const keyLabel = getKeybindLabel(SKILL_KEYBIND_ACTIONS[idx], keybinds);

        return (
          <button
            key={skill.id}
            type="button"
            onTouchStart={(e) => beginSkillAimTouch(idx, e)}
            onPointerDown={(e) => beginSkillAimPointer(idx, e)}
            onPointerMove={moveSkillAimPointer}
            onPointerUp={(e) => releaseSkillAimPointer(e, true)}
            onPointerCancel={(e) => releaseSkillAimPointer(e, false)}
            disabled={disabled}
            style={{
              WebkitTapHighlightColor: 'transparent',
              touchAction: 'none',
              borderColor: isAimingThis ? skill.vfxColorHex || '#f59e0b' : undefined,
            }}
            title={
              language === 'en'
                ? `${label} (⚡${skill.staminaCost} | CD ${skill.cooldownSec}s) — Hold to aim, release to cast`
                : `${label} (⚡${skill.staminaCost} | CD ${skill.cooldownSec}s) — Giữ để ngắm hướng, thả để tung chiêu`
            }
            className={`relative flex flex-col items-center justify-between rounded-xl border p-1.5 shadow-lg backdrop-blur-md transition select-none touch-none ${
              isCompactLandscape ? 'w-14 h-12' : 'w-[76px] h-14'
            } ${
              disabled
                ? 'bg-stone-950/75 border-stone-700/70 text-stone-400 cursor-not-allowed'
                : isAimingThis
                  ? 'bg-stone-900/95 text-amber-50 scale-95 ring-2 ring-amber-300/80 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
                  : 'bg-stone-950/88 border-amber-400/50 hover:border-amber-300 text-amber-50 active:scale-95'
            }`}
          >
            {/* Keybind badge */}
            <span
              className="absolute -top-1.5 -left-1.5 min-w-4 h-4 px-1 rounded-md text-[9px] font-extrabold flex items-center justify-center text-stone-950 shadow pointer-events-none"
              style={{ backgroundColor: skill.vfxColorHex || '#f59e0b' }}
            >
              {keyLabel}
            </span>

            {/* Stamina badge */}
            <span
              className={`absolute -top-1.5 -right-1 px-1 rounded text-[8px] font-mono font-bold pointer-events-none ${
                lowStam ? 'bg-rose-600 text-white' : 'bg-sky-950/95 text-sky-300 border border-sky-500/40'
              }`}
            >
              ⚡{skill.staminaCost}
            </span>

            <Sparkles
              className="w-3.5 h-3.5 mt-0.5 shrink-0 pointer-events-none"
              style={{ color: disabled ? '#78716c' : skill.vfxColorHex || '#f59e0b' }}
            />
            <span className="w-full truncate text-[9px] font-bold leading-tight text-center pointer-events-none">
              {label}
            </span>

            {/* Drag-to-Aim Knob Dot */}
            <div
              ref={(el) => {
                aimDotRefs.current[idx] = el;
              }}
              className="absolute w-5 h-5 rounded-full bg-amber-300/90 border-2 border-white shadow-[0_0_12px_#facc15] pointer-events-none z-20"
              style={{ display: 'none', willChange: 'transform', top: 'calc(50% - 10px)', left: 'calc(50% - 10px)' }}
            />

            {/* Cooldown overlay */}
            {onCd && (
              <div className="absolute inset-0 rounded-xl bg-stone-950/75 flex items-center justify-center pointer-events-none">
                <span className="font-mono font-extrabold text-xs text-amber-300">{cdRemSec}s</span>
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
