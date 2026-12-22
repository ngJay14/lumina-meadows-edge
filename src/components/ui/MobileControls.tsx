import { memo, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Crosshair,
  Flame,
  FlaskConical,
  Hand,
  HeartPulse,
  ShieldAlert,
  Sword,
  Wind,
  Zap,
} from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { mobileInput, resetMobileJoystick } from '../../store/mobileInput';
import { RARITY_COLORS } from '../../data/weapons';
import { getActivePlayerWeaponArt, TACTICAL_ITEM_META } from '../../data/perks';
import { useMobileEnv } from '../../utils/mobile';
import { tr } from '../../i18n/translations';

const JOYSTICK_MAX_RADIUS = 44;
const AIM_DRAG_MAX = 46;

function findTouchById(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i++) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

/**
 * 100% Isolated Native Touch-Identifier Virtual Joystick (Spec C.2):
 * - Subscribes to ZERO Zustand state -> NEVER re-renders when spamming attacks, taking hits, or leveling up!
 * - Tracks `touch.identifier` natively with `passive: false` + global `window` `e.touches` presence watchdog,
 *   making stuck movement on iOS Safari / Android Chrome mathematically impossible even under rapid multi-touch spam!
 */
const MobileJoystick = memo(
  function MobileJoystick() {
    const padRef = useRef<HTMLDivElement>(null);
    const knobRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      const pad = padRef.current;
      if (!pad) return;

      let activeTouchId: number | null = null;
      let activeMouseDown = false;
      let padCenterX = 0;
      let padCenterY = 0;

      const setKnob = (x: number, y: number) => {
        if (knobRef.current) {
          knobRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        }
      };

      const resetStick = () => {
        activeTouchId = null;
        activeMouseDown = false;
        resetMobileJoystick();
        setKnob(0, 0);
      };

      const updateFromCoords = (clientX: number, clientY: number) => {
        let dx = clientX - padCenterX;
        let dy = clientY - padCenterY;
        const dist = Math.hypot(dx, dy);

        if (dist > JOYSTICK_MAX_RADIUS) {
          dx = (dx / dist) * JOYSTICK_MAX_RADIUS;
          dy = (dy / dist) * JOYSTICK_MAX_RADIUS;
        }

        const normX = dx / JOYSTICK_MAX_RADIUS;
        const normY = -dy / JOYSTICK_MAX_RADIUS; // screen up -> +1 matching KEYS.up
        const mag = Math.hypot(normX, normY);

        if (mag < 0.14) {
          mobileInput.moveX = 0;
          mobileInput.moveY = 0;
        } else {
          mobileInput.moveX = normX;
          mobileInput.moveY = normY;
        }
        mobileInput.joystickActive = true;
        setKnob(dx, dy);
      };

      const onTouchStart = (e: TouchEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeTouchId !== null) {
          // Watchdog: if tracked touch vanished from e.touches, reclaim immediately!
          if (!findTouchById(e.touches, activeTouchId)) {
            resetStick();
          } else {
            return;
          }
        }
        const touch = e.changedTouches[0];
        if (!touch) return;
        const rect = pad.getBoundingClientRect();
        padCenterX = rect.left + rect.width * 0.5;
        padCenterY = rect.top + rect.height * 0.5;
        activeTouchId = touch.identifier;
        updateFromCoords(touch.clientX, touch.clientY);
      };

      const onWindowTouchMove = (e: TouchEvent) => {
        if (activeTouchId === null) return;
        const match = findTouchById(e.touches, activeTouchId);
        if (!match) {
          // Tracked finger no longer exists in active touches -> force reset immediately!
          resetStick();
          return;
        }
        updateFromCoords(match.clientX, match.clientY);
      };

      const onWindowTouchEndOrCancel = (e: TouchEvent) => {
        if (activeTouchId === null) return;
        // Reset if our touch ended OR is no longer present in e.touches (100% anti-sticky guarantee!)
        if (
          e.touches.length === 0 ||
          findTouchById(e.changedTouches, activeTouchId) !== null ||
          findTouchById(e.touches, activeTouchId) === null
        ) {
          resetStick();
        }
      };

      // Non-touch mouse fallback (for desktop DevTools touch simulation)
      const onMouseDown = (e: MouseEvent) => {
        if (activeTouchId !== null) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = pad.getBoundingClientRect();
        padCenterX = rect.left + rect.width * 0.5;
        padCenterY = rect.top + rect.height * 0.5;
        activeMouseDown = true;
        updateFromCoords(e.clientX, e.clientY);
      };
      const onWindowMouseMove = (e: MouseEvent) => {
        if (!activeMouseDown) return;
        updateFromCoords(e.clientX, e.clientY);
      };
      const onWindowMouseUp = () => {
        if (activeMouseDown) resetStick();
      };

      const onVisibility = () => {
        if (document.hidden) resetStick();
      };

      pad.addEventListener('touchstart', onTouchStart, { passive: false });
      pad.addEventListener('mousedown', onMouseDown);
      window.addEventListener('touchmove', onWindowTouchMove, { passive: true });
      window.addEventListener('touchend', onWindowTouchEndOrCancel, { passive: true });
      window.addEventListener('touchcancel', onWindowTouchEndOrCancel, { passive: true });
      window.addEventListener('mousemove', onWindowMouseMove);
      window.addEventListener('mouseup', onWindowMouseUp);
      window.addEventListener('blur', resetStick);
      document.addEventListener('visibilitychange', onVisibility);

      return () => {
        pad.removeEventListener('touchstart', onTouchStart);
        pad.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('touchmove', onWindowTouchMove);
        window.removeEventListener('touchend', onWindowTouchEndOrCancel);
        window.removeEventListener('touchcancel', onWindowTouchEndOrCancel);
        window.removeEventListener('mousemove', onWindowMouseMove);
        window.removeEventListener('mouseup', onWindowMouseUp);
        window.removeEventListener('blur', resetStick);
        document.removeEventListener('visibilitychange', onVisibility);
        resetStick();
      };
    }, []);

    return (
      <div
        ref={padRef}
        data-tour="mobile-joystick"
        style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
        className="pointer-events-auto relative w-[104px] h-[104px] rounded-full bg-stone-950/60 backdrop-blur-sm border-[1.5px] border-amber-400/45 flex items-center justify-center touch-none select-none shadow-[0_8px_24px_rgba(0,0,0,0.55)] ml-1 mb-0.5"
      >
        <div className="w-12 h-12 rounded-full border border-amber-300/20 pointer-events-none" />
        <div
          ref={knobRef}
          className="absolute w-11 h-11 rounded-full bg-gradient-to-br from-amber-300/90 via-amber-400/90 to-orange-500/90 border-2 border-amber-100/95 shadow-[0_0_16px_rgba(251,191,36,0.55)] pointer-events-none"
          style={{
            transform: 'translate3d(0px, 0px, 0)',
            willChange: 'transform',
          }}
        />
      </div>
    );
  },
  () => true
);

