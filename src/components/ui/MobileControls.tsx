import { useEffect, useRef, useState } from 'react';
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
import { mobileInput, resetMobileJoystick } from '../../store/mobileInput';
import { RARITY_COLORS } from '../../data/weapons';
import { getActivePlayerWeaponArt, TACTICAL_ITEM_META } from '../../data/perks';
import { useMobileEnv } from '../../utils/mobile';
import { tr } from '../../i18n/translations';

const JOYSTICK_MAX_RADIUS = 44;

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

  const player = useGameStore((s) => s.player);
  const playerState = useGameStore((s) => s.playerState);
  const comboStep = useGameStore((s) => s.comboStep);
  const nearbyLootId = useGameStore((s) => s.nearbyLootId);
  const nearbyChest = useGameStore((s) => s.nearbyChest);
  const nearbyForge = useGameStore((s) => s.nearbyForge);
  const nearbyAirdropId = useGameStore((s) => s.nearbyAirdropId);
  const nearbyDownedPlayerId = useGameStore((s) => s.nearbyDownedPlayerId);
  const chestOpened = useGameStore((s) => s.chestOpened);
  const mode = useGameStore((s) => s.mode);
  const dodgeCooldownUntil = useGameStore((s) => s.dodgeCooldownUntil);
  const dodgeCooldownDurationMs = useGameStore((s) => s.dodgeCooldownDurationMs);
  const attackCooldownUntil = useGameStore((s) => s.attackCooldownUntil);
  const attackCooldownDurationMs = useGameStore((s) => s.attackCooldownDurationMs);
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

  const padRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const aimDotArtRef = useRef<HTMLDivElement>(null);
  const aimDotBowRef = useRef<HTMLDivElement>(null);
  const aimDotMeleeRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const aimPointerRef = useRef<{
    pointerId: number;
    kind: 'MELEE' | 'BOW' | 'ART';
    cx: number;
    cy: number;
  } | null>(null);
  const [now, setNow] = useState(performance.now());

  const setKnobVisual = (x: number, y: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  };

  const setAimDotVisual = (
    kind: 'MELEE' | 'BOW' | 'ART' | null,
    dx = 0,
    dy = 0
  ) => {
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
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      } else {
        el.style.display = 'none';
      }
    });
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

  const isRegenArrow = arrowRegenStartedAt !== null && player.arrows < player.maxArrows;
  const hasActiveTimers =
    visible &&
    (isRegenArrow ||
      dodgeCooldownUntil > now ||
      attackCooldownUntil > now ||
      bowCooldownUntil > now ||
      weaponArtCooldownUntil > now ||
      torchActiveUntil > now);

  useEffect(() => {
    if (!visible) {
      resetMobileJoystick();
      activePointerIdRef.current = null;
      aimPointerRef.current = null;
      setKnobVisual(0, 0);
      setAimDotVisual(null);
      return;
    }
    setNow(performance.now());
  }, [
    visible,
    dodgeCooldownUntil,
    attackCooldownUntil,
    bowCooldownUntil,
    weaponArtCooldownUntil,
    torchActiveUntil,
    arrowRegenStartedAt,
  ]);

  // Only tick at 10Hz WHILE a cooldown or arrow regen bar is actively counting down (0 re-renders when idle!)
  useEffect(() => {
    if (!hasActiveTimers) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [hasActiveTimers]);

  useEffect(() => {
    const resetAllTouch = () => {
      resetMobileJoystick();
      activePointerIdRef.current = null;
      aimPointerRef.current = null;
      setKnobVisual(0, 0);
      setAimDotVisual(null);
    };
    const onVisibility = () => {
      if (document.hidden) resetAllTouch();
    };
    window.addEventListener('blur', resetAllTouch);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', resetAllTouch);
      document.removeEventListener('visibilitychange', onVisibility);
      resetMobileJoystick();
    };
  }, []);

  if (!visible) return null;

  const AIM_DRAG_MAX = 46;
  const startAimButton = (
    kind: 'MELEE' | 'BOW' | 'ART',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    // Timestamp Skill Lockout (Spec A.4 & D.3): ignore presses while on cooldown or out of arrows!
    const s = useGameStore.getState();
    const ts = performance.now();
    if (kind === 'MELEE' && ts < s.attackCooldownUntil) return;
    if (kind === 'BOW' && (ts < s.bowCooldownUntil || s.player.arrows <= 0)) return;
    if (kind === 'ART' && ts < s.weaponArtCooldownUntil) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    aimPointerRef.current = { pointerId: e.pointerId, kind, cx, cy };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on rapid touchcancel
    }
    mobileInput.aimActive = true;
    mobileInput.aimKind = kind;
    mobileInput.aimHasDir = false;
    setAimDotVisual(kind, 0, 0);
  };

  const moveAimButton = (e: React.PointerEvent<HTMLButtonElement>) => {
    const cur = aimPointerRef.current;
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
      // Convert screen-space drag (dx right, -dy up) into isometric 45-deg world XZ direction!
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

  const releaseAimButton = (e: React.PointerEvent<HTMLButtonElement>, fire: boolean) => {
    const cur = aimPointerRef.current;
    if (!cur || cur.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const kind = cur.kind;
    const finalYaw = mobileInput.aimHasDir ? mobileInput.aimYaw : undefined;
    aimPointerRef.current = null;
    mobileInput.aimActive = false;
    mobileInput.aimHasDir = false;
    setAimDotVisual(null);

    if (fire) {
      if (kind === 'MELEE') mobileInput.triggerMelee?.(finalYaw);
      else if (kind === 'BOW') mobileInput.triggerBow?.(finalYaw);
      else mobileInput.triggerWeaponArt?.(finalYaw);
    }
  };

  const updateJoystickFromPoint = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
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
    setKnobVisual(dx, dy);
  };

  const handleJoystickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null) return;
    e.stopPropagation();
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failure
    }
    updateJoystickFromPoint(e.clientX, e.clientY);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystickFromPoint(e.clientX, e.clientY);
  };

  const handleJoystickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerIdRef.current = null;
    resetMobileJoystick();
    setKnobVisual(0, 0);
  };

  const meleeColor = RARITY_COLORS[player.equippedMelee.rarity];
  const bowColor = RARITY_COLORS[player.equippedBow.rarity];

  const meleeRemMs = Math.max(0, attackCooldownUntil - now);
  const meleeCdPct =
    meleeRemMs > 0
      ? Math.max(0, Math.min(100, (meleeRemMs / Math.max(1, attackCooldownDurationMs)) * 100))
      : 0;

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

  const activeArt = getActivePlayerWeaponArt(player.equippedMelee, player.equippedBow);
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

  const nextTactical = player.tacticalItems[0] ?? null;
  const isDowned = playerState === 'DOWNED';
  const isHoldContext = Boolean(nearbyDownedPlayerId || nearbyAirdropId);
  const canInteract =
    !isDowned &&
    (isHoldContext ||
      Boolean(nearbyLootId) ||
      nearbyForge ||
      (mode !== 'PVP' && nearbyChest && !chestOpened));
  const interactLabel = nearbyDownedPlayerId
    ? tr(language, 'GIỮ CỨU (3s)', 'HOLD REVIVE (3s)')
    : nearbyAirdropId
    ? tr(language, 'GIỮ MỞ (1.5s)', 'HOLD OPEN (1.5s)')
    : nearbyLootId
    ? tr(language, 'NHẶT', 'LOOT')
    : nearbyForge
    ? tr(language, 'BÀN RÈN', 'FORGE')
    : tr(language, 'MỞ', 'OPEN');

  return (
    <div className="fixed inset-0 pointer-events-none z-30 flex items-end justify-between safe-area-hud pb-3 px-4">
      {/* LEFT THUMB: Analog Virtual Joystick (0-rerender ref transform + anti-sticky pointer capture) */}
      <div
        ref={padRef}
        data-tour="mobile-joystick"
        onPointerDown={handleJoystickDown}
        onPointerMove={handleJoystickMove}
        onPointerUp={handleJoystickUp}
        onPointerCancel={handleJoystickUp}
        onLostPointerCapture={handleJoystickUp}
        style={{ WebkitTapHighlightColor: 'transparent' }}
        className="pointer-events-auto relative w-28 h-28 rounded-full bg-stone-950/65 border-2 border-amber-400/45 flex items-center justify-center touch-none select-none shadow-2xl ml-1 mb-0.5"
      >
        {/* Crosshair guide ticks */}
        <div className="w-14 h-14 rounded-full border border-amber-300/20 pointer-events-none" />
        {/* Movable Thumb Knob */}
        <div
          ref={knobRef}
          className="absolute w-12 h-12 rounded-full bg-gradient-to-br from-amber-400/85 to-orange-500/85 border-2 border-amber-100/90 shadow-[0_0_16px_rgba(251,191,36,0.5)] pointer-events-none"
          style={{
            transform: 'translate3d(0px, 0px, 0)',
            willChange: 'transform',
          }}
        />
      </div>

      {/* RIGHT THUMB: Compact Ergonomic ARPG Cluster + Weapon Art + Tactical + Hold-Interact */}
      {!isDowned && (
      <div className="pointer-events-auto relative w-60 h-44 mr-1 mb-0.5 touch-none">
        {/* Contextual Tap/Hold Interact / Revive / Airdrop Button */}
        {canInteract && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (isHoldContext) {
                mobileInput.holdingInteract = true;
              } else {
                mobileInput.triggerInteract?.();
              }
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              mobileInput.holdingInteract = false;
            }}
            onPointerCancel={() => {
              mobileInput.holdingInteract = false;
            }}
            onPointerLeave={() => {
              mobileInput.holdingInteract = false;
            }}
            className={`absolute bottom-2 right-[156px] px-3 py-2 rounded-full border-2 font-extrabold text-[11px] whitespace-nowrap flex items-center gap-1 shadow-xl active:scale-95 ${
              nearbyDownedPlayerId
                ? 'bg-gradient-to-r from-emerald-500 to-lime-400 border-emerald-100 text-stone-950'
                : 'bg-gradient-to-r from-amber-500 to-yellow-400 border-amber-100 text-stone-950'
            }`}
          >
            {nearbyDownedPlayerId ? <HeartPulse className="w-3.5 h-3.5" /> : <Hand className="w-3.5 h-3.5" />}
            {interactLabel}
          </button>
        )}

        {/* Weapon Art Skill Button (Hold & drag to aim, release to cast — locked while on CD!) */}
        {activeArt && (
          <button
            type="button"
            data-tour="mobile-skill"
            onPointerDown={(e) => startAimButton('ART', e)}
            onPointerMove={moveAimButton}
            onPointerUp={(e) => releaseAimButton(e, true)}
            onPointerCancel={(e) => releaseAimButton(e, false)}
            onLostPointerCapture={(e) => releaseAimButton(e, false)}
            className={`absolute bottom-[74px] right-[140px] w-[52px] h-[52px] rounded-full bg-stone-950/88 border-2 flex flex-col items-center justify-center shadow-xl touch-none select-none ${
              artRemMs > 0 ? 'opacity-60' : ''
            }`}
            style={{ borderColor: activeArt.art.colorHex, WebkitTapHighlightColor: 'transparent' }}
          >
            {artCdPct > 0 && (
              <div
                className="absolute inset-x-0 bottom-0 bg-stone-950/82 pointer-events-none rounded-b-full"
                style={{ height: `${artCdPct}%` }}
              />
            )}
            <Zap className="w-4 h-4 relative z-10" style={{ color: activeArt.art.colorHex }} />
            <span className="text-[8px] font-extrabold text-amber-100 relative z-10 leading-none mt-0.5">
              {artRemMs > 0 ? `${(artRemMs / 1000).toFixed(1)}s` : 'SKILL'}
            </span>
            <div
              ref={aimDotArtRef}
              className="absolute w-5 h-5 rounded-full bg-amber-300/90 border-2 border-white shadow-[0_0_12px_#facc15] pointer-events-none z-20"
              style={{ display: 'none', willChange: 'transform' }}
            />
          </button>
        )}

        {/* Tactical Gadget Button (Smoke Bomb / Bear Trap — above Potion when owned) */}
        {nextTactical && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              mobileInput.triggerTactical?.();
            }}
            className="absolute bottom-[132px] right-[76px] w-11 h-11 rounded-full bg-stone-950/88 border-2 border-sky-400/85 flex flex-col items-center justify-center shadow-lg active:scale-90 transition"
          >
            {nextTactical === 'BEAR_TRAP' ? (
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <Cloud className="w-3.5 h-3.5 text-slate-200" />
            )}
            <span className="text-[7px] font-extrabold text-sky-200 leading-none mt-0.5">
              {TACTICAL_ITEM_META[nextTactical].shortName}({player.tacticalItems.length})
            </span>
          </button>
        )}

        {/* Torch Button (above Dodge when player owns >= 1 torch or torch is burning) */}
        {(player.torches > 0 || torchActive) && (
          <button
            type="button"
            data-tour="mobile-torch"
            onPointerDown={(e) => {
              e.stopPropagation();
              mobileInput.triggerTorch?.();
            }}
            className={`absolute bottom-[132px] right-2 w-11 h-11 rounded-full bg-stone-950/90 border-2 flex flex-col items-center justify-center overflow-hidden shadow-lg active:scale-90 transition ${
              torchActive ? 'border-amber-300' : 'border-orange-500/85'
            }`}
          >
            {torchActive && (
              <div
                className="absolute inset-x-0 bottom-0 bg-orange-500/35 pointer-events-none"
                style={{ height: `${torchBurnPct}%` }}
              />
            )}
            <Flame
              className={`w-3.5 h-3.5 relative z-10 ${
                torchActive ? 'text-amber-200 animate-pulse' : 'text-orange-400'
              }`}
            />
            <span className="text-[8px] font-mono font-extrabold text-amber-100 relative z-10 leading-none mt-0.5">
              {torchActive ? `${Math.ceil(torchRemMs / 1000)}s` : `x${player.torches}`}
            </span>
          </button>
        )}

        {/* Health Potion Button (top-left of 2x2 cluster) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            healPlayerWithPotion();
          }}
          className="absolute bottom-[74px] right-[76px] w-12 h-12 rounded-full bg-stone-950/82 border-2 border-emerald-400/80 flex flex-col items-center justify-center shadow-lg active:scale-90 transition"
        >
          <FlaskConical className="w-4 h-4 text-rose-400" />
          <span className="text-[9px] font-mono font-bold text-emerald-300 leading-none mt-0.5">
            x{player.potions}
          </span>
        </button>

        {/* Dodge Roll Button (top-right of 2x2 cluster, above Attack — locked while on CD!) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (performance.now() < useGameStore.getState().dodgeCooldownUntil) return;
            mobileInput.triggerDodge?.();
          }}
          style={{ WebkitTapHighlightColor: 'transparent' }}
          className={`absolute bottom-[74px] right-2 w-12 h-12 rounded-full bg-stone-950/82 border-2 border-sky-400/80 flex flex-col items-center justify-center overflow-hidden shadow-xl active:scale-90 touch-none select-none ${
            dodgeRemMs > 0 ? 'opacity-60' : ''
          }`}
        >
          {dodgeCdPct > 0 && (
            <div
              className="absolute inset-x-0 bottom-0 bg-stone-950/80 pointer-events-none"
              style={{ height: `${dodgeCdPct}%` }}
            />
          )}
          <Wind className="w-4 h-4 text-sky-300 relative z-10" />
          <span className="text-[8px] font-bold text-sky-200 relative z-10 leading-none mt-0.5">
            {dodgeRemMs > 0 ? `${(dodgeRemMs / 1000).toFixed(1)}s` : tr(language, 'NÉ', 'ROLL')}
          </span>
        </button>

        {/* Prominent Bow Attack Button (Hold & drag to aim trajectory, release to shoot!) */}
        <button
          type="button"
          data-tour="mobile-bow"
          onPointerDown={(e) => startAimButton('BOW', e)}
          onPointerMove={moveAimButton}
          onPointerUp={(e) => releaseAimButton(e, true)}
          onPointerCancel={(e) => releaseAimButton(e, false)}
          onLostPointerCapture={(e) => releaseAimButton(e, false)}
          className={`absolute bottom-0 right-[76px] w-16 h-16 rounded-full bg-gradient-to-br from-stone-900/92 to-stone-950/95 border-[2.5px] flex flex-col items-center justify-center shadow-[0_0_18px_rgba(168,85,247,0.35)] touch-none select-none ${
            bowShotRemMs > 0 || player.arrows <= 0 ? 'opacity-65' : ''
          }`}
          style={{ borderColor: bowColor, WebkitTapHighlightColor: 'transparent' }}
        >
          {bowShotCdPct > 0 && (
            <div
              className="absolute inset-x-0 bottom-0 bg-stone-950/75 pointer-events-none rounded-b-full"
              style={{ height: `${bowShotCdPct}%` }}
            />
          )}
          <Crosshair className="w-5 h-5 relative z-10" style={{ color: bowColor }} />
          <span className="text-[9px] font-extrabold text-amber-200 relative z-10 leading-none mt-0.5">
            {tr(language, 'CUNG', 'BOW')}
          </span>
          <span className="text-[8px] font-mono font-bold text-stone-200 relative z-10 leading-none mt-0.5">
            {player.arrows}/{player.maxArrows}
          </span>
          <div className="w-9 h-1 rounded-full bg-stone-900 overflow-hidden mt-0.5 relative z-10">
            <div
              className={`h-full ${isRegenArrow ? 'bg-amber-400' : 'bg-emerald-400'}`}
              style={{ width: `${arrowRegenPct}%` }}
            />
          </div>
          <div
            ref={aimDotBowRef}
            className="absolute w-6 h-6 rounded-full bg-purple-300/90 border-2 border-white shadow-[0_0_12px_#c084fc] pointer-events-none z-20"
            style={{ display: 'none', willChange: 'transform' }}
          />
        </button>

        {/* Primary Melee Sword Attack Button (Hold & drag to aim swing cone, release to strike!) */}
        <button
          type="button"
          data-tour="mobile-attack"
          onPointerDown={(e) => startAimButton('MELEE', e)}
          onPointerMove={moveAimButton}
          onPointerUp={(e) => releaseAimButton(e, true)}
          onPointerCancel={(e) => releaseAimButton(e, false)}
          onLostPointerCapture={(e) => releaseAimButton(e, false)}
          className={`absolute bottom-0 right-0 w-[68px] h-[68px] rounded-full bg-gradient-to-br from-stone-900/92 to-stone-950/95 border-[3px] flex flex-col items-center justify-center shadow-[0_0_22px_rgba(245,158,11,0.4)] touch-none select-none ${
            meleeRemMs > 0 ? 'opacity-65' : ''
          }`}
          style={{ borderColor: meleeColor, WebkitTapHighlightColor: 'transparent' }}
        >
          {meleeCdPct > 0 && (
            <div
              className="absolute inset-x-0 bottom-0 bg-stone-950/75 pointer-events-none rounded-b-full"
              style={{ height: `${meleeCdPct}%` }}
            />
          )}
          <Sword className="w-7 h-7 relative z-10" style={{ color: meleeColor }} />
          <span className="text-[9px] font-extrabold text-amber-200 relative z-10 mt-0.5">
            {tr(language, 'ĐÁNH', 'ATK')}
          </span>
          {comboStep > 0 && (
            <span className="absolute top-1 right-2 px-1 rounded bg-amber-500 text-stone-950 text-[8px] font-extrabold z-10">
              x{comboStep}
            </span>
          )}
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
