import { memo, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Compass,
  Copy,
  Crosshair,
  Crown,
  Droplets,
  Eye,
  EyeOff,
  Flame,
  FlaskConical,
  Gauge,
  Globe,
  Hammer,
  HeartPulse,
  Leaf,
  LogOut,
  Maximize2,
  MessageCircle,
  Moon,
  Pause,
  Send,
  Shield,
  ShieldAlert,
  Skull,
  Sparkles,
  Sun,
  Sword,
  Swords,
  Users,
  Video,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { PVP_MAX_LEVEL, useGameStore } from '../../store/useGameStore';
import { gameRefs } from '../../store/gameRefs';
import { RARITY_COLORS } from '../../data/weapons';
import {
  getActivePlayerWeaponArt,
  getWeaponDisplayName,
  PERK_CATALOG,
  TACTICAL_ITEM_META,
} from '../../data/perks';
import { DIFFICULTY_META } from '../../data/difficulty';
import { buildOpenWorldPortals } from '../../data/portals';
import { getActiveAuthUser } from '../../net/dbClient';
import {
  canObserverSeeTarget,
  getActiveBossArenas,
  getActiveBushes,
  getActiveForgeAltars,
  getActiveMudPuddles,
  getActiveWorldHalfSize,
  isPointInSpecificBossArena,
  ZONE_LABELS,
} from '../../data/worldLayout';
import { multiplayerClient } from '../../net/multiplayerClient';
import { soundEngine } from '../../utils/audio';
import { getGraphicsConfig } from '../../utils/graphicsQuality';
import {
  PERK_TEXT_I18N,
  TACTICAL_TEXT_I18N,
  tr,
  WEAPON_ART_TEXT_I18N,
  ZONE_LABELS_I18N,
} from '../../i18n/translations';
import { toggleFullscreen, useMobileEnv } from '../../utils/mobile';

const PVP_MINIMAP_VISION_RANGE_DAY = 26;
const PVP_MINIMAP_VISION_RANGE_NIGHT_DARK = 12;
const PVP_MINIMAP_VISION_RANGE_NIGHT_TORCH = 24;

function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

function Minimap({ compact = false, targetFps = 15 }: { compact?: boolean; targetFps?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = compact ? 84 : 120;

  useEffect(() => {
    let rafId = 0;
    let lastDrawAt = 0;
    const minIntervalMs = 1000 / Math.max(8, targetFps);

    const draw = (ts: number) => {
      rafId = requestAnimationFrame(draw);
      if (document.hidden || ts - lastDrawAt < minIntervalMs) return;
      lastDrawAt = ts;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const halfSize = getActiveWorldHalfSize();
          const worldSpan = halfSize * 2;
          const toMap = (wx: number, wz: number): [number, number] => [
            ((wx + halfSize) / worldSpan) * w,
            ((wz + halfSize) / worldSpan) * h,
          ];

          ctx.clearRect(0, 0, w, h);

          // Meadow background
          ctx.fillStyle = '#1f3a1f';
          ctx.fillRect(0, 0, w, h);

          const store = useGameStore.getState();
          const isPvp = store.mode === 'PVP';

          // Multi-Boss Spirit Shrine Arenas (1–3 arenas depending on player count)
          const arenas = store.bossArenas.length > 0 ? store.bossArenas : getActiveBossArenas();
          for (let i = 0; i < arenas.length; i++) {
            const arena = arenas[i];
            const bossEntry = store.bosses.find((b) => b.id === arena.arenaId);
            const isCleared = Boolean(bossEntry?.defeated || arena.isCleared);
            const isAwakened = Boolean(bossEntry?.active && !isCleared);
            const [sx, sz] = toMap(arena.center[0], arena.center[1]);
            const shrinePxR = Math.max(9, (arena.radius / worldSpan) * w);
            ctx.beginPath();
            ctx.arc(sx, sz, shrinePxR, 0, Math.PI * 2);
            ctx.fillStyle = isCleared
              ? 'rgba(250, 204, 21, 0.34)'
              : isAwakened
              ? 'rgba(239, 68, 68, 0.36)'
              : 'rgba(148, 163, 184, 0.24)';
            ctx.fill();
            ctx.strokeStyle = isCleared ? '#facc15' : isAwakened ? '#f87171' : '#94a3b8';
            ctx.lineWidth = isCleared || isAwakened ? 1.4 : 1.1;
            ctx.stroke();
          }

          if (!isPvp) {
            // Road center line
            ctx.beginPath();
            for (let z = 30; z >= -15; z -= 3) {
              const roadX =
                Math.sin(z * 0.13 + 0.4) *
                5.2 *
                Math.max(0, Math.min(1, (24 - z) / 8)) *
                Math.max(0, Math.min(1, (z + 15) / 7));
              const [rx, rz] = toMap(roadX, z);
              if (z === 30) ctx.moveTo(rx, rz);
              else ctx.lineTo(rx, rz);
            }
            ctx.strokeStyle = 'rgba(200, 157, 102, 0.65)';
            ctx.lineWidth = 4;
            ctx.stroke();
          }

          // Dynamic Stealth Bushes on Minimap
          for (const b of getActiveBushes()) {
            const [bx, bz] = toMap(b.x, b.z);
            ctx.beginPath();
            ctx.arc(bx, bz, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(22, 101, 52, 0.85)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }

          // Natural Mud Puddles on Minimap (sized proportionally to each puddle's actual radius!)
          for (const m of getActiveMudPuddles()) {
            const [mx, mz] = toMap(m.x, m.z);
            const rPx = Math.max(1.8, (m.radius / worldSpan) * w * 1.15);
            ctx.beginPath();
            ctx.arc(mx, mz, rPx, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(92, 64, 42, 0.85)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(180, 130, 82, 0.6)';
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }

          // Ancient Forge Altars on Minimap (warm orange diamond)
          for (const fa of getActiveForgeAltars()) {
            const [fx, fz] = toMap(fa.x, fa.z);
            ctx.save();
            ctx.translate(fx, fz);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#f97316';
            ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 0.9;
            ctx.strokeRect(-2.6, -2.6, 5.2, 5.2);
            ctx.restore();
          }

          // Wind Shrines on Minimap (cyan ring)
          for (const ws of store.windShrines) {
            const [wx, wz] = toMap(ws.x, ws.z);
            ctx.beginPath();
            ctx.arc(wx, wz, 2.4, 0, Math.PI * 2);
            ctx.fillStyle = performance.now() >= ws.cooldownUntil ? '#38bdf8' : '#475569';
            ctx.fill();
          }

          // Unopened PvP Airdrop Chests on Minimap (glowing gold/purple Star!)
          for (const ac of store.airdropChests) {
            if (ac.opened) continue;
            const [ax, az] = toMap(ac.x, ac.z);
            ctx.save();
            ctx.translate(ax, az);
            ctx.beginPath();
            for (let s = 0; s < 5; s++) {
              const a1 = (s * 4 * Math.PI) / 5 - Math.PI / 2;
              const px = Math.cos(a1) * 5.2;
              const py = Math.sin(a1) * 5.2;
              if (s === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = '#fef08a';
            ctx.fill();
            ctx.strokeStyle = '#a855f7';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.restore();
          }

          // Determine observer (follows spectated player in Spectator Mode)
          const specTarget =
            gameRefs.isSpectating && gameRefs.spectatingPlayerId
              ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
              : undefined;
          const obs = specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerPosition;

          // Living visible enemies (hidden if inside a stealth bush out of reveal range)
          for (const enemy of store.enemies) {
            if (enemy.state === 'DEAD') continue;
            const ep = gameRefs.enemyPositions.get(enemy.id);
            const wx = ep ? ep.x : enemy.position[0];
            const wz = ep ? ep.z : enemy.position[2];
            if (!canObserverSeeTarget(obs.x, obs.z, wx, wz)) continue;
            const [ex, ez] = toMap(wx, wz);
            ctx.beginPath();
            ctx.arc(ex, ez, 2.3, 0, Math.PI * 2);
            ctx.fillStyle =
              enemy.kind === 'WOLF' ? '#c084fc' : enemy.kind === 'WISP' ? '#22d3ee' : '#f43f5e';
            ctx.fill();
          }

          // Multi-Boss Arena Markers: Red Skull when Boss is alive, Golden Lantern when cleared!
          const showNumerals = arenas.length > 1;
          for (let i = 0; i < arenas.length; i++) {
            const arena = arenas[i];
            const bossEntry = store.bosses.find((b) => b.id === arena.arenaId);
            const isCleared = Boolean(bossEntry?.defeated || arena.isCleared);
            if (isCleared) {
              // Golden Spirit Lantern icon at arena center
              const [lx, lz] = toMap(arena.center[0], arena.center[1]);
              ctx.save();
              ctx.translate(lx, lz);
              ctx.beginPath();
              ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
              ctx.fill();
              ctx.beginPath();
              ctx.moveTo(0, -4.2);
              ctx.lineTo(3.1, 0);
              ctx.lineTo(0, 4.2);
              ctx.lineTo(-3.1, 0);
              ctx.closePath();
              ctx.fillStyle = '#fef08a';
              ctx.fill();
              ctx.strokeStyle = '#d97706';
              ctx.lineWidth = 1.1;
              ctx.stroke();
              ctx.restore();
            } else {
              // Crimson Boss Skull marker at live Boss position
              const livePos = gameRefs.bossPositions.get(arena.arenaId);
              const bxWorld = livePos ? livePos.x : bossEntry?.position[0] ?? arena.center[0];
              const bzWorld = livePos ? livePos.z : bossEntry?.position[2] ?? arena.center[1];
              const [bx, bz] = toMap(bxWorld, bzWorld);
              ctx.save();
              ctx.translate(bx, bz);
              // Skull cranium
              ctx.beginPath();
              ctx.arc(0, -0.5, 4.3, 0, Math.PI * 2);
              ctx.fillStyle = bossEntry?.active ? '#dc2626' : '#ef4444';
              ctx.fill();
              ctx.strokeStyle = '#fef08a';
              ctx.lineWidth = 1.1;
              ctx.stroke();
              // Two dark eye sockets for crisp skull silhouette
              ctx.fillStyle = '#1c1917';
              ctx.fillRect(-2.1, -1.6, 1.4, 1.4);
              ctx.fillRect(0.7, -1.6, 1.4, 1.4);
              // Jaw notches
              ctx.fillStyle = '#fef08a';
              ctx.fillRect(-1.5, 1.4, 3.0, 1.2);
              if (showNumerals) {
                ctx.font = 'bold 7px monospace';
                ctx.textAlign = 'center';
                ctx.fillStyle = '#fef08a';
                ctx.fillText(arena.romanNumeral, 0, -6.2);
              }
              ctx.restore();
            }
          }

          // Unlocked Open World Teleport Portals (glowing cyan diamonds)
          if (!isPvp && !store.tutorialMode) {
            const portals = buildOpenWorldPortals(
              store.mode,
              store.tutorialMode,
              arenas,
              store.bosses,
              store.unlockedPortals
            );
            for (let i = 0; i < portals.length; i++) {
              const pt = portals[i];
              if (!pt.visibleInWorld) continue;
              const [px, pz] = toMap(pt.x, pt.z);
              ctx.save();
              ctx.translate(px, pz);
              ctx.beginPath();
              ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
              ctx.fill();
              ctx.beginPath();
              ctx.moveTo(0, -3.6);
              ctx.lineTo(3.2, 0);
              ctx.lineTo(0, 3.6);
              ctx.lineTo(-3.2, 0);
              ctx.closePath();
              ctx.fillStyle = pt.isHub ? '#7dd3fc' : pt.accentColor || '#38bdf8';
              ctx.fill();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.0;
              ctx.stroke();
              ctx.restore();
            }
          }

          // Remote players (teammates in Co-op, visible living rivals within vision in PvP)
          for (const rp of gameRefs.remotePlayers.values()) {
            if (isPvp && (!rp.alive || rp.hp <= 0)) continue;
            const isSpecSelf =
              gameRefs.isSpectating && gameRefs.spectatingPlayerId === rp.id;
            const dist = Math.hypot(rp.currentPos.x - obs.x, rp.currentPos.z - obs.z);
            const pvpVision = gameRefs.isNight
              ? rp.torchActive
                ? PVP_MINIMAP_VISION_RANGE_NIGHT_TORCH
                : PVP_MINIMAP_VISION_RANGE_NIGHT_DARK
              : PVP_MINIMAP_VISION_RANGE_DAY;
            if (isPvp && !isSpecSelf && dist > pvpVision) continue;
            if (
              !isSpecSelf &&
              !canObserverSeeTarget(
                obs.x,
                obs.z,
                rp.currentPos.x,
                rp.currentPos.z,
                rp.stealthBroken
              )
            ) {
              continue;
            }
            const [tx, tz] = toMap(rp.currentPos.x, rp.currentPos.z);
            const isRpDowned = !isPvp && Boolean(rp.isDowned || rp.playerState === 'DOWNED');
            if (isRpDowned) {
              // Blinking expanding SOS rescue ring on Minimap so teammates spot downed allies immediately
              const tNow = performance.now();
              const blinkPhase = (tNow * 0.004) % 1;
              const blinkOn = Math.floor(tNow / 260) % 2 === 0;
              ctx.beginPath();
              ctx.arc(tx, tz, 4.2 + blinkPhase * 7.5, 0, Math.PI * 2);
              ctx.strokeStyle = `rgba(244, 63, 94, ${(1 - blinkPhase) * 0.95})`;
              ctx.lineWidth = 1.6;
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(tx, tz, 4.0, 0, Math.PI * 2);
              ctx.fillStyle = blinkOn ? '#fb7185' : '#fde047';
              ctx.fill();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.3;
              ctx.stroke();
            } else {
              ctx.beginPath();
              ctx.arc(tx, tz, isSpecSelf ? 3.8 : 3.2, 0, Math.PI * 2);
              ctx.fillStyle = isSpecSelf ? '#fef08a' : rp.cloakColor;
              ctx.fill();
              ctx.strokeStyle = isSpecSelf ? '#1c1917' : isPvp ? '#fda4af' : '#ffffff';
              ctx.lineWidth = 1.2;
              ctx.stroke();
            }
          }

          // Local living player marker
          if (!gameRefs.isSpectating) {
            const [px, pz] = toMap(gameRefs.playerPosition.x, gameRefs.playerPosition.z);
            ctx.beginPath();
            ctx.arc(px, pz, 3.8, 0, Math.PI * 2);
            ctx.fillStyle = '#fef08a';
            ctx.fill();
            ctx.strokeStyle = '#1c1917';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          // Toxic Fog Safe-Zone Overlay on Minimap in PvP Mode
          if (isPvp && store.pvpFog.active) {
            const [fcx, fcz] = toMap(store.pvpFog.centerX, store.pvpFog.centerZ);
            const rPx = Math.max(0, (store.pvpFog.radius / worldSpan) * w);
            const nextRPx = Math.max(0, (store.pvpFog.nextRadius / worldSpan) * w);

            // Pale toxic poison-green cloud overlay outside the safe zone using even-odd fill
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, w, h);
            if (rPx > 0.5) {
              ctx.arc(fcx, fcz, rPx, 0, Math.PI * 2);
            }
            ctx.fillStyle = 'rgba(74, 222, 128, 0.30)';
            ctx.fill('evenodd');
            ctx.restore();

            // Next target circle (dashed white)
            if (nextRPx > 1 && Math.abs(nextRPx - rPx) > 1.5) {
              ctx.save();
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.arc(fcx, fcz, nextRPx, 0, Math.PI * 2);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
              ctx.lineWidth = 1;
              ctx.stroke();
              ctx.restore();
            }

            // Active Toxic Fog ring border
            if (rPx > 0.5) {
              ctx.beginPath();
              ctx.arc(fcx, fcz, rPx, 0, Math.PI * 2);
              ctx.strokeStyle = store.pvpFog.shrinking ? '#86efac' : '#4ade80';
              ctx.lineWidth = 1.8;
              ctx.stroke();
            }
          }
        }
      }
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [targetFps]);

  return (
    <div
      data-tour="minimap"
      className="relative rounded-xl overflow-hidden border-2 border-amber-500/45 bg-stone-950/80 shadow-lg"
    >
      <canvas ref={canvasRef} width={size} height={size} className="block" />
      <div className="absolute bottom-0.5 right-1 text-[8px] font-bold text-amber-200/80 tracking-widest">
        N ↑
      </div>
    </div>
  );
}

function PerfNetBadge({ compact = false }: { compact?: boolean }) {
  const mode = useGameStore((s) => s.mode);
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const language = useGameStore((s) => s.language);
  const [fps, setFps] = useState(60);
  const [wsPingMs, setWsPingMs] = useState<number | null>(null);
  const [httpPingMs, setHttpPingMs] = useState<number | null>(null);
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const isMulti = mode === 'COOP' || mode === 'PVP';

  useEffect(() => {
    let lastFrames = gameRefs.renderedFrameCount;
    let lastTime = performance.now();

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const id = setInterval(() => {
      const now = performance.now();
      const dtSec = Math.max(0.1, (now - lastTime) / 1000);
      const curFrames = gameRefs.renderedFrameCount;
      const measured = Math.round((curFrames - lastFrames) / dtSec);
      lastFrames = curFrames;
      lastTime = now;
      setFps((prev) => (prev === measured ? prev : measured));
      setWsPingMs((prev) =>
        prev === gameRefs.networkPingMs ? prev : gameRefs.networkPingMs
      );
    }, 500);

    return () => {
      clearInterval(id);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // In Solo mode, probe lightweight origin HTTP RTT every 3s so live Ping is always shown on screen.
  useEffect(() => {
    if (isMulti) return;
    let cancelled = false;
    const probe = async () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setHttpPingMs(null);
        return;
      }
      const start = performance.now();
      try {
        await fetch(`${window.location.origin}/?ping=${Date.now()}`, {
          method: 'HEAD',
          cache: 'no-store',
        });
        if (!cancelled) {
          const rtt = Math.max(1, Math.round(performance.now() - start));
          setHttpPingMs((prev) => (prev !== null ? Math.round(prev * 0.4 + rtt * 0.6) : rtt));
        }
      } catch {
        if (!cancelled) setHttpPingMs(null);
      }
    };
    void probe();
    const timer = setInterval(() => {
      void probe();
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isMulti]);

  const fpsColor =
    fps >= 45 ? 'text-emerald-300' : fps >= 28 ? 'text-amber-300' : 'text-rose-400';

  const activePingMs = isMulti ? wsPingMs : httpPingMs;
  let netColor = 'text-emerald-300';
  let netText = tr(language, 'Ổn định', 'Online');
  let showOffIcon = false;

  if (!online) {
    netColor = 'text-rose-400';
    netText = 'Offline';
    showOffIcon = true;
  } else if (isMulti) {
    if (connectionStatus === 'CONNECTED') {
      if (activePingMs !== null) {
        netColor =
          activePingMs < 80
            ? 'text-emerald-300'
            : activePingMs <= 160
            ? 'text-amber-300'
            : 'text-rose-400';
        netText = `Ping ${activePingMs}ms`;
      } else {
        netColor = 'text-emerald-300';
        netText = 'Ping ...';
      }
    } else if (connectionStatus === 'CONNECTING') {
      netColor = 'text-amber-300 animate-pulse';
      netText = 'Ping ...';
    } else {
      netColor = 'text-rose-400';
      netText = tr(language, 'Mất mạng', 'Lost');
      showOffIcon = true;
    }
  } else if (activePingMs !== null) {
    netColor =
      activePingMs < 80
        ? 'text-emerald-300'
        : activePingMs <= 160
        ? 'text-amber-300'
        : 'text-rose-400';
    netText = `Ping ${activePingMs}ms`;
  } else {
    netColor = 'text-sky-300';
    netText = 'Ping --';
  }

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-lg bg-stone-950/85 border border-amber-500/35 shadow-md font-mono font-bold ${
        compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'
      }`}
    >
      <span className={fpsColor}>{fps} FPS</span>
      <span className="text-stone-600">|</span>
      <span className={`inline-flex items-center gap-1 ${netColor}`}>
        {showOffIcon ? (
          <WifiOff className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        ) : (
          <Wifi className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        )}
        <span>{netText}</span>
      </span>
    </div>
  );
}

function RoomChatBox({ compact = false, inline = false }: { compact?: boolean; inline?: boolean }) {
  const mode = useGameStore((s) => s.mode);
  const roomCode = useGameStore((s) => s.roomCode);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const language = useGameStore((s) => s.language);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [unread, setUnread] = useState(0);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const seenCountRef = useRef(chatMessages.length);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isMultiRoom = (mode === 'COOP' || mode === 'PVP') && Boolean(roomCode);

  // Track unread count when collapsed & auto-scroll when expanded
  useEffect(() => {
    if (!isMultiRoom) {
      seenCountRef.current = 0;
      setUnread(0);
      setOpen(false);
      return;
    }
    if (open) {
      seenCountRef.current = chatMessages.length;
      setUnread(0);
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    } else if (chatMessages.length > seenCountRef.current) {
      const added = chatMessages.slice(seenCountRef.current);
      const fromOthers = added.filter((m) => m.senderId !== myPlayerId).length;
      if (fromOthers > 0) {
        setUnread((u) => Math.min(99, u + fromOthers));
      }
      seenCountRef.current = chatMessages.length;
    } else {
      seenCountRef.current = chatMessages.length;
    }
  }, [chatMessages, open, isMultiRoom, myPlayerId]);

  // Periodically refresh timestamp so faded recent-message toasts expire smoothly
  useEffect(() => {
    if (!isMultiRoom || open || chatMessages.length === 0) return;
    const id = setInterval(() => setNowTs(Date.now()), 2000);
    return () => clearInterval(id);
  }, [isMultiRoom, open, chatMessages.length]);

  // Focus input when opened
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      inputRef.current?.focus();
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    }, 20);
    return () => clearTimeout(t);
  }, [open]);

  // PC shortcut: press Enter when no modal/input is active to open & focus room chat
  useEffect(() => {
    if (!isMultiRoom || compact) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) {
        return;
      }
      const st = useGameStore.getState();
      if (
        !st.started ||
        st.pauseOpen ||
        st.forgeOpen ||
        st.inventoryOpen ||
        st.pendingPerkChoices.length > 0
      ) {
        return;
      }
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMultiRoom, compact]);

  if (!isMultiRoom) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    multiplayerClient.sendChatMessage(trimmed);
    setDraft('');
    if (compact) {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const recentToasts = chatMessages
    .filter((m) => nowTs - m.createdAt < 14000)
    .slice(compact ? -2 : -4);

  if (compact) {
    return (
      <>
        {/* Collapsed mobile bottom-center pill + non-blocking recent message strip */}
        {!open && (
          <div className="fixed bottom-2 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1 pointer-events-none max-w-[230px]">
            {recentToasts.length > 0 && (
              <div className="w-full flex flex-col gap-0.5 items-center">
                {recentToasts.map((m) => (
                  <div
                    key={m.id}
                    className="max-w-full px-2 py-0.5 rounded-md bg-stone-950/78 border border-amber-500/25 text-[10px] leading-tight text-stone-100 truncate shadow"
                  >
                    <span
                      className="font-bold mr-1"
                      style={{ color: m.cloakColor || '#fbbf24' }}
                    >
                      {m.senderName}:
                    </span>
                    <span>{m.text}</span>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="pointer-events-auto relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-950/88 active:scale-95 border border-amber-500/55 text-amber-200 text-[10px] font-bold shadow-lg"
            >
              <MessageCircle className="w-3.5 h-3.5 text-amber-300" />
              <span>{tr(language, 'Chat phòng', 'Room Chat')}</span>
              {unread > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-stone-950 text-[9px] font-extrabold leading-tight">
                  {unread}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Expanded mobile compact chat overlay positioned near top so mobile keyboard never covers it */}
        {open && (
          <div className="fixed top-9 left-1/2 -translate-x-1/2 z-40 w-[310px] max-w-[90vw] pointer-events-auto rounded-xl bg-[#16100c]/95 border-2 border-amber-500/60 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-amber-700/40 bg-stone-950/80">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
                <MessageCircle className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {tr(language, 'Chat Phòng', 'Room Chat')} • {roomCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-0.5 rounded-md text-stone-400 hover:text-amber-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              ref={listRef}
              className="max-h-28 overflow-y-auto px-2.5 py-1.5 space-y-1 text-[11px]"
            >
              {chatMessages.length === 0 ? (
                <div className="text-stone-400 italic text-[10px] text-center py-2">
                  {tr(language, 'Chưa có tin nhắn nào trong phòng...', 'No messages in room yet...')}
                </div>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="leading-snug break-words text-stone-100">
                    <span
                      className="inline-block w-2 h-2 rounded-full mr-1 align-middle"
                      style={{ backgroundColor: m.cloakColor || '#fbbf24' }}
                    />
                    <span
                      className="font-bold mr-1"
                      style={{ color: m.senderId === myPlayerId ? '#fcd34d' : '#f5f5f4' }}
                    >
                      {m.senderName}:
                    </span>
                    <span className="text-stone-200">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-1.5 p-1.5 border-t border-amber-700/35 bg-stone-950/90"
            >
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setOpen(false);
                    inputRef.current?.blur();
                  }
                }}
                maxLength={140}
                placeholder={tr(language, 'Nhắn cho cả phòng...', 'Message the room...')}
                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-stone-900 border border-amber-700/45 text-xs text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-stone-950 font-bold text-xs flex items-center gap-1"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </>
    );
  }

  return (
    <div
      className={`${
        inline ? 'relative z-30' : 'fixed bottom-16 right-4 z-30'
      } w-60 lg:w-68 xl:w-72 flex flex-col items-end gap-1.5 pointer-events-none`}
    >
      {/* Collapsed recent chat preview feed so entire room sees messages immediately */}
      {!open && recentToasts.length > 0 && (
        <div className="w-full flex flex-col gap-1">
          {recentToasts.map((m) => (
            <div
              key={m.id}
              className="px-2.5 py-1 rounded-lg bg-stone-950/72 border border-amber-500/25 text-xs leading-snug text-stone-100 break-words shadow-md backdrop-blur-[1px]"
            >
              <span
                className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                style={{ backgroundColor: m.cloakColor || '#fbbf24' }}
              />
              <span
                className="font-bold mr-1"
                style={{ color: m.senderId === myPlayerId ? '#fcd34d' : '#fef3c7' }}
              >
                {m.senderName}:
              </span>
              <span className="text-stone-200">{m.text}</span>
            </div>
          ))}
        </div>
      )}

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-950/88 hover:bg-stone-900 border border-amber-500/50 text-amber-200 text-xs font-bold shadow-lg transition active:scale-95"
        >
          <MessageCircle className="w-3.5 h-3.5 text-amber-300" />
          <span>{tr(language, 'Chat phòng', 'Room Chat')}</span>
          <span className="text-[10px] font-mono text-stone-400">[Enter]</span>
          {unread > 0 && (
            <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-amber-500 text-stone-950 text-[10px] font-extrabold leading-tight">
              {unread}
            </span>
          )}
        </button>
      ) : (
        <div className="w-full pointer-events-auto rounded-xl bg-[#16100c]/94 border-2 border-amber-500/55 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-amber-700/40 bg-stone-950/85">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
              <MessageCircle className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {tr(language, 'Chat Phòng', 'Room Chat')} •{' '}
                <span className="font-mono text-amber-300">{roomCode}</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              title={tr(language, 'Thu gọn (ESC)', 'Collapse (ESC)')}
              className="p-0.5 rounded-md text-stone-400 hover:text-amber-200 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div
            ref={listRef}
            className="max-h-40 overflow-y-auto px-3 py-2 space-y-1.5 text-xs"
          >
            {chatMessages.length === 0 ? (
              <div className="text-stone-400 italic text-[11px] text-center py-3">
                {tr(
                  language,
                  'Nhắn tin để cả phòng Co-op / PvP cùng thấy...',
                  'Send a message visible to everyone in the room...'
                )}
              </div>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="leading-snug break-words">
                  <span
                    className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                    style={{ backgroundColor: m.cloakColor || '#fbbf24' }}
                  />
                  <span
                    className="font-bold mr-1"
                    style={{ color: m.senderId === myPlayerId ? '#fcd34d' : '#fef3c7' }}
                  >
                    {m.senderName}:
                  </span>
                  <span className="text-stone-200">{m.text}</span>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1.5 p-2 border-t border-amber-700/35 bg-stone-950/90"
          >
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setOpen(false);
                  inputRef.current?.blur();
                }
              }}
              maxLength={140}
              placeholder={tr(language, 'Nhắn cho cả phòng... (Enter)', 'Message room... (Enter)')}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-stone-900 border border-amber-700/50 text-xs text-amber-50 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              title={tr(language, 'Gửi tin nhắn', 'Send message')}
              className="p-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-stone-950 font-bold transition"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function PartyPanel({ compact = false }: { compact?: boolean }) {
  const mode = useGameStore((s) => s.mode);
  const roomCode = useGameStore((s) => s.roomCode);
  const maxPlayers = useGameStore((s) => s.maxPlayers);
  const roomPlayers = useGameStore((s) => s.roomPlayers);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const roomNotice = useGameStore((s) => s.roomNotice);
  const language = useGameStore((s) => s.language);
  const [copied, setCopied] = useState(false);
  const [, setTick] = useState(0);

  // Refresh teammate HP bars at 5Hz in Co-op
  useEffect(() => {
    if (mode !== 'COOP') return;
    const id = setInterval(() => setTick((t) => (t + 1) % 1000), 200);
    return () => clearInterval(id);
  }, [mode]);

  if ((mode !== 'COOP' && mode !== 'PVP') || !roomCode) return null;

  const isPvp = mode === 'PVP';
  const teammates = roomPlayers.filter((p) => p.id !== myPlayerId);
  const aliveCount = roomPlayers.filter((p) => p.alive).length;

  const copyCode = () => {
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      className={`mt-1.5 bg-stone-950/90 border border-amber-500/35 rounded-xl shadow-xl space-y-1.5 ${
        compact ? 'w-48 p-2' : 'w-52 md:w-60 xl:w-72 p-2 xl:p-2.5'
      }`}
    >
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5">
          {isPvp ? (
            <Swords className="w-3.5 h-3.5 text-purple-300" />
          ) : (
            <Users className="w-3.5 h-3.5 text-amber-300" />
          )}
          <span className="font-mono font-bold text-amber-300 tracking-wider">{roomCode}</span>
          <span
            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
              isPvp
                ? 'bg-purple-500/25 text-purple-200'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {isPvp
              ? tr(language, `${aliveCount}/${roomPlayers.length} sống`, `${aliveCount}/${roomPlayers.length} alive`)
              : `${roomPlayers.length}/${maxPlayers}`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={copyCode}
            title="Copy mã phòng"
            className="pointer-events-auto p-1 rounded-md bg-stone-800/90 hover:bg-stone-700 text-stone-200 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => multiplayerClient.leaveRoom()}
            title="Rời phòng"
            className="pointer-events-auto p-1 rounded-md bg-stone-800/90 hover:bg-rose-900/90 text-stone-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isPvp ? (
        <div className="space-y-1">
          {roomPlayers.map((member) => {
            const isMe = member.id === myPlayerId;
            return (
              <div
                key={member.id}
                className={`flex items-center justify-between text-[11px] px-1.5 py-0.5 rounded ${
                  isMe ? 'bg-amber-500/12' : ''
                } ${!member.alive ? 'opacity-50 line-through' : ''}`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/50"
                    style={{ backgroundColor: member.cloakColor }}
                  />
                  <span className="font-semibold text-stone-100 truncate">
                    {member.name}
                    {isMe ? ' (Bạn)' : ''}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-stone-300 shrink-0">
                  <span className="text-emerald-300">{member.kills ?? 0}</span>/
                  <span className="text-rose-400">{member.deaths ?? 0}</span>/
                  <span className="text-sky-300">{member.assists ?? 0}</span>
                  <span className="text-purple-300 ml-1.5">• {member.mobKills ?? 0}Q</span>
                </span>
              </div>
            );
          })}
        </div>
      ) : teammates.length === 0 ? (
        <div className="text-[11px] text-stone-400">
          Chia sẻ mã <span className="font-mono text-amber-200 font-bold">{roomCode}</span> để mời
          thêm tối đa {maxPlayers - 1} đồng đội!
        </div>
      ) : (
        <div className="space-y-1.5">
          {teammates.map((member) => {
            const live = gameRefs.remotePlayers.get(member.id);
            const hp = live ? live.hp : member.hp;
            const maxHp = live ? live.maxHp : member.maxHp;
            const lv = live ? live.level : member.level;
            const isDowned = Boolean(live && (live.isDowned || live.playerState === 'DOWNED'));
            const isDead = !isDowned && (hp <= 0 || (live && !live.alive));
            const downedSec = live ? live.downedRemainingSec : 0;
            const pct = isDowned ? 0 : Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));

            return (
              <div
                key={member.id}
                className={`text-[11px] rounded-lg transition ${
                  isDowned
                    ? 'p-1.5 -mx-1 bg-rose-950/85 border border-rose-400/90 shadow-[0_0_12px_rgba(244,63,94,0.55)] animate-pulse'
                    : isDead
                    ? 'opacity-55'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 border ${
                        isDowned ? 'border-amber-300 animate-ping' : 'border-white/50'
                      }`}
                      style={{ backgroundColor: isDowned ? '#f43f5e' : member.cloakColor }}
                    />
                    <span className="font-semibold text-stone-100 truncate">{member.name}</span>
                    {member.isHost && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                  </div>
                  {isDowned ? (
                    <span className="px-1.5 py-0.2 rounded bg-rose-500/30 border border-amber-300/80 font-mono text-[9px] font-extrabold text-amber-200 shrink-0">
                      🆘 CỨU {downedSec.toFixed(0)}s
                    </span>
                  ) : isDead ? (
                    <span className="font-mono text-[9px] font-bold text-stone-400 shrink-0">
                      {tr(language, 'Đang hồi sinh...', 'Respawning...')}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-amber-200/90 shrink-0">
                      LV.{lv} • {hp}/{maxHp}
                    </span>
                  )}
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-900 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      isDowned
                        ? 'w-full bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500'
                        : 'bg-gradient-to-r from-emerald-500 to-lime-400'
                    }`}
                    style={{ width: isDowned ? '100%' : `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {roomNotice && (
        <div className="text-[10px] text-amber-200/80 border-t border-stone-800 pt-1.5 truncate">
          {roomNotice}
        </div>
      )}
    </div>
  );
}

function SpectatorDeck() {
  const roomPlayers = useGameStore((s) => s.roomPlayers);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const spectatingPlayerId = useGameStore((s) => s.spectatingPlayerId);
  const spectatorCameraMode = useGameStore((s) => s.spectatorCameraMode);
  const language = useGameStore((s) => s.language);
  const setSpectatingPlayer = useGameStore((s) => s.setSpectatingPlayer);
  const cycleSpectator = useGameStore((s) => s.cycleSpectator);
  const setSpectatorCameraMode = useGameStore((s) => s.setSpectatorCameraMode);
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 1000), 150);
    return () => clearInterval(id);
  }, []);

  const livingOthers = roomPlayers.filter((p) => p.id !== myPlayerId && p.alive);
  const currentMeta =
    livingOthers.find((p) => p.id === spectatingPlayerId) ?? livingOthers[0] ?? null;
  const liveTarget = currentMeta ? gameRefs.remotePlayers.get(currentMeta.id) : undefined;

  const hp = liveTarget ? Math.max(0, Math.ceil(liveTarget.hp)) : currentMeta?.hp ?? 0;
  const maxHp = liveTarget ? liveTarget.maxHp : currentMeta?.maxHp ?? 100;
  const level = liveTarget ? liveTarget.level : currentMeta?.level ?? 1;
  const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-2xl bg-stone-950/92 border-2 border-purple-500/60 rounded-2xl p-3.5 shadow-[0_12px_45px_rgba(0,0,0,0.75)] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/60 text-purple-200 text-[11px] font-bold uppercase tracking-wider">
            <Eye className="w-3.5 h-3.5" />
            {tr(language, 'Chế độ Khán Giả', 'Spectator Mode')}
          </span>
          {currentMeta ? (
            <div className="flex items-center gap-2 text-xs">
              <span
                className="w-3 h-3 rounded-full border border-white/70"
                style={{ backgroundColor: currentMeta.cloakColor }}
              />
              <span className="font-bold text-stone-100">{currentMeta.name}</span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono font-bold text-[10px]">
                LV.{level}
              </span>
              <span className="font-mono text-[11px] text-stone-300">
                KDA {currentMeta.kills}/{currentMeta.deaths}/{currentMeta.assists}
              </span>
            </div>
          ) : (
            <span className="text-xs text-stone-400">Đang chờ kết thúc trận đấu...</span>
          )}
        </div>

        {/* Camera Mode Switcher (Isometric vs Over-Shoulder POV) */}
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-stone-900 border border-stone-700 text-[11px]">
          <button
            type="button"
            onClick={() => setSpectatorCameraMode('ISOMETRIC')}
            className={`px-2.5 py-1 rounded-md font-bold flex items-center gap-1 transition ${
              spectatorCameraMode === 'ISOMETRIC'
                ? 'bg-purple-500 text-white'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            <Camera className="w-3 h-3" />
            Isometric
          </button>
          <button
            type="button"
            onClick={() => setSpectatorCameraMode('POV')}
            className={`px-2.5 py-1 rounded-md font-bold flex items-center gap-1 transition ${
              spectatorCameraMode === 'POV'
                ? 'bg-purple-500 text-white'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            <Video className="w-3 h-3" />
            Góc nhìn Sau vai (POV)
          </button>
        </div>
      </div>

      {/* Live HP Bar of currently spectated player */}
      {currentMeta && (
        <div className="flex items-center gap-2.5">
          <div className="flex-1 h-2.5 rounded-full bg-stone-900 border border-stone-700 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-red-600 via-rose-500 to-amber-400 transition-all duration-150"
              style={{ width: `${hpPct}%` }}
            />
          </div>
          <span className="font-mono text-xs font-bold text-rose-200 shrink-0">
            {hp} / {maxHp} HP
          </span>
        </div>
      )}

      {/* Living Players Selector + Prev/Next controls */}
      {livingOthers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-stone-800/90">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => cycleSpectator(-1)}
              className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-100 text-xs font-bold flex items-center gap-0.5 transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Trước
            </button>
            {livingOthers.map((target) => {
              const active = target.id === currentMeta?.id;
              return (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => setSpectatingPlayer(target.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition ${
                    active
                      ? 'bg-purple-500/30 border-purple-400 text-white shadow'
                      : 'bg-stone-900 border-stone-700 text-stone-300 hover:text-white'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: target.cloakColor }}
                  />
                  {target.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => cycleSpectator(1)}
              className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-100 text-xs font-bold flex items-center gap-0.5 transition"
            >
              Sau <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <span className="text-[10px] text-stone-400">
            Phím <span className="text-stone-200 font-bold">A / D</span> để đổi người xem
          </span>
        </div>
      )}
    </div>
  );
}

const DesktopMeleeLiveOverlay = memo(function DesktopMeleeLiveOverlay() {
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
          ? Math.round(Math.max(0, Math.min(100, (rem / Math.max(1, gameRefs.attackCooldownDurationMs)) * 100)))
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
    }, 60);
    return () => clearInterval(id);
  }, []);

  return (
    <>
      <div
        ref={maskRef}
        className="absolute inset-x-0 bottom-0 bg-stone-950/75 pointer-events-none"
        style={{ height: '0%' }}
      />
      <span
        ref={comboRef}
        style={{ display: 'none' }}
        className="absolute -top-0.5 -right-0.5 px-1.5 py-0.2 rounded-bl-lg bg-amber-500 text-stone-950 text-[9px] font-extrabold z-10"
      />
    </>
  );
});

export function HUD() {
  const { isTouchDevice, isCompactLandscape } = useMobileEnv();
  const started = useGameStore((s) => s.started);
  const player = useGameStore((s) => s.player);
  const bosses = useGameStore((s) => s.bosses);
  const difficultyConfig = useGameStore((s) => s.difficultyConfig);
  const livingMobsCount = useGameStore((s) => {
    let count = 0;
    for (let i = 0; i < s.enemies.length; i++) {
      if (s.enemies[i].state !== 'DEAD') count++;
    }
    return count;
  });
  const currentZone = useGameStore((s) => s.currentZone);
  const muted = useGameStore((s) => s.muted);
  const levelUpBannerUntil = useGameStore((s) => s.levelUpBannerUntil);
  const lastLevelReached = useGameStore((s) => s.lastLevelReached);
  const dodgeCooldownUntil = useGameStore((s) => s.dodgeCooldownUntil);
  const dodgeCooldownDurationMs = useGameStore((s) => s.dodgeCooldownDurationMs);
  const bowCooldownUntil = useGameStore((s) => s.bowCooldownUntil);
  const bowCooldownDurationMs = useGameStore((s) => s.bowCooldownDurationMs);
  const weaponArtCooldownUntil = useGameStore((s) => s.weaponArtCooldownUntil);
  const weaponArtCooldownDurationMs = useGameStore((s) => s.weaponArtCooldownDurationMs);
  const arrowRegenStartedAt = useGameStore((s) => s.arrowRegenStartedAt);
  const arrowRegenDurationMs = useGameStore((s) => s.arrowRegenDurationMs);
  const playerName = useGameStore((s) => s.playerName);
  const isPlayerDowned = useGameStore((s) => s.playerState === 'DOWNED');
  const mode = useGameStore((s) => s.mode);
  const roomPlayers = useGameStore((s) => s.roomPlayers);
  const inStealthBush = useGameStore((s) => s.inStealthBush);
  const inMudSlow = useGameStore((s) => s.inMudSlow);
  const inBossMud = useGameStore((s) => s.inBossMud);
  const stealthBrokenUntil = useGameStore((s) => s.stealthBrokenUntil);
  const spawnProtectionUntil = useGameStore((s) => s.spawnProtectionUntil);
  const rootedUntil = useGameStore((s) => s.rootedUntil);
  const windBuffUntil = useGameStore((s) => s.windBuffUntil);
  const windStepUntil = useGameStore((s) => s.windStepUntil);
  const downedUntil = useGameStore((s) => s.downedUntil);
  const holdActionLabel = useGameStore((s) => s.holdActionLabel);
  const holdActionProgress = useGameStore((s) => s.holdActionProgress);
  const eventBannerText = useGameStore((s) => s.eventBannerText);
  const eventBannerUntil = useGameStore((s) => s.eventBannerUntil);
  const pendingPerkChoices = useGameStore((s) => s.pendingPerkChoices);
  const perkFlashUntil = useGameStore((s) => s.perkFlashUntil);
  const perkFlashColor = useGameStore((s) => s.perkFlashColor);
  const isNight = useGameStore((s) => s.isNight);
  const dayNightRemainingSec = useGameStore((s) => s.dayNightRemainingSec);
  const shrineLit = useGameStore((s) => s.shrineLit);
  const nearbyForge = useGameStore((s) => s.nearbyForge);
  const torchActiveUntil = useGameStore((s) => s.torchActiveUntil);
  const torchDurationMs = useGameStore((s) => s.torchDurationMs);

  const pvpFog = useGameStore((s) => s.pvpFog);
  const fogExposureSec = useGameStore((s) => s.fogExposureSec);
  const killFeed = useGameStore((s) => s.killFeed);
  const isSpectating = useGameStore((s) => s.isSpectating);
  const pvpMatchEnded = useGameStore((s) => s.pvpMatchEnded);

  const toggleInventory = useGameStore((s) => s.toggleInventory);
  const toggleForge = useGameStore((s) => s.toggleForge);
  const togglePause = useGameStore((s) => s.togglePause);
  const selectPerk = useGameStore((s) => s.selectPerk);
  const useNextTacticalItem = useGameStore((s) => s.useNextTacticalItem);
  const useTorch = useGameStore((s) => s.useTorch);
  const healPlayerWithPotion = useGameStore((s) => s.healPlayerWithPotion);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const cycleGraphicsQualityMode = useGameStore((s) => s.cycleGraphicsQualityMode);
  const language = useGameStore((s) => s.language);
  const setLanguage = useGameStore((s) => s.setLanguage);
  const tutorialMode = useGameStore((s) => s.tutorialMode);
  const gameOver = useGameStore((s) => s.gameOver);
  const qualityConfig = getGraphicsConfig(graphicsQuality, isTouchDevice);

  // Periodic 30s silent auto-save for registered users in Solo / Co-op Open World
  useEffect(() => {
    if (!started || tutorialMode || mode === 'PVP' || gameOver) return;
    const id = setInterval(() => {
      if (getActiveAuthUser()?.isRegistered) {
        void useGameStore.getState().saveCurrentOpenWorldProgress(true);
      }
    }, 30000);
    return () => clearInterval(id);
  }, [started, tutorialMode, mode, gameOver]);

  const [now, setNow] = useState(performance.now());
  const [audioToast, setAudioToast] = useState<string | null>(null);

  const handleTestAudio = async () => {
    const res = await soundEngine.testSound();
    if (muted) toggleMute();
    setAudioToast(res.reason);
    setTimeout(() => setAudioToast(null), 5000);
  };

  const handleCycleQuality = () => {
    cycleGraphicsQualityMode();
    const nextQ = useGameStore.getState().graphicsQuality;
    const cfg = getGraphicsConfig(nextQ, isTouchDevice);
    setAudioToast(`Đồ họa: ${cfg.label} — ${cfg.description}`);
    setTimeout(() => setAudioToast(null), 4200);
  };

  const anyAwakenedBoss = bosses.some((b) => b.active && !b.defeated);
  const isRegenArrow = arrowRegenStartedAt !== null && player.arrows < player.maxArrows;
  const hasActiveTimers =
    started &&
    (anyAwakenedBoss ||
      isRegenArrow ||
      dodgeCooldownUntil > now ||
      bowCooldownUntil > now ||
      weaponArtCooldownUntil > now ||
      stealthBrokenUntil > now ||
      spawnProtectionUntil > now ||
      rootedUntil > now ||
      windBuffUntil > now ||
      windStepUntil > now ||
      torchActiveUntil > now ||
      (downedUntil !== null && downedUntil > now) ||
      eventBannerUntil > now ||
      levelUpBannerUntil > now ||
      perkFlashUntil > now);

  // Immediately refresh timestamp when any cooldown/timer begins
  useEffect(() => {
    if (started) setNow(performance.now());
  }, [
    started,
    dodgeCooldownUntil,
    bowCooldownUntil,
    weaponArtCooldownUntil,
    arrowRegenStartedAt,
    stealthBrokenUntil,
    spawnProtectionUntil,
    rootedUntil,
    windBuffUntil,
    windStepUntil,
    torchActiveUntil,
    downedUntil,
    eventBannerUntil,
    levelUpBannerUntil,
    perkFlashUntil,
  ]);

  // Only tick at 10Hz WHILE a cooldown/banner/regen timer is active (0 React re-renders/sec when idle!)
  useEffect(() => {
    if (!hasActiveTimers) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [hasActiveTimers]);

  if (!started) return null;

  const isPvp = mode === 'PVP';
  const isMaxPvpLevel = isPvp && player.level >= PVP_MAX_LEVEL;
  const hpPct = Math.max(0, Math.min(100, (player.currentHp / player.maxHp) * 100));
  const expPct = isMaxPvpLevel
    ? 100
    : Math.max(0, Math.min(100, (player.exp / player.expToNextLevel) * 100));

  // Contextual Boss HP Bar: show ONLY the awakened Boss whose arena the player is inside,
  // or otherwise the nearest awakened undefeated Boss within 18m.
  const obsPos =
    isSpectating && gameRefs.spectatingPlayerId
      ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)?.currentPos ?? gameRefs.playerPosition
      : gameRefs.playerPosition;
  let contextualBoss = bosses.find(
    (b) => b.active && !b.defeated && isPointInSpecificBossArena(obsPos.x, obsPos.z, b.arenaCenter)
  );
  if (!contextualBoss) {
    let bestDist = 18;
    for (let i = 0; i < bosses.length; i++) {
      const b = bosses[i];
      if (!b.active || b.defeated) continue;
      const bp = gameRefs.bossPositions.get(b.id);
      const bx = bp ? bp.x : b.position[0];
      const bz = bp ? bp.z : b.position[2];
      const d = Math.hypot(obsPos.x - bx, obsPos.z - bz);
      if (d <= bestDist) {
        bestDist = d;
        contextualBoss = b;
      }
    }
  }
  const bossHpPct = contextualBoss
    ? Math.max(0, Math.min(100, (contextualBoss.hp / Math.max(1, contextualBoss.maxHp)) * 100))
    : 0;
  const defeatedBossCount = bosses.reduce((acc, b) => acc + (b.defeated ? 1 : 0), 0);
  const diffMeta = DIFFICULTY_META[difficultyConfig.preset] ?? DIFFICULTY_META.NORMAL;
  const zoneInfo = isPvp
    ? {
        title: tr(language, 'ĐẤU TRƯỜNG ĐỐI KHÁNG', 'PVP BATTLE ARENA'),
        subtitle: tr(
          language,
          `Vòng Bo #${pvpFog.phase} • Max LV.${PVP_MAX_LEVEL}`,
          `Fog Phase #${pvpFog.phase} • Max LV.${PVP_MAX_LEVEL}`
        ),
      }
    : ZONE_LABELS_I18N[language][currentZone] ?? ZONE_LABELS[currentZone];
  const meleeColor = RARITY_COLORS[player.equippedMelee.rarity];
  const bowColor = RARITY_COLORS[player.equippedBow.rarity];

  const dodgeRemMs = Math.max(0, dodgeCooldownUntil - now);
  const dodgeReady = dodgeRemMs <= 0;
  const dodgeFillPct = dodgeReady
    ? 100
    : Math.max(0, Math.min(100, (1 - dodgeRemMs / Math.max(1, dodgeCooldownDurationMs)) * 100));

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
  const arrowRegenRemSec = isRegenArrow
    ? Math.max(0, (arrowRegenDurationMs - (now - arrowRegenStartedAt)) / 1000)
    : 0;

  const stealthBrokenRemMs = Math.max(0, stealthBrokenUntil - now);
  const showStealthBroken = stealthBrokenRemMs > 0;
  const spawnProtRemMs = Math.max(0, spawnProtectionUntil - now);
  const showSpawnProtection = spawnProtRemMs > 0 && !isSpectating;
  const rootedRemMs = Math.max(0, rootedUntil - now);
  const windBuffRemMs = Math.max(0, windBuffUntil - now);
  const windStepRemMs = Math.max(0, windStepUntil - now);
  const downedRemMs = downedUntil ? Math.max(0, downedUntil - now) : 0;
  const showEventBanner = Boolean(eventBannerText) && now < eventBannerUntil;
  const showLevelBanner = now < levelUpBannerUntil;

  const activeWeaponArt = getActivePlayerWeaponArt(player.equippedMelee, player.equippedBow);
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

  const alivePlayersCount = roomPlayers.filter((p) => p.alive).length;

  // Dynamic HP% color tiers + Critical Low-HP alert (<= 25% HP while alive)
  const isCriticalLowHp =
    hpPct <= 25 &&
    player.currentHp > 0 &&
    !isSpectating &&
    !pvpMatchEnded &&
    !isPlayerDowned;

  const hpBarGradientCls =
    hpPct <= 25
      ? 'from-red-700 via-red-500 to-rose-400'
      : hpPct <= 35
      ? 'from-orange-600 via-orange-500 to-amber-400'
      : hpPct <= 60
      ? 'from-amber-600 via-amber-500 to-yellow-400'
      : 'from-emerald-600 via-emerald-500 to-lime-400';

  const hpTextColorCls =
    hpPct <= 25
      ? 'text-rose-300'
      : hpPct <= 35
      ? 'text-orange-200'
      : hpPct <= 60
      ? 'text-amber-200'
      : 'text-emerald-200';

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between safe-area-hud p-2 sm:p-3 xl:p-4">
      {/* Subtle Crimson Peripheral Vignette when HP is Critically Low (<= 25%) */}
      {isCriticalLowHp && (
        <div
          className="fixed inset-0 pointer-events-none z-0 animate-low-hp-vignette"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(220,38,38,0) 56%, rgba(185,28,28,0.28) 84%, rgba(153,27,27,0.58) 100%)',
          }}
        />
      )}

      {/* TOP BAR */}
      <div className="relative z-10 flex items-start justify-between gap-2 lg:gap-3">
        {/* Top-Left: Level Badge, HP, EXP, Embers + Party/PvP Roster Panel */}
        <div className="shrink-0">
          <div
            data-tour="player-vitals"
            className={`bg-stone-950/90 border rounded-xl shadow-xl transition-colors ${
              isCriticalLowHp ? 'animate-hp-card-alert border-red-500' : 'border-amber-500/35'
            } ${isCompactLandscape ? 'w-48 p-2' : 'w-52 md:w-60 xl:w-72 p-2 xl:p-3'}`}
          >
            <div className={`flex items-center ${isCompactLandscape ? 'gap-2' : 'gap-2 xl:gap-3'}`}>
              {/* LV. X Badge */}
              <div
                className={`shrink-0 rounded-lg bg-gradient-to-br from-amber-500/30 to-amber-900/60 border-2 border-amber-400/80 flex flex-col items-center justify-center shadow-inner ${
                  isCompactLandscape ? 'w-9 h-9' : 'w-9 h-9 xl:w-12 xl:h-12'
                }`}
              >
                <span className="text-[8px] uppercase tracking-wider text-amber-200/90 font-semibold leading-none">
                  LV
                </span>
                <span
                  className={`font-display font-bold text-amber-300 leading-tight ${
                    isCompactLandscape ? 'text-base' : 'text-base xl:text-xl'
                  }`}
                >
                  {player.level}
                </span>
              </div>

              <div className="flex-1 min-w-0">
                {/* HP Bar */}
                <div className="flex items-center justify-between text-[11px] mb-0.5">
                  <span className="font-semibold text-stone-200 tracking-wide truncate">
                    {mode === 'COOP' || mode === 'PVP' ? playerName : 'WARDEN'}
                  </span>
                  <span
                    className={`font-mono font-bold shrink-0 ${hpTextColorCls} ${
                      isCriticalLowHp ? 'animate-hp-critical' : ''
                    }`}
                  >
                    {player.currentHp}/{player.maxHp}
                  </span>
                </div>
                <div
                  className={`w-full rounded-full bg-stone-900 border overflow-hidden shadow-inner transition-colors ${
                    isCriticalLowHp
                      ? 'border-red-400 shadow-[0_0_10px_rgba(239,68,68,0.85)]'
                      : 'border-stone-700'
                  } ${isCompactLandscape ? 'h-2.5' : 'h-3.5'}`}
                >
                  <div
                    className={`h-full bg-gradient-to-r transition-all duration-150 ${hpBarGradientCls} ${
                      isCriticalLowHp ? 'animate-hp-critical' : ''
                    }`}
                    style={{ width: `${hpPct}%` }}
                  />
                </div>

                {/* Thin Purple EXP Bar */}
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="flex-1 h-1.5 rounded-full bg-stone-900 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        isMaxPvpLevel
                          ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                          : 'bg-gradient-to-r from-purple-600 to-fuchsia-400'
                      }`}
                      style={{ width: `${expPct}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-purple-300/90 shrink-0">
                    {isMaxPvpLevel ? `MAX ${PVP_MAX_LEVEL}` : `${player.exp}/${player.expToNextLevel}`}
                  </span>
                </div>
              </div>
            </div>

            {/* Critical Low-HP Warning Strip */}
            {isCriticalLowHp && (
              <div
                className={`mt-1.5 flex items-center justify-between gap-1 rounded-lg bg-red-950/90 border border-red-400/80 text-rose-100 font-extrabold animate-hp-critical ${
                  isCompactLandscape ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-1 text-[10px]'
                }`}
              >
                <span className="flex items-center gap-1 whitespace-nowrap">
                  <AlertTriangle className="w-3 h-3 text-rose-300 shrink-0" />
                  {tr(language, 'MÁU NGUY HIỂM!', 'CRITICAL HP!')}
                </span>
                <span className="font-mono text-amber-200 whitespace-nowrap">
                  {player.potions > 0
                    ? isTouchDevice
                      ? tr(language, `Hồi máu (${player.potions})`, `Heal (${player.potions})`)
                      : tr(language, `[Q] Hồi (${player.potions})`, `[Q] Heal (${player.potions})`)
                    : `${Math.round(hpPct)}%`}
                </span>
              </div>
            )}

            {/* Embers & Quick Combat Stats */}
            {!isCompactLandscape && (
              <div className="mt-2.5 pt-2 border-t border-stone-800/90 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-amber-300 font-semibold">
                  <Flame className="w-4 h-4 text-orange-400 fill-orange-400/40" />
                  <span>{player.embers}</span>
                  <span className="text-stone-400 font-normal text-[11px]">Embers</span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-stone-300">
                  <span className="flex items-center gap-1">
                    <Sword className="w-3.5 h-3.5 text-amber-300" />
                    {player.baseAttack + player.equippedMelee.damageBonus}
                  </span>
                  <span className="flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5 text-sky-300" />
                    {player.defense}
                  </span>
                </div>
              </div>
            )}
          </div>

          <PartyPanel compact={isCompactLandscape} />
        </div>

        {/* Top-Center: Day/Night Clock + Difficulty/Boss Progress Pills + Event Banner + PvP Fog + Boss HP Bar */}
        <div
          className={`flex-1 flex flex-col items-center min-w-0 ${
            isCompactLandscape ? 'gap-1 max-w-[280px]' : 'gap-1.5 max-w-xl'
          } ${tutorialMode ? 'mt-8' : ''}`}
        >
          {/* Mobile Landscape: Pin ultra-slim Boss HP bar FIRST at very top edge so it NEVER drops down over the Boss 3D model! */}
          {isCompactLandscape && contextualBoss && (
            <div className="w-full max-w-[260px] bg-stone-950/80 border border-red-500/65 rounded-lg px-2 py-1 shadow-lg">
              <div className="flex items-center justify-between gap-1 mb-0.5 leading-none">
                <div className="flex items-center gap-1 min-w-0">
                  <Skull className="w-3 h-3 text-red-400 shrink-0" />
                  <span className="font-display text-[10px] font-bold tracking-wide text-amber-100 uppercase truncate">
                    {contextualBoss.name}
                  </span>
                </div>
                <span
                  className={`text-[8px] font-extrabold uppercase px-1.5 py-0.2 rounded-full border shrink-0 ${
                    contextualBoss.phase === 2
                      ? 'bg-red-500/30 border-red-400 text-red-200 animate-pulse'
                      : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  }`}
                >
                  {contextualBoss.phase === 2 ? 'P2' : 'P1'}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-stone-900 border border-red-900/80 overflow-hidden relative">
                <div
                  className={`h-full transition-all duration-150 ${
                    contextualBoss.phase === 2
                      ? 'bg-gradient-to-r from-red-800 via-red-500 to-orange-400'
                      : 'bg-gradient-to-r from-rose-800 via-red-600 to-amber-500'
                  }`}
                  style={{ width: `${bossHpPct}%` }}
                />
                <span className="absolute inset-0 flex items-center justify-center text-[8px] font-mono font-bold text-white drop-shadow leading-none">
                  {contextualBoss.hp}/{contextualBoss.maxHp}
                </span>
              </div>
            </div>
          )}

          <div
            className={`flex items-center justify-center ${
              isCompactLandscape ? 'flex-nowrap gap-1 max-w-full overflow-hidden' : 'flex-wrap gap-1.5'
            }`}
          >
            {/* Day / Night Cycle Indicator Pill */}
            <div
              data-tour="day-night-pill"
              className={`inline-flex items-center gap-1 rounded-full border font-bold shadow-lg whitespace-nowrap ${
                isCompactLandscape
                  ? 'px-2 py-0.5 text-[9px]'
                  : 'px-2 py-0.5 text-[10px] xl:px-3 xl:py-1 xl:text-[11px] xl:gap-1.5'
              } ${
                isNight
                  ? 'bg-indigo-950/92 border-indigo-400/75 text-indigo-100'
                  : 'bg-stone-950/90 border-amber-400/55 text-amber-200'
              }`}
            >
              {isNight ? (
                <Moon className={isCompactLandscape ? 'w-3 h-3 text-rose-400 shrink-0' : 'w-3 h-3 xl:w-3.5 xl:h-3.5 text-rose-400 shrink-0'} />
              ) : (
                <Sun className={isCompactLandscape ? 'w-3 h-3 text-amber-300 shrink-0' : 'w-3 h-3 xl:w-3.5 xl:h-3.5 text-amber-300 shrink-0'} />
              )}
              {!isPvp && shrineLit ? (
                <span>
                  {isCompactLandscape ? (
                    tr(language, 'Đền Sáng', 'Shrine Lit')
                  ) : (
                    <>
                      <span className="xl:hidden">{tr(language, 'Đền Sáng', 'Shrine Lit')}</span>
                      <span className="hidden xl:inline">
                        {tr(language, 'Ban Ngày Vĩnh Viễn • Đền Đã Sáng', 'Eternal Day • Shrine Lit')}
                      </span>
                    </>
                  )}
                </span>
              ) : isNight ? (
                <span>
                  {isCompactLandscape ? (
                    <>
                      {tr(language, 'Đêm', 'Night')}{' '}
                      <span className="text-rose-300">+25%</span> •{' '}
                      <span className="font-mono text-white">{formatMmSs(dayNightRemainingSec)}</span>
                    </>
                  ) : (
                    <>
                      <span className="xl:hidden">
                        {tr(language, 'Đêm', 'Night')} <span className="text-rose-300">+25%</span> •{' '}
                        <span className="font-mono text-white">{formatMmSs(dayNightRemainingSec)}</span>
                      </span>
                      <span className="hidden xl:inline">
                        {tr(language, 'Ban Đêm', 'Night')} (
                        <span className="text-rose-300">
                          {isPvp
                            ? tr(language, 'Quái +25% ST • Tầm nhìn 12m', 'Mobs +25% DMG • 12m Vision')
                            : tr(language, 'Quái +25% ST', 'Mobs +25% DMG')}
                        </span>
                        ) • <span className="font-mono text-white">{formatMmSs(dayNightRemainingSec)}</span>
                      </span>
                    </>
                  )}
                </span>
              ) : (
                <span>
                  {isCompactLandscape ? (
                    <>
                      {tr(language, 'Ngày', 'Day')}{' '}
                      <span className="font-mono text-white">{formatMmSs(dayNightRemainingSec)}</span>
                    </>
                  ) : (
                    <>
                      <span className="xl:hidden">
                        {tr(language, 'Ngày', 'Day')}{' '}
                        <span className="font-mono text-white">{formatMmSs(dayNightRemainingSec)}</span>
                      </span>
                      <span className="hidden xl:inline">
                        {tr(language, 'Ban Ngày • Đêm sau', 'Daytime • Night in')}{' '}
                        <span className="font-mono text-white">{formatMmSs(dayNightRemainingSec)}</span>
                      </span>
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Difficulty Badge Pill (hidden on mobile during active Boss fight to keep viewport clear) */}
            {!tutorialMode && !(isCompactLandscape && contextualBoss) && (
              <div
                className={`inline-flex items-center gap-1 rounded-full border font-extrabold uppercase tracking-wide shadow-lg whitespace-nowrap ${
                  isCompactLandscape
                    ? 'px-1.5 py-0.5 text-[9px]'
                    : 'px-2 py-0.5 text-[9px] xl:px-2.5 xl:py-1 xl:text-[10px]'
                } ${diffMeta.badgeCls}`}
              >
                <Skull className="w-3 h-3 shrink-0" />
                <span>{diffMeta.label[language]}</span>
              </div>
            )}

            {/* Co-op Multi-Boss Progress Pill (Boss: X / Y) */}
            {!tutorialMode && !isPvp && bosses.length > 1 && (
              <div
                className={`inline-flex items-center gap-1 rounded-full border font-extrabold shadow-lg whitespace-nowrap ${
                  isCompactLandscape ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[10px]'
                } ${
                  defeatedBossCount >= bosses.length
                    ? 'bg-amber-500/25 border-amber-300 text-amber-200'
                    : 'bg-rose-950/90 border-rose-400/70 text-rose-100'
                }`}
              >
                <Crown className="w-3 h-3 shrink-0 text-amber-300" />
                <span>
                  {defeatedBossCount}/{bosses.length}
                </span>
              </div>
            )}
          </div>

          {showEventBanner && eventBannerText && !(isCompactLandscape && contextualBoss) && (
            <div
              className={`rounded-xl bg-purple-950/92 border border-amber-400/80 text-amber-100 font-extrabold shadow-2xl text-center ${
                isCompactLandscape ? 'px-2.5 py-1 text-[10px]' : 'px-4 py-1.5 text-xs'
              }`}
            >
              {eventBannerText}
            </div>
          )}
          {isPvp && (
            <>
              {!(isCompactLandscape && contextualBoss) && (
                <div
                  className={`flex flex-wrap items-center justify-center bg-stone-950/88 border border-purple-500/45 rounded-xl shadow-xl ${
                    isCompactLandscape ? 'gap-1.5 px-2.5 py-1 text-[10px]' : 'gap-2.5 px-4 py-2 text-xs'
                  }`}
                >
                  <div className="flex items-center gap-1 font-bold text-emerald-300">
                    <Users className="w-3 h-3" />
                    <span>
                      {alivePlayersCount}/{roomPlayers.length || 1}
                    </span>
                  </div>
                  <span className="text-stone-600">|</span>
                  <div className="flex items-center gap-1 font-mono">
                    <span className="text-purple-200 font-bold">
                      Bo #{pvpFog.phase} • {Math.round(pvpFog.radius)}m
                    </span>
                    <span
                      className={`px-1 py-0.5 rounded text-[9px] font-bold ${
                        pvpFog.shrinking
                          ? 'bg-purple-500/30 text-purple-200 animate-pulse'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {pvpFog.shrinking ? 'Đang thu' : 'Ổn định'}
                    </span>
                  </div>
                  {!isCompactLandscape && (
                    <>
                      <span className="text-stone-600">|</span>
                      <div className="text-[11px] text-stone-300 font-mono">
                        Quái: <span className="text-amber-300 font-bold">{livingMobsCount}</span>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Toxic Fog Exposure Warning (2-second grace rule) */}
              {fogExposureSec > 0 && !isSpectating && !pvpMatchEnded && (
                <div
                  className={`rounded-xl border-2 font-bold flex items-center gap-1.5 shadow-2xl ${
                    isCompactLandscape ? 'px-2.5 py-1 text-[10px]' : 'px-4 py-2 text-xs'
                  } ${
                    fogExposureSec > 2.0
                      ? 'bg-purple-950/92 border-rose-500 text-rose-200 animate-pulse'
                      : 'bg-amber-950/92 border-amber-400 text-amber-200'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {fogExposureSec > 2.0 ? (
                    <span>
                      NHIỄM ĐỘC SƯƠNG MÙ! (-{pvpFog.damagePerSec} HP/s)
                    </span>
                  ) : (
                    <span>
                      Trong sương độc! Mất máu sau{' '}
                      <span className="font-mono text-white">
                        {Math.max(0, 2 - fogExposureSec).toFixed(1)}s
                      </span>
                    </span>
                  )}
                </div>
              )}

              {/* Kill Feed Toasts (hidden on mobile during active Boss fight) */}
              {killFeed.length > 0 && !(isCompactLandscape && contextualBoss) && (
                <div className="flex flex-col items-center gap-1">
                  {killFeed.slice(isCompactLandscape ? -2 : -4).map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-lg bg-stone-950/80 border border-rose-500/35 text-rose-100 font-semibold shadow ${
                        isCompactLandscape ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1 text-[11px]'
                      }`}
                    >
                      {item.text}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Desktop Contextual Boss HP Bar */}
          {!isCompactLandscape && contextualBoss && (
            <div className="w-full bg-stone-950/90 border-2 border-red-500/60 rounded-xl px-4 py-2.5 shadow-2xl">
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <Skull className="w-4 h-4 text-red-400" />
                  <span className="font-display text-sm sm:text-base font-bold tracking-wider text-amber-100 uppercase">
                    {contextualBoss.name}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                    contextualBoss.phase === 2
                      ? 'bg-red-500/25 border-red-400 text-red-200 animate-pulse'
                      : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  }`}
                >
                  {contextualBoss.phase === 2 ? 'Phase II • Enraged' : 'Phase I'}
                </span>
              </div>
              <div className="w-full h-4 rounded-full bg-stone-900 border border-red-900/80 overflow-hidden relative">
                <div
                  className={`h-full transition-all duration-150 ${
                    contextualBoss.phase === 2
                      ? 'bg-gradient-to-r from-red-800 via-red-500 to-orange-400'
                      : 'bg-gradient-to-r from-rose-800 via-red-600 to-amber-500'
                  }`}
                  style={{ width: `${bossHpPct}%` }}
                />
                <span className="absolute inset-0 flex items-center justify-center text-[11px] font-mono font-bold text-white drop-shadow">
                  {contextualBoss.hp} / {contextualBoss.maxHp}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Zone Name, Mobile Bag/Fullscreen, Mute Button & Minimap */}
        <div className="shrink-0 flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1 lg:gap-1.5">
            {!isCompactLandscape && (
              <div className="hidden 2xl:block bg-stone-950/90 border border-amber-500/35 rounded-xl px-3 py-1.5 text-right shadow-lg">
                <div className="flex items-center justify-end gap-1.5 text-amber-300 font-display text-xs font-bold tracking-widest whitespace-nowrap">
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  {zoneInfo.title}
                </div>
                <div className="text-[10px] text-stone-400 whitespace-nowrap">{zoneInfo.subtitle}</div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
              title={tr(language, 'Đổi ngôn ngữ (VI / EN)', 'Switch Language (VI / EN)')}
              className={`pointer-events-auto flex items-center gap-1 rounded-xl bg-stone-950/90 hover:bg-stone-800/90 border border-amber-500/45 text-amber-200 text-[10px] lg:text-[11px] font-extrabold transition shadow-lg active:scale-95 ${
                isCompactLandscape ? 'px-2 py-2' : 'px-2 py-1.5 xl:px-2.5 xl:py-2'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{language.toUpperCase()}</span>
            </button>
            <button
              type="button"
              onClick={handleCycleQuality}
              title={tr(
                language,
                `Chế độ đồ họa: ${qualityConfig.label} (Bấm để đổi)`,
                `Graphics preset: ${qualityConfig.label} (Click to cycle)`
              )}
              className={`pointer-events-auto flex items-center gap-1 rounded-xl border text-[10px] lg:text-[11px] font-bold transition shadow-lg active:scale-95 ${
                isCompactLandscape ? 'px-2 py-2' : 'px-2 py-1.5 xl:px-2.5 xl:py-2'
              } ${
                graphicsQuality === 'ECO'
                  ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                  : graphicsQuality === 'HIGH'
                  ? 'bg-sky-950/90 border-sky-400/60 text-sky-200'
                  : 'bg-stone-950/90 border-amber-500/45 text-amber-200'
              }`}
            >
              {graphicsQuality === 'ECO' ? (
                <Leaf className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : graphicsQuality === 'HIGH' ? (
                <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              ) : (
                <Gauge className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              )}
              <span className="hidden lg:inline">{qualityConfig.shortLabel}</span>
            </button>
            {isTouchDevice && !isSpectating && (
              <>
                <button
                  type="button"
                  data-tour="hud-forge"
                  onClick={() => toggleForge()}
                  title={
                    isPvp && !nearbyForge
                      ? tr(language, 'PvP: Lại gần Bàn Rèn Cổ để mở', 'PvP: Approach a Forge Altar to open')
                      : tr(language, 'Bàn Rèn & Cửa hàng Embers', 'Forge & Embers Shop')
                  }
                  className={`pointer-events-auto relative p-2 rounded-xl bg-stone-950/88 active:scale-95 border text-amber-200 transition shadow-lg ${
                    isPvp && !nearbyForge
                      ? 'border-stone-600 opacity-50'
                      : isPvp && nearbyForge
                      ? 'border-amber-300 shadow-[0_0_14px_rgba(251,146,60,0.7)] animate-pulse'
                      : 'border-orange-500/60'
                  }`}
                >
                  <Hammer className="w-4 h-4 text-orange-400" />
                  <span className="absolute -top-1 -right-1 px-1 rounded-full bg-orange-500 text-stone-950 text-[8px] font-extrabold leading-tight">
                    {player.embers}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleInventory()}
                  title="Túi đồ"
                  className="pointer-events-auto relative p-2 rounded-xl bg-stone-950/80 active:scale-95 border border-amber-500/50 text-amber-200 transition shadow-lg"
                >
                  <Backpack className="w-4 h-4" />
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-500 text-stone-950 text-[9px] font-extrabold flex items-center justify-center">
                    {player.inventory.length}
                  </span>
                </button>
              </>
            )}
            {isTouchDevice && (
              <button
                type="button"
                onClick={async () => {
                  const res = await toggleFullscreen();
                  if (res === 'IOS_GUIDE') {
                    setAudioToast(
                      'Trên iPhone Safari: bấm nút Chia sẻ (⬆️) → "Thêm vào Màn hình chính", rồi mở từ icon ngoài màn hình để mất hẳn thanh địa chỉ!'
                    );
                    setTimeout(() => setAudioToast(null), 7000);
                  }
                }}
                title="Toàn màn hình"
                className="pointer-events-auto p-2 rounded-xl bg-stone-950/80 active:scale-95 border border-amber-500/35 text-amber-200 transition shadow-lg"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            )}
            {!isCompactLandscape && (
              <button
                type="button"
                onClick={handleTestAudio}
                title="Kiểm tra âm thanh"
                className="hidden xl:inline-flex pointer-events-auto px-2.5 py-2 rounded-xl bg-stone-950/85 hover:bg-stone-800/90 border border-amber-500/35 text-amber-200 text-[11px] font-bold transition shadow-lg"
              >
                Test 🔊
              </button>
            )}
            <button
              type="button"
              onClick={toggleMute}
              title={muted ? 'Unmute Sound' : 'Mute Sound'}
              className={`pointer-events-auto rounded-xl bg-stone-950/85 hover:bg-stone-800/90 border border-amber-500/35 text-amber-200 transition shadow-lg ${
                isCompactLandscape ? 'p-2' : 'p-1.5 xl:p-2'
              }`}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => togglePause(true)}
              title={tr(language, 'Tạm dừng (ESC)', 'Pause (ESC)')}
              aria-label={tr(language, 'Tạm dừng', 'Pause')}
              className={`pointer-events-auto flex items-center gap-1 rounded-xl bg-gradient-to-b from-[#3d2918] to-[#24160c] hover:brightness-115 active:scale-95 border-2 border-amber-500/70 text-amber-200 font-display font-extrabold text-[11px] transition shadow-lg ${
                isCompactLandscape ? 'p-2' : 'p-1.5 xl:px-2.5 xl:py-1.5'
              }`}
            >
              <Pause className="w-4 h-4 text-amber-300 shrink-0" />
              {!isCompactLandscape && (
                <span className="hidden xl:inline">{tr(language, 'Tạm dừng', 'Pause')}</span>
              )}
            </button>
          </div>
          {/* Compact zone pill under action bar on screens < 2xl so it NEVER collides with Top-Center */}
          {!isCompactLandscape && (
            <div className="2xl:hidden inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-stone-950/85 border border-amber-500/30 text-[10px] font-display font-bold tracking-wider text-amber-300 shadow">
              <Compass className="w-3 h-3 shrink-0" />
              <span className="truncate max-w-[160px]">{zoneInfo.title}</span>
            </div>
          )}
          {audioToast && (
            <div className="max-w-[260px] px-3 py-2 rounded-xl bg-stone-950/92 border border-amber-400/60 text-[11px] text-amber-100 leading-snug shadow-xl">
              {audioToast}
            </div>
          )}
          <Minimap compact={isCompactLandscape} targetFps={qualityConfig.minimapFps} />
          <PerfNetBadge compact={isCompactLandscape} />
        </div>
      </div>

      {/* Center Level Up Banner */}
      {showLevelBanner && !isSpectating && (
        <div className="fixed top-28 left-1/2 animate-level-banner pointer-events-none z-30">
          <div className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-amber-950/90 via-amber-800/90 to-amber-950/90 border-2 border-amber-300 shadow-[0_0_30px_rgba(250,204,21,0.55)] text-center">
            <div className="flex items-center justify-center gap-2 font-display text-2xl font-extrabold text-amber-200 tracking-widest">
              <Sparkles className="w-6 h-6 text-amber-300" />
              LEVEL UP! LV.{lastLevelReached}
              <Sparkles className="w-6 h-6 text-amber-300" />
            </div>
            <div className="text-xs text-amber-100/90 font-medium">
              +20 Max HP (Full Heal) • +4 Base ATK • +1 DEF
            </div>
          </div>
        </div>
      )}

      {/* Hold-F Progress Bar (Co-op Revive 3.0s / PvP Airdrop Chest 1.5s) */}
      {holdActionLabel && holdActionProgress > 0 && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 pointer-events-none z-30 w-64 bg-stone-950/92 border-2 border-amber-400/80 rounded-xl px-3.5 py-2 shadow-2xl">
          <div className="flex items-center justify-between text-xs font-bold text-amber-200 mb-1">
            <span>{holdActionLabel}</span>
            <span className="font-mono">{Math.round(holdActionProgress * 100)}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-stone-900 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-amber-300 to-yellow-200"
              style={{ width: `${Math.min(100, holdActionProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Co-op Local Player DOWNED Bleedout Banner */}
      {isPlayerDowned && downedRemMs > 0 && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 pointer-events-none z-30 w-80 bg-rose-950/95 border-2 border-rose-400 rounded-xl px-4 py-2.5 text-center shadow-2xl">
          <div className="flex items-center justify-center gap-1.5 text-rose-200 font-display font-extrabold text-sm">
            <HeartPulse className="w-4 h-4 text-rose-400 animate-pulse" />
            ĐANG GỤC NGÃ — CÒN {(downedRemMs / 1000).toFixed(1)}s
          </div>
          <div className="text-[11px] text-rose-100/85 mt-0.5">
            Bò lại gần đồng đội để họ giữ <strong className="text-amber-300">F</strong> cứu (3s)
          </div>
          <div className="mt-1.5 w-full h-2 rounded-full bg-stone-900 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-rose-600 to-amber-400"
              style={{ width: `${Math.min(100, (downedRemMs / 15000) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Brief Radiant Enhancement Screen-Edge Glow when picking a Perk */}
      {now < perkFlashUntil && (
        <div
          className="fixed inset-0 pointer-events-none z-40 transition-opacity duration-300"
          style={{
            opacity: Math.max(0, Math.min(0.85, (perkFlashUntil - now) / 560)),
            boxShadow: `inset 0 0 95px 18px ${perkFlashColor}`,
          }}
        />
      )}

      {/* Centered Pausing Roguelike Perk Selector Modal — Stylized 3D Oak & Mossy Stone Rune Board */}
      {pendingPerkChoices.length > 0 && !isSpectating && !pvpMatchEnded && (
        <div className="fixed inset-0 pointer-events-auto z-50 flex items-center justify-center bg-stone-950/80 backdrop-blur-[2px] p-2 sm:p-4">
          <div
            className={`relative w-full max-h-[96dvh] flex flex-col items-center ${
              isCompactLandscape ? 'max-w-[630px]' : 'max-w-[740px]'
            }`}
          >
            {/* Floating Carved 3D Wooden Ribbon Title Banner */}
            <div
              className={`ui-title-banner relative z-20 text-center shrink-0 ${
                isCompactLandscape
                  ? 'w-[74%] max-w-sm px-5 py-1.5 -mb-3.5'
                  : 'w-[80%] max-w-md px-8 py-3 -mb-5'
              }`}
            >
              <div className="inline-flex items-center justify-center gap-1.5">
                <Sparkles
                  className={
                    isCompactLandscape
                      ? 'w-3.5 h-3.5 text-amber-300 shrink-0'
                      : 'w-5 h-5 text-amber-300 shrink-0'
                  }
                />
                <h2
                  className={`font-display font-extrabold tracking-[0.12em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] leading-none ${
                    isCompactLandscape ? 'text-sm' : 'text-xl sm:text-2xl'
                  }`}
                >
                  {tr(language, 'CHỌN THẺ CƯỜNG HÓA', 'CHOOSE AN UPGRADE PERK')}
                </h2>
                <Sparkles
                  className={
                    isCompactLandscape
                      ? 'w-3.5 h-3.5 text-amber-300 shrink-0'
                      : 'w-5 h-5 text-amber-300 shrink-0'
                  }
                />
              </div>
            </div>

            {/* Hand-Hewn Oak & Mossy Stone Board */}
            <div
              className={`ui-menu-board w-full flex flex-col ${
                isCompactLandscape
                  ? 'max-h-[88dvh] px-[10.5%] pt-[clamp(22px,8dvh,38px)] pb-[clamp(18px,7dvh,32px)]'
                  : 'max-h-[86dvh] px-[11.5%] pt-[clamp(42px,8dvh,58px)] pb-[clamp(36px,7dvh,52px)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2 sm:mb-3 shrink-0 px-0.5">
                <div className="text-[10px] sm:text-xs font-semibold text-amber-100/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  {mode === 'SOLO'
                    ? tr(
                        language,
                        '⏸️ Đã tạm dừng — Chọn 1 cổ ngữ để tiếp tục ngay',
                        '⏸️ Game Paused — Select 1 rune perk to resume'
                      )
                    : tr(
                        language,
                        '🛡️ An toàn trước quái — Chọn 1 cổ ngữ để tiếp tục',
                        '🛡️ Safe from monsters — Select 1 rune perk'
                      )}
                </div>
                {!isTouchDevice && (
                  <span className="px-2 py-0.5 rounded-lg bg-[#16100c]/90 border border-[#7c5a3a]/80 text-[10px] text-amber-200 font-bold shrink-0">
                    {tr(language, 'Phím 1 / 2 / 3 hoặc Nhấp', 'Press 1 / 2 / 3 or Click')}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3 overflow-y-auto min-h-0 px-0.5 pb-1">
                {pendingPerkChoices.map((pid, idx) => {
                  const def = PERK_CATALOG.find((p) => p.id === pid);
                  if (!def) return null;
                  const pTxt = PERK_TEXT_I18N[language][pid];
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => selectPerk(pid)}
                      className={`group relative text-left rounded-xl bg-gradient-to-b from-[#261a11]/95 via-[#18110b]/95 to-[#100b07]/95 hover:from-[#322216] hover:scale-[1.02] hover:brightness-110 active:scale-95 border-2 transition-all duration-150 flex flex-col justify-between overflow-hidden shadow-[0_10px_24px_rgba(0,0,0,0.65)] ${
                        isCompactLandscape ? 'p-2' : 'p-3 sm:p-3.5'
                      }`}
                      style={{
                        borderColor: `${def.accentColor}cc`,
                        boxShadow: `inset 0 1px 0 rgba(255,240,200,0.16), 0 8px 20px rgba(0,0,0,0.55)`,
                      }}
                    >
                      {/* Top Glowing Rune Sheen Bar */}
                      <div
                        className="absolute top-0 inset-x-0 h-1 opacity-90"
                        style={{
                          background: `linear-gradient(90deg, transparent, ${def.accentColor}, transparent)`,
                        }}
                      />

                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1.5">
                          <span
                            className="px-1.5 py-0.5 rounded-md text-[8px] sm:text-[9px] font-extrabold uppercase tracking-wider bg-[#100b08]/95 border"
                            style={{ borderColor: `${def.accentColor}88`, color: def.accentColor }}
                          >
                            {pTxt.tag}
                          </span>
                          <span className="w-5 h-5 rounded-md bg-[#2a1d13] border border-[#7c5a3a]/80 text-amber-200 font-mono text-[10px] font-extrabold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                        </div>

                        {/* Carved Rune Crest + Title */}
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-lg bg-[#0f0a07] border flex items-center justify-center shrink-0 font-bold ${
                              isCompactLandscape ? 'w-6 h-6 text-xs' : 'w-8 h-8 text-sm'
                            }`}
                            style={{
                              borderColor: `${def.accentColor}aa`,
                              color: def.accentColor,
                              boxShadow: `0 0 12px ${def.accentColor}33`,
                            }}
                          >
                            ✦
                          </span>
                          <div
                            className={`font-display font-extrabold leading-tight drop-shadow ${
                              isCompactLandscape ? 'text-[11px]' : 'text-sm sm:text-[15px]'
                            }`}
                            style={{ color: def.accentColor }}
                          >
                            {pTxt.name}
                          </div>
                        </div>

                        <div
                          className={`text-amber-50/85 leading-snug mt-1.5 ${
                            isCompactLandscape ? 'text-[10px]' : 'text-xs'
                          }`}
                        >
                          {pTxt.desc}
                        </div>
                      </div>

                      <div
                        className={`mt-2.5 py-1 px-2 rounded-lg bg-[#261a10]/90 group-hover:bg-[#382616] border border-[#7c5a3a]/75 text-center font-display font-extrabold uppercase tracking-wider transition ${
                          isCompactLandscape ? 'text-[9px]' : 'text-[10px]'
                        }`}
                        style={{ color: def.accentColor }}
                      >
                        {tr(language, 'Khắc Cổ Ngữ', 'Select Perk')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM BAR: Spectator Control Deck OR Mobile Status Badges OR Desktop Combat Hotbar */}
      {isPvp && isSpectating && !pvpMatchEnded ? (
        <div className="flex items-end justify-center w-full">
          <SpectatorDeck />
        </div>
      ) : isTouchDevice ? (
        <div className="flex flex-col items-center justify-end gap-1.5 pb-1">
          {showSpawnProtection && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-950/90 border border-sky-400/80 text-sky-200 text-[11px] font-bold shadow-lg animate-pulse">
              <Shield className="w-3.5 h-3.5 text-sky-300" />
              Miễn sát thương ({(spawnProtRemMs / 1000).toFixed(1)}s)
            </div>
          )}
          {inMudSlow && (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold shadow-lg ${
                inBossMud
                  ? 'bg-purple-950/92 border-purple-400/80 text-purple-200 animate-pulse'
                  : 'bg-amber-950/92 border-amber-600/80 text-amber-200'
              }`}
            >
              <Droplets className={`w-3.5 h-3.5 ${inBossMud ? 'text-purple-300' : 'text-amber-400'}`} />
              {inBossMud ? 'Bị làm chậm • Bùn Độc' : 'Bị làm chậm'}
            </div>
          )}
          {rootedRemMs > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/95 border border-rose-400 text-rose-200 text-[11px] font-extrabold shadow-lg animate-pulse">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              Bị trói chân ({(rootedRemMs / 1000).toFixed(1)}s)
            </div>
          )}
          {(windBuffRemMs > 0 || windStepRemMs > 0) && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-950/92 border border-sky-400 text-sky-200 text-[11px] font-bold shadow-lg">
              <Wind className="w-3.5 h-3.5 text-sky-300" />
              {windBuffRemMs > 0
                ? `Cột Gió +35% (${(windBuffRemMs / 1000).toFixed(1)}s)`
                : `Bước Chân Gió +25% (${(windStepRemMs / 1000).toFixed(1)}s)`}
            </div>
          )}
          {showStealthBroken ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/90 border border-rose-400/75 text-rose-200 text-[11px] font-semibold shadow-lg">
              <Eye className="w-3.5 h-3.5 text-rose-400" />
              Lộ diện ({(stealthBrokenRemMs / 1000).toFixed(1)}s)
            </div>
          ) : inStealthBush ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/90 border border-emerald-400/70 text-emerald-200 text-[11px] font-semibold shadow-lg">
              <EyeOff className="w-3.5 h-3.5 text-emerald-400" />
              Ẩn thân
            </div>
          ) : null}
          {isRegenArrow && (
            <div className="w-44 bg-stone-950/85 border border-amber-500/45 rounded-lg px-2.5 py-1 shadow-lg">
              <div className="flex items-center justify-between text-[10px] mb-0.5">
                <span className="text-amber-200 font-semibold">Hồi tên #{player.arrows + 1}</span>
                <span className="font-mono text-amber-300 font-bold">
                  {arrowRegenRemSec.toFixed(1)}s
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-stone-900 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-lime-300"
                  style={{ width: `${arrowRegenPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-end justify-between gap-4">
          {/* Bottom-Left: Spawn Protection + Stealth/Reveal Status + Per-Arrow Regen Bar + 4-Slot Hotbar */}
          <div className="flex flex-col items-start gap-2">
            {showSpawnProtection && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-950/92 border border-sky-400/80 text-sky-200 text-xs font-bold shadow-lg animate-pulse">
                <Shield className="w-3.5 h-3.5 text-sky-300" />
                {tr(language, 'Miễn sát thương', 'Spawn Shield')} ({(spawnProtRemMs / 1000).toFixed(1)}s)
              </div>
            )}
            {inMudSlow && (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold shadow-lg ${
                  inBossMud
                    ? 'bg-purple-950/92 border-purple-400/80 text-purple-200 animate-pulse'
                    : 'bg-amber-950/92 border-amber-600/80 text-amber-200'
                }`}
              >
                <Droplets className={`w-3.5 h-3.5 ${inBossMud ? 'text-purple-300' : 'text-amber-400'}`} />
                {inBossMud
                  ? tr(language, 'Bị làm chậm • Bùn Độc', 'Slowed • Toxic Mire')
                  : tr(language, 'Bị làm chậm trong vũng lầy', 'Slowed in Mud Puddle')}
              </div>
            )}
            {rootedRemMs > 0 && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/95 border border-rose-400 text-rose-200 text-xs font-extrabold shadow-lg animate-pulse">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                {tr(language, 'Bị trói chân', 'Rooted')} ({(rootedRemMs / 1000).toFixed(1)}s)
              </div>
            )}
            {(windBuffRemMs > 0 || windStepRemMs > 0) && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-950/92 border border-sky-400 text-sky-200 text-xs font-bold shadow-lg">
                <Wind className="w-3.5 h-3.5 text-sky-300" />
                {windBuffRemMs > 0
                  ? tr(
                      language,
                      `Cột Gió +35% tốc chạy (${(windBuffRemMs / 1000).toFixed(1)}s)`,
                      `Wind Shrine +35% Speed (${(windBuffRemMs / 1000).toFixed(1)}s)`
                    )
                  : tr(
                      language,
                      `Bước Chân Gió +25% (${(windStepRemMs / 1000).toFixed(1)}s)`,
                      `Wind Step +25% (${(windStepRemMs / 1000).toFixed(1)}s)`
                    )}
              </div>
            )}
            {showStealthBroken ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/92 border border-rose-400/75 text-rose-200 text-xs font-semibold shadow-lg">
                <Eye className="w-3.5 h-3.5 text-rose-400" />
                {tr(language, 'Lộ diện!', 'Revealed!')} ({(stealthBrokenRemMs / 1000).toFixed(1)}s)
              </div>
            ) : inStealthBush ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/92 border border-emerald-400/70 text-emerald-200 text-xs font-semibold shadow-lg">
                <EyeOff className="w-3.5 h-3.5 text-emerald-400" />
                {tr(language, 'Ẩn thân trong bụi rậm', 'Hidden in Stealth Bush')}
              </div>
            ) : null}

            {/* Per-Arrow Regeneration Progress Bar (shown whenever arrows < maxArrows) */}
            {isRegenArrow && (
              <div className="w-60 bg-stone-950/90 border border-amber-500/45 rounded-xl px-3 py-1.5 shadow-lg">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-amber-200 font-semibold flex items-center gap-1.5">
                    <Crosshair className="w-3.5 h-3.5 text-amber-300" />
                    {tr(language, `Đang hồi mũi tên #${player.arrows + 1}`, `Recharging Arrow #${player.arrows + 1}`)}
                  </span>
                  <span className="font-mono text-amber-300 font-bold">
                    {arrowRegenRemSec.toFixed(1)}s
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-900 border border-stone-700 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 via-yellow-400 to-lime-300 transition-all duration-75"
                    style={{ width: `${arrowRegenPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-1 lg:gap-1.5 xl:gap-2.5 bg-stone-950/90 border-2 border-amber-700/60 rounded-2xl p-1.5 xl:p-2 shadow-2xl">
              {/* Slot 1: Equipped Melee + Ref-driven Cooldown Sweep & Combo Badge (0 HUD re-renders!) */}
              <div
                data-tour="skill-melee"
                className="relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 border-2 flex flex-col items-center justify-center p-1 shadow-inner overflow-hidden"
                style={{ borderColor: meleeColor }}
                title={`${getWeaponDisplayName(player.equippedMelee)} (+${player.equippedMelee.damageBonus} ATK)`}
              >
                <DesktopMeleeLiveOverlay />
                <Sword className="w-5 h-5 xl:w-6 xl:h-6 relative z-10" style={{ color: meleeColor }} />
                <span className="text-[8px] xl:text-[9px] text-stone-200 font-semibold truncate w-full text-center mt-0.5 xl:mt-1 relative z-10">
                  {player.equippedMelee.name.split(' ')[0]}
                  {(player.equippedMelee.upgradeLevel ?? 0) > 0
                    ? ` +${player.equippedMelee.upgradeLevel}`
                    : ''}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-stone-400 z-10">
                  LMB
                </span>
              </div>

              {/* Slot 2: Equipped Bow + Arrow Count */}
              <div
                data-tour="skill-bow"
                className="relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 border-2 flex flex-col items-center justify-center p-1 shadow-inner overflow-hidden"
                style={{ borderColor: bowColor }}
                title={`${getWeaponDisplayName(player.equippedBow)} (+${player.equippedBow.damageBonus} ATK)`}
              >
                {bowShotCdPct > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-stone-950/75 pointer-events-none"
                    style={{ height: `${bowShotCdPct}%` }}
                  />
                )}
                <Crosshair className="w-4 h-4 xl:w-5 xl:h-5 relative z-10" style={{ color: bowColor }} />
                <span className="text-[9px] xl:text-[10px] font-mono font-bold text-amber-200 mt-0.5 relative z-10">
                  {player.arrows}/{player.maxArrows}
                  {(player.equippedBow.upgradeLevel ?? 0) > 0
                    ? ` +${player.equippedBow.upgradeLevel}`
                    : ''}
                </span>
                <div className="w-9 xl:w-12 h-1 xl:h-1.5 rounded-full bg-stone-950 border border-stone-700 overflow-hidden mt-0.5 relative z-10">
                  <div
                    className={`h-full transition-all duration-75 ${
                      isRegenArrow
                        ? 'bg-gradient-to-r from-amber-500 to-yellow-300'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${arrowRegenPct}%` }}
                  />
                </div>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-stone-400 z-10">
                  RMB
                </span>
              </div>

              {/* Slot 3: Weapon Art [R] */}
              <div
                data-tour="skill-art"
                className={`relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 border-2 flex flex-col items-center justify-center p-1 shadow-inner overflow-hidden ${
                  activeWeaponArt ? '' : 'opacity-45'
                }`}
                style={{ borderColor: activeWeaponArt ? activeWeaponArt.art.colorHex : '#57534e' }}
                title={
                  activeWeaponArt
                    ? `[R] ${WEAPON_ART_TEXT_I18N[language][activeWeaponArt.art.kind].name}: ${WEAPON_ART_TEXT_I18N[language][activeWeaponArt.art.kind].desc}`
                    : tr(
                        language,
                        'Kỹ năng vũ khí [R] mở khóa từ trang bị Hiếm trở lên',
                        'Weapon Art [R] unlocks on Rare+ weapons'
                      )
                }
              >
                {artCdPct > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-stone-950/80 pointer-events-none"
                    style={{ height: `${artCdPct}%` }}
                  />
                )}
                <Zap
                  className="w-4 h-4 xl:w-5 xl:h-5 relative z-10"
                  style={{ color: activeWeaponArt ? activeWeaponArt.art.colorHex : '#a8a29e' }}
                />
                <span className="text-[8px] xl:text-[9px] font-bold text-stone-100 truncate w-full text-center mt-0.5 relative z-10">
                  {artRemMs > 0
                    ? `${(artRemMs / 1000).toFixed(1)}s`
                    : activeWeaponArt
                    ? WEAPON_ART_TEXT_I18N[language][activeWeaponArt.art.kind].name.split(' ')[0]
                    : 'Rare+'}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-amber-300 z-10">
                  R
                </span>
              </div>

              {/* Slot 4: Tactical Item [G] (Smoke Bomb / Bear Trap) */}
              <button
                type="button"
                onClick={() => useNextTacticalItem()}
                disabled={!nextTactical}
                className="pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 disabled:opacity-45 border-2 border-sky-500/70 flex flex-col items-center justify-center p-1 transition active:scale-95"
                title={
                  nextTactical
                    ? `[G] ${TACTICAL_TEXT_I18N[language][nextTactical].name}`
                    : tr(
                        language,
                        'Mua Bom Khói / Bẫy Gấu tại Bàn Rèn [B]',
                        'Buy Smoke Bomb / Bear Trap at Forge [B]'
                      )
                }
              >
                {nextTactical === 'BEAR_TRAP' ? (
                  <ShieldAlert className="w-4 h-4 xl:w-5 xl:h-5 text-rose-400" />
                ) : (
                  <Cloud className="w-4 h-4 xl:w-5 xl:h-5 text-slate-300" />
                )}
                <span className="text-[8px] xl:text-[9px] font-bold text-sky-200 mt-0.5 truncate w-full text-center">
                  {nextTactical
                    ? language === 'en'
                      ? nextTactical === 'SMOKE_BOMB'
                        ? 'Smoke'
                        : 'Trap'
                      : TACTICAL_ITEM_META[nextTactical].shortName
                    : tr(language, 'Trống', 'Empty')}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-amber-300">
                  G
                </span>
                <span className="absolute -top-1.5 -right-1.5 px-1.5 rounded-full bg-sky-500 text-stone-950 text-[9px] font-extrabold">
                  {player.tacticalItems.length}/2
                </span>
              </button>

              {/* Slot 5: Torch [T] (20s warm light, stackable up to 5) */}
              <button
                type="button"
                data-tour="skill-torch"
                onClick={() => useTorch()}
                disabled={player.torches <= 0 && !torchActive}
                className={`pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 border-2 flex flex-col items-center justify-center p-1 transition active:scale-95 overflow-hidden ${
                  torchActive
                    ? 'border-orange-400 shadow-[0_0_16px_rgba(251,146,60,0.55)]'
                    : player.torches > 0
                    ? 'border-orange-500/70'
                    : 'border-stone-700 opacity-45'
                }`}
                title={tr(
                  language,
                  'Bật Đuốc [T] — Chiếu sáng rộng 16.5m trong 20 giây (Mua tại Bàn Rèn [B])',
                  'Light Torch [T] — 16.5m warm light for 20s (Buy at Forge [B])'
                )}
              >
                {torchActive && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-orange-500/30 pointer-events-none"
                    style={{ height: `${torchBurnPct}%` }}
                  />
                )}
                <Flame
                  className={`w-4 h-4 xl:w-5 xl:h-5 relative z-10 ${
                    torchActive ? 'text-amber-300 animate-pulse' : 'text-orange-400'
                  }`}
                />
                <span className="text-[9px] xl:text-[10px] font-mono font-bold text-amber-200 mt-0.5 relative z-10">
                  {torchActive ? `${(torchRemMs / 1000).toFixed(1)}s` : `x${player.torches}`}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-amber-300 z-10">
                  T
                </span>
                {torchActive && player.torches > 0 && (
                  <span className="absolute top-0.5 right-1 text-[8px] font-mono font-bold text-orange-300 z-10">
                    x{player.torches}
                  </span>
                )}
              </button>

              {/* Slot 6: Health Potion [Q] */}
              <button
                type="button"
                onClick={healPlayerWithPotion}
                className="pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 border-2 border-emerald-500/70 flex flex-col items-center justify-center p-1 transition active:scale-95"
                title={tr(language, 'Uống Bình Máu (Hồi 40% Máu tối đa)', 'Drink Health Potion (Heals 40% Max HP)')}
              >
                <FlaskConical className="w-5 h-5 xl:w-6 xl:h-6 text-rose-400" />
                <span className="text-[10px] xl:text-xs font-mono font-bold text-emerald-300 mt-0.5">
                  x{player.potions}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-amber-300">
                  Q
                </span>
              </button>

              {/* Slot 7: Ancient Forge & Field Shop [B] */}
              <button
                type="button"
                data-tour="skill-forge"
                onClick={() => toggleForge()}
                className={`pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 border-2 flex flex-col items-center justify-center p-1 transition active:scale-95 ${
                  isPvp && !nearbyForge
                    ? 'border-stone-700 opacity-50'
                    : isPvp && nearbyForge
                    ? 'border-amber-300 shadow-[0_0_16px_rgba(251,146,60,0.75)]'
                    : 'border-orange-500/75'
                }`}
                title={
                  isPvp && !nearbyForge
                    ? tr(
                        language,
                        'Chế độ PvP: Chỉ mở Cửa hàng khi đứng gần Bàn Rèn Cổ (phát sáng cam)!',
                        'PvP Rule: Walk up to a glowing Ancient Forge Altar to open the Shop!'
                      )
                    : tr(language, 'Bàn Rèn Cổ & Cửa hàng Embers [B / F]', 'Ancient Forge & Embers Shop [B / F]')
                }
              >
                <Hammer className="w-4 h-4 xl:w-5 xl:h-5 text-orange-400" />
                <span className="text-[9px] xl:text-[10px] font-semibold text-amber-200 mt-0.5">
                  {tr(language, 'Rèn', 'Forge')}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-amber-300">
                  {isPvp ? 'F' : 'B'}
                </span>
              </button>

              {/* Slot 8: Inventory [I] */}
              <button
                type="button"
                data-tour="btn-bag"
                onClick={() => toggleInventory()}
                className="pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 border-2 border-amber-500/70 flex flex-col items-center justify-center p-1 transition active:scale-95"
                title={tr(language, 'Mở Kho Vũ Khí [I / Tab]', 'Open Equipment Bag [I / Tab]')}
              >
                <Backpack className="w-5 h-5 xl:w-6 xl:h-6 text-amber-300" />
                <span className="text-[9px] xl:text-[10px] font-semibold text-amber-200 mt-0.5">
                  {tr(language, 'Túi', 'Bag')}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-amber-300">
                  I
                </span>
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 xl:w-5 xl:h-5 rounded-full bg-amber-500 text-stone-950 text-[9px] xl:text-[10px] font-extrabold flex items-center justify-center">
                  {player.inventory.length}
                </span>
              </button>
            </div>
          </div>

          {/* Bottom-Right: Room Chat stacked cleanly above Dodge Cooldown & Controls (never overlaps!) */}
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <RoomChatBox compact={false} inline />
            <div
              data-tour="skill-dodge"
              className="hidden md:flex items-center gap-2.5 xl:gap-3 bg-stone-950/90 border border-stone-700/70 rounded-xl px-3 py-1.5 xl:px-3.5 xl:py-2 text-[11px] xl:text-xs text-stone-300 shadow-lg whitespace-nowrap"
            >
              <div className="flex flex-col gap-1 min-w-[96px] xl:min-w-[110px]">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-semibold text-stone-100">Space</span>
                  <span
                    className={dodgeReady ? 'text-sky-300 font-semibold' : 'font-mono text-amber-300'}
                  >
                    {dodgeReady ? tr(language, 'Sẵn sàng', 'Ready') : `${(dodgeRemMs / 1000).toFixed(1)}s`}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      dodgeReady ? 'bg-sky-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${dodgeFillPct}%` }}
                  />
                </div>
              </div>
              <span className="hidden xl:inline text-stone-600">|</span>
              <div className="hidden xl:block">
                <span className="font-semibold text-stone-100">WASD</span>{' '}
                {tr(language, 'Di chuyển', 'Move')}
              </div>
              <span className="hidden xl:inline text-stone-600">|</span>
              <div className="hidden xl:block">
                <span className="font-semibold text-stone-100">F</span>{' '}
                {tr(language, 'Nhặt / Mở', 'Loot / Open')}
              </div>
              <span className="hidden xl:inline text-stone-600">|</span>
              <div className="hidden xl:block">
                <span className="font-semibold text-stone-100">E</span>{' '}
                {tr(language, 'Cung', 'Bow')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile / Spectator Room Chat Box (Desktop living chat is stacked inline in bottom-right above!) */}
      {(isCompactLandscape || isSpectating) && <RoomChatBox compact={isCompactLandscape} />}
    </div>
  );
}
