import './loadEnv.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  OP_PLAYER_STATE_C2S,
  decodePlayerStateC2S,
  encodePlayerStateS2C,
} from '../shared/netBinaryCodec.mjs';
import { computeBossArenaSpecs } from '../shared/worldRegions.mjs';
import {
  deleteItemInDb,
  getActiveItemCatalog,
  storeItemGlbBlob,
  storeItemIconBlob,
  upsertCurrencyInDb,
  upsertItemInDb,
} from './itemAssets.mjs';
import {
  MAX_ITEM_GLB_BYTES,
  MAX_ITEM_ICON_BYTES,
} from '../shared/itemAssetTypes.mjs';
import {
  adminActivateAssetSkinVersion,
  adminDeleteAssetSkinVersion,
  adminForceLogoutUser,
  adminListAssetSkins,
  adminListUsers,
  adminPruneInactiveAssetSkins,
  adminResetAssetSkin,
  adminResetUserPassword,
  adminSetUserLock,
  adminUpdateAssetSkinTransform,
  adminUploadAssetSkin,
  closeDatabase,
  deleteClosedRoomFromDb,
  deleteCreatureAsset,
  deleteMapAsset,
  deleteNpcAsset,
  deleteWeatherPreset,
  getActiveNpcDefinitions,
  getActiveNpcDefinitionsVersion,
  getActiveWeatherPresets,
  getActiveWeatherPresetsVersion,
  resetWeatherPresetsToDefault,
  upsertNpcAsset,
  upsertWeatherPreset,
  deletePlayerOpenWorldSave,
  deleteSkillDefinition,
  getActiveAssetManifest,
  getActiveCreatureAssets,
  getActiveCreatureAssetsVersion,
  getActiveMapAssets,
  getActiveMapAssetsVersion,
  getActiveSkillDefinitions,
  getActiveSkillDefinitionsVersion,
  getActiveWorldRegions,
  getActiveWorldRegionsVersion,
  getAssetBlobBySha256,
  getAssetSkinBinary,
  getDbPool,
  getDbStatus,
  getLeaderboard,
  getMapAssetStorageStats,
  getPlayerOpenWorldSave,
  getPlayerOpenWorldSaves,
  getPlayerProfile,
  getRecentMatches,
  getUserBySessionToken,
  initDatabase,
  isProfileLocked,
  loginAdmin,
  loginUser,
  logoutSession,
  deleteAssetBlobBySha256,
  listAssetBlobsWithUsage,
  pruneOrphanAssetBlobs,
  queueChatLog,
  recordCompletedMatch,
  registerUser,
  resetPersistedGameConfig,
  resetPersistedWorldRegions,
  storeAudioAssetBlob,
  sanitizeProfileId,
  savePersistedGameConfig,
  savePersistedWorldRegions,
  storeMapAssetGlbBlob,
  upsertActiveRoom,
  upsertCreatureAsset,
  upsertMapAsset,
  upsertPlayerOpenWorldSave,
  upsertPlayerProfile,
  upsertSkillDefinition,
} from './db.mjs';
import { DEFAULT_GAME_CONFIG, getActiveGameConfig } from './gameConfig.mjs';
import { DEFAULT_WORLD_REGIONS_CONFIG } from '../shared/worldRegions.mjs';
import { MAX_MAP_ASSET_GLB_BYTES } from '../shared/mapAssetTypes.mjs';
import { MAX_GLB_UPLOAD_BYTES } from './assetCatalog.mjs';
import { GLTF_TEMPLATE_PRESETS, generateGltfTemplate } from './gltfTemplateGenerator.mjs';
import { inspectTerrainGlbBuffer } from './glbInspector.mjs';
import { TERRAIN_MATERIAL_KINDS } from '../shared/terrainMaterials.mjs';
import { RoomSimulation } from './roomSim.mjs';
import {
  acquirePlayerSkinAtomic,
  deleteCharacterDefinition,
  deleteCharacterSkin,
  getCharacterCatalog,
  getPlayerCharacterProfile,
  selectPlayerCharacter,
  selectPlayerGender,
  selectPlayerSkin,
  toggleCharacterEnabled,
  updateSkinIconBlob,
  updateSkinModelBlob,
  upsertCharacterDefinition,
  upsertCharacterSkin,
} from './characterAssets.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const PORT = Number(process.env.PORT || process.env.WS_PORT || 3001);
export const MAX_PLAYERS_PER_ROOM = 5;
const MAX_ACTIVE_ROOMS = Number(process.env.MAX_ROOMS || 300);
const MAX_PUBLIC_ROOMS_LISTED = 60;