/**
 * Ref-driven live cooldown mask & combo counter for the Mobile Sword Attack button.
 * Reads directly from gameRefs -> ZERO React re-renders of MobileControls when spamming Attack!
 */
const MobileMeleeLiveOverlay = memo(function MobileMeleeLiveOverlay() {
  const maskRef = useRef<HTMLDivElement>(null);
  const comboRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let lastPct = -1;
    let lastCombo = -1;
    const id = setInterval(() => {
      const nowTs = performance.now();
      const rem = Math.max(0, gameRefs.attackCooldownUntil - nowTs);
      const pct =
        rem > 0
          ? Math.round(
              Math.max(0, Math.min(100, (rem / Math.max(1, gameRefs.attackCooldownDurationMs)) * 100))
            )
          : 0;
      if (maskRef.current && pct !== lastPct) {
        lastPct = pct;
        maskRef.current.style.height = `${pct}%`;
      }
      const c = gameRefs.comboStepLocal;
      if (comboRef.current && c !== lastCombo) {
        lastCombo = c;
        if (c > 0) {
          comboRef.current.style.display = 'inline';
          comboRef.current.textContent = `x${c}`;
        } else {
          comboRef.current.style.display = 'none';
        }
      }
    }, 65);
    return () => clearInterval(id);
  }, []);

  return (
    <>
      <div
        ref={maskRef}
        className="absolute inset-x-0 bottom-0 bg-stone-950/75 pointer-events-none rounded-b-full"
        style={{ height: '0%' }}
      />
      <span
        ref={comboRef}
        style={{ display: 'none' }}
        className="absolute top-1 right-2 px-1 rounded bg-amber-500 text-stone-950 text-[8px] font-extrabold z-10 pointer-events-none"
      />
    </>
  );
});

