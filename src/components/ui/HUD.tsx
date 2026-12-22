import { memo, useEffect, useRef, useState } from 'react';
import { CharacterSkillBar } from './CharacterSkillBar';
import { useNpcStore } from '../../store/useNpcStore';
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
  HeartPulse,
  Keyboard,
  Leaf,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Menu,
  MessageCircle,
  Moon,
  Pause,
  Send,
  Shield,
  ShieldAlert,
  Skull,
  Snowflake,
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
  ZoomIn,
  ZoomOut,
  MapPin,
} from 'lucide-react';
import {
  getMaxInventorySlots,
  getUsedInventorySlots,
  PVP_MAX_LEVEL,
  useGameStore,
} from '../../store/useGameStore';
import { useItemAssetStore } from '../../store/useItemAssetStore';
import { useWeatherStore } from '../../store/useWeatherStore';
import { useCharacterStore } from '../../store/useCharacterStore';
import { getLiveGameConfig, useLiveKeybinds } from '../../data/gameConfig';
import {
  getKeybindLabel,
  KEYBIND_ACTION_META,
  KEYBIND_CATEGORIES,
  KEYBIND_CATEGORY_META,
  matchesKeybind,
} from '../../../shared/keybindsConfig.mjs';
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
  OPEN_WORLD_BOSS_META,
  ZONE_LABELS,
} from '../../data/worldLayout';
import { getLiveWorldRegions, sampleLiveBiomeAt } from '../../data/worldRegionsStore';
import { getOrBakeWorldBiomeAssets } from '../../utils/biomeTextureBaker';
import { multiplayerClient } from '../../net/multiplayerClient';
import { getGraphicsConfig } from '../../utils/graphicsQuality';
import {
  getLocalizedBossName,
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

interface MapPoiItem {
  id: string;
  kind: 'PLAYER' | 'ALLY' | 'BOSS' | 'PORTAL' | 'FORGE' | 'SHRINE' | 'SANCTUARY' | 'AIRDROP';
  x: number;
  z: number;
  shortLabel: string;
  title: string;
  subtitle: string;
  statusText: string;
  detailText: string;
  accentColor: string;
}

const MINIMAP_ZOOM_STEPS = [1, 1.5, 2.2, 3.0] as const;

function drawMapCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  zoom: number,
  isExpanded: boolean,
  selectedPoiId: string | null,
  nowMs: number,
  outPois?: MapPoiItem[]
): void {
  const halfSize = getActiveWorldHalfSize();
  const worldSpan = halfSize * 2;
  const store = useGameStore.getState();
  const lang = store.language;
  const isPvp = store.mode === 'PVP';

  const specTarget =
    gameRefs.isSpectating && gameRefs.spectatingPlayerId
      ? gameRefs.remotePlayers.get(gameRefs.spectatingPlayerId)
      : undefined;
  const obs = specTarget && specTarget.alive ? specTarget.currentPos : gameRefs.playerPosition;

  // Camera window on map: at zoom=1 show entire map centered at (0,0); when zoomed in, follow player cleanly clamped to map edges
  const viewSpan = worldSpan / Math.max(1, zoom);
  const halfView = viewSpan / 2;
  const maxCenter = Math.max(0, halfSize - halfView);
  const viewCenterX = zoom <= 1.01 ? 0 : Math.max(-maxCenter, Math.min(maxCenter, obs.x));
  const viewCenterZ = zoom <= 1.01 ? 0 : Math.max(-maxCenter, Math.min(maxCenter, obs.z));

  const toMap = (wx: number, wz: number): [number, number] => [
    ((wx - (viewCenterX - halfView)) / viewSpan) * w,
    ((wz - (viewCenterZ - halfView)) / viewSpan) * h,
  ];
  const pxScale = (w / 120) * (isExpanded ? 0.62 : 1.0);

  ctx.clearRect(0, 0, w, h);

  // Base terrain: Painted Multi-Biome World Map for Open World, MOBA dark-emerald for PvP
  if (!isPvp) {
    const baked = getOrBakeWorldBiomeAssets(halfSize);
    const spanFull = baked.worldSpanHalf * 2;
    const srcX = ((viewCenterX - halfView + baked.worldSpanHalf) / spanFull) * baked.paintedMapCanvas.width;
    const srcY = ((viewCenterZ - halfView + baked.worldSpanHalf) / spanFull) * baked.paintedMapCanvas.height;
    const srcW = (viewSpan / spanFull) * baked.paintedMapCanvas.width;
    const srcH = (viewSpan / spanFull) * baked.paintedMapCanvas.height;
    ctx.drawImage(baked.paintedMapCanvas, srcX, srcY, srcW, srcH, 0, 0, w, h);

    if (store.isNight) {
      ctx.fillStyle = 'rgba(7, 15, 28, 0.34)';
      ctx.fillRect(0, 0, w, h);
    }

    // Soft parchment edge vignette matching the painted world map aesthetic
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.32, w * 0.5, h * 0.5, w * 0.72);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(8, 16, 18, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  } else {
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.08, w * 0.5, h * 0.5, w * 0.72);
    if (store.isNight) {
      bgGrad.addColorStop(0, '#102124');
      bgGrad.addColorStop(1, '#091316');
    } else {
      bgGrad.addColorStop(0, '#173124');
      bgGrad.addColorStop(1, '#0e2018');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // Outer forest border rim (maps the perimeter visually like a MOBA arena frame)
  const [minX, minZ] = toMap(-halfSize, -halfSize);
  const [maxX, maxZ] = toMap(halfSize, halfSize);
  ctx.save();
  ctx.strokeStyle = store.isNight ? 'rgba(56, 189, 248, 0.20)' : 'rgba(134, 239, 172, 0.22)';
  ctx.lineWidth = Math.max(2, (5 / viewSpan) * w);
  ctx.strokeRect(minX, minZ, maxX - minX, maxZ - minZ);
  ctx.restore();

  // Subtle tactical grid lines
  const gridStep = halfSize >= 90 ? 40 : 24;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = -halfSize; gx <= halfSize; gx += gridStep) {
    const [mx] = toMap(gx, 0);
    ctx.moveTo(mx, 0);
    ctx.lineTo(mx, h);
  }
  for (let gz = -halfSize; gz <= halfSize; gz += gridStep) {
    const [, mz] = toMap(0, gz);
    ctx.moveTo(0, mz);
    ctx.lineTo(w, mz);
  }
  ctx.stroke();

  // Multi-Boss Spirit Shrine Arenas list
  const arenas = store.bossArenas.length > 0 ? store.bossArenas : getActiveBossArenas();

  // MOBA-style clean road/lane topology connecting Start Clearing to Boss Sanctums
  if (!isPvp) {
    const [scx, scz] = toMap(0, 27.5);
    ctx.save();
    ctx.strokeStyle = 'rgba(214, 186, 134, 0.22)';
    ctx.lineWidth = Math.max(2.2, (3.2 / viewSpan) * w);
    ctx.lineCap = 'round';
    for (let i = 0; i < arenas.length; i++) {
      const a = arenas[i];
      const [ax, az] = toMap(a.center[0], a.center[1]);
      ctx.beginPath();
      ctx.moveTo(scx, scz);
      ctx.lineTo(ax, az);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Dynamic Multi-Region Waypoints & Bilingual Labels (Open World)
  const placedLabelBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  if (!isPvp) {
    const worldRegions = getLiveWorldRegions().regions.filter((r) => r.enabled);

    for (const reg of worldRegions) {
      const [wx, wz] = toMap(reg.waypoint.x, reg.waypoint.z);
      const rDot = isExpanded ? 6.0 : Math.max(3.2, 4.0 * pxScale * 0.55);

      // Glowing concentric waypoint ring (matching the reference world map!)
      ctx.save();
      ctx.beginPath();
      ctx.arc(wx, wz, rDot + 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fill();
      ctx.strokeStyle = reg.waypoint.color;
      ctx.lineWidth = isExpanded ? 2.0 : 1.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(wx, wz, Math.max(2, rDot * 0.45), 0, Math.PI * 2);
      ctx.fillStyle = reg.waypoint.color;
      ctx.fill();
      ctx.restore();

      // Zoom-tiered non-overlapping region title on expanded World Map
      if (isExpanded) {
        const label = lang === 'vi' ? reg.name.vi : reg.name.en;
        const fontSize = Math.max(11, Math.min(14, Math.round(11.5 + (zoom - 1) * 1.4)));
        ctx.save();
        ctx.font = `700 ${fontSize}px "Georgia", serif`;
        const tw = ctx.measureText(label).width;
        const lx = Math.max(tw * 0.5 + 8, Math.min(w - tw * 0.5 - 8, wx));
        const ly = Math.max(fontSize + 8, wz - rDot - 7);
        const box = { x1: lx - tw * 0.5 - 5, y1: ly - fontSize - 3, x2: lx + tw * 0.5 + 5, y2: ly + 3 };
        const overlaps = placedLabelBoxes.some(
          (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
        );
        if (!overlaps) {
          placedLabelBoxes.push(box);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = 3.4;
          ctx.strokeStyle = 'rgba(10, 15, 24, 0.92)';
          ctx.strokeText(label, lx, ly);
          ctx.fillStyle = '#fefce8';
          ctx.fillText(label, lx, ly);
        }
        ctx.restore();
      }

      if (outPois) {
        const regName = lang === 'vi' ? reg.name.vi : reg.name.en;
        const regSub = lang === 'vi' ? reg.subtitle.vi : reg.subtitle.en;
        outPois.push({
          id: `region-wp-${reg.id}`,
          kind: 'PORTAL',
          x: reg.waypoint.x,
          z: reg.waypoint.z,
          shortLabel: regName,
          title: regName,
          subtitle: `${regSub} • Lv.${reg.levelMin}–${reg.levelMax}`,
          statusText: reg.isSafeZone
            ? tr(lang, 'Vùng an toàn', 'Safe Region')
            : tr(lang, `Cấp khuyến nghị ${reg.levelMin}–${reg.levelMax}`, `Recommended Lv.${reg.levelMin}–${reg.levelMax}`),
          detailText: tr(
            lang,
            `Điểm dịch chuyển vùng ${reg.name.vi}. Kích thước ${reg.width}×${reg.height}m.`,
            `Region waypoint for ${reg.name.en}. Region span ${reg.width}×${reg.height}m.`
          ),
          accentColor: reg.waypoint.color,
        });
      }
    }
  }

  // Start Clearing Safe Sanctuary ring (non-PvP)
  if (!isPvp) {
    const [scx, scz] = toMap(0, 27.5);
    const scR = Math.max(6, (11.2 / viewSpan) * w);
    ctx.beginPath();
    ctx.arc(scx, scz, scR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.55)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    if (outPois) {
      outPois.push({
        id: 'sanctuary-clearing',
        kind: 'SANCTUARY',
        x: 0,
        z: 27.5,
        shortLabel: tr(lang, 'Khởi Đầu', 'Start'),
        title: tr(lang, 'Bãi Cỏ Khởi Đầu (Thánh Địa)', 'Start Clearing (Safe Sanctuary)'),
        subtitle: tr(lang, 'Vùng an toàn • Rương & Cổng Trung Tâm', 'Safe Zone • Starter Chest & Hub Portal'),
        statusText: tr(lang, 'An toàn — Quái không tấn công', 'Safe — Monsters cannot enter'),
        detailText: tr(
          lang,
          'Điểm khởi hành an toàn, có Cổng Dịch Chuyển trung tâm để di chuyển nhanh tới mọi phòng Boss đã mở khóa.',
          'Safe starting haven featuring the Hub Teleport Portal to fast-travel to any unlocked Boss Sanctum.'
        ),
        accentColor: '#4ade80',
      });
    }
  }

  // Multi-Boss Spirit Shrine Arenas
  for (let i = 0; i < arenas.length; i++) {
    const arena = arenas[i];
    const bossEntry = store.bosses.find((b) => b.id === arena.arenaId);
    const isCleared = Boolean(bossEntry?.defeated || arena.isCleared);
    const isAwakened = Boolean(bossEntry?.active && !isCleared);
    const [sx, sz] = toMap(arena.center[0], arena.center[1]);
    const shrinePxR = Math.max(8, (arena.radius / viewSpan) * w);
    ctx.beginPath();
    ctx.arc(sx, sz, shrinePxR, 0, Math.PI * 2);
    ctx.fillStyle = isCleared
      ? 'rgba(250, 204, 21, 0.16)'
      : isAwakened
      ? 'rgba(239, 68, 68, 0.28)'
      : 'rgba(248, 113, 113, 0.12)';
    ctx.fill();
    ctx.strokeStyle = isCleared ? '#facc15' : isAwakened ? '#ef4444' : 'rgba(248, 113, 113, 0.62)';
    ctx.lineWidth = isCleared || isAwakened ? 1.7 : 1.1;
    ctx.stroke();
  }

  if (!isPvp) {
    // Meadow Road center path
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
    ctx.strokeStyle = 'rgba(217, 174, 118, 0.34)';
    ctx.lineWidth = Math.max(2.2, (3.2 / viewSpan) * w);
    ctx.stroke();
  }

  // Stealth Bushes (very soft tactical shading so key icons never get lost)
  const bushR = Math.max(1.5, (2.1 / viewSpan) * w);
  ctx.fillStyle = 'rgba(34, 139, 78, 0.34)';
  for (const b of getActiveBushes()) {
    const [bx, bz] = toMap(b.x, b.z);
    if (bx < -8 || bx > w + 8 || bz < -8 || bz > h + 8) continue;
    ctx.beginPath();
    ctx.arc(bx, bz, bushR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mud Puddles (soft low-contrast earth tint)
  ctx.fillStyle = 'rgba(92, 64, 42, 0.34)';
  for (const m of getActiveMudPuddles()) {
    const [mx, mz] = toMap(m.x, m.z);
    if (mx < -10 || mx > w + 10 || mz < -10 || mz > h + 10) continue;
    const rPx = Math.max(1.3, (m.radius / viewSpan) * w);
    ctx.beginPath();
    ctx.arc(mx, mz, rPx, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ancient Forge Altars (orange diamond)
  const forgeAltars = getActiveForgeAltars();
  for (let i = 0; i < forgeAltars.length; i++) {
    const fa = forgeAltars[i];
    const [fx, fz] = toMap(fa.x, fa.z);
    const sz = isExpanded ? 4.8 : 2.8;
    ctx.save();
    ctx.translate(fx, fz);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = isExpanded ? 1.4 : 0.9;
    ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
    ctx.restore();

    if (outPois) {
      outPois.push({
        id: `forge-${fa.id}`,
        kind: 'FORGE',
        x: fa.x,
        z: fa.z,
        shortLabel: tr(lang, 'Bàn Rèn', 'Forge'),
        title: tr(lang, `Bàn Rèn Cổ #${i + 1}`, `Ancient Forge Altar #${i + 1}`),
        subtitle: tr(lang, 'Cường hóa vũ khí & Cửa hàng', 'Weapon Upgrades & Shop'),
        statusText: tr(lang, 'Đang hoạt động', 'Active'),
        detailText: tr(
          lang,
          'Đứng gần Bàn Rèn (nhấn F hoặc B) để cường hóa vũ khí +1 → +3, mua Bình Máu, Mũi Tên, Đuốc, Bom Khói và Bẫy Gấu.',
          'Approach this Forge (press F or B) to upgrade weapons +1 → +3 and buy Potions, Arrows, Torches, Smoke Bombs & Bear Traps.'
        ),
        accentColor: '#f97316',
      });
    }
  }

  // Wind Shrines (sky blue circle)
  for (let i = 0; i < store.windShrines.length; i++) {
    const ws = store.windShrines[i];
    const [wx, wz] = toMap(ws.x, ws.z);
    const ready = nowMs >= ws.cooldownUntil;
    ctx.beginPath();
    ctx.arc(wx, wz, isExpanded ? 4.4 : 2.4, 0, Math.PI * 2);
    ctx.fillStyle = ready ? '#38bdf8' : '#475569';
    ctx.fill();
    if (isExpanded) {
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    if (outPois) {
      const remSec = Math.max(0, Math.ceil((ws.cooldownUntil - nowMs) / 1000));
      outPois.push({
        id: `wind-${ws.id}`,
        kind: 'SHRINE',
        x: ws.x,
        z: ws.z,
        shortLabel: tr(lang, 'Đền Gió', 'Wind'),
        title: tr(lang, `Đền Thờ Gió #${i + 1}`, `Wind Shrine #${i + 1}`),
        subtitle: tr(lang, 'Tăng tốc chạy & Hồi chiêu lướt', 'Speed Boost & Dash Buff'),
        statusText: ready
          ? tr(lang, 'Sẵn sàng kích hoạt', 'Ready to activate')
          : tr(lang, `Đang hồi (${remSec}s)`, `Recharging (${remSec}s)`),
        detailText: tr(
          lang,
          'Chạm vào Đền Gió để nhận luồng gió tăng mạnh tốc độ di chuyển trong vài giây, rất hữu ích khi vượt map rộng hoặc né địch.',
          'Touch a Wind Shrine to gain a burst of movement speed for traversing the Open World or escaping danger.'
        ),
        accentColor: '#38bdf8',
      });
    }
  }

  // Unopened PvP Airdrop Chests (glowing gold/purple Star)
  for (let i = 0; i < store.airdropChests.length; i++) {
    const ac = store.airdropChests[i];
    if (ac.opened) continue;
    const [ax, az] = toMap(ac.x, ac.z);
    const starR = isExpanded ? 7.2 : 5.2;
    ctx.save();
    ctx.translate(ax, az);
    ctx.beginPath();
    for (let s = 0; s < 5; s++) {
      const a1 = (s * 4 * Math.PI) / 5 - Math.PI / 2;
      const px = Math.cos(a1) * starR;
      const py = Math.sin(a1) * starR;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#fef08a';
    ctx.fill();
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    if (outPois) {
      outPois.push({
        id: `airdrop-${ac.id}`,
        kind: 'AIRDROP',
        x: ac.x,
        z: ac.z,
        shortLabel: tr(lang, 'Rương Hiếm', 'Airdrop'),
        title: tr(lang, 'Rương Thiên Thạch', 'Airdrop Supply Chest'),
        subtitle: tr(lang, 'Vũ khí Sử Thi / Huyền Thoại', 'Epic / Legendary Loot'),
        statusText: tr(lang, 'Chưa mở', 'Unopened'),
        detailText: tr(
          lang,
          'Giữ phím F cạnh rương để mở và nhận trang bị cấp cao.',
          'Hold F next to the chest to open and claim high-tier gear.'
        ),
        accentColor: '#c084fc',
      });
    }
  }

  // Living visible enemies (subdued MOBA-style minion dots so heroes/allies/bosses always lead the eye)
  for (const enemy of store.enemies) {
    if (enemy.state === 'DEAD') continue;
    const ep = gameRefs.enemyPositions.get(enemy.id);
    const wx = ep ? ep.x : enemy.position[0];
    const wz = ep ? ep.z : enemy.position[2];
    if (!canObserverSeeTarget(obs.x, obs.z, wx, wz)) continue;
    const [ex, ez] = toMap(wx, wz);
    if (ex < -6 || ex > w + 6 || ez < -6 || ez > h + 6) continue;
    ctx.beginPath();
    ctx.arc(ex, ez, isExpanded ? 2.8 : 1.7, 0, Math.PI * 2);
    ctx.fillStyle =
      enemy.kind === 'WOLF'
        ? 'rgba(192, 132, 252, 0.78)'
        : enemy.kind === 'WISP'
        ? 'rgba(34, 211, 238, 0.78)'
        : 'rgba(251, 113, 133, 0.75)';
    ctx.fill();
  }

  // Live NPC Markers (supports moving/roaming NPCs in real time!)
  if (store.mode !== 'PVP') {
    for (const npcPos of gameRefs.npcPositions.values()) {
      const [nx, nz] = toMap(npcPos.x, npcPos.z);
      if (nx < -8 || nx > w + 8 || nz < -8 || nz > h + 8) continue;
      const r = isExpanded ? 4.8 : 3.2;
      ctx.save();
      ctx.translate(nx, nz);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = npcPos.colorHex || '#f59e0b';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = isExpanded ? 1.5 : 1.0;
      ctx.fillRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
      ctx.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
      ctx.restore();
      if (isExpanded) {
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fef3c7';
        ctx.fillText(lang === 'en' ? npcPos.nameEn : npcPos.nameVi, nx, nz - 8);
      }
    }
  }

  // Multi-Boss Arena Markers
  const showNumerals = arenas.length > 1;
  for (let i = 0; i < arenas.length; i++) {
    const arena = arenas[i];
    const bossEntry = store.bosses.find((b) => b.id === arena.arenaId);
    const isCleared = Boolean(bossEntry?.defeated || arena.isCleared);
    const meta = OPEN_WORLD_BOSS_META[i];
    const localizedBoss = getLocalizedBossName(
      bossEntry?.name ?? meta?.bossName ?? `Ancient Forest Guardian ${arena.romanNumeral}`,
      lang
    );
    const zoneName = lang === 'en' ? meta?.zoneNameEn : meta?.zoneNameVi;

    const livePos = gameRefs.bossPositions.get(arena.arenaId);
    const bxWorld = isCleared
      ? arena.center[0]
      : livePos
      ? livePos.x
      : bossEntry?.position[0] ?? arena.center[0];
    const bzWorld = isCleared
      ? arena.center[1]
      : livePos
      ? livePos.z
      : bossEntry?.position[2] ?? arena.center[1];
    const [bx, bz] = toMap(bxWorld, bzWorld);

    if (isCleared) {
      ctx.save();
      ctx.translate(bx, bz);
      const r = isExpanded ? 7.2 : 5.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.32)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.78);
      ctx.lineTo(r * 0.58, 0);
      ctx.lineTo(0, r * 0.78);
      ctx.lineTo(-r * 0.58, 0);
      ctx.closePath();
      ctx.fillStyle = '#fef08a';
      ctx.fill();
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(bx, bz);
      const scaleB = isExpanded ? 1.38 : 1.0;
      ctx.scale(scaleB, scaleB);
      ctx.beginPath();
      ctx.arc(0, -0.5, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = bossEntry?.active ? '#dc2626' : '#ef4444';
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(-2.1, -1.6, 1.4, 1.4);
      ctx.fillRect(0.7, -1.6, 1.4, 1.4);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-1.5, 1.4, 3.0, 1.2);
      if (showNumerals) {
        ctx.font = 'bold 7.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fef08a';
        ctx.fillText(arena.romanNumeral, 0, -6.5);
      }
      ctx.restore();
    }

    if (outPois) {
      outPois.push({
        id: `boss-${arena.arenaId}`,
        kind: 'BOSS',
        x: bxWorld,
        z: bzWorld,
        shortLabel: showNumerals ? `Boss ${arena.romanNumeral}` : 'Boss',
        title: localizedBoss,
        subtitle: zoneName || tr(lang, `Phòng Boss ${arena.romanNumeral}`, `Boss Sanctum ${arena.romanNumeral}`),
        statusText: isCleared
          ? tr(lang, 'Đã hạ gục • Cổng Dịch Chuyển đã mở', 'Defeated • Teleport Portal unlocked')
          : bossEntry?.active
          ? tr(lang, `Đang giao chiến (${bossEntry.hp}/${bossEntry.maxHp} HP)`, `In Combat (${bossEntry.hp}/${bossEntry.maxHp} HP)`)
          : tr(lang, `Chưa khiêu chiến (${bossEntry?.maxHp ?? 0} HP)`, `Awaiting Challenger (${bossEntry?.maxHp ?? 0} HP)`),
        detailText: isCleared
          ? tr(
              lang,
              'Boss tại khu vực này đã bị đánh bại. Bạn có thể dịch chuyển nhanh đến cổng tại đây bất cứ lúc nào.',
              'This Sanctum Boss has been defeated. You can fast-travel here via its Teleport Portal anytime.'
            )
          : tr(
              lang,
              'Bước vào vòng Đền Thờ để khiêu chiến Boss. Hạ gục Boss để nhận trang bị Huyền Thoại và mở khóa Cổng Dịch Chuyển.',
              'Step inside the Shrine ring to challenge the Boss. Defeat it for Legendary loot and to unlock a Teleport Portal.'
            ),
        accentColor: isCleared ? '#facc15' : '#ef4444',
      });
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
      const r = isExpanded ? 6.5 : 4.5;
      ctx.save();
      ctx.translate(px, pz);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.30)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.85, 0);
      ctx.closePath();
      ctx.fillStyle = pt.isHub ? '#7dd3fc' : pt.accentColor || '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = isExpanded ? 1.4 : 1.0;
      ctx.stroke();
      ctx.restore();

      if (outPois) {
        outPois.push({
          id: `portal-${pt.id}`,
          kind: 'PORTAL',
          x: pt.x,
          z: pt.z,
          shortLabel: pt.isHub ? tr(lang, 'Cổng Chính', 'Hub') : tr(lang, 'Cổng', 'Portal'),
          title: lang === 'en' ? pt.nameEn : pt.nameVi,
          subtitle: tr(lang, 'Cổng Dịch Chuyển Thế Giới Mở', 'Open World Teleport Portal'),
          statusText: tr(lang, 'Đã mở khóa', 'Unlocked'),
          detailText: tr(
            lang,
            'Đến gần cổng và nhấn F để mở bản đồ dịch chuyển tức thì giữa các phòng Boss và Khu Khởi Đầu.',
            'Walk near any unlocked portal and press F to instantly teleport between Boss Sanctums and the Start Clearing.'
          ),
          accentColor: pt.accentColor || '#38bdf8',
        });
      }
    }
  }

  // Remote players (teammates in Co-op with distinct pulsing emerald ally ring; visible rivals in PvP)
  const pulseCycle = (nowMs * 0.0022) % 1;
  const allyBlink = 0.55 + 0.45 * Math.sin(nowMs * 0.009);
  for (const rp of gameRefs.remotePlayers.values()) {
    if (isPvp && (!rp.alive || rp.hp <= 0)) continue;
    const isSpecSelf = gameRefs.isSpectating && gameRefs.spectatingPlayerId === rp.id;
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
        rp.stealthBroken,
        Boolean(rp.inStealth)
      )
    ) {
      continue;
    }
    const [tx, tz] = toMap(rp.currentPos.x, rp.currentPos.z);
    const isRpDowned = !isPvp && Boolean(rp.isDowned || rp.playerState === 'DOWNED');
    if (isRpDowned) {
      const blinkPhase = (nowMs * 0.004) % 1;
      const blinkOn = Math.floor(nowMs / 260) % 2 === 0;
      ctx.beginPath();
      ctx.arc(tx, tz, (isExpanded ? 6 : 4.2) + blinkPhase * 8.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(244, 63, 94, ${(1 - blinkPhase) * 0.95})`;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(tx, tz, isExpanded ? 5.6 : 4.0, 0, Math.PI * 2);
      ctx.fillStyle = blinkOn ? '#fb7185' : '#fde047';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (!isPvp) {
      // MOBA-style Co-op Teammate Portrait Pin: pulsing emerald halo + crisp circular badge with initial
      const baseR = isExpanded ? 7.2 : 5.0;
      ctx.beginPath();
      ctx.arc(tx, tz, baseR + pulseCycle * (isExpanded ? 8.5 : 5.2), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(52, 211, 153, ${(1 - pulseCycle) * 0.85})`;
      ctx.lineWidth = isExpanded ? 2.0 : 1.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(tx, tz, baseR, 0, Math.PI * 2);
      ctx.fillStyle = '#065f46';
      ctx.fill();
      ctx.strokeStyle = `rgba(110, 231, 183, ${allyBlink})`;
      ctx.lineWidth = isExpanded ? 2.2 : 1.7;
      ctx.stroke();

      const initial = (rp.name || 'A').trim().charAt(0).toUpperCase() || 'A';
      ctx.font = `bold ${isExpanded ? 9 : 6.5}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ecfdf5';
      ctx.fillText(initial, tx, tz + 0.4);
      ctx.textBaseline = 'alphabetic';
    } else {
      // PvP Rival marker (sharp crimson MOBA enemy badge)
      const rR = isSpecSelf ? 5.8 : isExpanded ? 5.6 : 3.9;
      ctx.beginPath();
      ctx.arc(tx, tz, rR, 0, Math.PI * 2);
      ctx.fillStyle = isSpecSelf ? '#fef08a' : '#e11d48';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    if (outPois && !isPvp) {
      outPois.push({
        id: `ally-${rp.id}`,
        kind: 'ALLY',
        x: rp.currentPos.x,
        z: rp.currentPos.z,
        shortLabel: rp.name || tr(lang, 'Đồng đội', 'Ally'),
        title: `${tr(lang, 'Đồng đội', 'Teammate')}: ${rp.name}`,
        subtitle: `LV.${rp.level}`,
        statusText: isRpDowned
          ? tr(lang, 'ĐANG GỤC NGÃ — Cần cứu gấp!', 'DOWNED — Needs rescue!')
          : `${Math.round(rp.hp)}/${Math.round(rp.maxHp)} HP`,
        detailText: isRpDowned
          ? tr(lang, 'Chạy lại gần và giữ phím F để hồi sinh đồng đội!', 'Run close and hold F to revive your teammate!')
          : tr(lang, 'Đồng đội đang chiến đấu cùng bạn trong Thế Giới Mở.', 'Your teammate exploring the Open World with you.'),
        accentColor: '#34d399',
      });
    }
  }

  // Local Living Player Highlight (Liên Quân / MOBA style): Vision Cone + Pulsing Ring + Crisp Hero Pin!
  if (!gameRefs.isSpectating) {
    const [px, pz] = toMap(gameRefs.playerPosition.x, gameRefs.playerPosition.z);
    const userPulse = (nowMs * 0.0026) % 1;
    const userBlinkOn = Math.floor(nowMs / 360) % 2 === 0;
    const coreR = isExpanded ? 7.0 : 5.0;

    // 1. Directional MOBA Vision Cone pointing along playerYaw
    const dirX = Math.sin(gameRefs.playerYaw);
    const dirZ = Math.cos(gameRefs.playerYaw);
    const facingAngle = Math.atan2(dirZ, dirX);
    const coneRadius = coreR * (isExpanded ? 3.8 : 3.2);
    const coneSpread = 0.52;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(px, pz);
    ctx.arc(px, pz, coneRadius, facingAngle - coneSpread, facingAngle + coneSpread);
    ctx.closePath();
    const coneGrad = ctx.createRadialGradient(px, pz, coreR * 0.6, px, pz, coneRadius);
    coneGrad.addColorStop(0, 'rgba(250, 204, 21, 0.42)');
    coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
    ctx.fillStyle = coneGrad;
    ctx.fill();
    ctx.restore();

    // 2. Expanding radar pulse ring
    ctx.beginPath();
    ctx.arc(px, pz, coreR + userPulse * (isExpanded ? 13 : 9), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(250, 204, 21, ${(1 - userPulse) * 0.92})`;
    ctx.lineWidth = isExpanded ? 2.4 : 1.7;
    ctx.stroke();

    // 3. Sharp directional pointer tip
    const tipDist = coreR * 1.95;
    const sideDist = coreR * 0.78;
    ctx.beginPath();
    ctx.moveTo(px + dirX * tipDist, pz + dirZ * tipDist);
    ctx.lineTo(px - dirZ * sideDist, pz + dirX * sideDist);
    ctx.lineTo(px + dirZ * sideDist, pz - dirX * sideDist);
    ctx.closePath();
    ctx.fillStyle = '#fef08a';
    ctx.fill();
    ctx.strokeStyle = '#0c0a09';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // 4. Blinking bright hero badge (unmistakable gold-white core with crisp dark rim)
    ctx.beginPath();
    ctx.arc(px, pz, coreR, 0, Math.PI * 2);
    ctx.fillStyle = userBlinkOn ? '#facc15' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#0c0a09';
    ctx.lineWidth = isExpanded ? 2.3 : 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(px, pz, coreR * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = userBlinkOn ? '#ffffff' : '#0284c7';
    ctx.fill();

    if (outPois) {
      outPois.push({
        id: 'local-player',
        kind: 'PLAYER',
        x: gameRefs.playerPosition.x,
        z: gameRefs.playerPosition.z,
        shortLabel: tr(lang, 'Bạn', 'You'),
        title: tr(lang, 'Vị trí của bạn', 'Your Position'),
        subtitle: `LV.${store.player.level} • ${store.player.currentHp}/${store.player.maxHp} HP`,
        statusText: store.inStealthBush
          ? tr(lang, 'Đang ẩn thân trong bụi rậm', 'Hidden in stealth bush')
          : tr(lang, 'Đang thám hiểm', 'Exploring'),
        detailText: tr(
          lang,
          'Chấm vàng/trắng nhấp nháy kèm mũi tên hướng nhìn biểu thị vị trí trực tiếp của bạn trên bản đồ.',
          'The blinking yellow/white beacon with a facing arrow shows your live position and heading.'
        ),
        accentColor: '#facc15',
      });
    }
  }

  // Draw crisp, zoom-tiered non-overlapping short labels & selected highlight ring ONLY when map is expanded!
  if (isExpanded && outPois) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const pillFontSize = zoom >= 2 ? 11.5 : 10.5;
    ctx.font = `700 ${pillFontSize}px sans-serif`;

    for (let i = 0; i < outPois.length; i++) {
      const poi = outPois[i];
      const [mx, mz] = toMap(poi.x, poi.z);
      if (mx < 10 || mx > w - 10 || mz < 10 || mz > h - 10) continue;

      const isSelected = selectedPoiId === poi.id;
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(mx, mz, 13, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // Region waypoints already have serif titles rendered above — skip duplicate pill labels!
      if (poi.id.startsWith('region-wp-')) continue;

      // Zoom-tiered visibility: keep 1x zoom super clean (secondary Forge/Wind/Sanctuary labels appear at >=1.5x or when selected)
      const isSecondary =
        poi.kind === 'FORGE' || poi.kind === 'SHRINE' || poi.kind === 'SANCTUARY';
      if (isSecondary && zoom < 1.5 && !isSelected) continue;

      const tw = ctx.measureText(poi.shortLabel).width;
      const lx = Math.max(tw * 0.5 + 8, Math.min(w - tw * 0.5 - 8, mx));
      const ly = Math.min(h - 6, mz + 17);
      const box = {
        x1: lx - tw * 0.5 - 5,
        y1: ly - pillFontSize - 2,
        x2: lx + tw * 0.5 + 5,
        y2: ly + 4,
      };
      const overlaps =
        !isSelected &&
        placedLabelBoxes.some(
          (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
        );
      if (overlaps) continue;
      placedLabelBoxes.push(box);

      ctx.fillStyle = 'rgba(12, 10, 9, 0.84)';
      ctx.fillRect(lx - tw / 2 - 4, ly - pillFontSize, tw + 8, pillFontSize + 4);
      ctx.fillStyle = poi.accentColor;
      ctx.fillText(poi.shortLabel, lx, ly);
    }
  }

  // Toxic Fog Safe-Zone Overlay in PvP Mode
  if (isPvp && store.pvpFog.active) {
    const [fcx, fcz] = toMap(store.pvpFog.centerX, store.pvpFog.centerZ);
    const rPx = Math.max(0, (store.pvpFog.radius / viewSpan) * w);
    const nextRPx = Math.max(0, (store.pvpFog.nextRadius / viewSpan) * w);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    if (rPx > 0.5) {
      ctx.arc(fcx, fcz, rPx, 0, Math.PI * 2);
    }
    ctx.fillStyle = 'rgba(74, 222, 128, 0.28)';
    ctx.fill('evenodd');
    ctx.restore();

    if (nextRPx > 1 && Math.abs(nextRPx - rPx) > 1.5) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(fcx, fcz, nextRPx, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    if (rPx > 0.5) {
      ctx.beginPath();
      ctx.arc(fcx, fcz, rPx, 0, Math.PI * 2);
      ctx.strokeStyle = store.pvpFog.shrinking ? '#86efac' : '#4ade80';
      ctx.lineWidth = isExpanded ? 2.4 : 1.8;
      ctx.stroke();
    }
  }
}

function Minimap({ compact = false, targetFps = 15 }: { compact?: boolean; targetFps?: number }) {
  const language = useGameStore((s) => s.language);
  const mode = useGameStore((s) => s.mode);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const expandedCanvasRef = useRef<HTMLCanvasElement>(null);
  const latestPoisRef = useRef<MapPoiItem[]>([]);

  const [zoomIdx, setZoomIdx] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [expandedZoomIdx, setExpandedZoomIdx] = useState(0);
  const [selectedPoi, setSelectedPoi] = useState<MapPoiItem | null>(null);

  const size = compact ? 120 : 176;
  const zoom = MINIMAP_ZOOM_STEPS[zoomIdx];
  const expandedZoom = MINIMAP_ZOOM_STEPS[expandedZoomIdx];

  // Keyboard shortcut toggles expanded map modal (dynamic keybind)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (matchesKeybind(e.code, 'worldMap', getLiveGameConfig().keybinds)) {
        setExpanded((v) => {
          const next = !v;
          if (!next) setSelectedPoi(null);
          return next;
        });
      } else if (e.code === 'Escape' && expanded) {
        setExpanded(false);
        setSelectedPoi(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  // Draw corner minimap
  useEffect(() => {
    let rafId = 0;
    let lastDrawAt = 0;
    const minIntervalMs = 1000 / Math.max(10, targetFps);

    const draw = (ts: number) => {
      rafId = requestAnimationFrame(draw);
      if (document.hidden || ts - lastDrawAt < minIntervalMs) return;
      lastDrawAt = ts;
      const nowMs = performance.now();

      const canvas = canvasRef.current;
      if (canvas && !expanded) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = Math.round(size * dpr);
        if (canvas.width !== targetW || canvas.height !== targetW) {
          canvas.width = targetW;
          canvas.height = targetW;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          drawMapCanvas(ctx, size, size, zoom, false, null, nowMs);
          ctx.restore();
        }
      }
      const expCanvas = expandedCanvasRef.current;
      if (expCanvas && expanded) {
        const rect = expCanvas.getBoundingClientRect();
        const logicalSize = Math.max(320, Math.round(Math.min(rect.width || 680, rect.height || 680)));
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetPx = Math.round(logicalSize * dpr);
        if (expCanvas.width !== targetPx || expCanvas.height !== targetPx) {
          expCanvas.width = targetPx;
          expCanvas.height = targetPx;
        }
        const ctx = expCanvas.getContext('2d');
        if (ctx) {
          const pois: MapPoiItem[] = [];
          ctx.save();
          ctx.scale(dpr, dpr);
          drawMapCanvas(
            ctx,
            logicalSize,
            logicalSize,
            expandedZoom,
            true,
            selectedPoi?.id ?? null,
            nowMs,
            pois
          );
          ctx.restore();
          latestPoisRef.current = pois;
        }
      }
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [size, targetFps, zoom, expanded, expandedZoom, selectedPoi?.id]);

  const handleExpandedCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = expandedCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const halfSize = getActiveWorldHalfSize();
    const worldSpan = halfSize * 2;
    const viewSpan = worldSpan / Math.max(1, expandedZoom);
    const halfView = viewSpan / 2;
    const maxCenter = Math.max(0, halfSize - halfView);
    const obs = gameRefs.playerPosition;
    const viewCenterX = expandedZoom <= 1.01 ? 0 : Math.max(-maxCenter, Math.min(maxCenter, obs.x));
    const viewCenterZ = expandedZoom <= 1.01 ? 0 : Math.max(-maxCenter, Math.min(maxCenter, obs.z));

    let best: MapPoiItem | null = null;
    let bestDistPx = 28;
    for (const poi of latestPoisRef.current) {
      const mx = ((poi.x - (viewCenterX - halfView)) / viewSpan) * rect.width;
      const mz = ((poi.z - (viewCenterZ - halfView)) / viewSpan) * rect.height;
      const d = Math.hypot(mx - clickX, mz - clickY);
      if (d < bestDistPx) {
        bestDistPx = d;
        best = poi;
      }
    }
    setSelectedPoi(best);
  };

  const selectedDistM = selectedPoi
    ? Math.round(
        Math.hypot(
          selectedPoi.x - gameRefs.playerPosition.x,
          selectedPoi.z - gameRefs.playerPosition.z
        )
      )
    : 0;

  return (
    <>
      <div
        data-tour="minimap"
        className="flex flex-col rounded-xl overflow-hidden border-2 border-amber-400/60 bg-stone-950/95 shadow-[0_6px_24px_rgba(0,0,0,0.65)] pointer-events-auto"
      >
        <div className="relative" style={{ width: size, height: size }}>
          <canvas
            ref={canvasRef}
            width={size}
            height={size}
            style={{ width: size, height: size }}
            onClick={() => {
              setExpanded(true);
              setSelectedPoi(null);
            }}
            title={tr(language, 'Nhấn để mở bản đồ lớn [M]', 'Click to expand map [M]')}
            className="block cursor-pointer"
          />
          <div className="absolute top-1 right-1 text-[8px] font-extrabold text-amber-200/80 bg-stone-950/60 px-1 rounded pointer-events-none">
            N↑
          </div>
        </div>

        {/* Clean MOBA bottom control bar (outside canvas so 0% of map corners are blocked) */}
        <div
          className="flex items-center justify-between gap-1 px-1.5 py-1 bg-stone-900/95 border-t border-amber-500/25"
          style={{ width: size }}
        >
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomIdx((i) => Math.max(0, i - 1));
              }}
              disabled={zoomIdx === 0}
              title={tr(language, 'Thu nhỏ', 'Zoom Out')}
              className={`${compact ? 'w-5 h-5' : 'w-5 h-5'} rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-35 border border-amber-500/35 flex items-center justify-center text-amber-200`}
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="text-[9px] font-mono font-bold text-amber-200/90 min-w-[22px] text-center">
              {zoom}×
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomIdx((i) => Math.min(MINIMAP_ZOOM_STEPS.length - 1, i + 1));
              }}
              disabled={zoomIdx === MINIMAP_ZOOM_STEPS.length - 1}
              title={tr(language, 'Phóng to', 'Zoom In')}
              className={`${compact ? 'w-5 h-5' : 'w-5 h-5'} rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-35 border border-amber-500/35 flex items-center justify-center text-amber-200`}
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(true);
              setSelectedPoi(null);
            }}
            title={tr(language, 'Mở rộng bản đồ [M]', 'Expand World Map [M]')}
            className="h-5 px-1.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 flex items-center gap-0.5 text-[9px] font-bold text-amber-200 transition"
          >
            <Maximize2 className="w-2.5 h-2.5" />
            {!compact && <span>M</span>}
          </button>
        </div>
      </div>

      {/* Expanded Interactive World Map Modal (labels shown; detail card opens ONLY on click!) */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 pointer-events-auto"
          onClick={() => {
            setExpanded(false);
            setSelectedPoi(null);
          }}
        >
          <div
            className="w-full max-w-4xl rounded-2xl bg-stone-950/95 border-2 border-amber-500/55 shadow-[0_0_50px_rgba(245,158,11,0.22)] p-3.5 sm:p-5 text-stone-100 flex flex-col gap-3 max-h-[95dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Compass className="w-5 h-5 text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-display font-extrabold text-sm sm:text-base text-amber-200 truncate">
                    {tr(language, 'BẢN ĐỒ THẾ GIỚI', 'WORLD MAP')}
                  </h3>
                  <p className="text-[10px] sm:text-[11px] text-stone-400">
                    {tr(
                      language,
                      'Nhấn vào bất kỳ biểu tượng vị trí nào trên bản đồ để xem thông tin chi tiết',
                      'Click any location icon on the map to inspect detailed info'
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setExpandedZoomIdx((i) => Math.max(0, i - 1))}
                  disabled={expandedZoomIdx === 0}
                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-35 border border-stone-700 text-amber-200"
                  title={tr(language, 'Thu nhỏ', 'Zoom Out')}
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="font-mono text-xs font-bold text-amber-200 min-w-[34px] text-center">
                  {expandedZoom}×
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedZoomIdx((i) => Math.min(MINIMAP_ZOOM_STEPS.length - 1, i + 1))
                  }
                  disabled={expandedZoomIdx === MINIMAP_ZOOM_STEPS.length - 1}
                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-35 border border-stone-700 text-amber-200"
                  title={tr(language, 'Phóng to', 'Zoom In')}
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    setSelectedPoi(null);
                  }}
                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-rose-900/70 border border-stone-700 text-stone-300 hover:text-white ml-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Interactive Map Canvas (Large & crisp HiDPI) */}
            <div className="relative mx-auto w-[min(86vw,74dvh,720px)] aspect-square rounded-xl overflow-hidden border border-amber-500/40 bg-stone-900 shadow-inner">
              <canvas
                ref={expandedCanvasRef}
                width={720}
                height={720}
                onClick={handleExpandedCanvasClick}
                className="w-full h-full block cursor-crosshair"
              />
              <div className="absolute top-2 right-2.5 text-[10px] font-extrabold text-amber-200/85 bg-stone-950/75 px-1.5 py-0.5 rounded border border-amber-500/30 pointer-events-none">
                {tr(language, 'BẮC ↑', 'N ↑')}
              </div>

              {/* Detail Info Card — ONLY shown when the user clicks a marker! */}
              {selectedPoi && (
                <div className="absolute bottom-2.5 left-2.5 right-2.5 rounded-xl bg-stone-950/95 border border-amber-400/65 p-3 shadow-2xl backdrop-blur-md">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center border shrink-0 mt-0.5"
                        style={{
                          backgroundColor: `${selectedPoi.accentColor}22`,
                          borderColor: `${selectedPoi.accentColor}88`,
                        }}
                      >
                        <MapPin className="w-4 h-4" style={{ color: selectedPoi.accentColor }} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold text-stone-100 leading-tight">
                          {selectedPoi.title}
                        </div>
                        <div className="text-[10px] text-amber-200/85 font-semibold mt-0.5">
                          {selectedPoi.subtitle}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPoi(null)}
                      className="p-1 rounded-md bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-white shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] font-mono">
                    <span
                      className="px-2 py-0.5 rounded-md border font-bold"
                      style={{
                        color: selectedPoi.accentColor,
                        borderColor: `${selectedPoi.accentColor}66`,
                        backgroundColor: `${selectedPoi.accentColor}1a`,
                      }}
                    >
                      {selectedPoi.statusText}
                    </span>
                    {selectedPoi.kind !== 'PLAYER' && (
                      <span className="text-stone-300">
                        {tr(language, `Cách bạn ${selectedDistM}m`, `${selectedDistM}m away`)}
                      </span>
                    )}
                    <span className="text-stone-500">
                      ({Math.round(selectedPoi.x)}, {Math.round(selectedPoi.z)})
                    </span>
                  </div>

                  <p className="mt-1.5 text-[11px] text-stone-300 leading-relaxed">
                    {selectedPoi.detailText}
                  </p>
                </div>
              )}
            </div>

            {/* Compact Map Legend */}
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-stone-300 pt-1 border-t border-stone-800">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-yellow-300 ring-2 ring-sky-400 animate-pulse" />
                {tr(language, 'Bạn (nhấp nháy)', 'You (blinking)')}
              </span>
              {mode === 'COOP' && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-emerald-300/60" />
                  {tr(language, 'Đồng đội', 'Teammate')}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 border border-yellow-300" />
                {tr(language, 'Phòng Boss', 'Boss')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rotate-45 bg-sky-400 border border-white" />
                {tr(language, 'Cổng Dịch Chuyển', 'Portal')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rotate-45 bg-orange-500 border border-yellow-200" />
                {tr(language, 'Bàn Rèn Cổ', 'Forge')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-300" />
                {tr(language, 'Đền Gió', 'Wind Shrine')}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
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
        <div
          className={`text-[10px] font-semibold border-t pt-1.5 px-1.5 py-1 rounded-md leading-snug ${
            roomNotice.includes('🚪') || roomNotice.includes('📡')
              ? 'bg-rose-950/65 border-rose-500/40 text-rose-200'
              : 'bg-amber-950/40 border-stone-800 text-amber-200/90'
          }`}
        >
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

const HudStaminaBar = memo(function HudStaminaBar({
  isCompactLandscape,
  language,
  isExhausted,
  maxStamina,
}: {
  isCompactLandscape: boolean;
  language: 'vi' | 'en';
  isExhausted: boolean;
  maxStamina: number;
}) {
  const fillRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let rafId = 0;
    let lastText = '';
    let lastPct = -1;
    const tick = () => {
      const st = gameRefs.staminaState;
      const maxS = Math.max(1, Math.round(st.max || maxStamina || 100));
      const curS = Math.max(0, Math.min(maxS, Math.round(st.current)));
      const pct = Math.max(0, Math.min(100, (st.current / maxS) * 100));
      if (fillRef.current && Math.abs(pct - lastPct) >= 0.35) {
        lastPct = pct;
        fillRef.current.style.width = `${pct.toFixed(1)}%`;
      }
      const nextText = st.isExhausted ? (language === 'en' ? 'EXHAUST' : 'KIỆT SỨC') : `${curS}/${maxS}`;
      if (textRef.current && nextText !== lastText) {
        lastText = nextText;
        textRef.current.textContent = nextText;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [language, maxStamina]);

  return (
    <div className="mt-1 flex items-center gap-1.5">
      <div
        className={`flex-1 rounded-full bg-stone-900 border overflow-hidden ${
          isExhausted ? 'border-rose-400 animate-pulse' : 'border-stone-700/80'
        } ${isCompactLandscape ? 'h-1.5' : 'h-2'}`}
      >
        <div
          ref={fillRef}
          className={`h-full ${
            isExhausted
              ? 'bg-gradient-to-r from-rose-600 to-orange-400'
              : 'bg-gradient-to-r from-cyan-500 to-sky-300'
          }`}
          style={{ width: '100%' }}
        />
      </div>
      <span
        ref={textRef}
        className={`text-[9px] font-mono font-bold shrink-0 ${
          isExhausted ? 'text-rose-300' : 'text-cyan-300/95'
        }`}
      >
        {isExhausted ? tr(language, 'KIỆT SỨC', 'EXHAUST') : `${Math.round(maxStamina)}/${Math.round(maxStamina)}`}
      </span>
    </div>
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
  const isSwimming = useGameStore((s) => s.isSwimming);
  const isDrowning = useGameStore((s) => s.isDrowning);
  const swimWaterDepth = useGameStore((s) => s.swimWaterDepth);
  const nearbyNpc = useNpcStore((s) => s.nearbyNpc);
  const npcActiveQuests = useNpcStore((s) => s.activeQuests);
  const npcById = useNpcStore((s) => s.byId);
  const openNpcModal = useNpcStore((s) => s.openNpcModal);
  const keybinds = useLiveKeybinds();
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
  const activeWeatherId = useWeatherStore((s) => s.activeWeatherId);
  const weatherPhase = useWeatherStore((s) => s.weatherPhase);
  const weatherRemainingSec = useWeatherStore((s) => s.phaseRemainingSec);
  const nextWeatherId = useWeatherStore((s) => s.nextWeatherId);
  const weatherPresetsById = useWeatherStore((s) => s.presetsById);
  const activeWeatherPreset = weatherPresetsById[activeWeatherId] || null;
  const nextWeatherPreset = weatherPresetsById[nextWeatherId] || null;
  const weatherCountdownLabel =
    weatherRemainingSec > 0
      ? `${String(Math.floor(weatherRemainingSec / 60)).padStart(2, '0')}:${String(
          weatherRemainingSec % 60
        ).padStart(2, '0')}`
      : '';
  const shrineLit = useGameStore((s) => s.shrineLit);
  const torchActiveUntil = useGameStore((s) => s.torchActiveUntil);
  const torchDurationMs = useGameStore((s) => s.torchDurationMs);

  const pvpFog = useGameStore((s) => s.pvpFog);
  const fogExposureSec = useGameStore((s) => s.fogExposureSec);
  const killFeed = useGameStore((s) => s.killFeed);
  const isSpectating = useGameStore((s) => s.isSpectating);
  const pvpMatchEnded = useGameStore((s) => s.pvpMatchEnded);

  const toggleInventory = useGameStore((s) => s.toggleInventory);
  const togglePause = useGameStore((s) => s.togglePause);
  const selectPerk = useGameStore((s) => s.selectPerk);
  const useNextTacticalItem = useGameStore((s) => s.useNextTacticalItem);
  const useTorch = useGameStore((s) => s.useTorch);
  const healPlayerWithPotion = useGameStore((s) => s.healPlayerWithPotion);
  const useStaminaItem = useGameStore((s) => s.useStaminaItem);
  const primaryCurrency = useItemAssetStore((s) => s.primaryCurrency);
  const activeCharacter = useCharacterStore((s) =>
    s.characters.find((c) => c.id === s.selectedCharacterId) ?? null
  );
  const staminaCatalog = useItemAssetStore((s) => s.staminaItems);
  const openInspectCurrency = useItemAssetStore((s) => s.openInspectCurrency);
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
  const [utilityDrawerOpen, setUtilityDrawerOpen] = useState(false);
  const [keybindsOpen, setKeybindsOpen] = useState(false);

  // PC hotkeys for Quick Utility Drawer & Keybind Cheat-Sheet [F1]
  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (matchesKeybind(e.code, 'quickDrawer', getLiveGameConfig().keybinds)) {
        setUtilityDrawerOpen((prev) => !prev);
      } else if (e.code === 'F1') {
        e.preventDefault();
        setKeybindsOpen((prev) => !prev);
      } else if (e.code === 'Escape') {
        if (keybindsOpen) setKeybindsOpen(false);
        else if (utilityDrawerOpen) setUtilityDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, keybindsOpen, utilityDrawerOpen]);

  const handleCycleQuality = () => {
    cycleGraphicsQualityMode();
    const nextQ = useGameStore.getState().graphicsQuality;
    const cfg = getGraphicsConfig(nextQ, isTouchDevice);
    setAudioToast(`Đồ họa: ${cfg.label} — ${cfg.description}`);
    setTimeout(() => setAudioToast(null), 4200);
  };

  const isRegenArrow = arrowRegenStartedAt !== null && player.arrows < player.maxArrows;
  const usedBagSlots = getUsedInventorySlots(player);
  const maxBagSlots = getMaxInventorySlots(player.level);
  const isBagFull = usedBagSlots >= maxBagSlots;
  const hasActiveTimers =
    started &&
    (isRegenArrow ||
      dodgeCooldownUntil > now ||
      bowCooldownUntil > now ||
      weaponArtCooldownUntil > now ||
      stealthBrokenUntil > now ||
      spawnProtectionUntil > now ||
      rootedUntil > now ||
      windBuffUntil > now ||
      gameRefs.playerSkillBuff.untilMs > now ||
      gameRefs.playerSkillSlow.untilMs > now ||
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
  const staminaItemTotal = staminaCatalog.reduce((acc, it) => acc + ((player.itemBag ?? {})[it.id] ?? 0), 0);
  const meleeDurPct =
    player.equippedMelee.isUnarmed || player.equippedMelee.hasDurability === false
      ? null
      : Math.max(
          0,
          Math.min(
            100,
            ((player.equippedMelee.currentDurability ?? player.equippedMelee.maxDurability ?? 60) /
              Math.max(1, player.equippedMelee.maxDurability ?? 60)) *
              100
          )
        );
  const bowDurPct =
    player.equippedBow.isUnarmed || player.equippedBow.hasDurability === false
      ? null
      : Math.max(
          0,
          Math.min(
            100,
            ((player.equippedBow.currentDurability ?? player.equippedBow.maxDurability ?? 70) /
              Math.max(1, player.equippedBow.maxDurability ?? 70)) *
              100
          )
        );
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
    : (() => {
        const curRegion = sampleLiveBiomeAt(
          gameRefs.playerVisualPosition.x,
          gameRefs.playerVisualPosition.z
        ).primaryRegion;
        if (curRegion) {
          return {
            title: (language === 'vi' ? curRegion.name.vi : curRegion.name.en).toUpperCase(),
            subtitle: `${language === 'vi' ? curRegion.subtitle.vi : curRegion.subtitle.en} • Lv.${curRegion.levelMin}–${curRegion.levelMax}`,
          };
        }
        return ZONE_LABELS_I18N[language][currentZone] ?? ZONE_LABELS[currentZone];
      })();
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
  const skillBuffRemMs = Math.max(0, gameRefs.playerSkillBuff.untilMs - now);
  const skillSlowRemMs = Math.max(0, gameRefs.playerSkillSlow.untilMs - now);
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
                  <span className="font-semibold text-stone-200 tracking-wide truncate uppercase">
                    {mode === 'COOP' || mode === 'PVP'
                      ? playerName
                      : activeCharacter
                        ? (language === 'en' ? activeCharacter.name.en : activeCharacter.name.vi)
                        : tr(language, 'HIỆP SĨ RỪNG', 'WARDEN')}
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

                {/* Stamina Bar (60fps DOM-driven directly from gameRefs.staminaState — ZERO HUD re-renders!) */}
                <HudStaminaBar
                  isCompactLandscape={isCompactLandscape}
                  language={language}
                  isExhausted={Boolean(player.isExhausted)}
                  maxStamina={player.maxStamina ?? 100}
                />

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
                <button
                  type="button"
                  onClick={() => openInspectCurrency(primaryCurrency.id)}
                  title={tr(language, 'Bấm để xem thông số & cốt truyện tiền tệ', 'Click to read currency stats & lore')}
                  className="pointer-events-auto flex items-center gap-1.5 font-semibold rounded-md px-1.5 py-0.5 -ml-1.5 hover:bg-amber-500/15 active:scale-95 transition cursor-pointer"
                  style={{ color: primaryCurrency.colorHex || '#facc15' }}
                >
                  {primaryCurrency.iconUrl ? (
                    <img src={primaryCurrency.iconUrl} alt="" className="w-4 h-4 rounded object-contain" />
                  ) : (
                    <span className="text-sm leading-none">{primaryCurrency.symbol || '✦'}</span>
                  )}
                  <span>{player.embers}</span>
                  <span className="text-stone-400 font-normal text-[11px] underline decoration-dotted decoration-stone-600 underline-offset-2">
                    {language === 'en' ? primaryCurrency.name.en : primaryCurrency.name.vi}
                  </span>
                </button>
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
                    {getLocalizedBossName(contextualBoss.name, language)}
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

            {/* Active Biome Weather Pill */}
            {!isPvp && activeWeatherPreset && (
              <div
                title={
                  language === 'vi'
                    ? `${activeWeatherPreset.name.vi}: ${activeWeatherPreset.playerEffects.statusLabel.vi}`
                    : `${activeWeatherPreset.name.en}: ${activeWeatherPreset.playerEffects.statusLabel.en}`
                }
                className={`inline-flex items-center gap-1 rounded-full border font-bold tracking-wide shadow-lg whitespace-nowrap bg-slate-950/88 border-sky-400/45 text-sky-100 ${
                  isCompactLandscape
                    ? 'px-1.5 py-0.5 text-[9px]'
                    : 'px-2 py-0.5 text-[9px] xl:px-2.5 xl:py-1 xl:text-[10px]'
                }`}
              >
                {activeWeatherPreset.iconKey === 'snow' || activeWeatherPreset.iconKey === 'blizzard' ? (
                  <Snowflake className="w-3 h-3 text-sky-300 shrink-0" />
                ) : activeWeatherPreset.iconKey === 'rain' ? (
                  <Droplets className="w-3 h-3 text-cyan-300 shrink-0" />
                ) : activeWeatherPreset.iconKey === 'storm' ? (
                  <Zap className="w-3 h-3 text-amber-300 shrink-0" />
                ) : activeWeatherPreset.iconKey === 'sand' ? (
                  <Wind className="w-3 h-3 text-amber-400 shrink-0" />
                ) : activeWeatherPreset.iconKey === 'heat' ? (
                  <Flame className="w-3 h-3 text-orange-400 shrink-0" />
                ) : activeWeatherPreset.iconKey === 'sakura' || activeWeatherPreset.iconKey === 'spore' ? (
                  <Sparkles className="w-3 h-3 text-pink-300 shrink-0" />
                ) : activeWeatherPreset.iconKey === 'leaf' ? (
                  <Leaf className="w-3 h-3 text-orange-300 shrink-0" />
                ) : (
                  <Cloud className="w-3 h-3 text-sky-200 shrink-0" />
                )}
                <span>{language === 'vi' ? activeWeatherPreset.name.vi : activeWeatherPreset.name.en}</span>
                {weatherCountdownLabel && weatherPhase === 'ACTIVE' && (
                  <span className="font-mono text-[9px] font-bold text-amber-200/95">
                    • {weatherCountdownLabel}
                  </span>
                )}
                {!isCompactLandscape && weatherCountdownLabel && weatherPhase === 'CALM' && nextWeatherPreset && (
                  <span className="hidden lg:inline font-mono text-[9px] font-semibold text-sky-300/85">
                    • {language === 'vi' ? nextWeatherPreset.name.vi : nextWeatherPreset.name.en} ({weatherCountdownLabel})
                  </span>
                )}
                {!isCompactLandscape && activeWeatherPreset.id !== 'weather_clear' && (
                  <span className="hidden xl:inline text-[9px] font-semibold text-sky-300/90">
                    • {language === 'vi' ? activeWeatherPreset.playerEffects.statusLabel.vi : activeWeatherPreset.playerEffects.statusLabel.en}
                  </span>
                )}
              </div>
            )}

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
                    {getLocalizedBossName(contextualBoss.name, language)}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                    contextualBoss.phase === 2
                      ? 'bg-red-500/25 border-red-400 text-red-200 animate-pulse'
                      : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  }`}
                >
                  {contextualBoss.phase === 2
                    ? tr(language, 'Giai đoạn II • Cuồng Nộ', 'Phase II • Enraged')
                    : tr(language, 'Giai đoạn I', 'Phase I')}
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

        {/* Top-Right: Zone Name, Collapsible Mobile Settings / Desktop Actions & Minimap */}
        <div className="shrink-0 flex flex-col items-end gap-1.5 relative">
          {/* Unified Decluttered Top-Right Dock (Desktop + Mobile): Utility Drawer [U] + Pause [Esc] */}
          <div className="flex items-center gap-1.5">
            {!isTouchDevice && !isCompactLandscape && (
              <div className="hidden 2xl:block bg-stone-950/90 border border-amber-500/35 rounded-xl px-3 py-1.5 text-right shadow-lg">
                <div className="flex items-center justify-end gap-1.5 text-amber-300 font-display text-xs font-bold tracking-widest whitespace-nowrap">
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  {zoneInfo.title}
                </div>
                <div className="text-[10px] text-stone-400 whitespace-nowrap">{zoneInfo.subtitle}</div>
              </div>
            )}
            {!isSpectating && (isTouchDevice || isCompactLandscape) && (
              <button
                type="button"
                onClick={() => {
                  setUtilityDrawerOpen(false);
                  toggleInventory();
                }}
                title={tr(language, 'Túi đồ [I]', 'Bag [I]')}
                className="pointer-events-auto relative min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] rounded-xl bg-stone-950/88 backdrop-blur-sm active:scale-95 border border-amber-500/50 text-amber-200 flex items-center justify-center transition shadow-lg"
              >
                <Backpack className="w-4 h-4" />
                <span
                  className={`absolute -top-1 -right-1 px-1 min-w-[16px] h-3.5 rounded-full text-[8px] font-extrabold flex items-center justify-center ${
                    isBagFull ? 'bg-rose-500 text-white' : 'bg-amber-500 text-stone-950'
                  }`}
                >
                  {usedBagSlots}/{maxBagSlots}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setUtilityDrawerOpen((prev) => !prev)}
              aria-expanded={utilityDrawerOpen}
              title={tr(language, 'Khay Tiện Ích & Cài Đặt [U]', 'Utility & Settings Drawer [U]')}
              className={`pointer-events-auto relative flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 px-2.5 py-2 rounded-xl backdrop-blur-sm active:scale-95 border transition shadow-lg ${
                utilityDrawerOpen
                  ? 'bg-amber-500/25 border-amber-300 text-amber-100'
                  : 'bg-stone-950/88 hover:bg-stone-900 border-amber-500/45 text-amber-200'
              }`}
            >
              {utilityDrawerOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              <span className="hidden lg:inline text-[11px] font-bold">
                {tr(language, 'Tiện ích', 'Menu')}
              </span>
              <span className="hidden lg:inline px-1 py-0.2 rounded bg-stone-800/90 border border-amber-500/30 text-[9px] font-mono text-amber-300">
                U
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUtilityDrawerOpen(false);
                togglePause(true);
              }}
              title={tr(language, 'Tạm dừng [ESC]', 'Pause [ESC]')}
              aria-label={tr(language, 'Tạm dừng', 'Pause')}
              className="pointer-events-auto flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 px-2.5 py-2 rounded-xl bg-gradient-to-b from-[#3d2918] to-[#24160c] hover:brightness-115 active:scale-95 border-2 border-amber-500/70 text-amber-200 font-display font-extrabold text-[11px] transition shadow-lg"
            >
              <Pause className="w-4 h-4 text-amber-300 shrink-0" />
            </button>
          </div>

          {/* Collapsible Quick Utility Drawer (houses all secondary non-combat actions) */}
          {utilityDrawerOpen && (
            <div className="pointer-events-auto absolute top-12 right-0 z-40 w-[236px] p-2 rounded-2xl bg-[#16100c]/96 backdrop-blur-md border border-[#7c5a3a]/85 shadow-2xl space-y-1.5">
              <div className="flex items-center justify-between px-1.5 pb-1 border-b border-amber-500/20">
                <span className="text-[10px] font-display font-bold tracking-wider uppercase text-amber-300">
                  {tr(language, 'Khay Tiện Ích', 'Quick Utilities')}
                </span>
                <span className="text-[9px] font-mono text-stone-400">[U]</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {!isSpectating && (
                  <button
                    type="button"
                    data-tour="btn-bag"
                    onClick={() => {
                      setUtilityDrawerOpen(false);
                      toggleInventory();
                    }}
                    className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/35 text-amber-100 text-[11px] font-bold transition active:scale-95"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Backpack className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      {tr(language, 'Kho đồ', 'Bag')}
                    </span>
                    <span className={`text-[9px] font-mono ${isBagFull ? 'text-rose-400' : 'text-amber-300'}`}>
                      {usedBagSlots}/{maxBagSlots}
                    </span>
                  </button>
                )}
                {mode !== 'PVP' && (
                  <button
                    type="button"
                    onClick={() => {
                      setUtilityDrawerOpen(false);
                      useCharacterStore.getState().setLockerOpen(true);
                    }}
                    className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/35 text-amber-100 text-[11px] font-bold transition active:scale-95"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Users className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      {tr(language, 'Nhân vật', 'Hero')}
                    </span>
                    <span className="text-[9px] font-mono text-stone-400">H</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setUtilityDrawerOpen(false);
                    window.dispatchEvent(new KeyboardEvent('keydown', { code: getLiveGameConfig().keybinds.worldMap.primary || 'KeyM' }));
                  }}
                  className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/30 text-stone-200 text-[11px] font-bold transition active:scale-95"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <MapIcon className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                    {tr(language, 'Bản đồ', 'Map')}
                  </span>
                  <span className="text-[9px] font-mono text-stone-400">M</span>
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/30 text-stone-200 text-[11px] font-bold transition active:scale-95"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    )}
                    {muted ? tr(language, 'Đang tắt', 'Muted') : tr(language, 'Âm thanh', 'Audio')}
                  </span>
                  <span className="text-[9px] font-mono text-stone-400">N</span>
                </button>
                <button
                  type="button"
                  onClick={handleCycleQuality}
                  className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/30 text-stone-200 text-[11px] font-bold transition active:scale-95"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {graphicsQuality === 'ECO' ? (
                      <Leaf className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    ) : graphicsQuality === 'HIGH' ? (
                      <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                    ) : (
                      <Gauge className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    )}
                    {qualityConfig.shortLabel}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
                  className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/30 text-stone-200 text-[11px] font-bold transition active:scale-95"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Globe className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    {language === 'vi' ? 'Tiếng Việt' : 'English'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setUtilityDrawerOpen(false);
                    const res = await toggleFullscreen();
                    if (res === 'IOS_GUIDE') {
                      setAudioToast(
                        tr(
                          language,
                          'Trên iPhone Safari: bấm Chia sẻ (⬆️) → "Thêm vào Màn hình chính" để chơi toàn màn hình!',
                          'On iPhone Safari: tap Share (⬆️) → "Add to Home Screen" for full screen!'
                        )
                      );
                      setTimeout(() => setAudioToast(null), 7000);
                    }
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/30 text-stone-200 text-[11px] font-bold transition active:scale-95"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">{tr(language, 'Toàn màn hình', 'Fullscreen')}</span>
                </button>
                {!isTouchDevice && (
                  <button
                    type="button"
                    onClick={() => {
                      setUtilityDrawerOpen(false);
                      setKeybindsOpen(true);
                    }}
                    className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/30 text-stone-200 text-[11px] font-bold transition active:scale-95"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Keyboard className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      {tr(language, 'Phím tắt', 'Keys')}
                    </span>
                    <span className="text-[9px] font-mono text-stone-400">F1</span>
                  </button>
                )}
              </div>
            </div>
          )}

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
              {tr(language, `LÊN CẤP! CẤP ${lastLevelReached}`, `LEVEL UP! LV.${lastLevelReached}`)}
              <Sparkles className="w-6 h-6 text-amber-300" />
            </div>
            <div className="text-xs text-amber-100/90 font-medium">
              {tr(
                language,
                '+20 Máu tối đa (Hồi đầy) • +4 Sức đánh • +1 Giáp',
                '+20 Max HP (Full Heal) • +4 Base ATK • +1 DEF'
              )}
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
          {isSwimming && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-950/92 border border-cyan-400/80 text-cyan-200 text-[11px] font-bold shadow-lg">
              <Droplets className="w-3.5 h-3.5 text-cyan-300" />
              {tr(language, 'Đang bơi • Khóa vũ khí', 'Swimming • Weapons Locked')}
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
          {!isPvp &&
            activeWeatherPreset &&
            activeWeatherPreset.id !== 'weather_clear' &&
            (Math.abs(activeWeatherPreset.playerEffects.moveSpeedMult - 1) > 0.01 ||
              activeWeatherPreset.playerEffects.windPushForce > 0.05 ||
              Math.abs(activeWeatherPreset.playerEffects.staminaDrainMult - 1) > 0.02 ||
              Math.abs(activeWeatherPreset.playerEffects.staminaRegenMult - 1) > 0.02) && (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold shadow-lg ${
                  activeWeatherPreset.playerEffects.moveSpeedMult < 0.99 ||
                  activeWeatherPreset.playerEffects.staminaDrainMult > 1.05 ||
                  activeWeatherPreset.playerEffects.windPushForce > 0.05
                    ? 'bg-sky-950/92 border-sky-400/80 text-sky-100'
                    : 'bg-emerald-950/92 border-emerald-400/80 text-emerald-100'
                }`}
              >
                <Wind className="w-3.5 h-3.5 shrink-0" />
                {language === 'vi'
                  ? `${activeWeatherPreset.name.vi}: ${activeWeatherPreset.playerEffects.statusLabel.vi}`
                  : `${activeWeatherPreset.name.en}: ${activeWeatherPreset.playerEffects.statusLabel.en}`}
              </div>
            )}
          {rootedRemMs > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/95 border border-rose-400 text-rose-200 text-[11px] font-extrabold shadow-lg animate-pulse">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              Bị trói chân ({(rootedRemMs / 1000).toFixed(1)}s)
            </div>
          )}
          {skillSlowRemMs > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-950/95 border border-cyan-400 text-cyan-200 text-[11px] font-bold shadow-lg">
              ❄️ Làm chậm -{Math.round((1 - gameRefs.playerSkillSlow.mult) * 100)}% ({(skillSlowRemMs / 1000).toFixed(1)}s)
            </div>
          )}
          {skillBuffRemMs > 0 && gameRefs.playerSkillBuff.activeStats.length > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/92 border border-emerald-400 text-emerald-200 text-[11px] font-bold shadow-lg">
              ✨{' '}
              {gameRefs.playerSkillBuff.activeStats
                .map((st) => {
                  if (st === 'SPEED') return `+${Math.round((gameRefs.playerSkillBuff.speedMult - 1) * 100)}% Tốc`;
                  if (st === 'ATK') return `+${Math.round((gameRefs.playerSkillBuff.atkMult - 1) * 100)}% ATK`;
                  if (st === 'DAMAGE_REDUCTION') return `-${Math.round(gameRefs.playerSkillBuff.damageReductionPct * 100)}% ST`;
                  if (st === 'STAMINA_REGEN') return `×${gameRefs.playerSkillBuff.staminaRegenMult.toFixed(1)} Thể lực`;
                  return st;
                })
                .join(' · ')}{' '}
              ({(skillBuffRemMs / 1000).toFixed(1)}s)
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
            {isSwimming && (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold shadow-lg ${
                  isDrowning
                    ? 'bg-rose-950/95 border-rose-400 text-rose-100 animate-pulse shadow-[0_0_16px_rgba(244,63,94,0.6)]'
                    : 'bg-cyan-950/92 border-cyan-400/80 text-cyan-200'
                }`}
              >
                <Droplets className={`w-3.5 h-3.5 ${isDrowning ? 'text-rose-300' : 'text-cyan-300'}`} />
                {isDrowning
                  ? tr(
                      language,
                      `⚠ ĐANG CHÌM! Hết thể lực — Bơi vào bờ hoặc uống Bình Thể Lực [${getKeybindLabel('staminaItem', keybinds)}]`,
                      `⚠ DROWNING! Out of Stamina — Swim to shore or drink Stamina [${getKeybindLabel('staminaItem', keybinds)}]`
                    )
                  : swimWaterDepth === 'DEEP'
                    ? tr(
                        language,
                        `Đang bơi (Nước sâu • Hao thể lực khi di chuyển) • Đứng yên giữ thể lực / [${getKeybindLabel('staminaItem', keybinds)}]`,
                        `Swimming (Deep Water • Drains while moving) • Stay still to conserve / [${getKeybindLabel('staminaItem', keybinds)}]`
                      )
                    : tr(
                        language,
                        `Đang bơi (Nước nông • Hao thể lực khi di chuyển) • Đứng yên giữ thể lực / [${getKeybindLabel('staminaItem', keybinds)}]`,
                        `Swimming (Shallow Water • Drains while moving) • Stay still to conserve / [${getKeybindLabel('staminaItem', keybinds)}]`
                      )}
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
            {!isPvp &&
              activeWeatherPreset &&
              activeWeatherPreset.id !== 'weather_clear' &&
              (Math.abs(activeWeatherPreset.playerEffects.moveSpeedMult - 1) > 0.01 ||
                activeWeatherPreset.playerEffects.windPushForce > 0.05 ||
                Math.abs(activeWeatherPreset.playerEffects.staminaDrainMult - 1) > 0.02 ||
                Math.abs(activeWeatherPreset.playerEffects.staminaRegenMult - 1) > 0.02) && (
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold shadow-lg ${
                    activeWeatherPreset.playerEffects.moveSpeedMult < 0.99 ||
                    activeWeatherPreset.playerEffects.staminaDrainMult > 1.05 ||
                    activeWeatherPreset.playerEffects.windPushForce > 0.05
                      ? 'bg-sky-950/92 border-sky-400/80 text-sky-100'
                      : 'bg-emerald-950/92 border-emerald-400/80 text-emerald-100'
                  }`}
                >
                  <Wind className="w-3.5 h-3.5 shrink-0" />
                  {language === 'vi'
                    ? `${activeWeatherPreset.name.vi} • ${activeWeatherPreset.playerEffects.statusLabel.vi}`
                    : `${activeWeatherPreset.name.en} • ${activeWeatherPreset.playerEffects.statusLabel.en}`}
                </div>
              )}
            {nearbyNpc && (
              <button
                type="button"
                onClick={() => openNpcModal(nearbyNpc.npcId, nearbyNpc.instanceId)}
                className="pointer-events-auto inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-stone-950/92 hover:bg-amber-950/90 border border-amber-400/80 text-amber-100 text-xs font-extrabold shadow-xl transition active:scale-95"
              >
                <MessageCircle className="w-3.5 h-3.5 text-amber-300" />
                <span>
                  [{getKeybindLabel('interact', keybinds)}]{' '}
                  {tr(language, 'Nói chuyện với', 'Talk to')}{' '}
                  {language === 'en' ? nearbyNpc.name.en : nearbyNpc.name.vi}
                </span>
              </button>
            )}
            {Object.keys(npcActiveQuests).length > 0 && (
              <div className="pointer-events-none flex flex-wrap justify-center gap-1.5">
                {Object.values(npcActiveQuests).slice(0, 2).map((prog) => {
                  const q = npcById[prog.npcId]?.quests?.find((x) => x.id === prog.questId);
                  if (!q) return null;
                  return (
                    <div
                      key={prog.questId}
                      className={`px-2.5 py-1 rounded-full border text-[10px] font-bold shadow ${
                        prog.completed
                          ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
                          : 'bg-stone-950/88 border-amber-500/45 text-amber-200'
                      }`}
                    >
                      📜 {language === 'en' ? q.title.en : q.title.vi}:{' '}
                      <span className="font-mono">
                        {prog.progress}/{prog.targetCount}
                      </span>
                      {prog.completed ? (language === 'en' ? ' ✓ Return to NPC' : ' ✓ Quay về nhận thưởng') : ''}
                    </div>
                  );
                })}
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
              {/* Slot 1: Equipped Primary Weapon [LMB] + Ref-driven Cooldown Sweep & Combo Badge (0 HUD re-renders!) */}
              <div
                data-tour="skill-melee"
                className={`relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 border-2 flex flex-col items-center justify-center p-1 shadow-inner overflow-hidden transition-opacity ${
                  isSwimming ? 'opacity-35 grayscale' : ''
                }`}
                style={{ borderColor: meleeColor }}
                title={`${tr(language, 'Vũ khí Chính', 'Primary')}: ${getWeaponDisplayName(player.equippedMelee, language)} (+${player.equippedMelee.damageBonus} ATK)`}
              >
                <DesktopMeleeLiveOverlay />
                {player.equippedMelee.type === 'BOW' || player.equippedMelee.type === 'CROSSBOW' ? (
                  <Crosshair className="w-5 h-5 xl:w-6 xl:h-6 relative z-10" style={{ color: meleeColor }} />
                ) : player.equippedMelee.type === 'STAFF' ? (
                  <Sparkles className="w-5 h-5 xl:w-6 xl:h-6 relative z-10" style={{ color: meleeColor }} />
                ) : (
                  <Sword className="w-5 h-5 xl:w-6 xl:h-6 relative z-10" style={{ color: meleeColor }} />
                )}
                <span className="text-[8px] xl:text-[9px] text-stone-200 font-semibold truncate w-full text-center mt-0.5 xl:mt-1 relative z-10">
                  {player.equippedMelee.isUnarmed
                    ? tr(language, 'Tay Không', 'Unarmed')
                    : player.equippedMelee.name.split(' ')[0]}
                  {(player.equippedMelee.upgradeLevel ?? 0) > 0
                    ? ` +${player.equippedMelee.upgradeLevel}`
                    : ''}
                </span>
                {meleeDurPct !== null && (
                  <div className="w-9 xl:w-12 h-1 rounded-full bg-stone-950/90 border border-stone-700 overflow-hidden mt-0.5 relative z-10">
                    <div
                      className={`h-full transition-all duration-150 ${
                        meleeDurPct <= 25 ? 'bg-rose-500 animate-pulse' : meleeDurPct <= 50 ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                      style={{ width: `${meleeDurPct}%` }}
                    />
                  </div>
                )}
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-amber-300/90 z-10">
                  LMB
                </span>
              </div>

              {/* Slot 2: Equipped Secondary Weapon [RMB] */}
              {(() => {
                const secType = player.equippedBow.type;
                const usesAmmo = secType === 'BOW' || secType === 'CROSSBOW';
                return (
                  <div
                    data-tour="skill-bow"
                    className={`relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 border-2 flex flex-col items-center justify-center p-1 shadow-inner overflow-hidden transition-opacity ${
                      isSwimming ? 'opacity-35 grayscale' : ''
                    }`}
                    style={{ borderColor: bowColor }}
                    title={`${tr(language, 'Vũ khí Phụ', 'Secondary')}: ${getWeaponDisplayName(player.equippedBow, language)} (+${player.equippedBow.damageBonus} ATK)`}
                  >
                    {bowShotCdPct > 0 && (
                      <div
                        className="absolute inset-x-0 bottom-0 bg-stone-950/75 pointer-events-none"
                        style={{ height: `${bowShotCdPct}%` }}
                      />
                    )}
                    {secType === 'SHIELD' ? (
                      <Shield className="w-4 h-4 xl:w-5 xl:h-5 relative z-10" style={{ color: bowColor }} />
                    ) : secType === 'ORB' || secType === 'GRIMOIRE' ? (
                      <Sparkles className="w-4 h-4 xl:w-5 xl:h-5 relative z-10" style={{ color: bowColor }} />
                    ) : secType === 'DAGGER' || secType === 'SWORD' ? (
                      <Sword className="w-4 h-4 xl:w-5 xl:h-5 relative z-10" style={{ color: bowColor }} />
                    ) : (
                      <Crosshair className="w-4 h-4 xl:w-5 xl:h-5 relative z-10" style={{ color: bowColor }} />
                    )}
                    {usesAmmo ? (
                      <>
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
                      </>
                    ) : (
                      <span className="text-[8px] xl:text-[9px] text-stone-200 font-semibold truncate w-full text-center mt-0.5 xl:mt-1 relative z-10">
                        {player.equippedBow.isUnarmed
                          ? tr(language, 'Trống', 'Empty')
                          : player.equippedBow.name.split(' ')[0]}
                        {(player.equippedBow.upgradeLevel ?? 0) > 0
                          ? ` +${player.equippedBow.upgradeLevel}`
                          : ''}
                      </span>
                    )}
                    {bowDurPct !== null && (
                      <div className="absolute bottom-0 inset-x-1 h-[3px] rounded-full bg-stone-950/90 overflow-hidden z-10">
                        <div
                          className={`h-full ${bowDurPct <= 25 ? 'bg-rose-500' : 'bg-sky-400'}`}
                          style={{ width: `${bowDurPct}%` }}
                        />
                      </div>
                    )}
                    <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-sky-300/90 z-10">
                      RMB
                    </span>
                  </div>
                );
              })()}

              {/* Slot 3: Weapon Art [R] */}
              <div
                data-tour="skill-art"
                className={`relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 border-2 flex flex-col items-center justify-center p-1 shadow-inner overflow-hidden transition-opacity ${
                  activeWeaponArt && !isSwimming ? '' : 'opacity-35 grayscale'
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
                  {getKeybindLabel('weaponArt', keybinds)}
                </span>
              </div>

              {/* Slot 4: Tactical Item (Smoke Bomb / Bear Trap) */}
              <button
                type="button"
                onClick={() => {
                  if (!isSwimming) useNextTacticalItem();
                }}
                disabled={!nextTactical || isSwimming}
                className={`pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 disabled:opacity-40 border-2 border-sky-500/70 flex flex-col items-center justify-center p-1 transition active:scale-95 ${
                  isSwimming ? 'grayscale' : ''
                }`}
                title={
                  nextTactical
                    ? `[${getKeybindLabel('tacticalItem', keybinds)}] ${TACTICAL_TEXT_I18N[language][nextTactical].name}`
                    : tr(
                        language,
                        `Mua Bom Khói / Bẫy Gấu tại Bàn Rèn [${getKeybindLabel('forge', keybinds)}]`,
                        `Buy Smoke Bomb / Bear Trap at Forge [${getKeybindLabel('forge', keybinds)}]`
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
                  {getKeybindLabel('tacticalItem', keybinds)}
                </span>
                <span className="absolute -top-1.5 -right-1.5 px-1.5 rounded-full bg-sky-500 text-stone-950 text-[9px] font-extrabold">
                  {player.tacticalItems.length}/2
                </span>
              </button>

              {/* Slot 5: Torch (20s warm light, stackable up to 5) */}
              <button
                type="button"
                data-tour="skill-torch"
                onClick={() => {
                  if (!isSwimming) useTorch();
                }}
                disabled={(player.torches <= 0 && !torchActive) || isSwimming}
                className={`pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 border-2 flex flex-col items-center justify-center p-1 transition active:scale-95 overflow-hidden ${
                  isSwimming
                    ? 'border-stone-700 opacity-35 grayscale'
                    : torchActive
                    ? 'border-orange-400 shadow-[0_0_16px_rgba(251,146,60,0.55)]'
                    : player.torches > 0
                    ? 'border-orange-500/70'
                    : 'border-stone-700 opacity-45'
                }`}
                title={tr(
                  language,
                  `Bật Đuốc [${getKeybindLabel('torch', keybinds)}] — Chiếu sáng rộng 16.5m trong 20 giây (Mua tại Bàn Rèn [${getKeybindLabel('forge', keybinds)}])`,
                  `Light Torch [${getKeybindLabel('torch', keybinds)}] — 16.5m warm light for 20s (Buy at Forge [${getKeybindLabel('forge', keybinds)}])`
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
                  {getKeybindLabel('torch', keybinds)}
                </span>
                {torchActive && player.torches > 0 && (
                  <span className="absolute top-0.5 right-1 text-[8px] font-mono font-bold text-orange-300 z-10">
                    x{player.torches}
                  </span>
                )}
              </button>

              {/* Slot 6: Health Potion */}
              <button
                type="button"
                disabled={isSwimming}
                onClick={() => {
                  if (!isSwimming) healPlayerWithPotion();
                }}
                className={`pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 border-2 border-emerald-500/70 flex flex-col items-center justify-center p-1 transition active:scale-95 ${
                  isSwimming ? 'opacity-35 grayscale' : ''
                }`}
                title={tr(
                  language,
                  `Uống Bình Máu [${getKeybindLabel('healPotion', keybinds)}] (Hồi 40% Máu tối đa)`,
                  `Drink Health Potion [${getKeybindLabel('healPotion', keybinds)}] (Heals 40% Max HP)`
                )}
              >
                <FlaskConical className="w-5 h-5 xl:w-6 xl:h-6 text-rose-400" />
                <span className="text-[10px] xl:text-xs font-mono font-bold text-emerald-300 mt-0.5">
                  x{player.potions}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-amber-300">
                  {getKeybindLabel('healPotion', keybinds)}
                </span>
              </button>

              {/* Slot 6b: Stamina Recovery Item (Usable even while swimming/drowning!) */}
              <button
                type="button"
                onClick={() => useStaminaItem()}
                className={`pointer-events-auto relative w-12 h-12 lg:w-14 lg:h-14 xl:w-16 xl:h-16 rounded-xl bg-stone-900/95 hover:bg-stone-800 border-2 flex flex-col items-center justify-center p-1 transition active:scale-95 ${
                  isDrowning && staminaItemTotal > 0
                    ? 'border-cyan-300 ring-2 ring-cyan-300/80 animate-pulse shadow-[0_0_16px_rgba(34,211,238,0.75)]'
                    : 'border-cyan-500/70'
                }`}
                title={tr(
                  language,
                  `Dùng Vật Phẩm Hồi Thể Lực [${getKeybindLabel('staminaItem', keybinds)}] (Dùng được cả khi đang bơi)`,
                  `Use Stamina Recovery Item [${getKeybindLabel('staminaItem', keybinds)}] (Usable while swimming)`
                )}
              >
                <Zap className="w-5 h-5 xl:w-6 xl:h-6 text-cyan-300" />
                <span className="text-[10px] xl:text-xs font-mono font-bold text-cyan-200 mt-0.5">
                  x{staminaItemTotal}
                </span>
                <span className="absolute top-0.5 left-1 text-[8px] xl:text-[9px] font-bold text-cyan-300">
                  {getKeybindLabel('staminaItem', keybinds)}
                </span>
              </button>
            </div>
          </div>

          {/* Bottom-Right: Room Chat stacked cleanly above compact Dodge Bar & Keybind button */}
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <RoomChatBox compact={false} inline />
            <div
              data-tour="skill-dodge"
              className={`hidden md:flex items-center gap-2 bg-stone-950/90 border border-stone-700/70 rounded-xl px-3 py-1.5 text-[11px] text-stone-300 shadow-lg whitespace-nowrap ${
                isSwimming ? 'opacity-45 grayscale' : ''
              }`}
            >
              <div className="flex flex-col gap-1 min-w-[96px]">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-semibold text-stone-100">{getKeybindLabel('dodge', keybinds)}</span>
                  <span
                    className={dodgeReady ? 'text-sky-300 font-semibold' : 'font-mono text-amber-300'}
                  >
                    {dodgeReady ? tr(language, 'Né', 'Dodge') : `${(dodgeRemMs / 1000).toFixed(1)}s`}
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
              <button
                type="button"
                onClick={() => setKeybindsOpen(true)}
                title={tr(language, 'Xem bảng phím tắt [F1]', 'View Keybinds [F1]')}
                className="pointer-events-auto px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-amber-500/35 text-amber-200 text-[10px] font-bold flex items-center gap-1 transition"
              >
                <Keyboard className="w-3.5 h-3.5 text-amber-300" />
                <span>F1</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact PC Keybinds Cheat-Sheet Modal ([F1]) — 100% synced from live Admin Keybinds! */}
      {keybindsOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-[65] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setKeybindsOpen(false)}
        >
          <div
            className="w-full max-w-[580px] rounded-2xl bg-[#16100c] border-2 border-[#7c5a3a]/85 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
              <div className="flex items-center gap-2 text-amber-200 font-display font-bold tracking-wider">
                <Keyboard className="w-4 h-4 text-amber-400" />
                <span>{tr(language, 'Bảng Phím Tắt PC / Laptop', 'PC / Laptop Keybinds')}</span>
              </div>
              <button
                type="button"
                onClick={() => setKeybindsOpen(false)}
                className="p-1 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[68vh] overflow-y-auto pr-1">
              {KEYBIND_CATEGORIES.map((cat) => (
                <div key={cat} className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400/90 px-1">
                    {language === 'en' ? KEYBIND_CATEGORY_META[cat].en : KEYBIND_CATEGORY_META[cat].vi}
                  </div>
                  <div className="space-y-1">
                    {KEYBIND_ACTION_META.filter((k) => k.category === cat).map((kb) => (
                      <div
                        key={kb.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0f0b08] border border-stone-800 text-[11px]"
                      >
                        <span className="text-stone-300">{language === 'en' ? kb.label.en : kb.label.vi}</span>
                        <kbd className="px-1.5 py-0.5 rounded bg-stone-800 border border-amber-500/40 text-amber-200 font-mono text-[10px] font-bold shrink-0">
                          {getKeybindLabel(kb.id, keybinds, true)}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4-Skill Character Ability Bar (Keys 1..4 + Mobile Touch) */}
      <CharacterSkillBar />

      {/* Mobile / Spectator Room Chat Box (Desktop living chat is stacked inline in bottom-right above!) */}
      {(isCompactLandscape || isSpectating) && <RoomChatBox compact={isCompactLandscape} />}
    </div>
  );
}