// Backpressure thresholds: aggressively drop stale high-frequency frames on congested sockets
// so slow Wi-Fi/4G Guests NEVER suffer TCP bufferbloat / artificial Ping spikes!
const DROPPABLE_MAX_BUFFERED_BYTES = 24 * 1024;
const RELIABLE_MAX_BUFFERED_BYTES = 192 * 1024;
const ZOMBIE_BUFFERED_BYTES = 512 * 1024;
const HEARTBEAT_INTERVAL_MS = 10000;
const STALE_ROOM_IDLE_MS = 30 * 60 * 1000;
const PLAYER_AOI_DIST_SQ = 52 * 52;
const FAR_PLAYER_STATE_INTERVAL_MS = 400;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  return `LM${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function randomMapSeed(previousSeed = 0) {
  let next = Math.floor(100000 + Math.random() * 899999);
  if (next === previousSeed) next = ((next + 7919) % 899999) + 100000;
  return next;
}

function getWorldHalfSizeForPlayers(playerCount, roomMode = 'COOP') {
  const cfg = getActiveGameConfig().map;
  const bounds = getActiveWorldRegions().worldBounds;
  const clamped = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  if (roomMode === 'PVP') {
    return cfg.baseHalfSize + (clamped - 1) * cfg.halfSizePerPlayer;
  }
  const baseHalf = bounds?.coopBaseHalfSize ?? cfg.coopBaseHalfSize ?? 360;
  const perPlayer = bounds?.coopHalfSizePerPlayer ?? cfg.coopHalfSizePerPlayer ?? 20;
  return Math.max(100, Math.min(600, baseHalf + (clamped - 1) * perPlayer));
}

const DIFFICULTY_PRESETS = {
  EASY: {
    preset: 'EASY',
    enemyHpMult: 0.75,
    enemyAtkMult: 0.75,
    bossHpMult: 0.8,
    bossAtkMult: 0.8,
    bossSpeedMult: 0.9,
    rewardMult: 0.85,
  },
  NORMAL: {
    preset: 'NORMAL',
    enemyHpMult: 1.0,
    enemyAtkMult: 1.0,
    bossHpMult: 1.0,
    bossAtkMult: 1.0,
    bossSpeedMult: 1.0,
    rewardMult: 1.0,
  },
  HARD: {
    preset: 'HARD',
    enemyHpMult: 1.35,
    enemyAtkMult: 1.3,
    bossHpMult: 1.5,
    bossAtkMult: 1.35,
    bossSpeedMult: 1.15,
    rewardMult: 1.3,
  },
  NIGHTMARE: {
    preset: 'NIGHTMARE',
    enemyHpMult: 1.8,
    enemyAtkMult: 1.65,
    bossHpMult: 2.2,
    bossAtkMult: 1.7,
    bossSpeedMult: 1.25,
    rewardMult: 1.75,
  },
};

function clampMult(v, fallback = 1.0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.max(0.5, Math.min(3.0, n)) * 100) / 100;
}

function sanitizeDifficultyConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DIFFICULTY_PRESETS.NORMAL };
  }
  const preset = raw.preset;
  if (preset && preset !== 'CUSTOM' && DIFFICULTY_PRESETS[preset]) {
    return { ...DIFFICULTY_PRESETS[preset] };
  }
  const enemyHpMult = clampMult(raw.enemyHpMult, 1.0);
  const enemyAtkMult = clampMult(raw.enemyAtkMult, 1.0);
  const bossHpMult = clampMult(raw.bossHpMult, 1.0);
  const bossAtkMult = clampMult(raw.bossAtkMult, 1.0);
  const bossSpeedMult = clampMult(raw.bossSpeedMult, 1.0);
  const avg =
    enemyHpMult * 0.2 +
    enemyAtkMult * 0.2 +
    bossHpMult * 0.25 +
    bossAtkMult * 0.2 +
    bossSpeedMult * 0.15;
  const rewardMult =
    typeof raw.rewardMult === 'number' && Number.isFinite(raw.rewardMult)
      ? clampMult(raw.rewardMult, 1.0)
      : Math.round(Math.max(0.7, Math.min(2.5, avg)) * 100) / 100;
  return {
    preset: 'CUSTOM',
    enemyHpMult,
    enemyAtkMult,
    bossHpMult,
    bossAtkMult,
    bossSpeedMult,
    rewardMult,
  };
}

function getBossArenaCentersForPlayers(playerCount, halfSize, roomMode = 'PVP') {
  const specs = computeBossArenaSpecs(getActiveWorldRegions(), {
    mode: roomMode,
    playerCount,
    halfSize,
    tutorialMode: false,
    coopBossCount: getActiveGameConfig().map.coopBossCount,
  });
  return specs.map((a) => a.center);
}

function generateFarPvpSpawns(playerIds, halfSize) {
  const count = playerIds.length;
  const baseAngle = Math.random() * Math.PI * 2;
  const spawns = {};
  const placed = [];
  const minR = halfSize * 0.56;
  const maxR = halfSize * 0.86;
  const limit = halfSize - 7.5;
  const bossCenters = getBossArenaCentersForPlayers(count, halfSize);

  const minPairDist =
    count <= 2
      ? Math.max(58, Math.round(halfSize * 1.15))
      : count === 3
      ? Math.max(54, Math.round(halfSize * 0.92))
      : count === 4
      ? Math.max(50, Math.round(halfSize * 0.78))
      : Math.max(48, Math.round(halfSize * 0.68));

  const isClearOfBosses = (x, z, margin = 20.5) =>
    !bossCenters.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < margin);

  const minDistToPlaced = (x, z) => {
    if (placed.length === 0) return Infinity;
    let best = Infinity;
    for (let j = 0; j < placed.length; j++) {
      const d = Math.hypot(x - placed[j][0], z - placed[j][1]);
      if (d < best) best = d;
    }
    return best;
  };

  for (let i = 0; i < count; i++) {
    let chosen = null;

    for (let attempt = 0; attempt < 48; attempt++) {
      const jitter = (Math.random() - 0.5) * (attempt < 16 ? 0.28 : 0.72);
      const angle = baseAngle + (i / Math.max(1, count)) * Math.PI * 2 + jitter;
      const radius = minR + Math.random() * (maxR - minR);
      const x = Number(Math.max(-limit, Math.min(limit, Math.cos(angle) * radius)).toFixed(2));
      const z = Number(Math.max(-limit, Math.min(limit, Math.sin(angle) * radius)).toFixed(2));
      if (!isClearOfBosses(x, z, 20.5)) continue;
      if (minDistToPlaced(x, z) < minPairDist) continue;
      chosen = [x, z];
      break;
    }

    if (!chosen) {
      let bestScore = -1;
      let bestPoint = [
        Number((-limit + Math.random() * limit * 2).toFixed(2)),
        Number((-limit + Math.random() * limit * 2).toFixed(2)),
      ];
      for (let attempt = 0; attempt < 140; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = halfSize * 0.42 + Math.random() * (halfSize * 0.45);
        const x = Number(Math.max(-limit, Math.min(limit, Math.cos(angle) * radius)).toFixed(2));
        const z = Number(Math.max(-limit, Math.min(limit, Math.sin(angle) * radius)).toFixed(2));
        if (!isClearOfBosses(x, z, 19.5)) continue;
        const dPeer = minDistToPlaced(x, z);
        if (dPeer > bestScore) {
          bestScore = dPeer;
          bestPoint = [x, z];
        }
      }
      chosen = bestPoint;
    }

    placed.push(chosen);
    spawns[playerIds[i]] = [chosen[0], 0.9, chosen[1]];
  }
  return spawns;
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function readRawBody(req, maxBytes = MAX_GLB_UPLOAD_BYTES + 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendHttpJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Skin-Filename, X-Skin-Label, X-Skin-Scale, X-Skin-Offset-Y, X-Skin-Rotation-Y, X-Skin-Activate',
  });
  res.end(body);
}

function extractBearerToken(req) {
  const h = req.headers.authorization || '';
  if (typeof h === 'string' && h.startsWith('Bearer ')) {
    return h.slice(7).trim();
  }
  return null;
}

function tryServeStaticDist(req, res, pathname) {
  if (
    pathname === '/models-preview.html' ||
    pathname === '/models-preview' ||
    pathname === '/__models.json'
  ) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return true;
  }
  if (!fs.existsSync(DIST_DIR)) return false;
  let relPath = pathname === '/' ? '/index.html' : pathname;
  try {
    relPath = decodeURIComponent(relPath);
  } catch {
    return false;
  }
  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath);
  if (!filePath.startsWith(DIST_DIR)) return false;

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback to index.html for non-asset routes
    if (!path.extname(safePath)) {
      filePath = path.join(DIST_DIR, 'index.html');
    } else {
      return false;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl =
    ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': cacheControl,
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).pipe(res);
  return true;
}

/**
 * Lightweight per-client token-bucket check to protect the shared event loop
 * when dozens/hundreds of rooms are running in parallel.
 */
function allowRate(bucket, key, limit, windowMs, now) {
  let state = bucket[key];
  if (!state || now - state.start >= windowMs) {
    bucket[key] = { start: now, count: 1 };
    return true;
  }
  if (state.count >= limit) return false;
  state.count += 1;
  return true;
}

export function startMultiplayerServer(port = PORT) {
  const startedAt = Date.now();
  const rooms = new Map();
  const connectedClients = new Set();
  let playerSeq = 1;
  let onlineConnections = 0;

  function getOnlineProfileIds() {
    const ids = new Set();
    for (const c of connectedClients) {
      if (c.profileId) ids.add(c.profileId);
    }
    for (const room of rooms.values()) {
      for (const p of room.players.values()) {
        if (p.profileId) ids.add(p.profileId);
      }
    }
    return ids;
  }

  function kickProfileConnections(profileId, reason = 'Tài khoản đã bị đăng xuất bởi Quản trị viên.') {
    if (!profileId) return 0;
    let kicked = 0;
    for (const c of Array.from(connectedClients)) {
      let match = c.profileId === profileId;
      if (!match && c.roomCode) {
        const rm = rooms.get(c.roomCode);
        const member = rm?.players.get(c.id);
        if (member && member.profileId === profileId) match = true;
      }
      if (!match) continue;
      kicked += 1;
      try {
        sendJson(c.ws, {
          type: 'FORCE_LOGOUT',
          reason,
        });
      } catch {
        // ignore
      }
      removePlayerFromRoom(c, 'DISCONNECT');
      setTimeout(() => {
        try {
          c.ws.close(4003, 'FORCE_LOGOUT');
        } catch {
          // ignore
        }
      }, 60);
    }
    return kicked;
  }

  function broadcastGameConfigToAll(config) {
    for (const room of rooms.values()) {
      if (room.sim && typeof room.sim.onGameConfigUpdated === 'function') {
        try {
          room.sim.onGameConfigUpdated();
        } catch {
          // ignore per-room sync error
        }
      }
    }
    const raw = JSON.stringify({ type: 'GAME_CONFIG_UPDATED', config });
    for (const c of connectedClients) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  function broadcastWorldRegionsToAll(config, version) {
    const raw = JSON.stringify({ type: 'WORLD_REGIONS_UPDATED', config, version });
    for (const c of connectedClients) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  function broadcastAssetManifestToAll(overrides = getActiveAssetManifest()) {
    const raw = JSON.stringify({ type: 'ASSET_MANIFEST_UPDATED', overrides });
    for (const c of connectedClients) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  function broadcastMapAssetsToAll(assets = getActiveMapAssets(), version = getActiveMapAssetsVersion()) {
    const raw = JSON.stringify({ type: 'MAP_ASSETS_UPDATED', assets, version });
    for (const c of connectedClients) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  function broadcastCreatureAssetsToAll(
    creatures = getActiveCreatureAssets(),
    version = getActiveCreatureAssetsVersion()
  ) {
    const raw = JSON.stringify({ type: 'CREATURE_ASSETS_UPDATED', creatures, version });
    for (const c of connectedClients) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  function broadcastNpcsToAll(
    npcs = getActiveNpcDefinitions(),
    version = getActiveNpcDefinitionsVersion()
  ) {
    const raw = JSON.stringify({ type: 'NPCS_UPDATED', npcs, version });
    for (const c of connectedClients) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  function broadcastSkillDefinitionsToAll(
    skills = getActiveSkillDefinitions(),
    version = getActiveSkillDefinitionsVersion()
  ) {
    const raw = JSON.stringify({ type: 'SKILLS_CATALOG_UPDATED', skills, version });
    for (const c of connectedClients) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  function broadcastItemAssetsToAll(catalog = getActiveItemCatalog()) {
    const raw = JSON.stringify({
      type: 'ITEM_ASSETS_UPDATED',
      currencies: catalog.currencies,
      items: catalog.items,
      version: catalog.version,
    });
    for (const c of connectedClients) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(raw);
        } catch {
          // ignore
        }
      }
    }
  }

  async function requireAdmin(req, res) {
    const token = extractBearerToken(req);
    if (!token) {
      sendHttpJson(res, 401, { ok: false, code: 'UNAUTHORIZED', error: 'Cần đăng nhập tài khoản Admin.' });
      return null;
    }
    const user = await getUserBySessionToken(token);
    if (!user) {
      sendHttpJson(res, 401, { ok: false, code: 'SESSION_EXPIRED', error: 'Phiên đăng nhập Admin đã hết hạn.' });
      return null;
    }
    if (user.role !== 'ADMIN' || user.isLocked) {
      sendHttpJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Bạn không có quyền truy cập trang Quản trị.' });
      return null;
    }
    return user;
  }

  // Cached public room list — rebuilt ONLY when rooms change (O(1) under high lobby load)
  let publicRoomListDirty = true;
  let cachedPublicRoomList = [];

  function markRoomListDirty() {
    publicRoomListDirty = true;
  }

  function getPublicRoomList() {
    if (!publicRoomListDirty) return cachedPublicRoomList;
    const list = [];
    for (const room of rooms.values()) {
      const host = room.players.get(room.hostId);
      list.push({
        code: room.code,
        hostName: host ? host.name : 'Warden',
        roomMode: room.roomMode,
        playerCount: room.players.size,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
        started: room.started,
        difficultyPreset: room.difficultyConfig?.preset ?? 'NORMAL',
      });
    }
    // Prioritize open waiting rooms first so players easily find joinable lobbies
    list.sort((a, b) => {
      const aJoinable = (!a.started || a.roomMode === 'COOP') && a.playerCount < a.maxPlayers ? 0 : 1;
      const bJoinable = (!b.started || b.roomMode === 'COOP') && b.playerCount < b.maxPlayers ? 0 : 1;
      if (aJoinable !== bJoinable) return aJoinable - bJoinable;
      return b.playerCount - a.playerCount;
    });
    cachedPublicRoomList = list.slice(0, MAX_PUBLIC_ROOMS_LISTED);
    publicRoomListDirty = false;
    return cachedPublicRoomList;
  }

  function sendJson(ws, payload, { droppable = false } = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const limit = droppable ? DROPPABLE_MAX_BUFFERED_BYTES : RELIABLE_MAX_BUFFERED_BYTES;
    if (ws.bufferedAmount > limit) {
      if (ws.bufferedAmount > ZOMBIE_BUFFERED_BYTES) {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
      }
      return;
    }
    ws.send(JSON.stringify(payload));
  }

  function sendBinary(ws, binView, { droppable = true } = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const limit = droppable ? DROPPABLE_MAX_BUFFERED_BYTES : RELIABLE_MAX_BUFFERED_BYTES;
    if (ws.bufferedAmount > limit) {
      if (ws.bufferedAmount > ZOMBIE_BUFFERED_BYTES) {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
      }
      return;
    }
    // Copy slice out of shared scratch buffer so subsequent player iterations never mutate queued frames!
    ws.send(Buffer.from(binView), { binary: true });
  }

  // Module-level scratch object for zero-GC binary PLAYER_STATE decoding
  const _binPlayerScratch = { position: [0, 0, 0], velocity: [0, 0] };

  function broadcastRaw(room, rawString, excludeId = null, { droppable = false } = {}) {
    const limit = droppable ? DROPPABLE_MAX_BUFFERED_BYTES : RELIABLE_MAX_BUFFERED_BYTES;
    for (const p of room.players.values()) {
      if (excludeId && p.id === excludeId) continue;
      const sock = p.ws;
      if (!sock || sock.readyState !== WebSocket.OPEN) continue;
      if (sock.bufferedAmount > limit) {
        if (sock.bufferedAmount > ZOMBIE_BUFFERED_BYTES) {
          try {
            sock.terminate();
          } catch {
            // ignore
          }
        }
        continue;
      }
      sock.send(rawString);
    }
  }

  function broadcastRoom(room, payload, excludeId = null, opts = {}) {
    const raw = JSON.stringify(payload);
    broadcastRaw(room, raw, excludeId, opts);
  }

  function buildLeaderboard(room) {
    return Array.from(room.players.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        cloakColor: p.cloakColor,
        level: p.level,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        mobKills: p.mobKills ?? 0,
        alive: p.alive,
        placement: p.placement,
        damageDealt: p.damageDealt ?? 0,
        damageTaken: p.damageTaken ?? 0,
        healingDone: p.healingDone ?? 0,
        deathCause: p.deathCause ?? null,
      }))
      .sort((a, b) => {
        const pa = a.placement ?? (a.alive ? 0 : 99);
        const pb = b.placement ?? (b.alive ? 0 : 99);
        if (pa !== pb) return pa - pb;
        if (b.kills !== a.kills) return b.kills - a.kills;
        if (b.assists !== a.assists) return b.assists - a.assists;
        return b.mobKills - a.mobKills;
      });
  }

  function serializeRoom(room) {
    return {
      code: room.code,
      hostId: room.hostId,
      roomMode: room.roomMode,
      mapSeed: room.mapSeed,
      worldHalfSize: room.worldHalfSize ?? getWorldHalfSizeForPlayers(room.players.size, room.roomMode),
      started: room.started,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      difficultyConfig: room.difficultyConfig,
      spawns: room.spawns,
      fogCenter: room.fogCenter,
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        shortId: p.shortId ?? 0,
        name: p.name,
        cloakColor: p.cloakColor,
        characterId: p.characterId || 'char_swordsman',
        skinId: p.skinId || 'skin_swordsman_default',
        gender: p.gender === 'FEMALE' ? 'FEMALE' : 'MALE',
        level: p.level,
        hp: p.hp,
        maxHp: p.maxHp,
        isHost: p.id === room.hostId,
        alive: p.alive,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        mobKills: p.mobKills ?? 0,
        placement: p.placement,
        damageDealt: p.damageDealt ?? 0,
        damageTaken: p.damageTaken ?? 0,
        healingDone: p.healingDone ?? 0,
        deathCause: p.deathCause ?? null,
      })),
    };
  }

  function syncActiveRoomToDb(room) {
    const host = room.players.get(room.hostId);
    void upsertActiveRoom({
      roomCode: room.code,
      hostName: host ? host.name : 'Warden',
      roomMode: room.roomMode,
      difficultyPreset: room.difficultyConfig?.preset ?? 'NORMAL',
      playerCount: room.players.size,
      started: room.started,
      matchEnded: room.matchEnded,
    });
  }

  function persistRoomMatchAsync(room, { winnerId = null, winnerName = null, victory = false }) {
    if (room.matchRecorded) return;
    room.matchRecorded = true;
    const durationSec = room.matchStartedAt
      ? Math.max(1, Math.round((Date.now() - room.matchStartedAt) / 1000))
      : 0;
    const participants = Array.from(room.players.values()).map((p) => ({
      profileId: p.profileId || null,
      name: p.name,
      cloakColor: p.cloakColor,
      level: p.level,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      mobKills: p.mobKills ?? 0,
      damageDealt: p.damageDealt ?? 0,
      damageTaken: p.damageTaken ?? 0,
      healingDone: p.healingDone ?? 0,
      placement: p.placement,
      deathCause: p.deathCause ?? null,
      won: room.roomMode === 'PVP' ? Boolean(winnerId && p.id === winnerId) : Boolean(victory),
    }));

    // Fire-and-forget async transaction — NEVER blocks WebSocket room ticks!
    void recordCompletedMatch({
      roomCode: room.code,
      mode: room.roomMode,
      difficultyPreset: room.difficultyConfig?.preset ?? 'NORMAL',
      winnerName,
      victory,
      durationSec,
      participants,
    });
  }

  function checkPvpWinner(room) {
    if (room.roomMode !== 'PVP' || !room.started || room.matchEnded) return;
    if ((room.initialPlayerCount ?? room.players.size) < 2) return;

    const all = Array.from(room.players.values());
    const living = all.filter((p) => p.alive);
    if (living.length <= 1) {
      room.matchEnded = true;
      if (living.length === 1) {
        living[0].placement = 1;
      }
      const winnerId = living[0]?.id ?? null;
      const winnerName = living[0]?.name ?? 'Không có';
      const leaderboard = buildLeaderboard(room);
      room.sim?.stop();
      broadcastRoom(room, {
        type: 'PVP_MATCH_ENDED',
        winnerId,
        winnerName,
        leaderboard,
        room: serializeRoom(room),
      });
      syncActiveRoomToDb(room);
      persistRoomMatchAsync(room, { winnerId, winnerName, victory: true });
    }
  }

  function removePlayerFromRoom(client, reason = 'LEAVE') {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    const leaving = room.players.get(client.id);
    if (room.roomMode === 'PVP' && room.started && leaving && leaving.alive) {
      const aliveCount = Array.from(room.players.values()).filter((p) => p.alive).length;
      leaving.alive = false;
      leaving.deaths += 1;
      leaving.deathCause =
        reason === 'DISCONNECT' ? 'Mất kết nối giữa trận' : 'Rời phòng giữa trận';
      leaving.placement = aliveCount;
    }

    room.players.delete(client.id);
    room.lastActivityAt = Date.now();
    markRoomListDirty();

    if (room.players.size === 0) {
      room.sim?.stop();
      room.sim = null;
      rooms.delete(room.code);
      // Room has no members left -> delete room & transient room data from PostgreSQL immediately!
      void deleteClosedRoomFromDb(room.code);
      return;
    }

    let hostChanged = false;
    if (room.hostId === client.id) {
      const nextHost = room.players.values().next().value;
      room.hostId = nextHost.id;
      hostChanged = true;
    }

    const leavingName = leaving?.name ?? 'Warden';
    const nextHostName = room.players.get(room.hostId)?.name ?? 'Warden';
    const aliveRemaining = Array.from(room.players.values()).filter((p) => p.alive).length;
    syncActiveRoomToDb(room);

    broadcastRoom(room, {
      type: 'PLAYER_LEFT',
      playerId: client.id,
      playerName: leavingName,
      cloakColor: leaving?.cloakColor ?? '#f59e0b',
      reason,
      roomMode: room.roomMode,
      wasInMatch: Boolean(room.started),
      remainingCount: room.players.size,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      aliveCount: aliveRemaining,
      room: serializeRoom(room),
      hostChanged,
      newHostId: room.hostId,
      newHostName: nextHostName,
      timestamp: Date.now(),
    });

    checkPvpWinner(room);
  }

  // Native HTTP Server: serves REST APIs (/api/*), static production dist/, and WS upgrades (/ws)
  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers':
          'Content-Type, Authorization, X-Skin-Filename, X-Skin-Label, X-Skin-Scale, X-Skin-Offset-Y, X-Skin-Rotation-Y, X-Skin-Activate',
      });
      res.end();
      return;
    }

    // 0. User Authentication (Register / Login / Session / Logout)
    if (pathname === '/api/auth/register' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = await registerUser({
          username: body.username,
          password: body.password,
          displayName: body.displayName,
          cloakColor: body.cloakColor,
          language: body.language,
          guestProfileId: body.guestProfileId,
        });
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = await loginUser({
          username: body.username,
          password: body.password,
        });
        sendHttpJson(res, result.ok ? 200 : 401, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      sendHttpJson(res, 200, {
        ok: true,
        dbConnected: getDbStatus().connected,
        authenticated: Boolean(user),
        user,
      });
      return;
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const token = extractBearerToken(req);
      if (token) await logoutSession(token);
      sendHttpJson(res, 200, { ok: true });
      return;
    }

    // 0b. Public Live Game Balance Config & 3D Asset Manifest / GLB Binary Stream
    if (pathname === '/api/game-config' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        config: getActiveGameConfig(),
      });
      return;
    }

    if (pathname === '/api/world-regions' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        config: getActiveWorldRegions(),
        version: getActiveWorldRegionsVersion(),
      });
      return;
    }

    if (pathname === '/api/assets/manifest' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        overrides: getActiveAssetManifest(),
      });
      return;
    }

    if (pathname === '/api/map-assets' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        assets: getActiveMapAssets(),
        version: getActiveMapAssetsVersion(),
      });
      return;
    }

    if (pathname === '/api/weather-presets' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        presets: getActiveWeatherPresets(),
        version: getActiveWeatherPresetsVersion(),
      });
      return;
    }

    if (pathname === '/api/creature-assets' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        creatures: getActiveCreatureAssets(),
        version: getActiveCreatureAssetsVersion(),
      });
      return;
    }

    if (pathname === '/api/skills' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        skills: getActiveSkillDefinitions(),
        version: getActiveSkillDefinitionsVersion(),
      });
      return;
    }

    if (pathname === '/api/npcs' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        npcs: getActiveNpcDefinitions().filter((n) => n.isEnabled !== false),
        version: getActiveNpcDefinitionsVersion(),
      });
      return;
    }

    if (pathname === '/api/item-assets' && req.method === 'GET') {
      const cat = getActiveItemCatalog();
      sendHttpJson(res, 200, {
        ok: true,
        currencies: cat.currencies,
        items: cat.items,
        version: cat.version,
      });
      return;
    }

    const blobShaMatch = pathname.match(/^\/api\/blobs\/([a-f0-9]{64})$/);
    if (blobShaMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const sha = blobShaMatch[1];
      const blob = await getAssetBlobBySha256(sha);
      if (!blob) {
        sendHttpJson(res, 404, { ok: false, error: 'Asset blob not found.' });
        return;
      }
      const etag = `"${sha}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, {
          ETag: etag,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        });
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': blob.mimeType || 'model/gltf-binary',
        'Content-Length': blob.buffer.length,
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
      });
      if (req.method === 'HEAD') res.end();
      else res.end(blob.buffer);
      return;
    }

    const assetBinaryMatch = pathname.match(/^\/api\/assets\/v\/(\d+)\.glb$/);
    if (assetBinaryMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const versionId = Number(assetBinaryMatch[1]);
      const bin = await getAssetSkinBinary(versionId);
      if (!bin) {
        sendHttpJson(res, 404, { ok: false, error: 'Asset skin version not found.' });
        return;
      }
      const etag = `"${bin.sha256}"`;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, {
          ETag: etag,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        });
        res.end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'model/gltf-binary',
        'Content-Length': String(bin.data.length),
        'Content-Disposition': `inline; filename="${bin.filename}"`,
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
      });
      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(bin.data);
      }
      return;
    }

    // 0c. Admin Portal Authentication & Management APIs (/api/admin/*)
    if (pathname === '/api/admin/login' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const result = await loginAdmin({
          username: body.username,
          password: body.password,
        });
        const status = result.ok ? 200 : result.code === 'FORBIDDEN' || result.code === 'ACCOUNT_LOCKED' ? 403 : 401;
        sendHttpJson(res, status, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/me' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      sendHttpJson(res, 200, { ok: true, user: admin });
      return;
    }

    if (pathname === '/api/admin/overview' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const mem = process.memoryUsage();
      const onlineIds = getOnlineProfileIds();
      const activeRoomDetails = Array.from(rooms.values()).map((r) => ({
        code: r.code,
        roomMode: r.roomMode,
        started: r.started,
        matchEnded: r.matchEnded,
        worldHalfSize: r.worldHalfSize ?? getWorldHalfSizeForPlayers(r.players.size, r.roomMode),
        difficultyPreset: r.difficultyConfig?.preset ?? 'NORMAL',
        playerCount: r.players.size,
        players: Array.from(r.players.values()).map((p) => ({
          id: p.id,
          profileId: p.profileId,
          name: p.name,
          level: p.level,
          hp: p.hp,
          maxHp: p.maxHp,
          alive: p.alive,
          isHost: p.id === r.hostId,
        })),
      }));
      sendHttpJson(res, 200, {
        ok: true,
        activeRooms: rooms.size,
        maxRooms: MAX_ACTIVE_ROOMS,
        onlinePlayers: onlineConnections,
        onlineProfilesCount: onlineIds.size,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        memoryMb: Math.round(mem.rss / (1024 * 1024)),
        db: getDbStatus(),
        rooms: activeRoomDetails,
      });
      return;
    }

    if (pathname === '/api/admin/users' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const search = urlObj.searchParams.get('q') || '';
      const filter = urlObj.searchParams.get('filter') || 'ALL';
      const limit = Number(urlObj.searchParams.get('limit') || 100);
      const offset = Number(urlObj.searchParams.get('offset') || 0);
      const onlineIds = getOnlineProfileIds();
      const data = await adminListUsers({ search, filter, limit, offset });
      const users = data.users.map((u) => ({
        ...u,
        online: onlineIds.has(u.profileId),
      }));
      sendHttpJson(res, 200, {
        ok: true,
        dbConnected: getDbStatus().connected,
        ...data,
        users,
      });
      return;
    }

    const adminUserActionMatch = pathname.match(
      /^\/api\/admin\/users\/([^/]+)\/(reset-password|force-logout|lock)$/
    );
    if (adminUserActionMatch && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const targetProfileId = decodeURIComponent(adminUserActionMatch[1]);
      const action = adminUserActionMatch[2];

      try {
        const body = await readJsonBody(req);
        if (action === 'reset-password') {
          const result = await adminResetUserPassword(targetProfileId, body.newPassword);
          if (result.ok) {
            const kicked = kickProfileConnections(
              targetProfileId,
              'Mật khẩu của bạn đã được Quản trị viên đặt lại. Vui lòng đăng nhập lại bằng mật khẩu mới.'
            );
            sendHttpJson(res, 200, { ...result, kickedConnections: kicked });
          } else {
            sendHttpJson(res, 400, result);
          }
          return;
        }

        if (action === 'force-logout') {
          if (targetProfileId === admin.profileId) {
            sendHttpJson(res, 400, { ok: false, error: 'Không thể tự Force Logout chính mình.' });
            return;
          }
          const result = await adminForceLogoutUser(targetProfileId);
          if (result.ok) {
            const kicked = kickProfileConnections(
              targetProfileId,
              'Bạn đã bị Quản trị viên buộc đăng xuất khỏi hệ thống.'
            );
            sendHttpJson(res, 200, { ...result, kickedConnections: kicked });
          } else {
            sendHttpJson(res, 400, result);
          }
          return;
        }

        if (action === 'lock') {
          if (targetProfileId === admin.profileId && body.locked) {
            sendHttpJson(res, 400, { ok: false, error: 'Không thể tự khóa tài khoản Admin đang đăng nhập.' });
            return;
          }
          const locked = Boolean(body.locked);
          const reason = typeof body.reason === 'string' ? body.reason : '';
          const result = await adminSetUserLock(targetProfileId, locked, reason);
          if (result.ok) {
            const kicked = locked
              ? kickProfileConnections(
                  targetProfileId,
                  result.user?.lockedReason
                    ? `Tài khoản của bạn đã bị khóa: ${result.user.lockedReason}`
                    : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên.'
                )
              : 0;
            sendHttpJson(res, 200, { ...result, kickedConnections: kicked });
          } else {
            sendHttpJson(res, 400, result);
          }
          return;
        }
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/game-config' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      sendHttpJson(res, 200, {
        ok: true,
        config: getActiveGameConfig(),
        defaults: DEFAULT_GAME_CONFIG,
      });
      return;
    }

    if (pathname === '/api/admin/game-config' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await savePersistedGameConfig(
          body.config ?? body,
          admin.username || admin.displayName || 'admin'
        );
        broadcastGameConfigToAll(result.config);
        sendHttpJson(res, result.ok ? 200 : 500, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/game-config/reset' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await resetPersistedGameConfig(admin.username || admin.displayName || 'admin');
      broadcastGameConfigToAll(result.config);
      sendHttpJson(res, result.ok ? 200 : 500, result);
      return;
    }

    if (pathname === '/api/admin/audio/upload' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const buffer = await readRawBody(req, 5 * 1024 * 1024 + 1024);
        const mimeType = String(req.headers['content-type'] || 'audio/mpeg').split(';')[0].trim();
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'bgm.mp3'));
        const result = await storeAudioAssetBlob(buffer, mimeType, rawName);
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    // 0c-bis. Admin Dynamic World Regions & Map Layout (/api/admin/world-regions*)
    if (pathname === '/api/admin/world-regions' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      sendHttpJson(res, 200, {
        ok: true,
        config: getActiveWorldRegions(),
        version: getActiveWorldRegionsVersion(),
        defaults: DEFAULT_WORLD_REGIONS_CONFIG,
      });
      return;
    }

    if (pathname === '/api/admin/world-regions' && (req.method === 'PUT' || req.method === 'POST')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 2 * 1024 * 1024);
        const result = await savePersistedWorldRegions(
          body.config ?? body,
          admin.username || admin.displayName || 'admin'
        );
        if (result.ok) {
          broadcastWorldRegionsToAll(result.config, result.version);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/world-regions/reset' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await resetPersistedWorldRegions(admin.username || admin.displayName || 'admin');
      if (result.ok) {
        broadcastWorldRegionsToAll(result.config, result.version);
      }
      sendHttpJson(res, result.ok ? 200 : 500, result);
      return;
    }

    // 0c-ter. Admin Map Asset Library & .gltf Template Exporter (/api/admin/map-assets*, /api/admin/templates/*)
    // Universal lossless .GLB / .GLTF model download-back endpoint for all 3D models in Admin Console
    if (pathname === '/api/admin/model-download' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const rawUrl = String(urlObj.searchParams.get('url') || '').trim();
      const format = String(urlObj.searchParams.get('format') || 'glb').toLowerCase() === 'gltf' ? 'gltf' : 'glb';
      const safeName = String(urlObj.searchParams.get('name') || 'model')
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/\.(glb|gltf)$/i, '')
        .slice(0, 80) || 'model';

      let rawBuf = null;
      const shaMatch = rawUrl.match(/^\/api\/blobs\/([a-f0-9]{64})$/i);
      if (shaMatch) {
        const blob = await getAssetBlobBySha256(shaMatch[1].toLowerCase());
        if (blob?.buffer) rawBuf = blob.buffer;
      } else if (rawUrl.startsWith('/models/') && !rawUrl.includes('..') && !rawUrl.includes('\\')) {
        const rel = rawUrl.replace(/^\/+/, '');
        const candidatePaths = [
          path.resolve(process.cwd(), 'public', rel),
          path.resolve(process.cwd(), 'dist', rel),
        ];
        const publicRoot = path.resolve(process.cwd(), 'public', 'models');
        const distRoot = path.resolve(process.cwd(), 'dist', 'models');
        for (const p of candidatePaths) {
          if ((p.startsWith(publicRoot) || p.startsWith(distRoot)) && fs.existsSync(p) && fs.statSync(p).isFile()) {
            rawBuf = fs.readFileSync(p);
            break;
          }
        }
      }

      if (!rawBuf || rawBuf.length < 12) {
        sendHttpJson(res, 404, { ok: false, error: 'Model 3D không tồn tại hoặc không thể đọc.' });
        return;
      }

      const isGlb =
        rawBuf.length >= 12 &&
        rawBuf[0] === 0x67 &&
        rawBuf[1] === 0x6c &&
        rawBuf[2] === 0x54 &&
        rawBuf[3] === 0x46;

      if (format === 'gltf') {
        let outJsonBuf = rawBuf;
        if (isGlb) {
          // Lossless GLB -> self-contained GLTF JSON (embeds BIN chunk as base64 data URI)
          let offset = 12;
          let jsonChunk = null;
          let binChunk = null;
          while (offset + 8 <= rawBuf.length) {
            const chunkLen = rawBuf.readUInt32LE(offset);
            const chunkType = rawBuf.readUInt32LE(offset + 4);
            const dataStart = offset + 8;
            const dataEnd = Math.min(rawBuf.length, dataStart + chunkLen);
            if (chunkType === 0x4e4f534a) {
              jsonChunk = rawBuf.subarray(dataStart, dataEnd).toString('utf8');
            } else if (chunkType === 0x004e4942) {
              binChunk = rawBuf.subarray(dataStart, dataEnd);
            }
            offset = dataStart + chunkLen;
          }
          if (!jsonChunk) {
            sendHttpJson(res, 422, { ok: false, error: 'Không thể giải mã JSON chunk từ file .glb.' });
            return;
          }
          const parsed = JSON.parse(jsonChunk);
          if (binChunk && binChunk.length > 0) {
            if (!Array.isArray(parsed.buffers) || parsed.buffers.length === 0) {
              parsed.buffers = [{ byteLength: binChunk.length }];
            }
            parsed.buffers[0].uri = `data:application/octet-stream;base64,${binChunk.toString('base64')}`;
            parsed.buffers[0].byteLength = binChunk.length;
          }
          outJsonBuf = Buffer.from(JSON.stringify(parsed, null, 2), 'utf8');
        }
        res.writeHead(200, {
          'Content-Type': 'model/gltf+json; charset=utf-8',
          'Content-Length': outJsonBuf.length,
          'Content-Disposition': `attachment; filename="${safeName}.gltf"`,
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(outJsonBuf);
        return;
      }

      res.writeHead(200, {
        'Content-Type': isGlb ? 'model/gltf-binary' : 'model/gltf+json; charset=utf-8',
        'Content-Length': rawBuf.length,
        'Content-Disposition': `attachment; filename="${safeName}.${isGlb ? 'glb' : 'gltf'}"`,
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(rawBuf);
      return;
    }

    const templateMatch = pathname.match(/^\/api\/admin\/templates\/([a-z0-9_]+)\.gltf$/);
    if (templateMatch && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const preset = templateMatch[1];
      const { filename, json } = generateGltfTemplate(preset);
      const buf = Buffer.from(json, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'model/gltf+json; charset=utf-8',
        'Content-Length': buf.length,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      });
      res.end(buf);
      return;
    }

    if (pathname === '/api/admin/map-assets' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const storage = await getMapAssetStorageStats();
      sendHttpJson(res, 200, {
        ok: true,
        assets: getActiveMapAssets(),
        version: getActiveMapAssetsVersion(),
        storage,
        templates: GLTF_TEMPLATE_PRESETS,
      });
      return;
    }

    // 0c-quater. Admin Data-Driven Weather Presets & 3D Weather GLB Uploads (/api/admin/weather-presets*)
    if (pathname === '/api/admin/weather-presets' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      sendHttpJson(res, 200, {
        ok: true,
        presets: getActiveWeatherPresets(),
        version: getActiveWeatherPresetsVersion(),
        templates: {
          weather_particle: GLTF_TEMPLATE_PRESETS.weather_particle,
          weather_footprint: GLTF_TEMPLATE_PRESETS.weather_footprint,
        },
      });
      return;
    }

    if (pathname === '/api/admin/weather-presets/reset' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await resetWeatherPresetsToDefault(admin.username || 'admin');
      sendHttpJson(res, result.ok ? 200 : 500, result);
      return;
    }

    if (pathname === '/api/admin/weather-presets' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await upsertWeatherPreset(body, admin.username || 'admin');
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err?.message || 'Invalid JSON body.' });
      }
      return;
    }

    const weatherUploadMatch = pathname.match(/^\/api\/admin\/weather-presets\/([a-z0-9_-]+)\/upload-model$/);
    if (weatherUploadMatch && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const weatherId = weatherUploadMatch[1].toLowerCase();
        const slot = String(req.headers['x-weather-slot'] || 'particle').toLowerCase();
        const rawFilename = decodeURIComponent(String(req.headers['x-filename'] || `${weatherId}_${slot}.glb`));
        const rawBuf = await readRawBody(req, MAX_MAP_ASSET_GLB_BYTES);
        const stored = await storeMapAssetGlbBlob(rawBuf, rawFilename, admin.username || 'admin');
        if (!stored.ok) {
          sendHttpJson(res, 400, stored);
          return;
        }
        const existing = getActiveWeatherPresets().find((w) => w.id === weatherId);
        if (!existing) {
          sendHttpJson(res, 404, { ok: false, error: 'Không tìm thấy cấu hình thời tiết.' });
          return;
        }
        const nextPayload =
          slot === 'footprint'
            ? {
                ...existing,
                footprints: {
                  ...existing.footprints,
                  enabled: true,
                  blobSha256: stored.sha256,
                  modelMeta: stored.modelMeta,
                },
              }
            : {
                ...existing,
                particleBlobSha256: stored.sha256,
                particleModelMeta: stored.modelMeta,
              };
        const saved = await upsertWeatherPreset(nextPayload, admin.username || 'admin');
        sendHttpJson(res, saved.ok ? 200 : 400, {
          ...saved,
          sha256: stored.sha256,
          modelUrl: stored.url,
          modelMeta: stored.modelMeta,
        });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err?.message || 'Upload failed.' });
      }
      return;
    }

    const weatherItemMatch = pathname.match(/^\/api\/admin\/weather-presets\/([a-z0-9_-]+)$/);
    if (weatherItemMatch && req.method === 'PUT') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await upsertWeatherPreset({ ...body, id: weatherItemMatch[1].toLowerCase() }, admin.username || 'admin');
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err?.message || 'Invalid JSON body.' });
      }
      return;
    }

    if (weatherItemMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await deleteWeatherPreset(weatherItemMatch[1].toLowerCase());
      sendHttpJson(res, result.ok ? 200 : 400, result);
      return;
    }

    if (pathname === '/api/admin/terrain-materials/upload-glb' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const kind = String(req.headers['x-terrain-kind'] || '').toUpperCase();
        if (!TERRAIN_MATERIAL_KINDS.includes(kind)) {
          sendHttpJson(res, 400, { ok: false, error: 'Thiếu hoặc sai header X-Terrain-Kind.' });
          return;
        }
        const buffer = await readRawBody(req, MAX_MAP_ASSET_GLB_BYTES + 1024);
        const inspected = inspectTerrainGlbBuffer(buffer, kind);
        if (!inspected.ok) {
          sendHttpJson(res, 400, inspected);
          return;
        }
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'terrain.glb'));
        const stored = await storeMapAssetGlbBlob(buffer, rawName);
        sendHttpJson(res, stored.ok ? 200 : 400, stored.ok ? { ...stored, terrain: inspected.info } : stored);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/map-assets/upload-glb' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const buffer = await readRawBody(req, MAX_MAP_ASSET_GLB_BYTES + 1024);
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'model.glb'));
        const result = await storeMapAssetGlbBlob(buffer, rawName);
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/map-assets' && (req.method === 'POST' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const result = await upsertMapAsset(
          body.asset ?? body,
          admin.username || admin.displayName || 'admin'
        );
        if (result.ok) {
          broadcastMapAssetsToAll(result.assets, result.version);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminMapAssetIdMatch = pathname.match(/^\/api\/admin\/map-assets\/([a-z0-9_-]+)$/);
    if (adminMapAssetIdMatch && req.method === 'PUT') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const payload = { ...(body.asset ?? body), id: adminMapAssetIdMatch[1] };
        const result = await upsertMapAsset(payload, admin.username || admin.displayName || 'admin');
        if (result.ok) {
          broadcastMapAssetsToAll(result.assets, result.version);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (adminMapAssetIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await deleteMapAsset(adminMapAssetIdMatch[1]);
      if (result.ok) {
        broadcastMapAssetsToAll(result.assets, result.version);
      }
      sendHttpJson(res, result.ok ? 200 : 400, result);
      return;
    }

    // 0c-quater. Admin Creature (Monster & Boss) Asset Library (/api/admin/creature-assets*)
    if (pathname === '/api/admin/creature-assets' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const storage = await getMapAssetStorageStats();
      const creatureTemplates = {
        creature_melee: GLTF_TEMPLATE_PRESETS.creature_melee,
        creature_ranged: GLTF_TEMPLATE_PRESETS.creature_ranged,
        creature_amphibious: GLTF_TEMPLATE_PRESETS.creature_amphibious,
        boss_titan: GLTF_TEMPLATE_PRESETS.boss_titan,
      };
      sendHttpJson(res, 200, {
        ok: true,
        creatures: getActiveCreatureAssets(),
        version: getActiveCreatureAssetsVersion(),
        storage,
        templates: creatureTemplates,
      });
      return;
    }

    if (pathname === '/api/admin/creature-assets/upload-glb' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const buffer = await readRawBody(req, MAX_MAP_ASSET_GLB_BYTES + 1024);
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'creature.glb'));
        const result = await storeMapAssetGlbBlob(buffer, rawName);
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/creature-assets' && (req.method === 'POST' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const result = await upsertCreatureAsset(
          body.creature ?? body,
          admin.username || admin.displayName || 'admin'
        );
        if (result.ok) {
          broadcastCreatureAssetsToAll(result.creatures, result.version);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminCreatureAssetIdMatch = pathname.match(/^\/api\/admin\/creature-assets\/([a-z0-9_-]+)$/);
    if (adminCreatureAssetIdMatch && req.method === 'PUT') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const payload = { ...(body.creature ?? body), id: adminCreatureAssetIdMatch[1] };
        const result = await upsertCreatureAsset(payload, admin.username || admin.displayName || 'admin');
        if (result.ok) {
          broadcastCreatureAssetsToAll(result.creatures, result.version);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (adminCreatureAssetIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await deleteCreatureAsset(adminCreatureAssetIdMatch[1]);
      if (result.ok) {
        broadcastCreatureAssetsToAll(result.creatures, result.version);
      }
      sendHttpJson(res, result.ok ? 200 : 400, result);
      return;
    }

    // 0c-sexies. Admin Weapons, Items, Currencies & Mana Stones Library (/api/admin/item-assets*, /api/admin/currencies*)
    // 0c-quinquies. Admin NPC Library (/api/admin/npcs*)
    if (pathname === '/api/admin/npcs' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const storage = await getMapAssetStorageStats();
      sendHttpJson(res, 200, {
        ok: true,
        npcs: getActiveNpcDefinitions(),
        version: getActiveNpcDefinitionsVersion(),
        storage,
        templates: {
          npc_character: GLTF_TEMPLATE_PRESETS.npc_character,
        },
      });
      return;
    }

    if (pathname === '/api/admin/npcs/upload-glb' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const buffer = await readRawBody(req, MAX_MAP_ASSET_GLB_BYTES + 1024);
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'npc.glb'));
        const result = await storeMapAssetGlbBlob(buffer, rawName);
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/npcs' && (req.method === 'POST' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const result = await upsertNpcAsset(
          body.npc ?? body,
          admin.username || admin.displayName || 'admin'
        );
        if (result.ok) {
          broadcastNpcsToAll(result.npcs, result.version);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminNpcIdMatch = pathname.match(/^\/api\/admin\/npcs\/([a-zA-Z0-9_-]{2,80})$/);
    if (adminNpcIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await deleteNpcAsset(adminNpcIdMatch[1]);
      if (result.ok) {
        broadcastNpcsToAll(result.npcs, result.version);
      }
      sendHttpJson(res, result.ok ? 200 : 400, result);
      return;
    }

    if (pathname === '/api/admin/item-assets' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const cat = getActiveItemCatalog();
      const storage = await getMapAssetStorageStats();
      const itemTemplates = {
        weapon_melee: GLTF_TEMPLATE_PRESETS.weapon_melee,
        weapon_ranged: GLTF_TEMPLATE_PRESETS.weapon_ranged,
        item_consumable: GLTF_TEMPLATE_PRESETS.item_consumable,
        item_tactical: GLTF_TEMPLATE_PRESETS.item_tactical,
        currency_mana_stone: GLTF_TEMPLATE_PRESETS.currency_mana_stone,
      };
      sendHttpJson(res, 200, {
        ok: true,
        currencies: cat.currencies,
        items: cat.items,
        version: cat.version,
        storage,
        templates: itemTemplates,
      });
      return;
    }

    if (pathname === '/api/admin/item-assets/upload-glb' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const buffer = await readRawBody(req, MAX_ITEM_GLB_BYTES + 1024);
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'item.glb'));
        const result = await storeItemGlbBlob(getDbPool(), buffer, rawName);
        sendHttpJson(res, 200, { ok: true, ...result });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/item-assets/upload-icon' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const buffer = await readRawBody(req, MAX_ITEM_ICON_BYTES + 1024);
        const mimeType = String(req.headers['content-type'] || 'image/png').split(';')[0].trim();
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'icon.png'));
        const result = await storeItemIconBlob(getDbPool(), buffer, mimeType, rawName);
        sendHttpJson(res, 200, { ok: true, ...result });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/item-assets' && (req.method === 'POST' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const item = await upsertItemInDb(getDbPool(), body.item ?? body);
        const cat = getActiveItemCatalog();
        broadcastItemAssetsToAll(cat);
        sendHttpJson(res, 200, { ok: true, item, items: cat.items, currencies: cat.currencies, version: cat.version });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminItemAssetIdMatch = pathname.match(/^\/api\/admin\/item-assets\/([a-zA-Z0-9_-]+)$/);
    if (adminItemAssetIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const cat = await deleteItemInDb(getDbPool(), adminItemAssetIdMatch[1]);
        broadcastItemAssetsToAll(cat);
        sendHttpJson(res, 200, { ok: true, items: cat.items, currencies: cat.currencies, version: cat.version });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/currencies' && (req.method === 'POST' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const currency = await upsertCurrencyInDb(getDbPool(), body.currency ?? body);
        const cat = getActiveItemCatalog();
        broadcastItemAssetsToAll(cat);
        sendHttpJson(res, 200, { ok: true, currency, currencies: cat.currencies, items: cat.items, version: cat.version });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    // 0c-septies. Data-Driven Character Roster, 4-Skill Kits & Skins Wardrobe APIs
    if (pathname === '/api/characters/catalog' && req.method === 'GET') {
      try {
        const cat = await getCharacterCatalog(getDbPool(), { includeDisabled: false });
        sendHttpJson(res, 200, { ok: true, ...cat });
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/player/character-profile' && req.method === 'GET') {
      try {
        const token = extractBearerToken(req);
        const authUser = token ? await getUserBySessionToken(token) : null;
        const pid = authUser?.profileId || sanitizeProfileId(urlObj.searchParams.get('profileId') || '');
        const profile = await getPlayerCharacterProfile(getDbPool(), pid);
        sendHttpJson(res, 200, { ok: true, profile });
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/player/select-character' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const token = extractBearerToken(req);
        const authUser = token ? await getUserBySessionToken(token) : null;
        const pid = authUser?.profileId || sanitizeProfileId(body.profileId || '');
        const result = await selectPlayerCharacter(getDbPool(), pid, body.characterId);
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/player/select-skin' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const token = extractBearerToken(req);
        const authUser = token ? await getUserBySessionToken(token) : null;
        const pid = authUser?.profileId || sanitizeProfileId(body.profileId || '');
        const result = await selectPlayerSkin(getDbPool(), pid, body.characterId, body.skinId);
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/player/select-gender' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const token = extractBearerToken(req);
        const authUser = token ? await getUserBySessionToken(token) : null;
        const pid = authUser?.profileId || sanitizeProfileId(body.profileId || '');
        const result = await selectPlayerGender(getDbPool(), pid, body.characterId, body.gender);
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/player/acquire-skin' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req, 128 * 1024);
        const token = extractBearerToken(req);
        const authUser = token ? await getUserBySessionToken(token) : null;
        const pid = authUser?.profileId || sanitizeProfileId(body.profileId || '');
        if (!pid) {
          sendHttpJson(res, 400, { ok: false, error: 'Thiếu profileId người chơi.' });
          return;
        }
        const result = await acquirePlayerSkinAtomic(getDbPool(), {
          playerId: pid,
          skinId: body.skinId,
          method: body.method || 'SHOP',
          location: body.location || 'LOCKER',
          saveMode: body.saveMode || 'SOLO',
          clientGold: body.clientGold,
          clientItemBag: body.clientItemBag,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/characters' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const cat = await getCharacterCatalog(getDbPool(), { includeDisabled: true });
        sendHttpJson(res, 200, {
          ok: true,
          ...cat,
          templates: {
            character_hero: GLTF_TEMPLATE_PRESETS.character_hero,
            humanoid_player: GLTF_TEMPLATE_PRESETS.humanoid_player,
          },
        });
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/characters' && (req.method === 'POST' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        let character = await upsertCharacterDefinition(getDbPool(), body.character ?? body);
        let savedSkin = null;
        if (body.defaultSkin && typeof body.defaultSkin === 'object') {
          savedSkin = await upsertCharacterSkin(getDbPool(), {
            ...body.defaultSkin,
            characterId: character.id,
            isDefault: true,
          });
          character = { ...character, defaultSkinId: savedSkin.id };
        }
        const cat = await getCharacterCatalog(getDbPool(), { includeDisabled: true });
        const freshChar = cat.characters.find((c) => c.id === character.id) || character;
        sendHttpJson(res, 200, { ok: true, character: freshChar, skin: savedSkin, ...cat });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminCharToggleMatch = pathname.match(/^\/api\/admin\/characters\/([a-zA-Z0-9_-]+)\/toggle$/);
    if (adminCharToggleMatch && (req.method === 'PATCH' || req.method === 'POST')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 32 * 1024);
        const updated = await toggleCharacterEnabled(getDbPool(), adminCharToggleMatch[1], Boolean(body.isEnabled));
        if (!updated) {
          sendHttpJson(res, 404, { ok: false, error: 'Không tìm thấy nhân vật.' });
          return;
        }
        const cat = await getCharacterCatalog(getDbPool(), { includeDisabled: true });
        sendHttpJson(res, 200, { ok: true, character: updated, ...cat });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminCharIdMatch = pathname.match(/^\/api\/admin\/characters\/([a-zA-Z0-9_-]+)$/);
    if (adminCharIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const resDel = await deleteCharacterDefinition(getDbPool(), adminCharIdMatch[1]);
        if (!resDel.ok) {
          sendHttpJson(res, 400, resDel);
          return;
        }
        const cat = await getCharacterCatalog(getDbPool(), { includeDisabled: true });
        sendHttpJson(res, 200, { ok: true, ...cat });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/character-skins' && (req.method === 'POST' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const skin = await upsertCharacterSkin(getDbPool(), body.skin ?? body);
        const cat = await getCharacterCatalog(getDbPool(), { includeDisabled: true });
        sendHttpJson(res, 200, { ok: true, skin, ...cat });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminCharSkinIdMatch = pathname.match(/^\/api\/admin\/character-skins\/([a-zA-Z0-9_-]+)$/);
    if (adminCharSkinIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const resDel = await deleteCharacterSkin(getDbPool(), adminCharSkinIdMatch[1]);
        if (!resDel.ok) {
          sendHttpJson(res, 400, resDel);
          return;
        }
        const cat = await getCharacterCatalog(getDbPool(), { includeDisabled: true });
        sendHttpJson(res, 200, { ok: true, ...cat });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/character-skins/upload-glb' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const buffer = await readRawBody(req, MAX_MAP_ASSET_GLB_BYTES + 1024);
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'character_skin.glb'));
        const skinId = String(req.headers['x-skin-id'] || '').trim();
        const result = await storeItemGlbBlob(getDbPool(), buffer, rawName);
        let updatedSkin = null;
        let skins = undefined;
        if (skinId) {
          updatedSkin = await updateSkinModelBlob(getDbPool(), skinId, result.sha256, result.modelMeta);
          if (updatedSkin) {
            const cat = await getCharacterCatalog(getDbPool(), { includeDisabled: true });
            skins = cat.skins;
          }
        }
        sendHttpJson(res, 200, {
          ok: true,
          ...result,
          modelUrl: result.modelUrl || result.url,
          skin: updatedSkin,
          ...(skins ? { skins } : {}),
        });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/character-skins/upload-icon' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const buffer = await readRawBody(req, MAX_ITEM_ICON_BYTES + 1024);
        const mimeType = String(req.headers['content-type'] || 'image/png').split(';')[0].trim();
        const rawName = decodeURIComponent(String(req.headers['x-asset-filename'] || 'skin_icon.png'));
        const skinId = String(req.headers['x-skin-id'] || '').trim();
        const result = await storeItemIconBlob(getDbPool(), buffer, mimeType, rawName);
        let updatedSkin = null;
        if (skinId) {
          updatedSkin = await updateSkinIconBlob(getDbPool(), skinId, result.sha256);
        }
        sendHttpJson(res, 200, { ok: true, ...result, skin: updatedSkin });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    // 0c-quinquies. Admin Dynamic Skill Definitions Library (/api/admin/skills*)
    if (pathname === '/api/admin/skills' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      sendHttpJson(res, 200, {
        ok: true,
        skills: getActiveSkillDefinitions(),
        version: getActiveSkillDefinitionsVersion(),
      });
      return;
    }

    if (pathname === '/api/admin/skills' && (req.method === 'POST' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 256 * 1024);
        const result = await upsertSkillDefinition(
          body.skill ?? body,
          admin.username || admin.displayName || 'admin'
        );
        if (result.ok) {
          broadcastSkillDefinitionsToAll(result.skills, result.version);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminSkillIdMatch = pathname.match(/^\/api\/admin\/skills\/([a-z0-9_-]+)$/);
    if (adminSkillIdMatch && req.method === 'PUT') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 256 * 1024);
        const payload = { ...(body.skill ?? body), id: adminSkillIdMatch[1] };
        const result = await upsertSkillDefinition(payload, admin.username || admin.displayName || 'admin');
        if (result.ok) {
          broadcastSkillDefinitionsToAll(result.skills, result.version);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (adminSkillIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await deleteSkillDefinition(adminSkillIdMatch[1]);
      if (result.ok) {
        broadcastSkillDefinitionsToAll(result.skills, result.version);
      }
      sendHttpJson(res, result.ok ? 200 : 400, result);
      return;
    }

    if (pathname === '/api/admin/blobs' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const [blobList, skins] = await Promise.all([
        listAssetBlobsWithUsage(),
        adminListAssetSkins(),
      ]);
      sendHttpJson(res, blobList.ok ? 200 : 500, {
        ...blobList,
        skinStats: skins?.stats || null,
        skinCatalog: skins?.catalog || [],
        skinVersionsByAsset: skins?.versionsByAsset || {},
      });
      return;
    }

    const adminBlobShaMatch = pathname.match(/^\/api\/admin\/blobs\/([a-f0-9]{64})$/);
    if (adminBlobShaMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await deleteAssetBlobBySha256(adminBlobShaMatch[1]);
      const refreshed = await listAssetBlobsWithUsage();
      sendHttpJson(res, result.ok ? 200 : 400, {
        ...result,
        storage: refreshed.storage,
        blobs: refreshed.blobs,
      });
      return;
    }

    if (pathname === '/api/admin/blobs/prune' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      await readJsonBody(req).catch(() => ({}));
      const result = await pruneOrphanAssetBlobs();
      const refreshed = await listAssetBlobsWithUsage();
      sendHttpJson(res, result.ok ? 200 : 500, {
        ...result,
        storage: refreshed.storage,
        blobs: refreshed.blobs,
      });
      return;
    }

    // 0d. Admin 3D Skin & Asset Version Management (/api/admin/assets/*)
    if (pathname === '/api/admin/assets' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const list = await adminListAssetSkins();
      sendHttpJson(res, 200, list);
      return;
    }

    if (pathname === '/api/admin/assets/prune-inactive' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await adminPruneInactiveAssetSkins(body.assetKey || null);
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminAssetUploadMatch = pathname.match(/^\/api\/admin\/assets\/([^/]+)\/upload$/);
    if (adminAssetUploadMatch && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const assetKey = decodeURIComponent(adminAssetUploadMatch[1]);
      try {
        const buffer = await readRawBody(req, MAX_GLB_UPLOAD_BYTES + 1024);
        const decodeHeader = (val) => {
          if (!val) return '';
          try {
            return decodeURIComponent(String(val));
          } catch {
            return String(val);
          }
        };
        const filename = decodeHeader(req.headers['x-skin-filename']) || `${assetKey}.glb`;
        const label = decodeHeader(req.headers['x-skin-label']);
        const scale = Number(req.headers['x-skin-scale'] ?? 1);
        const offsetY = Number(req.headers['x-skin-offset-y'] ?? 0);
        const rotationY = Number(req.headers['x-skin-rotation-y'] ?? 0);
        const activate = String(req.headers['x-skin-activate'] ?? 'true') !== 'false';

        const result = await adminUploadAssetSkin({
          assetKey,
          filename,
          label,
          buffer,
          scale,
          offsetY,
          rotationY,
          activate,
          uploadedBy: admin.username || admin.displayName || 'admin',
        });
        if (result.ok && activate) {
          broadcastAssetManifestToAll(result.activeOverrides);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        const msg =
          err.message === 'PAYLOAD_TOO_LARGE'
            ? `File vượt quá giới hạn ${(MAX_GLB_UPLOAD_BYTES / (1024 * 1024)).toFixed(0)} MB.`
            : err.message;
        sendHttpJson(res, 400, { ok: false, error: msg });
      }
      return;
    }

    const adminAssetResetMatch = pathname.match(/^\/api\/admin\/assets\/([^/]+)\/reset$/);
    if (adminAssetResetMatch && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const assetKey = decodeURIComponent(adminAssetResetMatch[1]);
      const result = await adminResetAssetSkin(assetKey);
      if (result.ok) broadcastAssetManifestToAll(result.activeOverrides);
      sendHttpJson(res, result.ok ? 200 : 400, result);
      return;
    }

    const adminSkinVerActionMatch = pathname.match(
      /^\/api\/admin\/assets\/version\/(\d+)(?:\/(activate|transform|delete))?$/
    );
    if (adminSkinVerActionMatch) {
      const versionId = Number(adminSkinVerActionMatch[1]);
      const action = adminSkinVerActionMatch[2] || (req.method === 'DELETE' ? 'delete' : '');
      if (action === 'activate' && req.method === 'POST') {
        const admin = await requireAdmin(req, res);
        if (!admin) return;
        const result = await adminActivateAssetSkinVersion(versionId);
        if (result.ok) broadcastAssetManifestToAll(result.activeOverrides);
        sendHttpJson(res, result.ok ? 200 : 400, result);
        return;
      }
      if (action === 'transform' && req.method === 'POST') {
        const admin = await requireAdmin(req, res);
        if (!admin) return;
        try {
          const body = await readJsonBody(req);
          const result = await adminUpdateAssetSkinTransform(versionId, body);
          if (result.ok) broadcastAssetManifestToAll(result.activeOverrides);
          sendHttpJson(res, result.ok ? 200 : 400, result);
        } catch (err) {
          sendHttpJson(res, 400, { ok: false, error: err.message });
        }
        return;
      }
      if (action === 'delete' && (req.method === 'DELETE' || req.method === 'POST')) {
        const admin = await requireAdmin(req, res);
        if (!admin) return;
        const result = await adminDeleteAssetSkinVersion(versionId);
        if (result.ok && result.wasActive) {
          broadcastAssetManifestToAll(result.activeOverrides);
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
        return;
      }
    }

    // 1. Live Server & DB Health Telemetry
    if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      const mem = process.memoryUsage();
      sendHttpJson(res, 200, {
        ok: true,
        activeRooms: rooms.size,
        maxRooms: MAX_ACTIVE_ROOMS,
        onlinePlayers: onlineConnections,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        memoryMb: Math.round(mem.rss / (1024 * 1024)),
        db: getDbStatus(),
      });
      return;
    }

    // 2. Global Leaderboard (PostgreSQL + 5s TTL cache)
    if (pathname === '/api/leaderboard' && req.method === 'GET') {
      const mode = urlObj.searchParams.get('mode') || 'ALL';
      const limit = Number(urlObj.searchParams.get('limit') || 20);
      const entries = await getLeaderboard(mode, limit);
      sendHttpJson(res, 200, {
        dbConnected: getDbStatus().connected,
        mode: mode.toUpperCase(),
        entries,
      });
      return;
    }

    // 3. Recent Match History (All or by profileId)
    if (pathname === '/api/matches' && req.method === 'GET') {
      const profileId = urlObj.searchParams.get('profileId');
      const limit = Number(urlObj.searchParams.get('limit') || 15);
      const matches = await getRecentMatches({ profileId, limit });
      sendHttpJson(res, 200, {
        dbConnected: getDbStatus().connected,
        matches,
      });
      return;
    }

    // 4. Record completed Solo match (prefers verified Bearer session profile if signed in)
    if (pathname === '/api/matches/solo' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const token = extractBearerToken(req);
        const authUser = token ? await getUserBySessionToken(token) : null;
        const effectiveProfileId = authUser ? authUser.profileId : body.profileId;
        const matchId = await recordCompletedMatch({
          roomCode: null,
          mode: 'SOLO',
          difficultyPreset: body.difficultyPreset || 'NORMAL',
          winnerName: body.victory ? body.playerName || authUser?.displayName || 'Warden' : null,
          victory: Boolean(body.victory),
          durationSec: Number(body.durationSec || 0),
          participants: [
            {
              profileId: effectiveProfileId,
              name: body.playerName || authUser?.displayName || 'Warden',
              cloakColor: body.cloakColor || authUser?.cloakColor || '#b83227',
              level: Number(body.level || 1),
              kills: 0,
              deaths: Number(body.deaths || (body.victory ? 0 : 1)),
              assists: 0,
              mobKills: Number(body.mobKills || 0),
              damageDealt: Number(body.damageDealt || 0),
              damageTaken: Number(body.damageTaken || 0),
              healingDone: Number(body.healingDone || 0),
              placement: body.victory ? 1 : null,
              deathCause: body.deathCause || null,
              won: Boolean(body.victory),
            },
          ],
        });
        sendHttpJson(res, 200, { ok: true, matchId });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    // 5. Player Profile GET & POST upsert (prefers verified Bearer session profile if signed in)
    if (pathname.startsWith('/api/profile/') && req.method === 'GET') {
      const pid = pathname.slice('/api/profile/'.length);
      const profile = await getPlayerProfile(pid);
      sendHttpJson(res, 200, {
        dbConnected: getDbStatus().connected,
        profile,
      });
      return;
    }

    if (pathname === '/api/profile' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const token = extractBearerToken(req);
        const authUser = token ? await getUserBySessionToken(token) : null;
        const effectiveProfileId = authUser ? authUser.profileId : body.profileId;
        const profile = await upsertPlayerProfile({
          profileId: effectiveProfileId,
          displayName: body.displayName,
          cloakColor: body.cloakColor,
          language: body.language,
        });
        sendHttpJson(res, 200, { ok: true, profile });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    // 5b. Registered Player Open World Progress Save / Load / Reset (Separate Solo & Co-op slots)
    if (pathname === '/api/progress' && req.method === 'GET') {
      const token = extractBearerToken(req);
      const authUser = token ? await getUserBySessionToken(token) : null;
      if (!authUser || !authUser.isRegistered) {
        sendHttpJson(res, 401, {
          ok: false,
          error: 'Cần đăng nhập tài khoản đã đăng ký để tải tiến trình.',
        });
        return;
      }
      const saves = await getPlayerOpenWorldSaves(authUser.profileId);
      const requestedMode = (urlObj.searchParams.get('mode') || '').toUpperCase();
      const singleSave = requestedMode === 'COOP' ? saves.coop : saves.solo;
      sendHttpJson(res, 200, { ok: true, saves, save: singleSave });
      return;
    }

    if (pathname === '/api/progress' && req.method === 'POST') {
      const token = extractBearerToken(req);
      const authUser = token ? await getUserBySessionToken(token) : null;
      if (!authUser || !authUser.isRegistered) {
        sendHttpJson(res, 401, {
          ok: false,
          error: 'Chỉ tài khoản đã đăng ký mới lưu được tiến trình chơi.',
        });
        return;
      }
      try {
        const body = await readJsonBody(req, 160 * 1024);
        const rawSave = body.save ?? body;
        const mode =
          String(body.mode || rawSave?.mode || 'SOLO').toUpperCase() === 'COOP' ? 'COOP' : 'SOLO';
        const result = await upsertPlayerOpenWorldSave(authUser.profileId, rawSave, mode);
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (
      (pathname === '/api/progress' && req.method === 'DELETE') ||
      (pathname === '/api/progress/reset' && req.method === 'POST')
    ) {
      const token = extractBearerToken(req);
      const authUser = token ? await getUserBySessionToken(token) : null;
      if (!authUser || !authUser.isRegistered) {
        sendHttpJson(res, 401, { ok: false, error: 'Chưa đăng nhập tài khoản.' });
        return;
      }
      let mode = (urlObj.searchParams.get('mode') || '').toUpperCase();
      if (!mode && req.method === 'POST') {
        try {
          const body = await readJsonBody(req, 4096);
          mode = String(body?.mode || 'SOLO').toUpperCase();
        } catch {
          mode = 'SOLO';
        }
      }
      const normalizedMode = mode === 'COOP' ? 'COOP' : mode === 'ALL' ? 'ALL' : 'SOLO';
      const result = await deletePlayerOpenWorldSave(authUser.profileId, normalizedMode);
      sendHttpJson(res, result.ok ? 200 : 400, result);
      return;
    }

    // 6. Production static SPA serving (dist/)
    if (tryServeStaticDist(req, res, pathname)) {
      return;
    }

    // Default lightweight response for dev ping / root
    if (req.method === 'HEAD') {
      res.writeHead(200);
      res.end();
      return;
    }
    sendHttpJson(res, 200, {
      service: 'Lumina: Meadow Edge Multiplayer & DB Server',
      wsPath: '/ws',
      activeRooms: rooms.size,
      onlinePlayers: onlineConnections,
      dbConnected: getDbStatus().connected,
    });
  });

  // High-concurrency WebSocketServer: noServer + perMessageDeflate disabled + payload cap
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 256 * 1024,
  });

  server.on('upgrade', (req, socket, head) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname !== '/ws' && urlObj.pathname !== '/') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  // Server-side heartbeat & stale room garbage collector (prevents zombie sockets / leaks)
  const maintenanceTimer = setInterval(() => {
    const now = Date.now();
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        // ignore
      }
    }
    for (const [code, room] of rooms.entries()) {
      if (
        room.players.size === 0 ||
        (room.lastActivityAt && now - room.lastActivityAt > STALE_ROOM_IDLE_MS)
      ) {
        room.sim?.stop();
        room.sim = null;
        rooms.delete(code);
        void deleteClosedRoomFromDb(code);
        markRoomListDirty();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  maintenanceTimer.unref?.();

  wss.on('connection', (ws, req) => {
    // Disable Nagle's Algorithm (TCP_NODELAY) so small 20Hz simulation & combat packets flush immediately!
    try {
      req?.socket?.setNoDelay?.(true);
      ws._socket?.setNoDelay?.(true);
    } catch {
      // Ignore if transport does not expose raw socket
    }
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    onlineConnections += 1;
    const client = {
      id: `p-${Date.now().toString(36)}-${playerSeq++}`,
      profileId: null,
      ws,
      roomCode: null,
      rate: {},
    };
    connectedClients.add(client);

    sendJson(ws, {
      type: 'WELCOME',
      playerId: client.id,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      rooms: getPublicRoomList(),
      gameConfig: getActiveGameConfig(),
      worldRegions: getActiveWorldRegions(),
      worldRegionsVersion: getActiveWorldRegionsVersion(),
      assetManifest: getActiveAssetManifest(),
      serverStats: {
        activeRooms: rooms.size,
        onlinePlayers: onlineConnections,
        dbConnected: getDbStatus().connected,
      },
    });

    ws.on('message', (data, isBinary) => {
      ws.isAlive = true;
      const now = Date.now();

      // Ultra-fast binary hot-path for 20Hz PLAYER_STATE (22B C2S -> 24B S2C, zero JSON parse/stringify!)
      if (isBinary) {
        const buf = Buffer.isBuffer(data)
          ? data
          : data instanceof ArrayBuffer
          ? Buffer.from(data)
          : Array.isArray(data)
          ? Buffer.concat(data)
          : null;
        if (!buf || buf.byteLength < 1) return;
        if (buf[0] === OP_PLAYER_STATE_C2S) {
          if (!client.roomCode) return;
          if (!allowRate(client.rate, 'pstate', 25, 1000, now)) return;
          const room = rooms.get(client.roomCode);
          if (!room) return;
          const member = room.players.get(client.id);
          if (!member) return;
          const decoded = decodePlayerStateC2S(
            buf.buffer,
            buf.byteOffset,
            buf.byteLength,
            _binPlayerScratch
          );
          if (!decoded) return;

          room.lastActivityAt = now;
          member.lastStateAt = now;
          member.x = decoded.position[0];
          member.z = decoded.position[2];
          member.vx = decoded.velocity[0];
          member.vz = decoded.velocity[1];
          member.yaw = decoded.yaw;

          const prevState = member.playerState;
          const prevHp = member.hp;
          const prevDowned = member.isDowned;
          const prevLv = member.level;

          member.playerState = decoded.playerState;
          member.isDowned = decoded.isDowned;
          member.inForge = decoded.inForge;
          member.inStealth = decoded.inStealth;
          member.hp = decoded.hp;
          member.maxHp = decoded.maxHp;
          member.level = decoded.level;
          if (room.roomMode === 'COOP' && member.hp > 0 && member.playerState !== 'DEAD') {
            member.alive = true;
          }
          if (member.level !== prevLv && room.sim) {
            room.sim.syncEnemiesToTotalPlayerLevel();
          }

          decoded.alive = member.alive;
          const outBin = Buffer.from(encodePlayerStateS2C(member.shortId ?? 0, decoded));
          const isImportantChange =
            member.hp !== prevHp ||
            member.playerState !== prevState ||
            member.isDowned !== prevDowned ||
            member.level !== prevLv;
          if (!member.lastSentToPeerAt) member.lastSentToPeerAt = new Map();

          for (const peer of room.players.values()) {
            if (peer.id === client.id) continue;
            const sock = peer.ws;
            if (!sock || sock.readyState !== WebSocket.OPEN) continue;
            if (sock.bufferedAmount > DROPPABLE_MAX_BUFFERED_BYTES) {
              if (sock.bufferedAmount > ZOMBIE_BUFFERED_BYTES) {
                try {
                  sock.terminate();
                } catch {
                  // ignore
                }
              }
              continue;
            }
            const dx = (peer.x || 0) - (member.x || 0);
            const dz = (peer.z || 0) - (member.z || 0);
            const isNear = dx * dx + dz * dz <= PLAYER_AOI_DIST_SQ;
            if (!isNear && !isImportantChange) {
              const lastSent = member.lastSentToPeerAt.get(peer.id) || 0;
              if (now - lastSent < FAR_PLAYER_STATE_INTERVAL_MS) continue;
            }
            member.lastSentToPeerAt.set(peer.id, now);
            sock.send(outBin, { binary: true });
          }
        }
        return;
      }

      const rawStr = typeof data === 'string' ? data : data.toString('utf8');

      // Ultra-fast zero-copy hot-path for WORLD_SNAPSHOT: avoid re-serializing multi-KB JSON!
      if (rawStr.startsWith('{"type":"WORLD_SNAPSHOT"')) {
        if (!client.roomCode) return;
        if (!allowRate(client.rate, 'wsnap', 18, 1000, now)) return;
        const room = rooms.get(client.roomCode);
        if (!room || room.hostId !== client.id) return;
        room.lastActivityAt = now;
        broadcastRaw(room, rawStr, client.id, { droppable: true });
        return;
      }

      let msg;
      try {
        msg = JSON.parse(rawStr);
      } catch {
        return;
      }

      switch (msg.type) {
        case 'PING': {
          sendJson(ws, { type: 'PONG', clientTime: msg.clientTime });
          break;
        }

        case 'AUTH_BIND': {
          const rawPid = sanitizeProfileId(msg.profileId);
          if (rawPid) client.profileId = rawPid;
          if (msg.authToken && typeof msg.authToken === 'string') {
            void getUserBySessionToken(msg.authToken).then((authUser) => {
              if (!authUser) {
                sendJson(ws, {
                  type: 'FORCE_LOGOUT',
                  reason: 'Phiên đăng nhập đã hết hạn hoặc bị Quản trị viên thu hồi.',
                });
                return;
              }
              client.profileId = authUser.profileId;
            });
          } else if (rawPid) {
            void isProfileLocked(rawPid).then(({ locked, reason }) => {
              if (locked) {
                sendJson(ws, {
                  type: 'FORCE_LOGOUT',
                  reason: reason
                    ? `Tài khoản của bạn đã bị khóa: ${reason}`
                    : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên.',
                });
              }
            });
          }
          break;
        }

        case 'CHAT_MESSAGE': {
          if (!client.roomCode) break;
          if (!allowRate(client.rate, 'chat', 6, 4000, now)) break;
          const room = rooms.get(client.roomCode);
          if (!room) break;
          const member = room.players.get(client.id);
          if (!member) break;
          const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
          if (!text) break;
          room.lastActivityAt = now;
          const payload = {
            type: 'CHAT_MESSAGE',
            id: `chat-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            senderId: client.id,
            senderName: member.name,
            cloakColor: member.cloakColor,
            text,
            createdAt: now,
          };
          broadcastRoom(room, payload);
          // Async batched PostgreSQL chat log (zero latency on broadcast)
          queueChatLog({
            roomCode: room.code,
            profileId: member.profileId,
            senderName: member.name,
            cloakColor: member.cloakColor,
            message: text,
          });
          break;
        }

        case 'LIST_ROOMS': {
          if (!allowRate(client.rate, 'list', 10, 4000, now)) break;
          sendJson(ws, {
            type: 'ROOM_LIST',
            rooms: getPublicRoomList(),
            serverStats: {
              activeRooms: rooms.size,
              onlinePlayers: onlineConnections,
              dbConnected: getDbStatus().connected,
            },
          });
          break;
        }

        case 'CREATE_ROOM': {
          if (!allowRate(client.rate, 'room', 8, 5000, now)) break;
          if (rooms.size >= MAX_ACTIVE_ROOMS) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'SERVER_FULL',
              message: 'Server đang đạt giới hạn phòng tối đa, vui lòng thử lại sau ít giây!',
            });
            break;
          }
          removePlayerFromRoom(client);
          const code = generateRoomCode(rooms);
          const name = String(msg.name || 'Warden').trim().slice(0, 18) || 'Warden';
          const cloakColor = String(msg.cloakColor || '#b83227');
          const roomMode = msg.roomMode === 'PVP' ? 'PVP' : 'COOP';
          const modeCfg = getActiveGameConfig().gameModes;
          if ((roomMode === 'PVP' && !modeCfg.pvpEnabled) || (roomMode === 'COOP' && !modeCfg.coopEnabled)) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'MODE_DISABLED',
              message: modeCfg.lockReasonVi || `Chế độ ${roomMode} đang tạm khoá!`,
            });
            break;
          }
          const difficultyConfig = sanitizeDifficultyConfig(msg.difficultyConfig);
          const profileId = sanitizeProfileId(msg.profileId);
          client.profileId = profileId;

          const room = {
            code,
            hostId: client.id,
            roomMode,
            difficultyConfig,
            mapSeed: randomMapSeed(),
            started: false,
            matchEnded: false,
            matchRecorded: false,
            matchStartedAt: null,
            spawns: {},
            fogCenter: [0, 0],
            createdAt: now,
            lastActivityAt: now,
            nextShortId: 1,
            players: new Map(),
          };
          const initBaseHp = getActiveGameConfig().player.baseMaxHp;
          room.players.set(client.id, {
            id: client.id,
            shortId: room.nextShortId++,
            profileId,
            name,
            cloakColor,
            characterId: String(msg.characterId || 'char_swordsman').slice(0, 80),
            skinId: String(msg.skinId || 'skin_swordsman_default').slice(0, 80),
            level: 1,
            hp: initBaseHp,
            maxHp: initBaseHp,
            alive: true,
            kills: 0,
            deaths: 0,
            assists: 0,
            mobKills: 0,
            placement: null,
            damageDealt: 0,
            damageTaken: 0,
            healingDone: 0,
            deathCause: null,
            recentDamagers: new Map(),
            ws,
          });
          rooms.set(code, room);
          client.roomCode = code;
          markRoomListDirty();
          syncActiveRoomToDb(room);

          if (msg.authToken && typeof msg.authToken === 'string') {
            void getUserBySessionToken(msg.authToken).then((authUser) => {
              if (!authUser) {
                kickProfileConnections(
                  profileId,
                  'Phiên đăng nhập đã hết hạn hoặc tài khoản đã bị khóa.'
                );
                return;
              }
              client.profileId = authUser.profileId;
              const m = room.players.get(client.id);
              if (m) {
                m.profileId = authUser.profileId;
                m.isRegistered = Boolean(authUser.isRegistered);
              }
            });
          } else if (profileId) {
            void isProfileLocked(profileId).then(({ locked, reason }) => {
              if (locked) {
                kickProfileConnections(
                  profileId,
                  reason
                    ? `Tài khoản của bạn đã bị khóa: ${reason}`
                    : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên.'
                );
              } else {
                void upsertPlayerProfile({ profileId, displayName: name, cloakColor });
              }
            });
          }

          sendJson(ws, {
            type: 'ROOM_JOINED',
            playerId: client.id,
            room: serializeRoom(room),
          });
          break;
        }

        case 'JOIN_ROOM': {
          if (!allowRate(client.rate, 'room', 10, 5000, now)) break;
          const code = String(msg.roomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'ROOM_NOT_FOUND',
              message: `Không tìm thấy phòng "${code}". Kiểm tra lại mã phòng!`,
            });
            break;
          }
          const joinModeCfg = getActiveGameConfig().gameModes;
          if (
            (room.roomMode === 'PVP' && !joinModeCfg.pvpEnabled) ||
            (room.roomMode === 'COOP' && !joinModeCfg.coopEnabled)
          ) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'MODE_DISABLED',
              message: joinModeCfg.lockReasonVi || `Chế độ ${room.roomMode} đang tạm khoá!`,
            });
            break;
          }
          if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'ROOM_FULL',
              message: `Phòng ${code} đã đầy (tối đa ${MAX_PLAYERS_PER_ROOM} người chơi)!`,
            });
            break;
          }
          if (room.roomMode === 'PVP' && room.started) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'MATCH_IN_PROGRESS',
              message: `Trận Đối kháng tại phòng ${code} đang diễn ra, không thể vào giữa trận!`,
            });
            break;
          }

          removePlayerFromRoom(client);
          const name = String(msg.name || 'Warden').trim().slice(0, 18) || 'Warden';
          const cloakColor = String(msg.cloakColor || '#2563eb');
          const profileId = sanitizeProfileId(msg.profileId);
          client.profileId = profileId;

          const joinBaseHp = getActiveGameConfig().player.baseMaxHp;
          room.nextShortId = (room.nextShortId || 1) + 1;
          room.players.set(client.id, {
            id: client.id,
            shortId: room.nextShortId - 1,
            profileId,
            name,
            cloakColor,
            characterId: String(msg.characterId || 'char_swordsman').slice(0, 80),
            skinId: String(msg.skinId || 'skin_swordsman_default').slice(0, 80),
            level: 1,
            hp: joinBaseHp,
            maxHp: joinBaseHp,
            alive: true,
            kills: 0,
            deaths: 0,
            assists: 0,
            mobKills: 0,
            placement: null,
            damageDealt: 0,
            damageTaken: 0,
            healingDone: 0,
            deathCause: null,
            recentDamagers: new Map(),
            ws,
          });
          room.lastActivityAt = now;
          client.roomCode = code;
          markRoomListDirty();
          syncActiveRoomToDb(room);

          if (msg.authToken && typeof msg.authToken === 'string') {
            void getUserBySessionToken(msg.authToken).then((authUser) => {
              if (!authUser) {
                kickProfileConnections(
                  profileId,
                  'Phiên đăng nhập đã hết hạn hoặc tài khoản đã bị khóa.'
                );
                return;
              }
              client.profileId = authUser.profileId;
              const m = room.players.get(client.id);
              if (m) {
                m.profileId = authUser.profileId;
                m.isRegistered = Boolean(authUser.isRegistered);
              }
            });
          } else if (profileId) {
            void isProfileLocked(profileId).then(({ locked, reason }) => {
              if (locked) {
                kickProfileConnections(
                  profileId,
                  reason
                    ? `Tài khoản của bạn đã bị khóa: ${reason}`
                    : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên.'
                );
              } else {
                void upsertPlayerProfile({ profileId, displayName: name, cloakColor });
              }
            });
          }

          // If joining a resumed Co-op room mid-match, match this player to their saved snapshot
          let lateResumedPlayer = null;
          let lateResumedWorld = null;
          if (room.started && room.roomMode === 'COOP' && room.resumedCoopSave) {
            const savedList = Array.isArray(room.resumedCoopSave.players)
              ? room.resumedCoopSave.players
              : [];
            const claimedSnapshots = new Set();
            for (const activePeer of room.players.values()) {
              if (activePeer.id !== client.id && activePeer.progressSnapshot) {
                claimedSnapshots.add(activePeer.progressSnapshot);
              }
            }
            lateResumedPlayer =
              savedList.find(
                (sp) => !claimedSnapshots.has(sp) && profileId && sp.profileId === profileId
              ) ||
              savedList.find(
                (sp) =>
                  !claimedSnapshots.has(sp) &&
                  sp.name &&
                  sp.name.toLowerCase() === name.toLowerCase()
              ) ||
              null;
            if (lateResumedPlayer) {
              const m = room.players.get(client.id);
              if (m) {
                m.progressSnapshot = lateResumedPlayer;
                m.level = Math.max(1, Number(lateResumedPlayer.level) || 1);
                m.hp = Math.max(1, Number(lateResumedPlayer.currentHp) || joinBaseHp);
                m.maxHp = Math.max(80, Number(lateResumedPlayer.maxHp) || joinBaseHp);
                if (Array.isArray(lateResumedPlayer.playerPos) && lateResumedPlayer.playerPos.length >= 3) {
                  m.x = Number(lateResumedPlayer.playerPos[0]) || 0;
                  m.z = Number(lateResumedPlayer.playerPos[2]) || 29;
                  room.spawns[client.id] = [m.x, 1.35, m.z];
                }
              }
            }
            lateResumedWorld = {
              defeatedBossIds: room.sim
                ? room.sim.bosses.filter((b) => b.defeated).map((b) => b.id)
                : room.resumedCoopSave.defeatedBossIds || [],
              unlockedPortals: room.resumedCoopSave.unlockedPortals || [],
              chestOpened: room.sim ? room.sim.chestOpened : Boolean(room.resumedCoopSave.chestOpened),
              shrineLit: room.sim ? room.sim.shrineLit : Boolean(room.resumedCoopSave.shrineLit),
            };
          }

          const serialized = serializeRoom(room);
          sendJson(ws, {
            type: 'ROOM_JOINED',
            playerId: client.id,
            room: serialized,
            serverAuthoritative: Boolean(room.sim),
            initialSim: room.sim ? room.sim.getInitialRosterPayload() : null,
            resumedPlayer: lateResumedPlayer,
            resumedWorld: lateResumedWorld,
          });
          if (room.sim) {
            room.sim.syncEnemiesToTotalPlayerLevel();
          }

          broadcastRoom(
            room,
            {
              type: 'PLAYER_JOINED',
              playerId: client.id,
              playerName: name,
              room: serialized,
            },
            client.id
          );
          break;
        }

        case 'LEAVE_ROOM': {
          removePlayerFromRoom(client);
          sendJson(ws, { type: 'LEFT_ROOM', rooms: getPublicRoomList() });
          break;
        }

        case 'SET_DIFFICULTY': {
          if (!client.roomCode) break;
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id || room.started) break;
          room.difficultyConfig = sanitizeDifficultyConfig(msg.difficultyConfig);
          room.lastActivityAt = now;
          markRoomListDirty();
          broadcastRoom(room, {
            type: 'ROOM_UPDATED',
            room: serializeRoom(room),
          });
          break;
        }

        case 'START_GAME': {
          if (!client.roomCode) break;
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id) break;

          const startModeCfg = getActiveGameConfig().gameModes;
          if (
            (room.roomMode === 'PVP' && !startModeCfg.pvpEnabled) ||
            (room.roomMode === 'COOP' && !startModeCfg.coopEnabled)
          ) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'MODE_DISABLED',
              message: startModeCfg.lockReasonVi || `Chế độ ${room.roomMode} đang tạm khoá!`,
            });
            break;
          }

          if (room.roomMode === 'PVP' && room.players.size < 2) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'MIN_PLAYERS_REQUIRED',
              message: 'Chế độ Đối kháng (PvP) yêu cầu ít nhất 2 người chơi để bắt đầu!',
            });
            break;
          }

          const resumeSave =
            room.roomMode === 'COOP' && msg.resumeSave && typeof msg.resumeSave === 'object'
              ? msg.resumeSave
              : null;

          room.started = true;
          room.matchEnded = false;
          room.matchRecorded = false;
          room.matchStartedAt = now;
          room.lastActivityAt = now;
          room.initialPlayerCount = room.players.size;
          room.resumedCoopSave = resumeSave;

          if (resumeSave) {
            if (resumeSave.difficultyPreset && DIFFICULTY_PRESETS[resumeSave.difficultyPreset]) {
              room.difficultyConfig = { ...DIFFICULTY_PRESETS[resumeSave.difficultyPreset] };
            }
            const savedHalf = Number(resumeSave.worldHalfSize);
            room.worldHalfSize =
              Number.isFinite(savedHalf) && savedHalf >= 48 && savedHalf <= 240
                ? Math.round(savedHalf)
                : getWorldHalfSizeForPlayers(room.players.size, room.roomMode);
            const savedSeed = Number(resumeSave.worldSeed);
            room.mapSeed =
              Number.isFinite(savedSeed) && savedSeed > 0
                ? Math.round(savedSeed)
                : randomMapSeed(room.mapSeed);
          } else {
            room.worldHalfSize = getWorldHalfSizeForPlayers(room.players.size, room.roomMode);
            room.mapSeed = randomMapSeed(room.mapSeed);
          }
          markRoomListDirty();
          syncActiveRoomToDb(room);

          const resumedPlayers = {};
          const savedRoster = Array.isArray(resumeSave?.players) ? resumeSave.players : [];
          const usedSavedIndices = new Set();

          const matchSavedPlayer = (p) => {
            if (!resumeSave) return null;
            // 1. Exact profileId match
            if (p.profileId) {
              const idx = savedRoster.findIndex(
                (sp, i) => !usedSavedIndices.has(i) && sp.profileId === p.profileId
              );
              if (idx >= 0) {
                usedSavedIndices.add(idx);
                return savedRoster[idx];
              }
            }
            // 2. Case-insensitive name match
            const lowerName = (p.name || '').trim().toLowerCase();
            if (lowerName) {
              const idx = savedRoster.findIndex(
                (sp, i) =>
                  !usedSavedIndices.has(i) && (sp.name || '').trim().toLowerCase() === lowerName
              );
              if (idx >= 0) {
                usedSavedIndices.add(idx);
                return savedRoster[idx];
              }
            }
            // 3. Fallback for host if legacy save had no players[] array
            if (p.id === room.hostId && savedRoster.length === 0) {
              return {
                profileId: p.profileId || '',
                name: p.name,
                cloakColor: p.cloakColor,
                playerPos: resumeSave.playerPos || [0, 1.35, 29],
                yaw: Number(resumeSave.yaw) || 0,
                level: resumeSave.level || 1,
                exp: resumeSave.exp || 0,
                maxHp: resumeSave.maxHp || 100,
                currentHp: resumeSave.currentHp || 100,
                baseAttack: resumeSave.baseAttack || 15,
                defense: resumeSave.defense || 2,
                moveSpeed: resumeSave.moveSpeed || 6,
                critChance: resumeSave.critChance ?? 0.1,
                critMultiplier: resumeSave.critMultiplier ?? 1.5,
                embers: resumeSave.embers || 0,
                potions: resumeSave.potions ?? 2,
                arrows: resumeSave.arrows ?? 18,
                maxArrows: resumeSave.maxArrows ?? 30,
                torches: resumeSave.torches ?? 1,
                tacticalItems: resumeSave.tacticalItems || [],
                perks: resumeSave.perks || [],
                equippedMelee: resumeSave.equippedMelee,
                equippedBow: resumeSave.equippedBow,
                inventory: resumeSave.inventory || [],
              };
            }
            return null;
          };

          for (const p of room.players.values()) {
            const matched = matchSavedPlayer(p);
            p.alive = true;
            p.hp = matched ? Math.max(1, Math.round(Number(matched.currentHp) || 100)) : 100;
            p.maxHp = matched ? Math.max(80, Math.round(Number(matched.maxHp) || 100)) : 100;
            p.level = matched ? Math.max(1, Math.round(Number(matched.level) || 1)) : 1;
            p.kills = 0;
            p.deaths = 0;
            p.assists = 0;
            p.mobKills = 0;
            p.placement = null;
            p.damageDealt = 0;
            p.damageTaken = 0;
            p.healingDone = 0;
            p.deathCause = null;
            p.recentDamagers.clear();
            if (matched) {
              p.progressSnapshot = matched;
              resumedPlayers[p.id] = matched;
            }
          }

          if (room.roomMode === 'PVP') {
            room.spawns = generateFarPvpSpawns(
              Array.from(room.players.keys()),
              room.worldHalfSize
            );
            room.fogCenter = [
              Number(((Math.random() - 0.5) * 14).toFixed(2)),
              Number(((Math.random() - 0.5) * 14).toFixed(2)),
            ];
          } else {
            room.spawns = {};
            room.fogCenter = [0, 0];
            for (const p of room.players.values()) {
              const matched = resumedPlayers[p.id];
              if (matched && Array.isArray(matched.playerPos) && matched.playerPos.length >= 3) {
                const sx = Number.isFinite(Number(matched.playerPos[0]))
                  ? Number(matched.playerPos[0])
                  : 0;
                const sz = Number.isFinite(Number(matched.playerPos[2]))
                  ? Number(matched.playerPos[2])
                  : 29;
                room.spawns[p.id] = [sx, 1.35, sz];
              }
            }
          }

          // Initialize player live coords for Server-Authoritative 20Hz Simulation
          for (const p of room.players.values()) {
            const sp = room.spawns[p.id];
            const matched = resumedPlayers[p.id];
            p.x = sp ? sp[0] : 0;
            p.z = sp ? sp[2] : 29;
            p.yaw = matched ? Number(matched.yaw) || 0 : 0;
            p.vx = 0;
            p.vz = 0;
            p.playerState = 'IDLE';
            p.isDowned = false;
            p.inForge = false;
          }

          room.sim?.stop();
          room.sim = new RoomSimulation(room, {
            broadcastRoom,
            sendToPlayer: (rm, pid, payload, opts) => {
              const target = rm.players.get(pid);
              if (target) sendJson(target.ws, payload, opts);
            },
            sendBinaryToPlayer: (rm, pid, binView, opts) => {
              const target = rm.players.get(pid);
              if (target) sendBinary(target.ws, binView, opts);
            },
            broadcastStatsUpdate: (rm) => {
              broadcastRoom(rm, {
                type: 'PVP_STATS_UPDATE',
                room: serializeRoom(rm),
                leaderboard: buildLeaderboard(rm),
              });
            },
            onCoopVictory: (rm) => {
              rm.matchEnded = true;
              syncActiveRoomToDb(rm);
              persistRoomMatchAsync(rm, {
                winnerName: 'Đội Co-op',
                victory: true,
              });
            },
          });
          const initialSim = room.sim.getInitialRosterPayload();
          room.sim.start();

          const resumedWorld = resumeSave
            ? {
                defeatedBossIds: room.sim.bosses.filter((b) => b.defeated).map((b) => b.id),
                unlockedPortals: Array.from(
                  new Set([
                    ...(Array.isArray(resumeSave.unlockedPortals) ? resumeSave.unlockedPortals : []),
                    ...room.sim.bosses.filter((b) => b.defeated).map((b) => b.id),
                  ])
                ),
                chestOpened: room.sim.chestOpened,
                shrineLit: room.sim.shrineLit,
              }
            : null;

          broadcastRoom(room, {
            type: 'GAME_STARTED',
            room: serializeRoom(room),
            leaderboard: buildLeaderboard(room),
            initialSim,
            serverAuthoritative: true,
            resumedPlayers: resumeSave ? resumedPlayers : null,
            resumedWorld,
          });
          break;
        }

        case 'PLAYER_PROGRESS_SNAPSHOT': {
          if (!client.roomCode) break;
          const room = rooms.get(client.roomCode);
          if (!room || room.roomMode !== 'COOP' || !room.started) break;
          const member = room.players.get(client.id);
          if (!member || !msg.snapshot || typeof msg.snapshot !== 'object') break;
          member.progressSnapshot = {
            ...msg.snapshot,
            profileId: member.profileId || String(msg.snapshot.profileId || ''),
            name: member.name,
            cloakColor: member.cloakColor,
          };
          break;
        }

        case 'REQUEST_COOP_SAVE': {
          if (!client.roomCode) break;
          const room = rooms.get(client.roomCode);
          if (!room || room.roomMode !== 'COOP' || !room.started || room.matchEnded) break;
          const requester = room.players.get(client.id);
          if (!requester) break;

          if (msg.snapshot && typeof msg.snapshot === 'object') {
            requester.progressSnapshot = {
              ...msg.snapshot,
              profileId: requester.profileId || String(msg.snapshot.profileId || ''),
              name: requester.name,
              cloakColor: requester.cloakColor,
            };
          }

          // Assemble full Co-op progress snapshot containing EVERY player in the room
          const playersList = [];
          for (const p of room.players.values()) {
            const snap = p.progressSnapshot && typeof p.progressSnapshot === 'object' ? p.progressSnapshot : {};
            const px = Number.isFinite(Number(p.x)) ? Number(Number(p.x).toFixed(2)) : 0;
            const pz = Number.isFinite(Number(p.z)) ? Number(Number(p.z).toFixed(2)) : 29;
            playersList.push({
              profileId: p.profileId || String(snap.profileId || ''),
              name: p.name || String(snap.name || 'Warden'),
              cloakColor: p.cloakColor || String(snap.cloakColor || '#2563eb'),
              playerPos: [px, 1.35, pz],
              yaw: Number.isFinite(Number(p.yaw)) ? Number(Number(p.yaw).toFixed(3)) : Number(snap.yaw) || 0,
              level: Math.max(1, Math.round(Number(p.level ?? snap.level ?? 1))),
              exp: Math.max(0, Math.round(Number(snap.exp ?? 0))),
              maxHp: Math.max(80, Math.round(Number(p.maxHp ?? snap.maxHp ?? 100))),
              currentHp: Math.max(1, Math.round(Number(p.hp ?? snap.currentHp ?? 100))),
              baseAttack: Number(snap.baseAttack ?? 15),
              defense: Number(snap.defense ?? 2),
              moveSpeed: Number(snap.moveSpeed ?? 6.0),
              critChance: Number(snap.critChance ?? 0.1),
              critMultiplier: Number(snap.critMultiplier ?? 1.5),
              embers: Math.max(0, Math.round(Number(snap.embers ?? 0))),
              potions: Math.max(0, Math.round(Number(snap.potions ?? 2))),
              arrows: Math.max(0, Math.round(Number(snap.arrows ?? 18))),
              maxArrows: Math.max(10, Math.round(Number(snap.maxArrows ?? 30))),
              torches: Math.max(0, Math.round(Number(snap.torches ?? 1))),
              tacticalItems: Array.isArray(snap.tacticalItems) ? snap.tacticalItems : [],
              perks: Array.isArray(snap.perks) ? snap.perks : [],
              equippedMelee: snap.equippedMelee || {},
              equippedBow: snap.equippedBow || {},
              inventory: Array.isArray(snap.inventory) ? snap.inventory : [],
              isDowned: Boolean(p.isDowned),
            });
          }

          const defeatedBossIds = room.sim
            ? room.sim.bosses.filter((b) => b.defeated).map((b) => b.id)
            : [];
          const reqEntry =
            playersList.find((pl) => pl.profileId && pl.profileId === requester.profileId) ||
            playersList[0];

          const coopSavePayload = {
            version: 2,
            mode: 'COOP',
            worldSeed: room.mapSeed,
            worldHalfSize: room.worldHalfSize,
            bossCount: room.sim ? room.sim.bosses.length : 5,
            difficultyPreset: room.difficultyConfig?.preset || 'NORMAL',
            playerPos: reqEntry?.playerPos || [0, 1.35, 29],
            yaw: reqEntry?.yaw || 0,
            level: reqEntry?.level || 1,
            exp: reqEntry?.exp || 0,
            maxHp: reqEntry?.maxHp || 100,
            currentHp: reqEntry?.currentHp || 100,
            baseAttack: reqEntry?.baseAttack || 15,
            defense: reqEntry?.defense || 2,
            moveSpeed: reqEntry?.moveSpeed || 6,
            critChance: reqEntry?.critChance ?? 0.1,
            critMultiplier: reqEntry?.critMultiplier ?? 1.5,
            embers: reqEntry?.embers || 0,
            potions: reqEntry?.potions ?? 2,
            arrows: reqEntry?.arrows ?? 18,
            maxArrows: reqEntry?.maxArrows ?? 30,
            torches: reqEntry?.torches ?? 1,
            tacticalItems: reqEntry?.tacticalItems || [],
            perks: reqEntry?.perks || [],
            equippedMelee: reqEntry?.equippedMelee || {},
            equippedBow: reqEntry?.equippedBow || {},
            inventory: reqEntry?.inventory || [],
            defeatedBossIds,
            unlockedPortals: Array.from(
              new Set([
                ...(Array.isArray(msg.unlockedPortals) ? msg.unlockedPortals : []),
                ...defeatedBossIds,
              ])
            ),
            chestOpened: room.sim ? Boolean(room.sim.chestOpened) : Boolean(msg.chestOpened),
            shrineLit: room.sim ? Boolean(room.sim.shrineLit) : false,
            isNight: room.sim ? Boolean(room.sim.isNight) : false,
            players: playersList,
            savedBy: requester.name,
          };

          // Persist to the 'COOP' save slot for EVERY registered player in the room
          const targetProfileIds = new Set();
          for (const p of room.players.values()) {
            if (p.profileId && p.isRegistered) {
              targetProfileIds.add(p.profileId);
            }
          }
          if (requester.profileId && requester.isRegistered) {
            targetProfileIds.add(requester.profileId);
          }

          if (targetProfileIds.size === 0) {
            sendJson(ws, {
              type: 'COOP_PROGRESS_SAVED',
              ok: false,
              silent: Boolean(msg.silent),
              error: 'Chỉ tài khoản đã đăng ký mới lưu được tiến trình Co-op.',
            });
            break;
          }

          void Promise.all(
            Array.from(targetProfileIds).map((pid) => {
              const mine = playersList.find((pl) => pl.profileId === pid) || reqEntry;
              const personalized = {
                ...coopSavePayload,
                playerPos: mine?.playerPos || coopSavePayload.playerPos,
                yaw: mine?.yaw || 0,
                level: mine?.level || 1,
                exp: mine?.exp || 0,
                maxHp: mine?.maxHp || 100,
                currentHp: mine?.currentHp || 100,
                embers: mine?.embers || 0,
              };
              return upsertPlayerOpenWorldSave(pid, personalized, 'COOP');
            })
          ).then((results) => {
            const firstOk = results.find((r) => r?.ok);
            const savedAt = firstOk?.savedAt || new Date().toISOString();
            broadcastRoom(room, {
              type: 'COOP_PROGRESS_SAVED',
              ok: Boolean(firstOk),
              silent: Boolean(msg.silent),
              savedAt,
              savedBy: requester.name,
              playerCount: playersList.length,
            });
          });
          break;
        }

        case 'COOP_VICTORY': {
          if (!client.roomCode) break;
          const room = rooms.get(client.roomCode);
          if (!room || room.roomMode !== 'COOP' || !room.started || room.hostId !== client.id) {
            break;
          }
          room.matchEnded = true;
          room.lastActivityAt = now;
          syncActiveRoomToDb(room);
          persistRoomMatchAsync(room, {
            winnerName: 'Đội Co-op',
            victory: true,
          });
          break;
        }

        case 'PVP_MOB_KILL': {
          if (!client.roomCode) break;
          const room = rooms.get(client.roomCode);
          if (!room || !room.started) break;
          const killerId = msg.killerId ? String(msg.killerId) : client.id;
          const member = room.players.get(killerId);
          if (!member) break;
          member.mobKills = (member.mobKills ?? 0) + 1;
          room.lastActivityAt = now;
          broadcastRoom(room, {
            type: 'PVP_STATS_UPDATE',
            room: serializeRoom(room),
            leaderboard: buildLeaderboard(room),
          });
          break;
        }

        case 'PVP_ELIMINATED': {
          if (!client.roomCode) break;
          const room = rooms.get(client.roomCode);
          if (!room || room.roomMode !== 'PVP' || !room.started) break;

          const victim = room.players.get(client.id);
          if (!victim || !victim.alive) break;

          const aliveBefore = Array.from(room.players.values()).filter((p) => p.alive).length;
          victim.alive = false;
          victim.hp = 0;
          victim.deaths += 1;
          victim.placement = aliveBefore;
          room.lastActivityAt = now;

          const killerId = msg.killerId ? String(msg.killerId) : null;
          const cause = String(msg.cause || 'COMBAT');
          const clientDeathCause =
            typeof msg.deathCause === 'string' && msg.deathCause.trim()
              ? msg.deathCause.trim().slice(0, 64)
              : null;
          const killer = killerId ? room.players.get(killerId) : null;
          if (killer && killer.id !== victim.id) {
            killer.kills += 1;
          }
          victim.deathCause =
            clientDeathCause ??
            (killer
              ? `Bị ${killer.name} hạ gục`
              : cause === 'FOG'
              ? 'Sương Mù Độc'
              : 'Quái vật');

          const assistNames = [];
          for (const [attackerId, ts] of victim.recentDamagers.entries()) {
            if (attackerId !== killerId && attackerId !== victim.id && now - ts <= 12000) {
              const assister = room.players.get(attackerId);
              if (assister) {
                assister.assists += 1;
                assistNames.push(assister.name);
              }
            }
          }

          const killText = killer
            ? `${killer.name} đã hạ gục ${victim.name}${assistNames.length ? ` (+${assistNames.join(', ')})` : ''}`
            : cause === 'FOG'
            ? `${victim.name} đã gục ngã trong Sương Mù Độc`
            : `${victim.name} đã bị quái vật hạ gục`;

          const leaderboard = buildLeaderboard(room);
          broadcastRoom(room, {
            type: 'PVP_KILL_EVENT',
            victimId: victim.id,
            killerId: killer?.id ?? null,
            victimLevel: victim.level,
            killText,
            leaderboard,
            room: serializeRoom(room),
          });

          checkPvpWinner(room);
          break;
        }

        case 'PLAYER_META': {
          if (!client.roomCode) break;
          if (!allowRate(client.rate, 'pmeta', 10, 1000, now)) break;
          const room = rooms.get(client.roomCode);
          if (!room) break;
          const member = room.players.get(client.id);
          if (!member) break;
          room.lastActivityAt = now;

          const prevLv = member.level;
          if (typeof msg.maxHp === 'number') member.maxHp = msg.maxHp;
          if (typeof msg.level === 'number') member.level = msg.level;
          if (member.level !== prevLv && room.sim) {
            room.sim.syncEnemiesToTotalPlayerLevel();
          }
          if (typeof msg.damageDealt === 'number' && Number.isFinite(msg.damageDealt)) {
            member.damageDealt = Math.max(member.damageDealt ?? 0, Math.round(msg.damageDealt));
          }
          if (typeof msg.damageTaken === 'number' && Number.isFinite(msg.damageTaken)) {
            member.damageTaken = Math.max(member.damageTaken ?? 0, Math.round(msg.damageTaken));
          }
          if (typeof msg.healingDone === 'number' && Number.isFinite(msg.healingDone)) {
            member.healingDone = Math.max(member.healingDone ?? 0, Math.round(msg.healingDone));
          }
          if (
            room.roomMode === 'COOP' &&
            typeof msg.deaths === 'number' &&
            Number.isFinite(msg.deaths)
          ) {
            member.deaths = Math.max(member.deaths ?? 0, Math.round(msg.deaths));
          }
          if (typeof msg.deathCause === 'string' && msg.deathCause.trim()) {
            member.deathCause = msg.deathCause.trim().slice(0, 64);
          }
          if (typeof msg.characterId === 'string' && msg.characterId.trim()) {
            member.characterId = msg.characterId.trim().slice(0, 80);
          }
          if (typeof msg.skinId === 'string' && msg.skinId.trim()) {
            member.skinId = msg.skinId.trim().slice(0, 80);
          }
          if (msg.gender === 'MALE' || msg.gender === 'FEMALE') {
            member.gender = msg.gender;
          }

          broadcastRoom(
            room,
            {
              type: 'PLAYER_META',
              playerId: client.id,
              name: member.name,
              cloakColor: member.cloakColor,
              characterId: member.characterId || 'char_swordsman',
              skinId: member.skinId || 'skin_swordsman_default',
              gender: member.gender === 'FEMALE' ? 'FEMALE' : 'MALE',
              level: member.level,
              maxHp: member.maxHp,
              meleeColor: msg.meleeColor,
              meleeType: msg.meleeType,
              meleeRarity: msg.meleeRarity,
              meleeItemDefId: typeof msg.meleeItemDefId === 'string' ? msg.meleeItemDefId : undefined,
              meleeModelUrl: typeof msg.meleeModelUrl === 'string' ? msg.meleeModelUrl : undefined,
              bowColor: msg.bowColor,
              bowItemDefId: typeof msg.bowItemDefId === 'string' ? msg.bowItemDefId : undefined,
              bowModelUrl: typeof msg.bowModelUrl === 'string' ? msg.bowModelUrl : undefined,
              damageDealt: member.damageDealt ?? 0,
              damageTaken: member.damageTaken ?? 0,
              healingDone: member.healingDone ?? 0,
              deaths: member.deaths ?? 0,
              deathCause: member.deathCause ?? null,
            },
            client.id,
            { droppable: true }
          );
          break;
        }

        case 'PLAYER_STATE': {
          if (!client.roomCode) break;
          if (!allowRate(client.rate, 'pstate', 25, 1000, now)) break;
          const room = rooms.get(client.roomCode);
          if (!room) break;
          const member = room.players.get(client.id);
          if (!member) break;
          room.lastActivityAt = now;
          member.lastStateAt = now;

          if (Array.isArray(msg.position) && msg.position.length >= 3) {
            member.x = Number(msg.position[0]) || 0;
            member.z = Number(msg.position[2]) || 0;
          }
          if (Array.isArray(msg.velocity) && msg.velocity.length >= 2) {
            member.vx = Number(msg.velocity[0]) || 0;
            member.vz = Number(msg.velocity[1]) || 0;
          }
          if (typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)) {
            member.yaw = msg.yaw;
          }
          const prevState = member.playerState;
          const prevHp = member.hp;
          const prevDowned = member.isDowned;
          if (typeof msg.playerState === 'string') member.playerState = msg.playerState;
          member.isDowned = Boolean(msg.isDowned);
          member.inForge = Boolean(msg.inForge);
          member.inStealth = Boolean(msg.inStealth);

          const prevLv = member.level;
          if (typeof msg.hp === 'number') member.hp = msg.hp;
          if (typeof msg.maxHp === 'number') member.maxHp = msg.maxHp;
          if (typeof msg.level === 'number') member.level = msg.level;
          if (room.roomMode === 'COOP' && member.hp > 0 && member.playerState !== 'DEAD') {
            member.alive = true;
          }
          if (member.level !== prevLv && room.sim) {
            room.sim.syncEnemiesToTotalPlayerLevel();
          }
          if (typeof msg.damageDealt === 'number' && Number.isFinite(msg.damageDealt)) {
            member.damageDealt = Math.max(member.damageDealt ?? 0, Math.round(msg.damageDealt));
          }
          if (typeof msg.damageTaken === 'number' && Number.isFinite(msg.damageTaken)) {
            member.damageTaken = Math.max(member.damageTaken ?? 0, Math.round(msg.damageTaken));
          }
          if (typeof msg.healingDone === 'number' && Number.isFinite(msg.healingDone)) {
            member.healingDone = Math.max(member.healingDone ?? 0, Math.round(msg.healingDone));
          }
          if (
            room.roomMode === 'COOP' &&
            typeof msg.deaths === 'number' &&
            Number.isFinite(msg.deaths)
          ) {
            member.deaths = Math.max(member.deaths ?? 0, Math.round(msg.deaths));
          }
          if (typeof msg.deathCause === 'string' && msg.deathCause.trim()) {
            member.deathCause = msg.deathCause.trim().slice(0, 64);
          }

          // Compact high-frequency PLAYER_STATE payload (~70% smaller JSON; static weapon/stats live in PLAYER_META)
          const compactPayload = {
            type: 'PLAYER_STATE',
            playerId: client.id,
            position: msg.position,
            velocity: msg.velocity,
            yaw: msg.yaw,
            playerState: msg.playerState,
            hp: member.hp,
            maxHp: member.maxHp,
            level: member.level,
            isAttacking: Boolean(msg.isAttacking),
            usingBow: Boolean(msg.usingBow),
            isDodging: Boolean(msg.isDodging),
            comboStep: msg.comboStep ?? 1,
            hurtFlash: Boolean(msg.hurtFlash),
            stealthBroken: Boolean(msg.stealthBroken),
            inStealth: member.inStealth,
            isSpawnProtected: Boolean(msg.isSpawnProtected),
            isDowned: Boolean(msg.isDowned),
            downedRemainingSec: Number(msg.downedRemainingSec ?? 0),
            isRooted: Boolean(msg.isRooted),
            hasWindBuff: Boolean(msg.hasWindBuff),
            torchActive: Boolean(msg.torchActive),
            inForge: Boolean(msg.inForge),
            alive: member.alive,
          };
          // Preserve optional weapon fields only when explicitly attached (e.g., urgent equip change or legacy client)
          if (msg.meleeColor !== undefined) compactPayload.meleeColor = msg.meleeColor;
          if (msg.meleeType !== undefined) compactPayload.meleeType = msg.meleeType;
          if (msg.meleeRarity !== undefined) compactPayload.meleeRarity = msg.meleeRarity;
          if (typeof msg.meleeItemDefId === 'string') compactPayload.meleeItemDefId = msg.meleeItemDefId;
          if (typeof msg.meleeModelUrl === 'string') compactPayload.meleeModelUrl = msg.meleeModelUrl;
          if (msg.bowColor !== undefined) compactPayload.bowColor = msg.bowColor;
          if (typeof msg.bowItemDefId === 'string') compactPayload.bowItemDefId = msg.bowItemDefId;
          if (typeof msg.bowModelUrl === 'string') compactPayload.bowModelUrl = msg.bowModelUrl;

          const rawCompact = JSON.stringify(compactPayload);
          const isImportantChange =
            member.hp !== prevHp ||
            member.playerState !== prevState ||
            member.isDowned !== prevDowned ||
            member.level !== prevLv;
          if (!member.lastSentToPeerAt) member.lastSentToPeerAt = new Map();

          // AOI Distance Throttling: 13.3Hz for nearby peers (<= 52m), 2.5Hz for distant peers (> 52m)
          for (const peer of room.players.values()) {
            if (peer.id === client.id) continue;
            const sock = peer.ws;
            if (!sock || sock.readyState !== WebSocket.OPEN) continue;
            if (sock.bufferedAmount > DROPPABLE_MAX_BUFFERED_BYTES) {
              if (sock.bufferedAmount > ZOMBIE_BUFFERED_BYTES) {
                try {
                  sock.terminate();
                } catch {
                  // ignore
                }
              }
              continue;
            }
            const dx = (peer.x || 0) - (member.x || 0);
            const dz = (peer.z || 0) - (member.z || 0);
            const isNear = dx * dx + dz * dz <= PLAYER_AOI_DIST_SQ;
            if (!isNear && !isImportantChange) {
              const lastSent = member.lastSentToPeerAt.get(peer.id) || 0;
              if (now - lastSent < FAR_PLAYER_STATE_INTERVAL_MS) continue;
            }
            member.lastSentToPeerAt.set(peer.id, now);
            sock.send(rawCompact);
          }
          break;
        }

        case 'WORLD_SNAPSHOT': {
          // Fallback path if JSON key order wasn't {"type":"WORLD_SNAPSHOT"...}
          if (!client.roomCode) break;
          if (!allowRate(client.rate, 'wsnap', 18, 1000, now)) break;
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id) break;

          const startModeCfg = getActiveGameConfig().gameModes;
          if (
            (room.roomMode === 'PVP' && !startModeCfg.pvpEnabled) ||
            (room.roomMode === 'COOP' && !startModeCfg.coopEnabled)
          ) {
            sendJson(ws, {
              type: 'ERROR',
              code: 'MODE_DISABLED',
              message: startModeCfg.lockReasonVi || `Chế độ ${room.roomMode} đang tạm khoá!`,
            });
            break;
          }
          room.lastActivityAt = now;
          broadcastRaw(room, rawStr, client.id, { droppable: true });
          break;
        }

        case 'GAME_EVENT': {
          if (!client.roomCode) break;
          if (!allowRate(client.rate, 'gevt', 140, 1000, now)) break;
          const room = rooms.get(client.roomCode);
          if (!room) break;
          room.lastActivityAt = now;

          // Server-Authoritative Simulation Event Handling (1x RTT for Host & Guests equally!)
          if (room.sim) {
            const p = msg.payload || {};
            if (msg.event === 'HIT_ENEMY') {
              room.sim.applyEnemyDamage(
                String(p.enemyId || ''),
                Number(p.damage ?? 10),
                Boolean(p.isCrit),
                p.knockbackDir,
                Number(p.knockbackStrength ?? 6.2),
                client.id
              );
              break;
            }
            if (msg.event === 'HIT_BOSS') {
              room.sim.applyBossDamage(
                p.bossId ? String(p.bossId) : 'boss-1',
                Number(p.damage ?? 10),
                Boolean(p.isCrit),
                p.knockbackDir,
                client.id
              );
              break;
            }
            if (msg.event === 'BOSS_ACTIVATE') {
              room.sim.activateBoss(p.bossId ? String(p.bossId) : 'boss-1');
              break;
            }
            if (msg.event === 'WEAPON_ART_BURN' && (p.targetKind === 'ENEMY' || p.targetKind === 'BOSS')) {
              if (p.targetKind === 'ENEMY' && p.targetId) {
                room.sim.applyEnemyBurn(String(p.targetId), Number(p.durationMs ?? 3000), Number(p.dps ?? 6));
              } else if (p.targetKind === 'BOSS') {
                room.sim.applyBossBurn(p.bossId ? String(p.bossId) : 'boss-1', Number(p.durationMs ?? 3000), Number(p.dps ?? 6));
              }
              break;
            }
            if (msg.event === 'TRIGGER_BEAR_TRAP' && p.victimKind === 'ENEMY' && p.victimId) {
              room.sim.rootEnemy(String(p.victimId), 2000);
            }
            if (msg.event === 'LOOT_SPAWN' && Array.isArray(p.items)) {
              room.sim.registerDroppedItems(p.items, now);
            }
            if (msg.event === 'LOOT_PICKUP' && p.itemId) {
              if (!room.sim.claimLoot(String(p.itemId))) {
                // Already picked up by someone else -> still tell sender to remove local visual
                sendJson(ws, {
                  type: 'GAME_EVENT',
                  senderId: 'SERVER',
                  event: 'LOOT_REMOVED',
                  payload: { itemId: String(p.itemId) },
                });
                break;
              }
              broadcastRoom(
                room,
                {
                  type: 'GAME_EVENT',
                  senderId: client.id,
                  event: 'LOOT_REMOVED',
                  payload: { itemId: String(p.itemId) },
                },
                client.id
              );
              break;
            }
          }

          if (msg.event === 'PVP_HIT_PLAYER' && msg.targetId) {
            const targetMember = room.players.get(String(msg.targetId));
            if (targetMember && targetMember.id !== client.id) {
              targetMember.recentDamagers.set(client.id, now);
            }
          }

          const envelope = {
            type: 'GAME_EVENT',
            senderId: client.id,
            event: msg.event,
            payload: msg.payload,
          };

          if (msg.target === 'PLAYER' && msg.targetId) {
            const targetPlayer = room.players.get(String(msg.targetId));
            if (targetPlayer) sendJson(targetPlayer.ws, envelope);
          } else if (msg.target === 'HOST') {
            const host = room.players.get(room.hostId);
            if (host) sendJson(host.ws, envelope);
          } else if (msg.target === 'ALL') {
            broadcastRoom(room, envelope);
          } else {
            broadcastRoom(room, envelope, client.id);
          }
          break;
        }

        default:
          break;
      }
    });

    ws.on('close', () => {
      connectedClients.delete(client);
      onlineConnections = Math.max(0, onlineConnections - 1);
      removePlayerFromRoom(client, 'DISCONNECT');
    });
  });

  server.listen(port, '0.0.0.0');

  const cleanup = async () => {
    clearInterval(maintenanceTimer);
    await closeDatabase();
  };

  return { server, wss, cleanup };
}

const isDirectRun =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  await initDatabase();
  const { server, cleanup } = startMultiplayerServer(PORT);
  console.log(
    `[Lumina Server] HTTP + WS listening on http://0.0.0.0:${PORT} (ws path: /ws, max ${MAX_ACTIVE_ROOMS} parallel rooms × ${MAX_PLAYERS_PER_ROOM} players)`
  );

  const shutdown = async () => {
    server.close();
    await cleanup();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}