export function MobileControls() {
  const { isTouchDevice, mustRotateToLandscape } = useMobileEnv();

  const started = useGameStore((s) => s.started);
  const gameOver = useGameStore((s) => s.gameOver);
  const isSpectating = useGameStore((s) => s.isSpectating);
  const pvpMatchEnded = useGameStore((s) => s.pvpMatchEnded);
  const inventoryOpen = useGameStore((s) => s.inventoryOpen);
  const forgeOpen = useGameStore((s) => s.forgeOpen);
  const pauseOpen = useGameStore((s) => s.pauseOpen);
  const hasPendingPerks = useGameStore((s) => s.pendingPerkChoices.length > 0);
  const mapGenerating = useGameStore((s) => s.mapGenerating);

  // Targeted primitive selectors (NEVER re-render on player HP, melee attack, comboStep, or movement!)
  const equippedMelee = useGameStore((s) => s.player.equippedMelee);
  const equippedBow = useGameStore((s) => s.player.equippedBow);
  const potions = useGameStore((s) => s.player.potions);
  const arrows = useGameStore((s) => s.player.arrows);
  const maxArrows = useGameStore((s) => s.player.maxArrows);
  const torches = useGameStore((s) => s.player.torches);
  const tacticalItems = useGameStore((s) => s.player.tacticalItems);
  const isDowned = useGameStore((s) => s.playerState === 'DOWNED');
  const isExhausted = useGameStore((s) => s.player.isExhausted);
  const isSwimming = useGameStore((s) => s.isSwimming);
  const isDrowning = useGameStore((s) => s.isDrowning);
  const itemBag = useGameStore((s) => s.player.itemBag);
  const nearbyLootId = useGameStore((s) => s.nearbyLootId);
  const nearbyChest = useGameStore((s) => s.nearbyChest);
  const nearbyForge = useGameStore((s) => s.nearbyForge);
  const nearbyPortalId = useGameStore((s) => s.nearbyPortalId);
  const nearbyAirdropId = useGameStore((s) => s.nearbyAirdropId);
  const nearbyDownedPlayerId = useGameStore((s) => s.nearbyDownedPlayerId);
  const chestOpened = useGameStore((s) => s.chestOpened);
  const mode = useGameStore((s) => s.mode);
  const dodgeCooldownUntil = useGameStore((s) => s.dodgeCooldownUntil);
  const dodgeCooldownDurationMs = useGameStore((s) => s.dodgeCooldownDurationMs);
  const bowCooldownUntil = useGameStore((s) => s.bowCooldownUntil);
  const bowCooldownDurationMs = useGameStore((s) => s.bowCooldownDurationMs);
  const weaponArtCooldownUntil = useGameStore((s) => s.weaponArtCooldownUntil);
  const weaponArtCooldownDurationMs = useGameStore((s) => s.weaponArtCooldownDurationMs);
  const torchActiveUntil = useGameStore((s) => s.torchActiveUntil);
  const torchDurationMs = useGameStore((s) => s.torchDurationMs);
  const arrowRegenStartedAt = useGameStore((s) => s.arrowRegenStartedAt);
  const arrowRegenDurationMs = useGameStore((s) => s.arrowRegenDurationMs);
  const healPlayerWithPotion = useGameStore((s) => s.healPlayerWithPotion);
  const language = useGameStore((s) => s.language);

  const aimDotArtRef = useRef<HTMLDivElement>(null);
  const aimDotBowRef = useRef<HTMLDivElement>(null);
  const aimDotMeleeRef = useRef<HTMLDivElement>(null);

  const aimSessionRef = useRef<{
    touchId: number | null; // null when mouse-driven in DevTools
    pointerId: number | null;
    kind: 'MELEE' | 'BOW' | 'ART';
    cx: number;
    cy: number;
  } | null>(null);

  const [now, setNow] = useState(performance.now());
  const [sprintOn, setSprintOn] = useState(false);

  const setAimDotVisual = (kind: 'MELEE' | 'BOW' | 'ART' | null, dx = 0, dy = 0) => {
    const map: Record<'MELEE' | 'BOW' | 'ART', HTMLDivElement | null> = {
      ART: aimDotArtRef.current,
      BOW: aimDotBowRef.current,
      MELEE: aimDotMeleeRef.current,
    };
    (['ART', 'BOW', 'MELEE'] as const).forEach((k) => {
      const el = map[k];
      if (!el) return;
      if (k === kind) {
        el.style.display = 'block';
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      } else {
        el.style.display = 'none';
      }
    });
  };

  const cancelAim = () => {
    aimSessionRef.current = null;
    mobileInput.aimActive = false;
    mobileInput.aimHasDir = false;
    setAimDotVisual(null);
  };

  const visible =
    isTouchDevice &&
    !mustRotateToLandscape &&
    started &&
    !gameOver &&
    !isSpectating &&
    !pvpMatchEnded &&
    !inventoryOpen &&
    !forgeOpen &&
    !pauseOpen &&
    !hasPendingPerks &&
    !mapGenerating;

  const isRegenArrow = arrowRegenStartedAt !== null && arrows < maxArrows;
  const hasActiveTimers =
    visible &&
    (isRegenArrow ||
      dodgeCooldownUntil > now ||
      bowCooldownUntil > now ||
      weaponArtCooldownUntil > now ||
      torchActiveUntil > now);

  useEffect(() => {
    if (!visible) {
      cancelAim();
      mobileInput.sprinting = false;
      setSprintOn(false);
      return;
    }
    setNow(performance.now());
  }, [
    visible,
    dodgeCooldownUntil,
    bowCooldownUntil,
    weaponArtCooldownUntil,
    torchActiveUntil,
    arrowRegenStartedAt,
  ]);

  // Auto-release Sprint toggle when stamina is exhausted, player is downed, or swimming
  useEffect(() => {
    if ((isExhausted || isDowned || isSwimming) && sprintOn) {
      mobileInput.sprinting = false;
      setSprintOn(false);
    }
  }, [isExhausted, isDowned, isSwimming, sprintOn]);

  // Only tick at 10Hz WHILE a long cooldown (dodge/bow/art/torch/arrow regen) is active (0 re-renders on sword spam!)
  useEffect(() => {
    if (!hasActiveTimers) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [hasActiveTimers]);

  // Native window touch watchdog for Aim buttons (independent of Joystick touch.identifier!)
  useEffect(() => {
    const updateAimCoords = (clientX: number, clientY: number) => {
      const cur = aimSessionRef.current;
      if (!cur) return;
      let dx = clientX - cur.cx;
      let dy = clientY - cur.cy;
      const dist = Math.hypot(dx, dy);
      if (dist > AIM_DRAG_MAX) {
        dx = (dx / dist) * AIM_DRAG_MAX;
        dy = (dy / dist) * AIM_DRAG_MAX;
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
      setAimDotVisual(cur.kind, dx, dy);
    };

    const finishAim = (fire: boolean) => {
      const cur = aimSessionRef.current;
      if (!cur) return;
      const kind = cur.kind;
      const finalYaw = mobileInput.aimHasDir ? mobileInput.aimYaw : undefined;
      cancelAim();
      if (fire) {
        if (kind === 'MELEE') mobileInput.triggerMelee?.(finalYaw);
        else if (kind === 'BOW') mobileInput.triggerBow?.(finalYaw);
        else mobileInput.triggerWeaponArt?.(finalYaw);
      }
    };

    const onWinTouchMove = (e: TouchEvent) => {
      const cur = aimSessionRef.current;
      if (!cur || cur.touchId === null) return;
      const match = findTouchById(e.touches, cur.touchId);
      if (!match) {
        cancelAim();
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
        cancelAim();
      }
    };

    const onWinTouchCancel = (e: TouchEvent) => {
      const cur = aimSessionRef.current;
      if (!cur || cur.touchId === null) return;
      if (
        findTouchById(e.changedTouches, cur.touchId) !== null ||
        findTouchById(e.touches, cur.touchId) === null
      ) {
        cancelAim();
      }
    };

    const onVisibility = () => {
      if (document.hidden) cancelAim();
    };

    window.addEventListener('touchmove', onWinTouchMove, { passive: true });
    window.addEventListener('touchend', onWinTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onWinTouchCancel, { passive: true });
    window.addEventListener('blur', cancelAim);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('touchmove', onWinTouchMove);
      window.removeEventListener('touchend', onWinTouchEnd);
      window.removeEventListener('touchcancel', onWinTouchCancel);
      window.removeEventListener('blur', cancelAim);
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAim();
    };
  }, []);

  if (!visible) return null;

  const isAimReady = (kind: 'MELEE' | 'BOW' | 'ART'): boolean => {
    if (gameRefs.isSwimmingLocal) return false;
    const s = useGameStore.getState();
    const ts = performance.now();
    if (kind === 'MELEE') return ts >= gameRefs.attackCooldownUntil;
    if (kind === 'BOW') return ts >= s.bowCooldownUntil && s.player.arrows > 0;
    return ts >= s.weaponArtCooldownUntil;
  };

  const beginAimTouch = (kind: 'MELEE' | 'BOW' | 'ART', e: React.TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!isAimReady(kind)) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const rect = e.currentTarget.getBoundingClientRect();
    aimSessionRef.current = {
      touchId: touch.identifier,
      pointerId: null,
      kind,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    };
    mobileInput.aimActive = true;
    mobileInput.aimKind = kind;
    mobileInput.aimHasDir = false;
    setAimDotVisual(kind, 0, 0);
  };

  // Mouse-only fallback for desktop DevTools touch emulation (real touch devices use onTouchStart above!)
  const beginAimPointer = (
    kind: 'MELEE' | 'BOW' | 'ART',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.pointerType === 'touch') return;
    e.stopPropagation();
    if (!isAimReady(kind)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    aimSessionRef.current = {
      touchId: null,
      pointerId: e.pointerId,
      kind,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    mobileInput.aimActive = true;
    mobileInput.aimKind = kind;
    mobileInput.aimHasDir = false;
    setAimDotVisual(kind, 0, 0);
  };

  const moveAimPointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') return;
    const cur = aimSessionRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    e.stopPropagation();
    let dx = e.clientX - cur.cx;
    let dy = e.clientY - cur.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > AIM_DRAG_MAX) {
      dx = (dx / dist) * AIM_DRAG_MAX;
      dy = (dy / dist) * AIM_DRAG_MAX;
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
    setAimDotVisual(cur.kind, dx, dy);
  };

  const releaseAimPointer = (e: React.PointerEvent<HTMLButtonElement>, fire: boolean) => {
    if (e.pointerType === 'touch') return;
    const cur = aimSessionRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const kind = cur.kind;
    const finalYaw = mobileInput.aimHasDir ? mobileInput.aimYaw : undefined;
    cancelAim();
    if (fire) {
      if (kind === 'MELEE') mobileInput.triggerMelee?.(finalYaw);
      else if (kind === 'BOW') mobileInput.triggerBow?.(finalYaw);
      else mobileInput.triggerWeaponArt?.(finalYaw);
    }
  };

  const meleeColor = RARITY_COLORS[equippedMelee.rarity];
  const bowColor = RARITY_COLORS[equippedBow.rarity];

  const bowShotRemMs = Math.max(0, bowCooldownUntil - now);
  const bowShotCdPct =
    bowShotRemMs > 0
      ? Math.max(0, Math.min(100, (bowShotRemMs / Math.max(1, bowCooldownDurationMs)) * 100))
      : 0;

  const arrowRegenPct = isRegenArrow
    ? Math.max(
        0,
        Math.min(100, ((now - arrowRegenStartedAt) / Math.max(1, arrowRegenDurationMs)) * 100)
      )
    : 100;

  const dodgeRemMs = Math.max(0, dodgeCooldownUntil - now);
  const dodgeCdPct =
    dodgeRemMs > 0
      ? Math.max(0, Math.min(100, (dodgeRemMs / Math.max(1, dodgeCooldownDurationMs)) * 100))
      : 0;

  const activeArt = getActivePlayerWeaponArt(equippedMelee, equippedBow);
  const artRemMs = Math.max(0, weaponArtCooldownUntil - now);
  const artCdPct =
    artRemMs > 0
      ? Math.max(0, Math.min(100, (artRemMs / Math.max(1, weaponArtCooldownDurationMs)) * 100))
      : 0;

  const torchRemMs = Math.max(0, torchActiveUntil - now);
  const torchActive = torchRemMs > 0;
  const torchBurnPct = torchActive
    ? Math.max(0, Math.min(100, (torchRemMs / Math.max(1, torchDurationMs)) * 100))
    : 0;

  const nextTactical = tacticalItems[0] ?? null;
  const isHoldContext = Boolean(nearbyDownedPlayerId || nearbyAirdropId);
  const canInteract =
    !isDowned &&
    (isHoldContext ||
      Boolean(nearbyLootId) ||
      Boolean(nearbyPortalId) ||
      nearbyForge ||
      (mode !== 'PVP' && nearbyChest && !chestOpened));
  const interactLabel = nearbyDownedPlayerId
    ? tr(language, 'GIỮ CỨU (3s)', 'HOLD REVIVE (3s)')
    : nearbyAirdropId
    ? tr(language, 'GIỮ MỞ (1.5s)', 'HOLD OPEN (1.5s)')
    : nearbyLootId
    ? tr(language, 'NHẶT', 'LOOT')
    : nearbyPortalId
    ? tr(language, 'CỔNG DỊCH CHUYỂN', 'PORTAL')
    : nearbyForge
    ? tr(language, 'BÀN RÈN', 'FORGE')
    : tr(language, 'MỞ', 'OPEN');

  const toggleMobileSprint = () => {
    if (isExhausted || isDowned) return;
    const next = !sprintOn;
    mobileInput.sprinting = next;
    setSprintOn(next);
  };

  return (
    <div className="fixed inset-0 pointer-events-none z-30 flex items-end justify-between safe-area-hud pb-2.5 px-3 select-none">
      {/* LEFT THUMB ZONE: Virtual Joystick + Ergonomic Sprint Toggle (zero overlap with Minimap!) */}
      <div className="relative flex items-end gap-2.5">
        <MobileJoystick />
        {!isDowned && (
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              toggleMobileSprint();
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') return;
              e.stopPropagation();
              toggleMobileSprint();
            }}
            style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
            className={`pointer-events-auto relative mb-1.5 w-11 h-11 rounded-full backdrop-blur-sm border-[1.5px] flex flex-col items-center justify-center shadow-lg active:scale-90 touch-none select-none transition-all ${
              isExhausted
                ? 'bg-stone-950/60 border-stone-600/70 opacity-45'
                : sprintOn
                ? 'bg-cyan-500/25 border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.65)] ring-2 ring-cyan-400/40'
                : 'bg-stone-950/78 border-cyan-400/60'
            }`}
          >
            <Zap
              className={`w-4 h-4 pointer-events-none ${
                sprintOn ? 'text-cyan-200 animate-pulse' : 'text-cyan-300'
              }`}
            />
            <span className="text-[7px] font-extrabold text-cyan-100 leading-none mt-0.5 pointer-events-none tracking-wide">
              {tr(language, 'CHẠY', 'RUN')}
            </span>
          </button>
        )}
      </div>

      {/* CENTER-BOTTOM: Contextual Tap/Hold Interact / Revive / Forge / Portal Pill */}
      {!isDowned && canInteract && (
        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            if (isHoldContext) mobileInput.holdingInteract = true;
            else mobileInput.triggerInteract?.();
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            mobileInput.holdingInteract = false;
          }}
          onTouchCancel={() => {
            mobileInput.holdingInteract = false;
          }}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch') return;
            e.stopPropagation();
            if (isHoldContext) mobileInput.holdingInteract = true;
            else mobileInput.triggerInteract?.();
          }}
          onPointerUp={(e) => {
            if (e.pointerType === 'touch') return;
            e.stopPropagation();
            mobileInput.holdingInteract = false;
          }}
          style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
          className={`pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 px-4 py-2 min-h-[44px] rounded-full border-2 font-extrabold text-[11px] whitespace-nowrap flex items-center gap-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.6)] active:scale-95 touch-none select-none ${
            nearbyDownedPlayerId
              ? 'bg-gradient-to-r from-emerald-500 to-lime-400 border-emerald-100 text-stone-950'
              : 'bg-gradient-to-r from-amber-500 to-yellow-400 border-amber-100 text-stone-950'
          }`}
        >
          {nearbyDownedPlayerId ? <HeartPulse className="w-4 h-4" /> : <Hand className="w-4 h-4" />}
          {interactLabel}
        </button>
      )}

      {/* RIGHT THUMB ZONE: Compact Ergonomic ARPG Radial Arc (max height 124px — clear gap below Minimap!) */}
      {!isDowned && (
        <div
          className="pointer-events-auto relative w-[188px] h-[126px] mr-0.5 mb-0.5 touch-none select-none"
          style={{ touchAction: 'none' }}
        >
          {/* Tactical Gadget Button (shifted left of Minimap column, only shown when carrying gadgets) */}
          {nextTactical && (
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                mobileInput.triggerTactical?.();
              }}
              onPointerDown={(e) => {
                if (e.pointerType === 'touch') return;
                e.stopPropagation();
                mobileInput.triggerTactical?.();
              }}
              style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
              className="absolute bottom-[104px] right-[112px] w-11 h-11 rounded-full bg-stone-950/80 backdrop-blur-sm border-[1.5px] border-sky-400/80 flex flex-col items-center justify-center shadow-lg active:scale-90 touch-none select-none"
            >
              {nextTactical === 'BEAR_TRAP' ? (
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400 pointer-events-none" />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-slate-200 pointer-events-none" />
              )}
              <span className="text-[7px] font-extrabold text-sky-200 leading-none mt-0.5 pointer-events-none">
                {TACTICAL_ITEM_META[nextTactical].shortName}({tacticalItems.length})
              </span>
            </button>
          )}

          {/* Torch Button */}
          {(torches > 0 || torchActive) && (
            <button
              type="button"
              data-tour="mobile-torch"
              onTouchStart={(e) => {
                e.stopPropagation();
                mobileInput.triggerTorch?.();
              }}
              onPointerDown={(e) => {
                if (e.pointerType === 'touch') return;
                e.stopPropagation();
                mobileInput.triggerTorch?.();
              }}
              style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
              className={`absolute bottom-[56px] right-[122px] w-11 h-11 rounded-full bg-stone-950/82 backdrop-blur-sm border-[1.5px] flex flex-col items-center justify-center overflow-hidden shadow-lg active:scale-90 touch-none select-none ${
                torchActive
                  ? 'border-amber-300 shadow-[0_0_12px_rgba(251,146,60,0.6)]'
                  : 'border-orange-500/75'
              }`}
            >
              {torchActive && (
                <div
                  className="absolute inset-x-0 bottom-0 bg-orange-500/35 pointer-events-none"
                  style={{ height: `${torchBurnPct}%` }}
                />
              )}
              <Flame
                className={`w-3.5 h-3.5 relative z-10 pointer-events-none ${
                  torchActive ? 'text-amber-200 animate-pulse' : 'text-orange-400'
                }`}
              />
              <span className="text-[8px] font-mono font-extrabold text-amber-100 relative z-10 leading-none mt-0.5 pointer-events-none">
                {torchActive ? `${Math.ceil(torchRemMs / 1000)}s` : `x${torches}`}
              </span>
            </button>
          )}

          {/* Health Potion Button (disabled while swimming) */}
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              if (!isSwimming) healPlayerWithPotion();
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') return;
              e.stopPropagation();
              if (!isSwimming) healPlayerWithPotion();
            }}
            style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
            className={`absolute bottom-1 right-[136px] w-11 h-11 rounded-full bg-stone-950/80 backdrop-blur-sm border-[1.5px] border-emerald-400/80 flex flex-col items-center justify-center shadow-lg active:scale-90 touch-none select-none ${
              isSwimming ? 'opacity-35 grayscale' : potions <= 0 ? 'opacity-45' : ''
            }`}
          >
            <FlaskConical className="w-4 h-4 text-rose-400 pointer-events-none" />
            <span className="text-[8.5px] font-mono font-bold text-emerald-300 leading-none mt-0.5 pointer-events-none">
              x{potions}
            </span>
          </button>

          {/* Stamina Potion Rescue Button (always usable even while swimming / drowning!) */}
          {(isSwimming || Object.values(itemBag ?? {}).some((q) => q > 0)) && (
            <button
              type="button"
              onTouchStart={(e) => {
                e.stopPropagation();
                mobileInput.triggerStaminaItem?.();
              }}
              onPointerDown={(e) => {
                if (e.pointerType === 'touch') return;
                e.stopPropagation();
                mobileInput.triggerStaminaItem?.();
              }}
              style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
              className={`absolute bottom-[106px] right-[160px] w-11 h-11 rounded-full bg-stone-950/85 backdrop-blur-sm border-[1.5px] flex flex-col items-center justify-center shadow-lg active:scale-90 touch-none select-none ${
                isDrowning
                  ? 'border-cyan-300 ring-2 ring-cyan-300/80 animate-pulse shadow-[0_0_14px_rgba(34,211,238,0.8)]'
                  : 'border-cyan-400/80'
              }`}
            >
              <Zap className="w-4 h-4 text-cyan-300 pointer-events-none" />
              <span className="text-[7px] font-extrabold text-cyan-200 leading-none mt-0.5 pointer-events-none">
                {tr(language, 'TL', 'STM')}
              </span>
            </button>
          )}

          {/* Weapon Art Skill Button (Hold & drag to aim, release to cast — locked while on CD!) */}
          {activeArt && (
            <button
              type="button"
              data-tour="mobile-skill"
              onTouchStart={(e) => beginAimTouch('ART', e)}
              onPointerDown={(e) => beginAimPointer('ART', e)}
              onPointerMove={moveAimPointer}
              onPointerUp={(e) => releaseAimPointer(e, true)}
              onPointerCancel={(e) => releaseAimPointer(e, false)}
              className={`absolute bottom-[64px] right-[66px] w-12 h-12 rounded-full bg-stone-950/85 backdrop-blur-sm border-2 flex flex-col items-center justify-center shadow-xl touch-none select-none transition-opacity ${
                isSwimming ? 'opacity-35 grayscale' : artRemMs > 0 ? 'opacity-60' : ''
              }`}
              style={{
                borderColor: activeArt.art.colorHex,
                WebkitTapHighlightColor: 'transparent',
                touchAction: 'none',
              }}
            >
              {artCdPct > 0 && (
                <div
                  className="absolute inset-x-0 bottom-0 bg-stone-950/82 pointer-events-none rounded-b-full"
                  style={{ height: `${artCdPct}%` }}
                />
              )}
              <Zap className="w-4 h-4 relative z-10 pointer-events-none" style={{ color: activeArt.art.colorHex }} />
              <span className="text-[7.5px] font-extrabold text-amber-100 relative z-10 leading-none mt-0.5 pointer-events-none">
                {artRemMs > 0 ? `${(artRemMs / 1000).toFixed(1)}s` : 'SKILL'}
              </span>
              <div
                ref={aimDotArtRef}
                className="absolute w-5 h-5 rounded-full bg-amber-300/90 border-2 border-white shadow-[0_0_12px_#facc15] pointer-events-none z-20"
                style={{ display: 'none', willChange: 'transform' }}
              />
            </button>
          )}

          {/* Dodge Roll Button (top of right arc — disabled while swimming!) */}
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              if (isSwimming || performance.now() < useGameStore.getState().dodgeCooldownUntil) return;
              mobileInput.triggerDodge?.();
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') return;
              e.stopPropagation();
              if (isSwimming || performance.now() < useGameStore.getState().dodgeCooldownUntil) return;
              mobileInput.triggerDodge?.();
            }}
            style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'none' }}
            className={`absolute bottom-[74px] right-[4px] w-12 h-12 rounded-full bg-stone-950/82 backdrop-blur-sm border-2 border-sky-400/80 flex flex-col items-center justify-center overflow-hidden shadow-xl active:scale-90 touch-none select-none ${
              isSwimming ? 'opacity-35 grayscale' : dodgeRemMs > 0 ? 'opacity-60' : ''
            }`}
          >
            {dodgeCdPct > 0 && (
              <div
                className="absolute inset-x-0 bottom-0 bg-stone-950/80 pointer-events-none"
                style={{ height: `${dodgeCdPct}%` }}
              />
            )}
            <Wind className="w-4 h-4 text-sky-300 relative z-10 pointer-events-none" />
            <span className="text-[7.5px] font-bold text-sky-200 relative z-10 leading-none mt-0.5 pointer-events-none">
              {dodgeRemMs > 0 ? `${(dodgeRemMs / 1000).toFixed(1)}s` : tr(language, 'NÉ', 'ROLL')}
            </span>
          </button>

          {/* Prominent Bow Attack Button */}
          <button
            type="button"
            data-tour="mobile-bow"
            onTouchStart={(e) => beginAimTouch('BOW', e)}
            onPointerDown={(e) => beginAimPointer('BOW', e)}
            onPointerMove={moveAimPointer}
            onPointerUp={(e) => releaseAimPointer(e, true)}
            onPointerCancel={(e) => releaseAimPointer(e, false)}
            className={`absolute bottom-1 right-[74px] w-[54px] h-[54px] rounded-full bg-gradient-to-br from-stone-900/90 to-stone-950/95 backdrop-blur-sm border-2 flex flex-col items-center justify-center shadow-[0_0_16px_rgba(168,85,247,0.35)] touch-none select-none transition-opacity ${
              isSwimming ? 'opacity-35 grayscale' : bowShotRemMs > 0 || arrows <= 0 ? 'opacity-65' : ''
            }`}
            style={{
              borderColor: bowColor,
              WebkitTapHighlightColor: 'transparent',
              touchAction: 'none',
            }}
          >
            {bowShotCdPct > 0 && (
              <div
                className="absolute inset-x-0 bottom-0 bg-stone-950/75 pointer-events-none rounded-b-full"
                style={{ height: `${bowShotCdPct}%` }}
              />
            )}
            <Crosshair className="w-4 h-4 relative z-10 pointer-events-none" style={{ color: bowColor }} />
            <span className="text-[8px] font-extrabold text-amber-200 relative z-10 leading-none mt-0.5 pointer-events-none">
              {tr(language, 'CUNG', 'BOW')}
            </span>
            <span className="text-[7.5px] font-mono font-bold text-stone-200 relative z-10 leading-none mt-0.5 pointer-events-none">
              {arrows}/{maxArrows}
            </span>
            <div className="w-8 h-[3px] rounded-full bg-stone-900 overflow-hidden mt-0.5 relative z-10 pointer-events-none">
              <div
                className={`h-full ${isRegenArrow ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${arrowRegenPct}%` }}
              />
            </div>
            <div
              ref={aimDotBowRef}
              className="absolute w-5 h-5 rounded-full bg-purple-300/90 border-2 border-white shadow-[0_0_12px_#c084fc] pointer-events-none z-20"
              style={{ display: 'none', willChange: 'transform' }}
            />
          </button>

          {/* Primary Melee Sword Attack Button (0 React re-renders when spamming!) */}
          <button
            type="button"
            data-tour="mobile-attack"
            onTouchStart={(e) => beginAimTouch('MELEE', e)}
            onPointerDown={(e) => beginAimPointer('MELEE', e)}
            onPointerMove={moveAimPointer}
            onPointerUp={(e) => releaseAimPointer(e, true)}
            onPointerCancel={(e) => releaseAimPointer(e, false)}
            className={`absolute bottom-0 right-0 w-16 h-16 rounded-full bg-gradient-to-br from-stone-900/92 to-stone-950/95 backdrop-blur-sm border-[2.5px] flex flex-col items-center justify-center shadow-[0_0_22px_rgba(245,158,11,0.45)] touch-none select-none overflow-hidden transition-opacity ${
              isSwimming ? 'opacity-35 grayscale' : ''
            }`}
            style={{
              borderColor: meleeColor,
              WebkitTapHighlightColor: 'transparent',
              touchAction: 'none',
            }}
          >
            <MobileMeleeLiveOverlay />
            <Sword className="w-6 h-6 relative z-10 pointer-events-none" style={{ color: meleeColor }} />
            <span className="text-[8.5px] font-extrabold text-amber-200 relative z-10 mt-0.5 pointer-events-none tracking-wide">
              {tr(language, 'ĐÁNH', 'ATK')}
            </span>
            <div
              ref={aimDotMeleeRef}
              className="absolute w-6 h-6 rounded-full bg-amber-300/90 border-2 border-white shadow-[0_0_12px_#facc15] pointer-events-none z-20"
              style={{ display: 'none', willChange: 'transform' }}
            />
          </button>
        </div>
      )}
    </div>
  );
}
