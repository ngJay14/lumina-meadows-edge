import { memo, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { Rarity, RoomPlayerMeta, WeaponType } from '../../types/game';
import { useGameStore } from '../../store/useGameStore';
import { getLiveItemAssetById, useItemAssetStore } from '../../store/useItemAssetStore';
import { gameRefs } from '../../store/gameRefs';
import { canObserverSeeTarget } from '../../data/worldLayout';
import { evaluateLiveWorldSurface } from '../../data/worldRegionsStore';
import { slerpYaw } from '../../utils/animationMixer';
import { detectTouchDevice } from '../../utils/mobile';
import { getStreamConfig } from '../../utils/mapStreamer';
import { resolveSkinModelUrlForGender } from '../../../shared/characterTypes.mjs';
import { useCharacterStore } from '../../store/useCharacterStore';
import { WardenAnimInput, WardenModel } from './WardenModel';

const PVP_VISION_RANGE_DAY = 26;
const PVP_VISION_RANGE_NIGHT_DARK = 12;
const PVP_VISION_RANGE_NIGHT_TORCH = 24;
const IS_MOBILE_TOUCH = detectTouchDevice();

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

const RemoteWarden = memo(function RemoteWarden({
  meta,
  isPvp,
}: {
  meta: RoomPlayerMeta;
  isPvp: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const torchLightRef = useRef<THREE.PointLight>(null);
  const nameplateRef = useRef<HTMLDivElement>(null);
  const hpBarRef = useRef<HTMLDivElement>(null);
  const hpTextRef = useRef<HTMLSpanElement>(null);
  const lvSpanRef = useRef<HTMLSpanElement>(null);
  const downedBadgeRef = useRef<HTMLDivElement>(null);
  const attackCycleRef = useRef(0);
  const dodgeCycleRef = useRef(0);
  const bowDrawRef = useRef(0);
  const surfaceOffsetYRef = useRef(0);
  const netVelRef = useRef(new THREE.Vector2(0, 0));
  const lastSurfaceSampleRef = useRef({ x: NaN, z: NaN, isSwimming: false, elevationY: 0 });
  const [torchLightMounted, setTorchLightMounted] = useState(false);
  const torchMountedRef = useRef(false);
  const [plateMounted, setPlateMounted] = useState(false);
  const plateMountedRef = useRef(false);

  // Cached DOM state refs to avoid 60Hz unnecessary style/text DOM mutations per player
  const lastCanSeeRef = useRef<boolean | null>(null);
  const lastHpPctRef = useRef(-1);
  const lastHpToneRef = useRef('');
  const lastLowHpRef = useRef<boolean | null>(null);
  const lastHpTextRef = useRef('');
  const lastLvRef = useRef(-1);
  const lastDownedTextRef = useRef<string | null>(null);

  const animInputRef = useRef<WardenAnimInput>({
    state: 'IDLE',
    speedRatio: 0,
    attackProgress: 0,
    comboStep: 1,
    usingBow: false,
    dodgeProgress: 0,
    hurtFlash: false,
    isStealthed: false,
    isDowned: false,
  });

  const rpInitial = gameRefs.remotePlayers.get(meta.id);
  const itemCatalogVersion = useItemAssetStore((s) => s.version);
  const [weaponVisual, setWeaponVisual] = useState<{
    meleeColor: string;
    meleeType: WeaponType;
    meleeRarity: Rarity;
    meleeItemDefId?: string;
    meleeModelUrl?: string;
    bowColor: string;
    bowItemDefId?: string;
    bowModelUrl?: string;
  }>(() => ({
    meleeColor: rpInitial?.meleeColor ?? '#bdc3c7',
    meleeType: rpInitial?.meleeType ?? 'SWORD',
    meleeRarity: rpInitial?.meleeRarity ?? 'COMMON',
    meleeItemDefId: rpInitial?.meleeItemDefId,
    meleeModelUrl: rpInitial?.meleeModelUrl,
    bowColor: rpInitial?.bowColor ?? '#a0522d',
    bowItemDefId: rpInitial?.bowItemDefId,
    bowModelUrl: rpInitial?.bowModelUrl,
  }));
  const lastWeaponRef = useRef({
    meleeColor: weaponVisual.meleeColor,
    meleeType: weaponVisual.meleeType,
    meleeRarity: weaponVisual.meleeRarity,
    meleeItemDefId: weaponVisual.meleeItemDefId,
    meleeModelUrl: weaponVisual.meleeModelUrl,
    bowColor: weaponVisual.bowColor,
    bowItemDefId: weaponVisual.bowItemDefId,
    bowModelUrl: weaponVisual.bowModelUrl,
  });

  const remoteMeleeDef = useMemo(
    () => (weaponVisual.meleeItemDefId ? getLiveItemAssetById(weaponVisual.meleeItemDefId) : undefined),
    [weaponVisual.meleeItemDefId, itemCatalogVersion]
  );
  const remoteBowDef = useMemo(
    () => (weaponVisual.bowItemDefId ? getLiveItemAssetById(weaponVisual.bowItemDefId) : undefined),
    [weaponVisual.bowItemDefId, itemCatalogVersion]
  );

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState();
    if (store.pvpMatchEnded) {
      if (nameplateRef.current && lastCanSeeRef.current !== false) {
        lastCanSeeRef.current = false;
        nameplateRef.current.style.display = 'none';
      }
      return;
    }
    const rp = gameRefs.remotePlayers.get(meta.id);
    if (!rp || !groupRef.current) return;

    const lw = lastWeaponRef.current;
    if (
      rp.meleeColor !== lw.meleeColor ||
      rp.meleeType !== lw.meleeType ||
      rp.meleeRarity !== lw.meleeRarity ||
      rp.meleeItemDefId !== lw.meleeItemDefId ||
      rp.meleeModelUrl !== lw.meleeModelUrl ||
      rp.bowColor !== lw.bowColor ||
      rp.bowItemDefId !== lw.bowItemDefId ||
      rp.bowModelUrl !== lw.bowModelUrl
    ) {
      lw.meleeColor = rp.meleeColor;
      lw.meleeType = rp.meleeType;
      lw.meleeRarity = rp.meleeRarity;
      lw.meleeItemDefId = rp.meleeItemDefId;
      lw.meleeModelUrl = rp.meleeModelUrl;
      lw.bowColor = rp.bowColor;
      lw.bowItemDefId = rp.bowItemDefId;
      lw.bowModelUrl = rp.bowModelUrl;
      setWeaponVisual({
        meleeColor: rp.meleeColor,
        meleeType: rp.meleeType,
        meleeRarity: rp.meleeRarity,
        meleeItemDefId: rp.meleeItemDefId,
        meleeModelUrl: rp.meleeModelUrl,
        bowColor: rp.bowColor,
        bowItemDefId: rp.bowItemDefId,
        bowModelUrl: rp.bowModelUrl,
      });
    }

    const dt = Math.min(rawDelta, 0.05);
    const now = performance.now();

    const prevX = rp.currentPos.x;
    const prevZ = rp.currentPos.z;
    const netVel = netVelRef.current;

    // Entity Interpolation Ring Buffer (120ms delay = 70ms jitter cushion above 50ms 20Hz packets,
    // with continuous forward extrapolation from newest snapshot so renderTime never snaps past<->future!)
    const INTERP_DELAY_MS = 120;
    const renderTime = now - INTERP_DELAY_MS;
    let targetX = rp.targetPos.x;
    let targetY = rp.targetPos.y;
    let targetZ = rp.targetPos.z;
    let interpYaw = rp.targetYaw;
    let usedBuffer = false;

    const buf = rp.snapshots;
    const count = rp.snapCount;
    if (count >= 2) {
      const cap = buf.length;
      const oldestIdx = (rp.snapHead - count + 1 + cap) % cap;
      const newest = buf[rp.snapHead];
      const oldest = buf[oldestIdx];
      if (renderTime <= oldest.t) {
        targetX = oldest.x;
        targetY = oldest.y;
        targetZ = oldest.z;
        interpYaw = oldest.yaw;
        usedBuffer = true;
      } else if (renderTime >= newest.t) {
        // Continuous extrapolation from newest snapshot (zero backward/forward discontinuity!)
        const extraSec = Math.min(0.1, Math.max(0, (renderTime - newest.t) / 1000));
        targetX = newest.x + rp.velX * extraSec;
        targetY = newest.y;
        targetZ = newest.z + rp.velZ * extraSec;
        interpYaw = newest.yaw;
      } else {
        for (let i = 0; i < count - 1; i++) {
          const a = buf[(oldestIdx + i) % cap];
          const b = buf[(oldestIdx + i + 1) % cap];
          if (renderTime >= a.t && renderTime <= b.t) {
            const span = Math.max(1, b.t - a.t);
            const alpha = Math.max(0, Math.min(1, (renderTime - a.t) / span));
            targetX = a.x + (b.x - a.x) * alpha;
            targetY = a.y + (b.y - a.y) * alpha;
            targetZ = a.z + (b.z - a.z) * alpha;
            interpYaw = a.yaw + shortestAngleDelta(a.yaw, b.yaw) * alpha;
            usedBuffer = true;
            break;
          }
        }
      }
    } else {
      const ageSec = Math.min(0.08, Math.max(0, (now - rp.receivedAt) / 1000));
      targetX = rp.targetPos.x + rp.velX * ageSec;
      targetY = rp.targetPos.y;
      targetZ = rp.targetPos.z + rp.velZ * ageSec;
    }

    const errDx = targetX - rp.currentPos.x;
    const errDz = targetZ - rp.currentPos.z;
    if (errDx * errDx + errDz * errDz > 64) {
      rp.currentPos.set(targetX, targetY, targetZ);
      netVel.set(rp.velX, rp.velZ);
    } else {
      const dampLambda = usedBuffer ? 16 : 13;
      rp.currentPos.x = THREE.MathUtils.damp(rp.currentPos.x, targetX, dampLambda, dt);
      rp.currentPos.y = THREE.MathUtils.damp(rp.currentPos.y, targetY, 16, dt);
      rp.currentPos.z = THREE.MathUtils.damp(rp.currentPos.z, targetZ, dampLambda, dt);
      netVel.x = THREE.MathUtils.damp(netVel.x, rp.velX, 15, dt);
      netVel.y = THREE.MathUtils.damp(netVel.y, rp.velZ, 15, dt);
    }

    // Smoothly track currentYaw so Spectator POV camera glides smoothly behind the player
    const yawDiff = shortestAngleDelta(rp.currentYaw, interpYaw);
    rp.currentYaw += yawDiff * (1 - Math.exp(-16 * dt));

    const isDowned = Boolean(rp.isDowned || rp.playerState === 'DOWNED');
    const isDead = !isDowned && (!rp.alive || rp.hp <= 0 || rp.playerState === 'DEAD');
    const isSpectatedSelf =
      gameRefs.isSpectating && gameRefs.spectatingPlayerId === meta.id;
    const specTarget =
      gameRefs.isSpectating && gameRefs.spectatingPlayerId
        ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
        : undefined;
    const obs =
      specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerVisualPosition;

    const distToObs = Math.hypot(rp.currentPos.x - obs.x, rp.currentPos.z - obs.z);
    // PvP Night Vision: 26m during Day; at Night 12m if dark, 24m if opponent carries a lit Torch!
    const pvpMaxVision = gameRefs.isNight
      ? rp.torchActive
        ? PVP_VISION_RANGE_NIGHT_TORCH
        : PVP_VISION_RANGE_NIGHT_DARK
      : PVP_VISION_RANGE_DAY;
    const streamCullR = getStreamConfig(store.graphicsQuality, IS_MOBILE_TOUCH).entityCullRadius + 8;
    const inVisionRange =
      isSpectatedSelf ||
      (isPvp ? distToObs <= pvpMaxVision : distToObs <= streamCullR);
    const canSeeBush =
      isSpectatedSelf ||
      canObserverSeeTarget(
        obs.x,
        obs.z,
        rp.currentPos.x,
        rp.currentPos.z,
        rp.stealthBroken,
        Boolean(rp.inStealth)
      );
    const canSee = (!isPvp || !isDead) && inVisionRange && canSeeBush;
    groupRef.current.visible = canSee;

    const desiredPlateDisplay = canSee ? 'flex' : 'none';
    if (nameplateRef.current && nameplateRef.current.style.display !== desiredPlateDisplay) {
      lastCanSeeRef.current = canSee;
      nameplateRef.current.style.display = desiredPlateDisplay;
    }
    if (canSee !== plateMountedRef.current) {
      plateMountedRef.current = canSee;
      if (!canSee) {
        // Reset cached DOM refs so when <Html> remounts it always syncs fresh level/HP/badges
        lastHpPctRef.current = -1;
        lastHpToneRef.current = '';
        lastLowHpRef.current = null;
        lastHpTextRef.current = '';
        lastLvRef.current = -1;
        lastDownedTextRef.current = null;
      }
      setPlateMounted(canSee);
    }
    if (!canSee) return;

    // Sample terrain/water surface ONLY when visible and moved > 0.15m (zero per-frame river loops!)
    let remoteSwimming = false;
    let remoteElevY = 0;
    if (!isPvp) {
      const ss = lastSurfaceSampleRef.current;
      const sdx = rp.currentPos.x - ss.x;
      const sdz = rp.currentPos.z - ss.z;
      if (Number.isNaN(ss.x) || sdx * sdx + sdz * sdz > 0.0225) {
        const remoteSurface = evaluateLiveWorldSurface(rp.currentPos.x, rp.currentPos.z);
        ss.x = rp.currentPos.x;
        ss.z = rp.currentPos.z;
        ss.isSwimming = Boolean(remoteSurface?.isSwimming);
        ss.elevationY = remoteSurface?.elevationY ?? 0;
      }
      remoteSwimming = ss.isSwimming && !isDead && !isDowned;
      remoteElevY = ss.elevationY;
    }
    const targetRemoteOffsetY = remoteSwimming ? -0.58 : remoteElevY;
    surfaceOffsetYRef.current = THREE.MathUtils.damp(
      surfaceOffsetYRef.current,
      targetRemoteOffsetY,
      remoteElevY > 0.001 ? 28 : 16,
      dt
    );

    groupRef.current.position.set(
      rp.currentPos.x,
      rp.currentPos.y - (isDowned ? 1.18 : 0.86) + surfaceOffsetYRef.current,
      rp.currentPos.z
    );
    slerpYaw(groupRef.current.quaternion, rp.currentYaw, 16, dt);

    const velSpeed = Math.hypot(netVel.x, netVel.y);
    const corrSpeed =
      Math.hypot(rp.currentPos.x - prevX, rp.currentPos.z - prevZ) / Math.max(0.001, dt);
    const moved = Math.max(velSpeed, corrSpeed * 0.78);

    if (rp.isAttacking) {
      attackCycleRef.current = (attackCycleRef.current + dt / 0.3) % 1;
    } else {
      attackCycleRef.current = 0;
    }

    if (rp.isDodging) {
      dodgeCycleRef.current = Math.min(1, dodgeCycleRef.current + dt / 0.25);
    } else {
      dodgeCycleRef.current = 0;
    }

    if (rp.usingBow) {
      bowDrawRef.current = Math.min(1, bowDrawRef.current + dt / 0.26);
    } else {
      bowDrawRef.current = 0;
    }

    const animIn = animInputRef.current;
    animIn.state = isDead
      ? 'DEAD'
      : rp.isDodging
      ? 'DODGE'
      : rp.isAttacking || rp.usingBow
      ? 'ATTACK'
      : moved > 0.45
      ? 'RUN'
      : 'IDLE';
    animIn.speedRatio = moved / 6.0;
    animIn.attackProgress = attackCycleRef.current;
    animIn.comboStep = rp.comboStep;
    animIn.usingBow = rp.usingBow;
    animIn.bowDrawProgress = bowDrawRef.current;
    animIn.bowReleaseProgress = 0;
    animIn.dodgeProgress = dodgeCycleRef.current;
    animIn.hurtFlash = rp.hurtFlash;
    animIn.isStealthed = Boolean(rp.inStealth) && !rp.stealthBroken;
    animIn.isSwimming = remoteSwimming;
    animIn.isSpawnProtected = rp.isSpawnProtected;
    animIn.isDowned = isDowned;
    animIn.torchActive = rp.torchActive && !isDead;
    animIn.torchStrength = rp.torchActive ? 1 : 0;

    const wantTorchLight = canSee && rp.torchActive && !isDead && distToObs <= 34;
    if (wantTorchLight !== torchMountedRef.current) {
      torchMountedRef.current = wantTorchLight;
      setTorchLightMounted(wantTorchLight);
    }
    if (torchLightRef.current) {
      const nextIntensity = THREE.MathUtils.damp(
        torchLightRef.current.intensity,
        wantTorchLight ? 54 : 0,
        10,
        dt
      );
      torchLightRef.current.intensity = nextIntensity;
      torchLightRef.current.visible = nextIntensity > 0.15;
    }

    if (hpBarRef.current) {
      const pct = Math.round(Math.max(0, Math.min(100, (rp.hp / Math.max(1, rp.maxHp)) * 100)));
      if (pct !== lastHpPctRef.current) {
        lastHpPctRef.current = pct;
        hpBarRef.current.style.width = `${pct}%`;
      }
      const nextTone = isPvp
        ? pct <= 25
          ? 'linear-gradient(90deg, #991b1b, #ef4444, #fda4af)'
          : 'linear-gradient(90deg, #dc2626, #fb7185)'
        : pct <= 25
        ? 'linear-gradient(90deg, #b91c1c, #ef4444, #fb7185)'
        : pct <= 35
        ? 'linear-gradient(90deg, #c2410c, #f97316, #fb923c)'
        : pct <= 60
        ? 'linear-gradient(90deg, #d97706, #f59e0b, #facc15)'
        : 'linear-gradient(90deg, #059669, #10b981, #a3e635)';
      if (nextTone !== lastHpToneRef.current) {
        lastHpToneRef.current = nextTone;
        hpBarRef.current.style.background = nextTone;
      }
      const isCritLow = pct <= 25 && rp.hp > 0 && !isDowned;
      if (isCritLow !== lastLowHpRef.current) {
        lastLowHpRef.current = isCritLow;
        hpBarRef.current.classList.toggle('animate-hp-critical', isCritLow);
      }
    }
    if (hpTextRef.current) {
      const nextTxt = `${Math.max(0, Math.ceil(rp.hp))}/${rp.maxHp}`;
      if (nextTxt !== lastHpTextRef.current) {
        lastHpTextRef.current = nextTxt;
        hpTextRef.current.textContent = nextTxt;
      }
    }
    if (lvSpanRef.current) {
      const nextLvTxt = `LV.${rp.level}`;
      if (lvSpanRef.current.textContent !== nextLvTxt) {
        lastLvRef.current = rp.level;
        lvSpanRef.current.textContent = nextLvTxt;
      }
    }
    if (downedBadgeRef.current) {
      const nextDowned = isDowned
        ? `🆘 CHỜ CỨU ${rp.downedRemainingSec.toFixed(0)}s • Giữ F`
        : '';
      if (nextDowned !== lastDownedTextRef.current) {
        lastDownedTextRef.current = nextDowned;
        if (nextDowned) {
          downedBadgeRef.current.style.display = 'flex';
          downedBadgeRef.current.textContent = nextDowned;
        } else {
          downedBadgeRef.current.style.display = 'none';
        }
      }
    }
  });

  return (
    <group ref={groupRef}>
      {torchLightMounted && (
        <pointLight
          ref={torchLightRef}
          position={[0, 2.7, 0]}
          color="#ff9b3d"
          intensity={54}
          distance={22}
          decay={1.28}
        />
      )}
      <WardenModel
        cloakColor={meta.cloakColor}
        characterSkinUrl={(() => {
          const st = useCharacterStore.getState();
          const metaExt = meta as unknown as { skinId?: string; gender?: string };
          const sk = metaExt.skinId ? st.skins.find((s) => s.id === metaExt.skinId) : null;
          return resolveSkinModelUrlForGender(sk, metaExt.gender || 'MALE') || null;
        })()}
        skinVfx={(() => {
          const st = useCharacterStore.getState();
          const skinId = (meta as unknown as { skinId?: string }).skinId;
          const sk = skinId ? st.skins.find((s) => s.id === skinId) : null;
          return sk?.skinVfx ?? null;
        })()}
        meleeColor={weaponVisual.meleeColor}
        meleeType={weaponVisual.meleeType}
        meleeRarity={weaponVisual.meleeRarity}
        meleeModelUrl={weaponVisual.meleeModelUrl || remoteMeleeDef?.modelUrl || remoteMeleeDef?.defaultModelPath || null}
        meleeScale={remoteMeleeDef?.transform?.defaultScale ?? 1.0}
        meleeAmbientVfx={remoteMeleeDef?.ambientVfx ?? null}
        bowColor={weaponVisual.bowColor}
        bowType={remoteBowDef?.weaponClass ?? 'BOW'}
        bowRarity={remoteBowDef?.rarity ?? 'COMMON'}
        bowModelUrl={weaponVisual.bowModelUrl || remoteBowDef?.modelUrl || remoteBowDef?.defaultModelPath || null}
        bowScale={remoteBowDef?.transform?.defaultScale ?? 1.0}
        bowAmbientVfx={remoteBowDef?.ambientVfx ?? null}
        castShadows={!IS_MOBILE_TOUCH}
        animInputRef={animInputRef}
      />

      {plateMounted && (
        <Html position={[0, IS_MOBILE_TOUCH ? 2.72 : 2.52, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div
          ref={nameplateRef}
          className={`flex flex-col items-center gap-0.5 select-none -translate-y-1/2 ${
            IS_MOBILE_TOUCH ? 'pb-2.5' : 'pb-1.5'
          }`}
        >
          <div
            className={`flex items-center gap-1 rounded-md bg-stone-950/85 border border-stone-700/80 font-semibold text-stone-100 whitespace-nowrap shadow ${
              IS_MOBILE_TOUCH ? 'px-1.5 py-0.5 text-[8px]' : 'px-2 py-0.5 text-[10px]'
            }`}
          >
            <span
              className={IS_MOBILE_TOUCH ? 'w-1.5 h-1.5 rounded-full inline-block' : 'w-2 h-2 rounded-full inline-block'}
              style={{ backgroundColor: meta.cloakColor }}
            />
            <span ref={lvSpanRef} className="text-amber-300 font-bold">
              LV.{rpInitial?.level ?? meta.level}
            </span>
            <span>{meta.name}</span>
            {meta.isHost && <span className="text-amber-400">★</span>}
          </div>
          <div
            className={`rounded-full bg-stone-950/90 border border-stone-700 overflow-hidden relative ${
              IS_MOBILE_TOUCH ? 'w-14 h-1.5' : 'w-20 h-2'
            }`}
          >
            <div
              ref={hpBarRef}
              className="h-full transition-[width] duration-100"
              style={{
                width: `${Math.max(0, Math.min(100, (meta.hp / Math.max(1, meta.maxHp)) * 100))}%`,
                background: isPvp
                  ? 'linear-gradient(90deg, #dc2626, #fb7185)'
                  : 'linear-gradient(90deg, #059669, #10b981, #a3e635)',
              }}
            />
          </div>
          {isPvp && (
            <span
              ref={hpTextRef}
              className={`font-bold text-rose-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] leading-none ${
                IS_MOBILE_TOUCH ? 'text-[7.5px]' : 'text-[9px]'
              }`}
            >
              {meta.hp}/{meta.maxHp}
            </span>
          )}
          <div
            ref={downedBadgeRef}
            style={{ display: 'none' }}
            className="mt-0.5 px-2.5 py-0.5 rounded-full bg-rose-600/95 border-2 border-amber-300 text-[10px] font-extrabold text-amber-50 whitespace-nowrap animate-pulse shadow-[0_0_12px_rgba(244,63,94,0.85)]"
          >
            🆘 CHỜ CỨU • Giữ F
          </div>
        </div>
      </Html>
      )}
    </group>
  );
}, (prev, next) =>
  prev.isPvp === next.isPvp &&
  prev.meta.id === next.meta.id &&
  prev.meta.name === next.meta.name &&
  prev.meta.cloakColor === next.meta.cloakColor &&
  prev.meta.isHost === next.meta.isHost
);

export function RemotePlayers() {
  const mode = useGameStore((s) => s.mode);
  const roomPlayers = useGameStore((s) => s.roomPlayers);
  const myPlayerId = useGameStore((s) => s.myPlayerId);

  if (mode !== 'COOP' && mode !== 'PVP') return null;

  const isPvp = mode === 'PVP';
  const remotes = roomPlayers.filter((p) => p.id !== myPlayerId);
  return (
    <group>
      {remotes.map((meta) => (
        <RemoteWarden key={meta.id} meta={meta} isPvp={isPvp} />
      ))}
    </group>
  );
}
