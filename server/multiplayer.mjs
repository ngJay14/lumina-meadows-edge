import './loadEnv.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  adminActivateAssetSkinVersion,
  adminDeleteAssetSkinVersion,
  adminForceLogoutUser,
  adminListAssetSkins,
  adminListUsers,
  adminCleanupGuests,
  adminPruneInactiveAssetSkins,
  adminResetAssetSkin,
  adminResetUserPassword,
  adminSetUserLock,
  adminUpdateAssetSkinTransform,
  adminUploadAssetSkin,
  blobStorage,
  closeDatabase,
  deleteClosedRoomFromDb,
  deletePlayerOpenWorldSave,
  getActiveAssetManifest,
  getAdminAuditLogs,
  getAssetSkinBinary,
  getDbStatus,
  getLeaderboard,
  getPlayerOpenWorldSave,
  getPlayerOpenWorldSaves,
  characterItemsStore,
  worldMapStore,
  skillsStore,
  npcsStoresEventsStore,
  getPlayerProfile,
  getRecentMatches,
  getUserBySessionToken,
  initDatabase,
  isProfileLocked,
  logAdminAudit,
  loginAdmin,
  loginUser,
  logoutSession,
  queueChatLog,
  recordCompletedMatch,
  registerUser,
  releaseEngine,
  resetPersistedGameConfig,
  sanitizeProfileId,
  savePersistedGameConfig,
  skinsVfxStore,
  upsertActiveRoom,
  upsertPlayerOpenWorldSave,
  upsertPlayerProfile,
} from './db.mjs';
import { DEFAULT_GAME_CONFIG, getActiveGameConfig } from './gameConfig.mjs';
import { MAX_GLB_UPLOAD_BYTES } from './assetCatalog.mjs';
import { MAX_GLB_BLOB_BYTES } from './blobStorage.mjs';
import { SKIN_CATEGORIES } from './glbParser.mjs';
import { generateGltfTemplate } from './gltfTemplateGenerator.mjs';
import { RoomSimulation } from './roomSim.mjs';
import {
  createFogBitset,
  encodeFogBitsetBase64,
  getFogGridMetrics,
  revealFogRadius,
} from '../shared/fogOfWar.mjs';

async function revealPortalFogForPlayer(playerId, mode, mapId, x, z, radiusM) {
  if (!playerId || !mapId) return null;
  try {
    const metrics = getFogGridMetrics();
    const bitset = createFogBitset();
    const revealedCells = revealFogRadius(bitset, Number(x || 0), Number(z || 0), Math.max(8, Number(radiusM || 32)), metrics);
    if (revealedCells <= 0) return null;
    const b64 = encodeFogBitsetBase64(bitset);
    return await worldMapStore.upsertPlayerFogOfWar(
      String(playerId),
      String(mode || 'coop').toLowerCase(),
      String(mapId),
      b64,
      { merge: true }
    );
  } catch {
    return null;
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const PORT = Number(process.env.PORT || process.env.WS_PORT || 3001);
export const MAX_PLAYERS_PER_ROOM = 5;
const MAX_ACTIVE_ROOMS = Number(process.env.MAX_ROOMS || 300);
const MAX_PUBLIC_ROOMS_LISTED = 60;

// Backpressure thresholds: skip droppable high-frequency frames on congested sockets
// so one slow player never stalls an entire room or other parallel rooms.
const DROPPABLE_MAX_BUFFERED_BYTES = 128 * 1024;
const RELIABLE_MAX_BUFFERED_BYTES = 512 * 1024;
const ZOMBIE_BUFFERED_BYTES = 1024 * 1024;
const HEARTBEAT_INTERVAL_MS = 25000;
const STALE_ROOM_IDLE_MS = 30 * 60 * 1000;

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
  const clamped = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  if (roomMode === 'PVP') {
    return cfg.baseHalfSize + (clamped - 1) * cfg.halfSizePerPlayer;
  }
  // Open World Co-op uses admin-configurable coopBaseHalfSize + coopHalfSizePerPlayer
  return Math.max(
    48,
    Math.min(240, cfg.coopBaseHalfSize + (clamped - 1) * cfg.coopHalfSizePerPlayer)
  );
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

function getBossArenaCentersForPlayers(playerCount, halfSize) {
  const clamped = Math.max(1, Math.min(5, Math.round(playerCount || 1)));
  const arenaCount = clamped >= 5 ? 3 : clamped >= 3 ? 2 : 1;
  const maxEdge = Math.max(20, halfSize - 16.5);
  if (arenaCount === 1) {
    const northZ = -Math.min(maxEdge - 2, Math.max(27.5, Math.round(halfSize * 0.6)));
    return [[0, Number(northZ.toFixed(1))]];
  }
  if (arenaCount === 2) {
    const cx = Math.min(maxEdge - 2, Math.max(21, Math.round(halfSize * 0.44)));
    const cz = -Math.min(maxEdge - 1, Math.max(22, Math.round(halfSize * 0.46)));
    return [
      [-cx, cz],
      [cx, cz],
    ];
  }
  const northZ = -Math.min(maxEdge - 2, Math.round(halfSize * 0.58));
  const sideX = Math.min(maxEdge - 2, Math.round(halfSize * 0.56));
  const southZ = Math.min(maxEdge - 4, Math.round(halfSize * 0.3));
  return [
    [0, northZ],
    [-sideX, southZ],
    [sideX, southZ],
  ];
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
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
      } else {
        resolve(Buffer.concat(chunks));
      }
    });
    req.on('error', reject);
  });
}

function sendHttpJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Skin-Filename, X-Skin-Label, X-Skin-Scale, X-Skin-Offset-Y, X-Skin-Rotation-Y, X-Skin-Activate, X-Skin-Category, X-Skin-Id, X-Skin-Name-Vi, X-Skin-Name-En, X-Skin-Owner, X-Skin-Unlock-Type, X-Skin-Default',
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

  function broadcastWorldReleaseUpdated(releaseMeta) {
    const raw = JSON.stringify({
      type: 'WORLD_RELEASE_UPDATED',
      release: releaseMeta,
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
      pinnedReleaseId: room.pinnedReleaseId ?? null,
      pinnedReleaseVersion: room.pinnedReleaseVersion ?? null,
      pinnedManifestHash: room.pinnedManifestHash ?? null,
      activeMapId: room.activeMapId ?? (room.roomMode === 'PVP' ? 'map_sunlit_arena' : 'map_meadows_edge'),
      mapType: room.mapType ?? (room.roomMode === 'PVP' ? 'pvp_arena' : 'open_world'),
      spawnProtectionMs: room.roomMode === 'PVP' ? 5000 : 0,
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        cloakColor: p.cloakColor,
        level: p.level,
        hp: p.hp,
        maxHp: p.maxHp,
        isHost: p.id === room.hostId,
        alive: p.alive,
        mapId: p.mapId ?? room.activeMapId ?? null,
        spawnProtectionUntil: p.spawnProtectionUntil ?? 0,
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
      pinnedReleaseId: room.pinnedReleaseId ?? null,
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

    // Phase 6: Record WIN_PVP event objective progress for the PvP match winner
    if (room.roomMode === 'PVP' && winnerId) {
      const winnerPlayer = room.players.get(winnerId);
      const winnerProfileId = winnerPlayer?.profileId || winnerPlayer?.userId;
      if (winnerProfileId) {
        const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
        npcsStoresEventsStore
          .recordEventProgress({
            playerId: String(winnerProfileId),
            objectiveType: 'WIN_PVP',
            targetId: null,
            delta: 1,
            manifest,
          })
          .catch(() => {});
      }
    }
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
    });

    // Also broadcast a clear room-wide system notice in Chat so nobody misses disconnects/leaves
    const pvpSuffix =
      room.roomMode === 'PVP' && room.started ? ` (Còn ${aliveRemaining} người sống sót)` : '';
    const sysText =
      reason === 'DISCONNECT'
        ? hostChanged
          ? `📡 ${leavingName} đã mất kết nối${pvpSuffix}! 👑 ${nextHostName} trở thành Chủ phòng mới.`
          : `📡 ${leavingName} đã mất kết nối khỏi phòng${pvpSuffix}.`
        : hostChanged
        ? `🚪 ${leavingName} đã rời phòng${pvpSuffix}. 👑 ${nextHostName} trở thành Chủ phòng mới.`
        : `🚪 ${leavingName} đã rời phòng${pvpSuffix}.`;
    broadcastRoom(room, {
      type: 'CHAT_MESSAGE',
      id: `sys-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: 'SYSTEM',
      senderName: 'Hệ thống',
      cloakColor: reason === 'DISCONNECT' ? '#fb7185' : '#fbbf24',
      text: sysText,
      createdAt: Date.now(),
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
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers':
          'Content-Type, Authorization, X-Skin-Filename, X-Skin-Label, X-Skin-Scale, X-Skin-Offset-Y, X-Skin-Rotation-Y, X-Skin-Activate, X-Skin-Category, X-Skin-Id, X-Skin-Name-Vi, X-Skin-Name-En, X-Skin-Owner, X-Skin-Unlock-Type, X-Skin-Default',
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

    if (pathname === '/api/assets/manifest' && req.method === 'GET') {
      sendHttpJson(res, 200, {
        ok: true,
        overrides: getActiveAssetManifest(),
      });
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

    // 0b-2. Hardened Content-Addressed Blob Delivery (`GET /api/blobs/:sha256` immutable + 32MB LRU)
    const blobMatch = pathname.match(/^\/api\/blobs\/([a-f0-9]{64})$/i);
    if (blobMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const sha256 = blobMatch[1].toLowerCase();
      const blob = await blobStorage.getBySha256(sha256);
      if (!blob) {
        sendHttpJson(res, 404, { ok: false, error: 'Blob not found.' });
        return;
      }
      if (!blob.data && blob.externalUrl) {
        res.writeHead(302, {
          Location: blob.externalUrl,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
        });
        res.end();
        return;
      }
      const etag = `"${blob.sha256}"`;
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
        'Content-Type': blob.mimeType || 'application/octet-stream',
        'Content-Length': String(blob.data.length),
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Access-Control-Allow-Origin': '*',
      });
      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(blob.data);
      }
      return;
    }

    // 0b-3. Compiled Immutable Active World Manifest (gzip + ETag)
    if (pathname === '/api/world/manifest' && (req.method === 'GET' || req.method === 'HEAD')) {
      const active = releaseEngine.getActiveRelease();
      const etag = active.etag;
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, {
          ETag: etag,
          'Cache-Control': 'public, max-age=30, must-revalidate',
          Vary: 'Accept-Encoding',
          'Access-Control-Allow-Origin': '*',
        });
        res.end();
        return;
      }
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      const useGzip = acceptEnc.includes('gzip');
      const payload = useGzip ? active.gzipBuffer : active.jsonBuffer;
      const headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': String(payload.length),
        ETag: etag,
        'X-World-Release-Id': String(active.id),
        'X-World-Release-Version': String(active.versionNumber),
        'X-World-Manifest-Hash': active.manifestHash,
        'Cache-Control': 'public, max-age=30, must-revalidate',
        Vary: 'Accept-Encoding',
        'Access-Control-Allow-Origin': '*',
      };
      if (useGzip) {
        headers['Content-Encoding'] = 'gzip';
      }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(payload);
      }
      return;
    }

    // 0b-4. Admin-only Draft Playtest Manifest (`/?preview=draft` — in-memory compile, never touches world_releases)
    if (pathname === '/api/world/manifest/draft' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const compiled = await releaseEngine.compileDraftPreview();
      sendHttpJson(res, 200, {
        ok: true,
        preview: true,
        validation: compiled.validation,
        manifestHash: compiled.manifestHash,
        etag: compiled.etag,
        manifest: compiled.manifest,
      });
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
        pinnedReleaseId: r.pinnedReleaseId ?? null,
        pinnedReleaseVersion: r.pinnedReleaseVersion ?? null,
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
      const activeRel = releaseEngine.getActiveRelease();
      sendHttpJson(res, 200, {
        ok: true,
        activeRooms: rooms.size,
        maxRooms: MAX_ACTIVE_ROOMS,
        onlinePlayers: onlineConnections,
        onlineProfilesCount: onlineIds.size,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        memoryMb: Math.round(mem.rss / (1024 * 1024)),
        db: getDbStatus(),
        activeRelease: activeRel
          ? {
              id: activeRel.id,
              versionNumber: activeRel.versionNumber,
              manifestHash: activeRel.manifestHash,
              publishedBy: activeRel.publishedBy,
              publishedAt: activeRel.publishedAt,
            }
          : null,
        rooms: activeRoomDetails,
      });
      return;
    }

    if (pathname === '/api/admin/users' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const search = urlObj.searchParams.get('q') || '';
      const filter = urlObj.searchParams.get('filter') || 'ALL';
      const limit = Number(urlObj.searchParams.get('limit') || 50);
      const offset = Number(urlObj.searchParams.get('offset') || 0);
      const sortBy = urlObj.searchParams.get('sortBy') || 'default';
      const sortDir = urlObj.searchParams.get('sortDir') || 'desc';
      const onlineIds = getOnlineProfileIds();
      const data = await adminListUsers({
        search,
        filter,
        limit,
        offset,
        onlineProfileIds: Array.from(onlineIds),
        sortBy,
        sortDir,
      });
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

    if (pathname === '/api/admin/users/cleanup-guests' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 8192).catch(() => ({}));
        const olderThanDays = body.olderThanDays !== undefined ? Number(body.olderThanDays) : 7;
        const onlineIds = Array.from(getOnlineProfileIds());
        const result = await adminCleanupGuests({ olderThanDays, onlineProfileIds: onlineIds });
        if (result.ok) {
          await logAdminAudit({
            adminId: admin.username || admin.displayName || 'admin',
            action: 'UPDATE_DRAFT',
            entityType: 'players',
            entityId: 'guest_cleanup',
            summary: `Dọn tài khoản Guest (offline > ${result.olderThanDays} ngày): đã xóa ${result.deletedCount} tài khoản.`,
            metadata: { olderThanDays: result.olderThanDays, deletedCount: result.deletedCount },
          });
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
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
        // Mirror legacy game_config save into global_balance_draft for seamless Phase 1 compatibility
        await releaseEngine.updateGlobalBalanceDraft(
          { balanceConfig: result.config },
          { adminId: admin.username || admin.displayName || 'admin' }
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

    // 0d. Admin 3D Skin & Asset Version Management (/api/admin/assets/*)
    // 0e. Admin Hardened Blob Storage, World Releases & Audit Logs (Phase 1)
    if (pathname === '/api/admin/blobs' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const limit = Number(urlObj.searchParams.get('limit') || 100);
      const offset = Number(urlObj.searchParams.get('offset') || 0);
      const mimePrefix = urlObj.searchParams.get('mimePrefix') || '';
      const [blobs, stats] = await Promise.all([
        blobStorage.listMeta({ limit, offset, mimePrefix }),
        blobStorage.getStorageStats(),
      ]);
      sendHttpJson(res, 200, { ok: true, blobs, stats });
      return;
    }

    if (pathname === '/api/admin/blobs' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const contentLen = Number(req.headers['content-length'] || 0);
        if (Number.isFinite(contentLen) && contentLen > MAX_GLB_BLOB_BYTES) {
          req.resume();
          sendHttpJson(res, 413, {
            ok: false,
            code: 'PAYLOAD_TOO_LARGE',
            error: `File tải lên vượt quá giới hạn tối đa ${(MAX_GLB_BLOB_BYTES / (1024 * 1024)).toFixed(0)} MB.`,
          });
          return;
        }
        const rawBody = await readRawBody(req, MAX_GLB_BLOB_BYTES);
        const mimeType = String(req.headers['content-type'] || 'application/octet-stream');
        const result = await blobStorage.put(rawBody, mimeType);
        if (result.ok) {
          await logAdminAudit({
            adminId: admin.username || admin.displayName || 'admin',
            action: 'UPDATE_DRAFT',
            entityType: 'asset_blobs',
            entityId: result.sha256,
            summary: `Tải lên blob ${result.mimeType} (${result.byteSize} bytes${result.deduplicated ? ', deduplicated' : ''})`,
          });
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        const status = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
        sendHttpJson(res, status, {
          ok: false,
          code: err.message === 'PAYLOAD_TOO_LARGE' ? 'PAYLOAD_TOO_LARGE' : 'UPLOAD_ERROR',
          error: err.message,
        });
      }
      return;
    }

    if (pathname === '/api/admin/blobs/prune-orphans' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 32 * 1024).catch(() => ({}));
        const result = await blobStorage.pruneOrphans({
          keepSha256s: Array.isArray(body.keepSha256s) ? body.keepSha256s : [],
          minAgeSeconds: body.minAgeSeconds !== undefined ? Number(body.minAgeSeconds) : 300,
          dryRun: Boolean(body.dryRun),
        });
        if (result.ok && !result.dryRun) {
          await logAdminAudit({
            adminId: admin.username || admin.displayName || 'admin',
            action: 'PRUNE_BLOBS',
            entityType: 'asset_blobs',
            entityId: null,
            summary: `Dọn ${result.deletedCount} blob mồ côi (giải phóng ${result.freedBytes} bytes)`,
            metadata: { deletedCount: result.deletedCount, freedBytes: result.freedBytes },
          });
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    // 0f. Phase 2: 3-Rig `.gltf` Templates, Universal `model_skins` Library & VFX Studio (`vfx_definitions`)
    const templateMatch = pathname.match(/^\/api\/admin\/templates\/([a-z0-9_]+)\.gltf$/i);
    if (templateMatch && req.method === 'GET') {
      const cat = templateMatch[1].toLowerCase();
      const generated = generateGltfTemplate(cat);
      if (!generated.ok) {
        sendHttpJson(res, 404, { ok: false, error: generated.error });
        return;
      }
      const payload = JSON.stringify(generated.gltf, null, 2);
      res.writeHead(200, {
        'Content-Type': 'model/gltf+json; charset=utf-8',
        'Content-Disposition': `attachment; filename="lumina_${generated.category}_template.gltf"`,
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(payload);
      return;
    }

    if (pathname === '/api/admin/skins' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const category = urlObj.searchParams.get('category') || '';
      const ownerEntityId = urlObj.searchParams.get('ownerEntityId') || '';
      const [skins, blobStats] = await Promise.all([
        skinsVfxStore.listSkins({ category, ownerEntityId }),
        blobStorage.getStorageStats(),
      ]);
      sendHttpJson(res, 200, {
        ok: true,
        categories: SKIN_CATEGORIES,
        skins,
        blobStats,
      });
      return;
    }

    if (pathname === '/api/admin/skins/upload' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const contentLen = Number(req.headers['content-length'] || 0);
        if (Number.isFinite(contentLen) && contentLen > MAX_GLB_BLOB_BYTES) {
          req.resume();
          sendHttpJson(res, 413, {
            ok: false,
            code: 'PAYLOAD_TOO_LARGE',
            error: `File .glb vượt quá giới hạn tối đa ${(MAX_GLB_BLOB_BYTES / (1024 * 1024)).toFixed(0)} MB.`,
          });
          return;
        }
        const rawBody = await readRawBody(req, MAX_GLB_BLOB_BYTES);
        const safeDecode = (val) => {
          try {
            return decodeURIComponent(String(val || ''));
          } catch {
            return String(val || '');
          }
        };
        const category = String(req.headers['x-skin-category'] || urlObj.searchParams.get('category') || '').trim().toLowerCase();
        const filename = safeDecode(req.headers['x-skin-filename'] || `${category || 'model'}.glb`);
        const nameVi = safeDecode(req.headers['x-skin-name-vi'] || req.headers['x-skin-label'] || '');
        const nameEn = safeDecode(req.headers['x-skin-name-en'] || '');
        const result = await skinsVfxStore.createSkinFromGlbBuffer(rawBody, {
          id: safeDecode(req.headers['x-skin-id'] || ''),
          category,
          ownerEntityId: safeDecode(req.headers['x-skin-owner'] || ''),
          filename,
          nameI18n: { vi: nameVi || filename, en: nameEn || nameVi || filename },
          scale: req.headers['x-skin-scale'],
          offsetY: req.headers['x-skin-offset-y'],
          rotationY: req.headers['x-skin-rotation-y'],
          unlockType: req.headers['x-skin-unlock-type'] || 'FREE',
          isDefault: String(req.headers['x-skin-default'] || '').toLowerCase() === 'true',
        });
        if (result.ok) {
          await logAdminAudit({
            adminId: admin.username || admin.displayName || 'admin',
            action: 'UPDATE_DRAFT',
            entityType: 'model_skins',
            entityId: result.skin.id,
            summary: `Upload skin 3D [${result.skin.category}] ${result.skin.nameI18n.vi} (${result.skin.triangles} tris, ${result.skin.detectedAnimations.length} clips)`,
          });
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        const status = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
        sendHttpJson(res, status, {
          ok: false,
          code: err.message === 'PAYLOAD_TOO_LARGE' ? 'PAYLOAD_TOO_LARGE' : 'UPLOAD_ERROR',
          error: err.message,
        });
      }
      return;
    }

    const skinIdMatch = pathname.match(/^\/api\/admin\/skins\/([a-zA-Z0-9_-]+)$/);
    if (skinIdMatch && (req.method === 'PATCH' || req.method === 'PUT')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const skinId = skinIdMatch[1];
        const body = await readJsonBody(req, 128 * 1024);
        const result = await skinsVfxStore.updateSkin(skinId, body);
        if (result.ok) {
          await logAdminAudit({
            adminId: admin.username || admin.displayName || 'admin',
            action: 'UPDATE_DRAFT',
            entityType: 'model_skins',
            entityId: skinId,
            summary: `Cập nhật model skin ${skinId} (transform/animation bindings)`,
          });
        }
        sendHttpJson(res, result.ok ? 200 : 404, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (skinIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const skinId = skinIdMatch[1];
      const result = await skinsVfxStore.deleteSkin(skinId);
      if (result.ok) {
        await logAdminAudit({
          adminId: admin.username || admin.displayName || 'admin',
          action: 'UPDATE_DRAFT',
          entityType: 'model_skins',
          entityId: skinId,
          summary: `Xóa model skin ${skinId}`,
        });
      }
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    if (pathname === '/api/admin/vfx' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const vfx = await skinsVfxStore.listVfx();
      sendHttpJson(res, 200, { ok: true, vfx });
      return;
    }

    if (pathname === '/api/admin/vfx' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const result = await skinsVfxStore.upsertVfx(body);
        if (result.ok) {
          await logAdminAudit({
            adminId: admin.username || admin.displayName || 'admin',
            action: 'UPDATE_DRAFT',
            entityType: 'vfx_definitions',
            entityId: result.vfx.id,
            summary: `Lưu VFX ${result.vfx.id} (${result.vfx.vfxType})`,
          });
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const vfxIdMatch = pathname.match(/^\/api\/admin\/vfx\/([a-zA-Z0-9_-]+)$/);
    if (vfxIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const result = await skinsVfxStore.upsertVfx({ ...body, id: vfxIdMatch[1] });
        if (result.ok) {
          await logAdminAudit({
            adminId: admin.username || admin.displayName || 'admin',
            action: 'UPDATE_DRAFT',
            entityType: 'vfx_definitions',
            entityId: result.vfx.id,
            summary: `Cập nhật VFX ${result.vfx.id} (${result.vfx.vfxType})`,
          });
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (vfxIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const vfxId = vfxIdMatch[1];
      const result = await skinsVfxStore.deleteVfx(vfxId);
      if (result.ok) {
        await logAdminAudit({
          adminId: admin.username || admin.displayName || 'admin',
          action: 'UPDATE_DRAFT',
          entityType: 'vfx_definitions',
          entityId: vfxId,
          summary: `Xóa VFX ${vfxId}`,
        });
      }
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    // Phase 4B: Fog of War 8x8m bitmask API (separated by player_id, mode: 'solo' | 'coop', map_id)
    if (pathname === '/api/fog-of-war' && req.method === 'GET') {
      try {
        const token = extractBearerToken(req);
        const user = token ? await getUserBySessionToken(token) : null;
        const playerId = user
          ? String(user.profileId || user.id)
          : String(urlObj.searchParams.get('playerId') || '').trim();
        const mode = String(urlObj.searchParams.get('mode') || 'solo').toLowerCase();
        const mapId = String(urlObj.searchParams.get('mapId') || 'map_meadows_edge').trim();
        const result = await worldMapStore.getPlayerFogOfWar(playerId, mode, mapId);
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname === '/api/fog-of-war' && (req.method === 'PUT' || req.method === 'POST')) {
      try {
        const body = await readJsonBody(req);
        const token = extractBearerToken(req);
        const user = token ? await getUserBySessionToken(token) : null;
        const playerId = user
          ? String(user.profileId || user.id)
          : String(body.playerId || '').trim();
        const mode = String(body.mode || 'solo').toLowerCase();
        const mapId = String(body.mapId || 'map_meadows_edge').trim();
        const bitsetBase64 = typeof body.bitsetBase64 === 'string' ? body.bitsetBase64 : '';
        const merge = body.merge !== false;
        const result = await worldMapStore.upsertPlayerFogOfWar(playerId, mode, mapId, bitsetBase64, { merge });
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    // Phase 3: Player Unlocks & Transactional Inventory Mutations (Repair / Bag Upgrade)
    if (pathname === '/api/player/unlocks' && req.method === 'GET') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      if (!user) {
        sendHttpJson(res, 401, { ok: false, error: 'Chưa đăng nhập.' });
        return;
      }
      const unlocks = await characterItemsStore.listPlayerUnlocks(user.profileId || user.id);
      sendHttpJson(res, 200, { ok: true, unlocks });
      return;
    }

    // Phase 5B: Hybrid Portals unlocked list & Solo/Authenticated portal activation + Fog of War reveal
    if (pathname === '/api/portals/unlocked' && req.method === 'GET') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      const manifest = releaseEngine.getActiveRelease()?.manifest || {};
      const portals = Array.isArray(manifest.portals) ? manifest.portals : [];
      const unlockedSet = new Set(
        portals.filter((p) => p.unlockedByDefault).map((p) => String(p.id))
      );
      if (user) {
        const unlocks = await characterItemsStore.listPlayerUnlocks(user.profileId || user.id);
        for (const u of unlocks) {
          if (u.unlockType === 'PORTAL' && u.refId) unlockedSet.add(String(u.refId));
        }
      }
      sendHttpJson(res, 200, {
        ok: true,
        unlockedPortalIds: Array.from(unlockedSet),
        portals: portals.map((p) => ({
          ...p,
          unlocked: unlockedSet.has(String(p.id)),
        })),
      });
      return;
    }

    if (pathname === '/api/portals/activate' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const portalId = String(body.portalId || '').trim();
        const mode = String(body.mode || 'solo').toLowerCase();
        const manifest = releaseEngine.getActiveRelease()?.manifest || {};
        const portals = Array.isArray(manifest.portals) ? manifest.portals : [];
        const zones = Array.isArray(manifest.zones) ? manifest.zones : [];
        const portal = portals.find((p) => String(p.id) === portalId);
        if (!portal) {
          sendHttpJson(res, 404, { ok: false, error: `Không tìm thấy cổng "${portalId}".` });
          return;
        }
        const zone = portal.zoneId ? zones.find((z) => String(z.id) === String(portal.zoneId)) : null;
        const mapId = zone?.mapId || portal.destMapId || 'map_meadows_edge';
        const fogRevealRadius = Number(zone?.fogRevealRadius ?? 32);

        const token = extractBearerToken(req);
        const user = token ? await getUserBySessionToken(token) : null;
        const playerId = user ? String(user.profileId || user.id) : String(body.playerId || '').trim();
        if (playerId) {
          await characterItemsStore.grantPlayerUnlock(playerId, 'PORTAL', portal.id, 'PORTAL_ACTIVATE');
          await revealPortalFogForPlayer(playerId, mode, mapId, portal.posX, portal.posZ, fogRevealRadius);
        }
        sendHttpJson(res, 200, {
          ok: true,
          portal,
          mapId,
          fogRevealRadius,
        });
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname === '/api/inventory/repair' && req.method === 'POST') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      if (!user) {
        sendHttpJson(res, 401, { ok: false, error: 'Vui lòng đăng nhập để sửa chữa trang bị.' });
        return;
      }
      try {
        const body = await readJsonBody(req);
        const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
        const result = await characterItemsStore.executeRepairTransaction({
          userId: user.profileId || user.id,
          mode: body.mode || 'SOLO',
          targetInstanceId: String(body.targetInstanceId || ''),
          repairItemId: String(body.repairItemId || ''),
          atNpcOrStore: Boolean(body.atNpcOrStore),
          manifest,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname === '/api/inventory/use-bag-upgrade' && req.method === 'POST') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      if (!user) {
        sendHttpJson(res, 401, { ok: false, error: 'Vui lòng đăng nhập để mở rộng túi đồ.' });
        return;
      }
      try {
        const body = await readJsonBody(req);
        const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
        const result = await characterItemsStore.executeBagUpgradeTransaction({
          userId: user.profileId || user.id,
          mode: body.mode || 'SOLO',
          bagItemId: String(body.bagItemId || ''),
          manifest,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    // ------------------------------------------------------------------------
    // Phase 6: Lazy NPC Dialogue, Transactional Store Barter & Dynamic Events
    // ------------------------------------------------------------------------
    const npcDialogueMatch = pathname.match(/^\/api\/world\/npc\/([^/]+)\/dialogue$/);
    if (npcDialogueMatch && req.method === 'GET') {
      try {
        const npcId = decodeURIComponent(npcDialogueMatch[1]);
        const data = await npcsStoresEventsStore.getNpcDialogue(npcId);
        if (!data) {
          sendHttpJson(res, 404, { ok: false, error: 'Không tìm thấy hội thoại NPC.' });
          return;
        }
        sendHttpJson(res, 200, { ok: true, ...data });
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    const storeBuyMatch = pathname.match(/^\/api\/stores\/([^/]+)\/buy$/);
    if (storeBuyMatch && req.method === 'POST') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      if (!user) {
        sendHttpJson(res, 401, { ok: false, error: 'Vui lòng đăng nhập để giao dịch tại Cửa Hàng.' });
        return;
      }
      try {
        const storeId = decodeURIComponent(storeBuyMatch[1]);
        const body = await readJsonBody(req);
        const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
        const result = await npcsStoresEventsStore.executeStorePurchaseTransaction({
          userId: user.profileId || user.id,
          mode: body.mode || 'SOLO',
          storeId,
          offerId: String(body.offerId || ''),
          manifest,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname === '/api/events/progress' && req.method === 'GET') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      if (!user) {
        sendHttpJson(res, 401, { ok: false, error: 'Vui lòng đăng nhập để xem tiến độ sự kiện.' });
        return;
      }
      try {
        const progress = await npcsStoresEventsStore.getPlayerEventProgress(user.profileId || user.id);
        sendHttpJson(res, 200, { ok: true, progress });
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname === '/api/events/progress' && req.method === 'POST') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      if (!user) {
        sendHttpJson(res, 401, { ok: false, error: 'Vui lòng đăng nhập để cập nhật tiến độ sự kiện.' });
        return;
      }
      try {
        const body = await readJsonBody(req);
        const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
        const result = await npcsStoresEventsStore.recordEventProgress({
          playerId: user.profileId || user.id,
          objectiveType: String(body.objectiveType || body.type || ''),
          targetId: body.targetId != null ? String(body.targetId) : null,
          delta: Number(body.delta || 1),
          manifest,
        });
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    const eventClaimMatch = pathname.match(/^\/api\/events\/([^/]+)\/claim$/);
    if (eventClaimMatch && req.method === 'POST') {
      const token = extractBearerToken(req);
      const user = token ? await getUserBySessionToken(token) : null;
      if (!user) {
        sendHttpJson(res, 401, { ok: false, error: 'Vui lòng đăng nhập để nhận thưởng sự kiện.' });
        return;
      }
      try {
        const eventId = decodeURIComponent(eventClaimMatch[1]);
        const body = await readJsonBody(req).catch(() => ({}));
        const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
        const result = await npcsStoresEventsStore.claimEventRewardTransaction({
          playerId: user.profileId || user.id,
          mode: body.mode || 'SOLO',
          eventId,
          manifest,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    // Phase 6 Admin CRUD: Stores, NPCs, Zone NPC Placements, Events (with Optimistic Locking 409)
    if (pathname === '/api/admin/stores' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const stores = await npcsStoresEventsStore.listStores();
      sendHttpJson(res, 200, { ok: true, stores });
      return;
    }
    if (pathname === '/api/admin/stores' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await npcsStoresEventsStore.upsertStore(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }
    const adminStoreDelMatch = pathname.match(/^\/api\/admin\/stores\/([^/]+)$/);
    if (adminStoreDelMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await npcsStoresEventsStore.deleteStore(decodeURIComponent(adminStoreDelMatch[1]), {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    if (pathname === '/api/admin/npcs' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const npcs = await npcsStoresEventsStore.listNpcs({ includeDialogue: true });
      sendHttpJson(res, 200, { ok: true, npcs });
      return;
    }
    if (pathname === '/api/admin/npcs' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await npcsStoresEventsStore.upsertNpc(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }
    const adminNpcDelMatch = pathname.match(/^\/api\/admin\/npcs\/([^/]+)$/);
    if (adminNpcDelMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await npcsStoresEventsStore.deleteNpc(decodeURIComponent(adminNpcDelMatch[1]), {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    if (pathname === '/api/admin/zone-npc-placements' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const placements = await npcsStoresEventsStore.listZoneNpcPlacements();
      sendHttpJson(res, 200, { ok: true, placements });
      return;
    }
    if (pathname === '/api/admin/zone-npc-placements' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await npcsStoresEventsStore.upsertZoneNpcPlacement(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }
    const adminNpcPlaceDelMatch = pathname.match(/^\/api\/admin\/zone-npc-placements\/([^/]+)$/);
    if (adminNpcPlaceDelMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await npcsStoresEventsStore.deleteZoneNpcPlacement(
        decodeURIComponent(adminNpcPlaceDelMatch[1]),
        { adminId: admin.username || admin.displayName || 'admin' }
      );
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    if (pathname === '/api/admin/events' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const events = await npcsStoresEventsStore.listEvents();
      sendHttpJson(res, 200, { ok: true, events });
      return;
    }
    if (pathname === '/api/admin/events' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await npcsStoresEventsStore.upsertEvent(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }
    const adminEventDelMatch = pathname.match(/^\/api\/admin\/events\/([^/]+)$/);
    if (adminEventDelMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await npcsStoresEventsStore.deleteEvent(decodeURIComponent(adminEventDelMatch[1]), {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    // Phase 3 Admin CRUD: Characters, Currencies, Items, Repair Rules
    if (pathname === '/api/admin/characters' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const characters = await characterItemsStore.listCharacters();
      sendHttpJson(res, 200, { ok: true, characters });
      return;
    }
    if (pathname === '/api/admin/characters' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await characterItemsStore.upsertCharacter(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const charIdMatch = pathname.match(/^\/api\/admin\/characters\/([a-zA-Z0-9_-]{1,64})$/);
    if (charIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await characterItemsStore.upsertCharacter(
          { ...body, id: charIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? null,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (charIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await characterItemsStore.deleteCharacter(charIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    if (pathname === '/api/admin/currencies' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const currencies = await characterItemsStore.listCurrencies();
      sendHttpJson(res, 200, { ok: true, currencies });
      return;
    }
    if (pathname === '/api/admin/currencies' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await characterItemsStore.upsertCurrency(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const curIdMatch = pathname.match(/^\/api\/admin\/currencies\/([a-zA-Z0-9_-]{1,64})$/);
    if (curIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await characterItemsStore.upsertCurrency(
          { ...body, id: curIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? null,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (curIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await characterItemsStore.deleteCurrency(curIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    if (pathname === '/api/admin/items' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const itemType = urlObj.searchParams.get('itemType') || null;
      const items = await characterItemsStore.listItems({ itemType });
      sendHttpJson(res, 200, { ok: true, items });
      return;
    }
    if (pathname === '/api/admin/items' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await characterItemsStore.upsertItem(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const itemIdMatch = pathname.match(/^\/api\/admin\/items\/([a-zA-Z0-9_-]{1,64})$/);
    if (itemIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await characterItemsStore.upsertItem(
          { ...body, id: itemIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? null,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (itemIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await characterItemsStore.deleteItem(itemIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    if (pathname === '/api/admin/repair-rules' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const repairRules = await characterItemsStore.listRepairRules();
      sendHttpJson(res, 200, { ok: true, repairRules });
      return;
    }
    if (pathname === '/api/admin/repair-rules' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await characterItemsStore.upsertRepairRule(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const rrIdMatch = pathname.match(/^\/api\/admin\/repair-rules\/([a-zA-Z0-9_-]{1,64})$/);
    if (rrIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await characterItemsStore.upsertRepairRule(
          { ...body, id: rrIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? null,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (rrIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await characterItemsStore.deleteRepairRule(rrIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }

    // -----------------------------------------------------------------------
    // Phase 4A: World Maps, Zones, Asset Definitions & Zone Asset Spawns CRUD
    // -----------------------------------------------------------------------
    if (pathname === '/api/admin/maps' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const maps = await worldMapStore.listMaps();
      sendHttpJson(res, 200, { ok: true, maps });
      return;
    }
    if (pathname === '/api/admin/maps' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await worldMapStore.upsertMap(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || (result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400), result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const mapIdMatch = pathname.match(/^\/api\/admin\/maps\/([a-zA-Z0-9_-]{1,64})$/);
    if (mapIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await worldMapStore.upsertMap(
          { ...body, id: mapIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? body.updatedAt ?? null,
            isUpdate: true,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.status || (result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400), result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (mapIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await worldMapStore.deleteMap(mapIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : result.status || 404, result);
      return;
    }

    if (pathname === '/api/admin/zones' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const mapId = urlObj.searchParams.get('mapId') || null;
      const zones = await worldMapStore.listZones({ mapId });
      sendHttpJson(res, 200, { ok: true, zones });
      return;
    }
    if (pathname === '/api/admin/zones' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await worldMapStore.upsertZone(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || (result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400), result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const zoneIdMatch = pathname.match(/^\/api\/admin\/zones\/([a-zA-Z0-9_-]{1,64})$/);
    if (zoneIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await worldMapStore.upsertZone(
          { ...body, id: zoneIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? body.updatedAt ?? null,
            isUpdate: true,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.status || (result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400), result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (zoneIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await worldMapStore.deleteZone(zoneIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : result.status || 404, result);
      return;
    }

    if (pathname === '/api/admin/asset-definitions' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const assets = await worldMapStore.listAssetDefinitions();
      sendHttpJson(res, 200, { ok: true, assets });
      return;
    }
    if (pathname === '/api/admin/asset-definitions' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await worldMapStore.upsertAssetDefinition(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || (result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400), result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const assetDefIdMatch = pathname.match(/^\/api\/admin\/asset-definitions\/([a-zA-Z0-9_-]{1,64})$/);
    if (assetDefIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await worldMapStore.upsertAssetDefinition(
          { ...body, id: assetDefIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? body.updatedAt ?? null,
            isUpdate: true,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.status || (result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400), result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (assetDefIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await worldMapStore.deleteAssetDefinition(assetDefIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : result.status || 404, result);
      return;
    }

    if (pathname === '/api/admin/zone-spawns' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const zoneId = urlObj.searchParams.get('zoneId') || null;
      const spawns = await worldMapStore.listZoneAssetSpawns({ zoneId });
      sendHttpJson(res, 200, { ok: true, spawns });
      return;
    }
    if (pathname === '/api/admin/zone-spawns' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await worldMapStore.upsertZoneAssetSpawn(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.status || (result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400), result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const zoneSpawnIdMatch = pathname.match(/^\/api\/admin\/zone-spawns\/([a-zA-Z0-9_-]{1,64})$/);
    if (zoneSpawnIdMatch && (req.method === 'PUT' || req.method === 'PATCH')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await worldMapStore.upsertZoneAssetSpawn(
          { ...body, id: zoneSpawnIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? body.updatedAt ?? null,
            isUpdate: true,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.status || (result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400), result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (zoneSpawnIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await worldMapStore.deleteZoneAssetSpawn(zoneSpawnIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : result.status || 404, result);
      return;
    }

    // --- Phase 5A: Skills & Loot Tables Admin CRUD ---
    if (pathname === '/api/admin/skills' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const skills = await skillsStore.listSkills();
      sendHttpJson(res, 200, { ok: true, skills });
      return;
    }
    if (pathname === '/api/admin/skills' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await skillsStore.upsertSkill(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt ?? null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    const skillIdMatch = pathname.match(/^\/api\/admin\/skills\/([a-zA-Z0-9_-]{1,64})$/);
    if (skillIdMatch && req.method === 'PUT') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req);
        const result = await skillsStore.upsertSkill(
          { ...body, id: skillIdMatch[1] },
          {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? body.updatedAt ?? null,
          }
        );
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }
    if (skillIdMatch && req.method === 'DELETE') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const result = await skillsStore.deleteSkill(skillIdMatch[1], {
        adminId: admin.username || admin.displayName || 'admin',
      });
      sendHttpJson(res, result.ok ? 200 : 404, result);
      return;
    }
    // --- Phase 5B: Mobs, Zone Mob Spawns, Bosses, Zone Boss Placements, Chests, Loot Tables & Portals CRUD ---
    const phase5bCrudSpecs = [
      { base: '/api/admin/loot-tables', key: 'lootTables', list: () => skillsStore.listLootTables(), upsert: (b, o) => skillsStore.upsertLootTable(b, o), del: (id, o) => skillsStore.deleteLootTable(id, o) },
      { base: '/api/admin/chests', key: 'chests', list: () => skillsStore.listChests(), upsert: (b, o) => skillsStore.upsertChest(b, o), del: (id, o) => skillsStore.deleteChest(id, o) },
      { base: '/api/admin/portals', key: 'portals', list: () => skillsStore.listPortals(), upsert: (b, o) => skillsStore.upsertPortal(b, o), del: (id, o) => skillsStore.deletePortal(id, o) },
      { base: '/api/admin/mobs', key: 'mobs', list: () => skillsStore.listMobs(), upsert: (b, o) => skillsStore.upsertMob(b, o), del: (id, o) => skillsStore.deleteMob(id, o) },
      { base: '/api/admin/zone-mob-spawns', key: 'zoneMobSpawns', list: () => skillsStore.listZoneMobSpawns(), upsert: (b, o) => skillsStore.upsertZoneMobSpawn(b, o), del: (id, o) => skillsStore.deleteZoneMobSpawn(id, o) },
      { base: '/api/admin/bosses', key: 'bosses', list: () => skillsStore.listBosses(), upsert: (b, o) => skillsStore.upsertBoss(b, o), del: (id, o) => skillsStore.deleteBoss(id, o) },
      { base: '/api/admin/zone-boss-placements', key: 'zoneBossPlacements', list: () => skillsStore.listZoneBossPlacements(), upsert: (b, o) => skillsStore.upsertZoneBossPlacement(b, o), del: (id, o) => skillsStore.deleteZoneBossPlacement(id, o) },
    ];
    for (const spec of phase5bCrudSpecs) {
      if (pathname === spec.base && req.method === 'GET') {
        const admin = await requireAdmin(req, res);
        if (!admin) return;
        const rows = await spec.list();
        sendHttpJson(res, 200, { ok: true, [spec.key]: rows });
        return;
      }
      if (pathname === spec.base && req.method === 'POST') {
        const admin = await requireAdmin(req, res);
        if (!admin) return;
        try {
          const body = await readJsonBody(req);
          const result = await spec.upsert(body, {
            adminId: admin.username || admin.displayName || 'admin',
            expectedUpdatedAt: body.expectedUpdatedAt ?? null,
          });
          sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
        } catch (err) {
          sendHttpJson(res, 400, { ok: false, error: err.message });
        }
        return;
      }
      if (pathname.startsWith(`${spec.base}/`)) {
        const entityId = pathname.slice(spec.base.length + 1);
        if (/^[a-zA-Z0-9_-]{1,64}$/.test(entityId)) {
          if (req.method === 'PUT') {
            const admin = await requireAdmin(req, res);
            if (!admin) return;
            try {
              const body = await readJsonBody(req);
              const result = await spec.upsert(
                { ...body, id: entityId },
                {
                  adminId: admin.username || admin.displayName || 'admin',
                  expectedUpdatedAt: body.expectedUpdatedAt ?? body.updatedAt ?? null,
                }
              );
              sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
            } catch (err) {
              sendHttpJson(res, 400, { ok: false, error: err.message });
            }
            return;
          }
          if (req.method === 'DELETE') {
            const admin = await requireAdmin(req, res);
            if (!admin) return;
            const result = await spec.del(entityId, {
              adminId: admin.username || admin.displayName || 'admin',
            });
            sendHttpJson(res, result.ok ? 200 : 404, result);
            return;
          }
        }
      }
    }

    if (pathname === '/api/admin/releases' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const limit = Number(urlObj.searchParams.get('limit') || 30);
      const offset = Number(urlObj.searchParams.get('offset') || 0);
      const [releases, globalBalanceDraft, draftStatus] = await Promise.all([
        releaseEngine.listReleases({ limit, offset }),
        releaseEngine.getGlobalBalanceDraft(),
        releaseEngine.getDraftStatus(),
      ]);
      const active = releaseEngine.getActiveRelease();
      sendHttpJson(res, 200, {
        ok: true,
        activeRelease: {
          id: active.id,
          versionNumber: active.versionNumber,
          manifestHash: active.manifestHash,
          etag: active.etag,
          publishedBy: active.publishedBy,
          publishedAt: active.publishedAt,
        },
        hasUnpublishedChanges: draftStatus.hasUnpublishedChanges,
        draftManifestHash: draftStatus.draftManifestHash,
        globalBalanceDraft,
        releases,
      });
      return;
    }

    if (pathname === '/api/admin/draft/export' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const mapId = urlObj.searchParams.get('mapId') || null;
      const result = await releaseEngine.exportWorkingDraft({ mapId });
      sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      return;
    }

    if (pathname === '/api/admin/draft/import' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 8 * 1024 * 1024);
        const result = await releaseEngine.importWorkingDraft(body, {
          adminId: admin.username || admin.displayName || 'admin',
        });
        sendHttpJson(res, result.ok ? 200 : result.status || 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/draft/global-balance' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 64 * 1024);
        const result = await releaseEngine.updateGlobalBalanceDraft(body, {
          adminId: admin.username || admin.displayName || 'admin',
          expectedUpdatedAt: body.expectedUpdatedAt || null,
        });
        sendHttpJson(res, result.ok ? 200 : result.code === 'OPTIMISTIC_LOCK_CONFLICT' ? 409 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/releases/validate' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 512 * 1024).catch(() => ({}));
        const preview = await releaseEngine.compileDraftPreview(body.draftOverrides || {});
        sendHttpJson(res, 200, {
          ok: true,
          validation: preview.validation,
          manifestHash: preview.manifestHash,
        });
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/releases/publish' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const body = await readJsonBody(req, 128 * 1024).catch(() => ({}));
        const result = await releaseEngine.publishRelease({
          adminId: admin.username || admin.displayName || 'admin',
          notes: body.notes || '',
          draftOverrides: body.draftOverrides || {},
        });
        if (result.ok) {
          broadcastWorldReleaseUpdated(result.release);
          broadcastGameConfigToAll(getActiveGameConfig());
        }
        sendHttpJson(res, result.ok ? 200 : result.code === 'VALIDATION_FAILED' ? 422 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    const adminRollbackMatch = pathname.match(/^\/api\/admin\/releases\/(\d+)\/rollback$/);
    if (adminRollbackMatch && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      try {
        const targetId = Number(adminRollbackMatch[1]);
        const body = await readJsonBody(req, 8192).catch(() => ({}));
        const result = await releaseEngine.rollbackRelease(targetId, {
          adminId: admin.username || admin.displayName || 'admin',
          notes: body.notes || '',
        });
        if (result.ok) {
          broadcastWorldReleaseUpdated(result.release);
          broadcastGameConfigToAll(getActiveGameConfig());
        }
        sendHttpJson(res, result.ok ? 200 : 400, result);
      } catch (err) {
        sendHttpJson(res, 400, { ok: false, error: err.message });
      }
      return;
    }

    if (pathname === '/api/admin/audit-logs' && req.method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const limit = Number(urlObj.searchParams.get('limit') || 50);
      const offset = Number(urlObj.searchParams.get('offset') || 0);
      const action = urlObj.searchParams.get('action') || '';
      const logs = await getAdminAuditLogs({ limit, offset, action });
      sendHttpJson(res, 200, { ok: true, logs });
      return;
    }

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
      assetManifest: getActiveAssetManifest(),
      serverStats: {
        activeRooms: rooms.size,
        onlinePlayers: onlineConnections,
        dbConnected: getDbStatus().connected,
      },
    });

    ws.on('message', (data) => {
      ws.isAlive = true;
      const now = Date.now();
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
          const difficultyConfig = sanitizeDifficultyConfig(msg.difficultyConfig);
          const profileId = sanitizeProfileId(msg.profileId);
          client.profileId = profileId;

          const pin = releaseEngine.getRoomPinSnapshot();
          const room = {
            code,
            hostId: client.id,
            roomMode,
            difficultyConfig,
            mapSeed: randomMapSeed(),
            pinnedReleaseId: pin.releaseId,
            pinnedReleaseVersion: pin.versionNumber,
            pinnedManifestHash: pin.manifestHash,
            pinnedManifest: pin.manifest,
            started: false,
            matchEnded: false,
            matchRecorded: false,
            matchStartedAt: null,
            spawns: {},
            fogCenter: [0, 0],
            createdAt: now,
            lastActivityAt: now,
            players: new Map(),
          };
          const initBaseHp = getActiveGameConfig().player.baseMaxHp;
          room.players.set(client.id, {
            id: client.id,
            profileId,
            name,
            cloakColor,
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
          room.players.set(client.id, {
            id: client.id,
            profileId,
            name,
            cloakColor,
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
            lateResumedPlayer =
              savedList.find((sp) => profileId && sp.profileId === profileId) ||
              savedList.find(
                (sp) => sp.name && sp.name.toLowerCase() === name.toLowerCase()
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

          const manifestMaps = Array.isArray(room.pinnedManifest?.maps) ? room.pinnedManifest.maps : [];
          if (room.roomMode === 'PVP') {
            const requestedMap =
              typeof msg.mapId === 'string' && msg.mapId.trim()
                ? manifestMaps.find((m) => String(m.id) === msg.mapId.trim() && m.mapType === 'pvp_arena')
                : null;
            const pvpMap =
              requestedMap ||
              manifestMaps.find((m) => m.mapType === 'pvp_arena') ||
              null;
            room.activeMapId = pvpMap?.id || 'map_sunlit_arena';
            room.mapType = 'pvp_arena';
            if (pvpMap && Number(pvpMap.width) > 0) {
              room.worldHalfSize = Math.max(32, Math.min(128, Math.round(Number(pvpMap.width) / 2)));
            }
            room.spawns = generateFarPvpSpawns(
              Array.from(room.players.keys()),
              room.worldHalfSize
            );
            room.fogCenter = [
              Number((Number(pvpMap?.originX || 0) + (Math.random() - 0.5) * 14).toFixed(2)),
              Number((Number(pvpMap?.originZ || 0) + (Math.random() - 0.5) * 14).toFixed(2)),
            ];
          } else {
            const openMap = manifestMaps.find((m) => m.mapType === 'open_world') || manifestMaps[0] || null;
            room.activeMapId = openMap?.id || 'map_meadows_edge';
            room.mapType = 'open_world';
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

          // Initialize player live coords & 5s authoritative PvP spawn protection
          const pvpSpawnProtectUntil = room.roomMode === 'PVP' ? now + 5000 : 0;
          for (const p of room.players.values()) {
            const sp = room.spawns[p.id];
            const matched = resumedPlayers[p.id];
            p.x = sp ? sp[0] : 0;
            p.z = sp ? sp[2] : 29;
            p.mapId = room.activeMapId;
            p.spawnProtectionUntil = pvpSpawnProtectUntil;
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
            onPortalUnlocked: (rm, portalId) => {
              const portal = rm.sim?._portalsById?.get(String(portalId));
              const zone = portal?.zoneId ? rm.sim?._zonesById?.get(String(portal.zoneId)) : null;
              const mapId = zone?.mapId || portal?.destMapId || 'map_meadows_edge';
              const fogR = Number(zone?.fogRevealRadius ?? 32);
              const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
              for (const member of rm.players.values()) {
                const pid = member.profileId || member.userId;
                if (pid) {
                  characterItemsStore.grantPlayerUnlock(String(pid), 'PORTAL', String(portalId), 'BOSS_DEFEAT').catch(() => {});
                  npcsStoresEventsStore.recordEventProgress({
                    playerId: String(pid),
                    objectiveType: 'UNLOCK_PORTAL',
                    targetId: String(portalId),
                    delta: 1,
                    manifest,
                  }).catch(() => {});
                  if (portal) {
                    revealPortalFogForPlayer(String(pid), rm.roomMode === 'PVP' ? 'pvp' : 'coop', mapId, portal.posX, portal.posZ, fogR).catch(() => {});
                  }
                }
              }
            },
            onMobKilled: (rm, mobId, attackerId) => {
              const killer = attackerId ? rm.players.get(attackerId) : null;
              const pid = killer?.profileId || killer?.userId;
              if (!pid) return;
              const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
              npcsStoresEventsStore.recordEventProgress({
                playerId: String(pid),
                objectiveType: 'KILL_MOB',
                targetId: mobId ? String(mobId) : null,
                delta: 1,
                manifest,
              }).catch(() => {});
            },
            onBossKilled: (rm, bossId) => {
              const manifest = releaseEngine.getActiveRelease()?.manifest ?? null;
              for (const member of rm.players.values()) {
                const pid = member.profileId || member.userId;
                if (!pid) continue;
                npcsStoresEventsStore.recordEventProgress({
                  playerId: String(pid),
                  objectiveType: 'KILL_BOSS',
                  targetId: bossId ? String(bossId) : null,
                  delta: 1,
                  manifest,
                }).catch(() => {});
              }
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
          const deathCauseI18n = killer
            ? { vi: `Bị ${killer.name} hạ gục`, en: `Defeated by ${killer.name}` }
            : cause === 'FOG'
            ? { vi: 'Sương Mù Độc', en: 'Toxic Fog' }
            : { vi: 'Quái vật', en: 'Monster' };
          victim.deathCause = clientDeathCause ?? deathCauseI18n.vi;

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

          const assistSuffix = assistNames.length ? ` (+${assistNames.join(', ')})` : '';
          const killTextI18n = killer
            ? {
                vi: `${killer.name} đã hạ gục ${victim.name}${assistSuffix}`,
                en: `${killer.name} eliminated ${victim.name}${assistSuffix}`,
              }
            : cause === 'FOG'
            ? {
                vi: `${victim.name} đã gục ngã trong Sương Mù Độc`,
                en: `${victim.name} fell to the Toxic Fog`,
              }
            : {
                vi: `${victim.name} đã bị quái vật hạ gục`,
                en: `${victim.name} was defeated by a monster`,
              };
          const killText = killTextI18n.vi;

          const leaderboard = buildLeaderboard(room);
          broadcastRoom(room, {
            type: 'PVP_KILL_EVENT',
            victimId: victim.id,
            killerId: killer?.id ?? null,
            victimLevel: victim.level,
            killText,
            killTextI18n,
            deathCauseI18n,
            leaderboard,
            room: serializeRoom(room),
          });

          checkPvpWinner(room);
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
          if (typeof msg.mapId === 'string' && msg.mapId.trim()) {
            member.mapId = msg.mapId.trim();
          } else if (!member.mapId) {
            member.mapId = room.activeMapId || (room.roomMode === 'PVP' ? 'map_sunlit_arena' : 'map_meadows_edge');
          }
          if (Array.isArray(msg.velocity) && msg.velocity.length >= 2) {
            member.vx = Number(msg.velocity[0]) || 0;
            member.vz = Number(msg.velocity[1]) || 0;
          }
          if (typeof msg.yaw === 'number' && Number.isFinite(msg.yaw)) {
            member.yaw = msg.yaw;
          }
          if (typeof msg.playerState === 'string') member.playerState = msg.playerState;
          member.isDowned = Boolean(msg.isDowned);
          member.inForge = Boolean(msg.inForge);
          member.inStealth = Boolean(msg.inStealth);

          const prevLv = member.level;
          if (typeof msg.hp === 'number') member.hp = msg.hp;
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

          broadcastRoom(
            room,
            {
              type: 'PLAYER_STATE',
              playerId: client.id,
              name: member.name,
              cloakColor: member.cloakColor,
              position: msg.position,
              velocity: msg.velocity,
              yaw: msg.yaw,
              playerState: msg.playerState,
              hp: member.hp,
              maxHp: member.maxHp,
              level: member.level,
              meleeColor: msg.meleeColor,
              meleeType: msg.meleeType,
              meleeRarity: msg.meleeRarity,
              bowColor: msg.bowColor,
              isAttacking: msg.isAttacking,
              usingBow: msg.usingBow,
              isDodging: msg.isDodging,
              comboStep: msg.comboStep,
              hurtFlash: msg.hurtFlash,
              stealthBroken: msg.stealthBroken,
              inStealth: member.inStealth,
              isSpawnProtected: Boolean(msg.isSpawnProtected),
              isDowned: Boolean(msg.isDowned),
              downedRemainingSec: Number(msg.downedRemainingSec ?? 0),
              isRooted: Boolean(msg.isRooted),
              hasWindBuff: Boolean(msg.hasWindBuff),
              torchActive: Boolean(msg.torchActive),
              inForge: Boolean(msg.inForge),
              damageDealt: member.damageDealt ?? 0,
              damageTaken: member.damageTaken ?? 0,
              healingDone: member.healingDone ?? 0,
              deaths: member.deaths ?? 0,
              deathCause: member.deathCause ?? null,
              alive: member.alive,
            },
            client.id,
            { droppable: true }
          );
          break;
        }

        case 'WORLD_SNAPSHOT': {
          // Fallback path if JSON key order wasn't {"type":"WORLD_SNAPSHOT"...}
          if (!client.roomCode) break;
          if (!allowRate(client.rate, 'wsnap', 18, 1000, now)) break;
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id) break;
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
            if (msg.event === 'STAMINA_ACTION') {
              room.sim.handlePlayerStaminaEvent(client.id, p, now);
              break;
            }
            if (msg.event === 'CHARACTER_SELECT') {
              room.sim.getOrCreatePlayerStamina(client.id, p.baseStats, p.staminaAnimationRules);
              if (Array.isArray(p.durableItems)) {
                room.sim.syncPlayerDurabilityMap(client.id, p.durableItems);
              }
              broadcastRoom(
                room,
                {
                  type: 'GAME_EVENT',
                  senderId: client.id,
                  event: 'CHARACTER_SELECT',
                  payload: { characterId: p.characterId, defaultSkinId: p.defaultSkinId || null },
                },
                client.id
              );
              break;
            }
            if (msg.event === 'USE_WEAPON_DURABILITY') {
              room.sim.deductPlayerWeaponDurability(client.id, p);
              break;
            }
            if (msg.event === 'DROP_ITEM') {
              room.sim.spawnPlayerDrop(client.id, p);
              break;
            }
            if (msg.event === 'EMOTE') {
              broadcastRoom(
                room,
                {
                  type: 'GAME_EVENT',
                  senderId: client.id,
                  event: 'EMOTE',
                  payload: { emoteKey: String(p.emoteKey || 'emote_wave').slice(0, 48), timestamp: now },
                },
                client.id
              );
              break;
            }
            if ((msg.event === 'LOOT_PICKUP' || msg.event === 'PICKUP_DROP') && p.itemId) {
              const claimRes = room.sim.claimLootItemAtomic(
                client.id,
                String(p.itemId),
                p.inventorySnapshot || p.inventory || null
              );
              if (!claimRes.ok) {
                if (claimRes.reason === 'INVENTORY_FULL') {
                  sendJson(ws, {
                    type: 'GAME_EVENT',
                    senderId: 'SERVER',
                    event: 'PICKUP_REJECTED',
                    payload: {
                      itemId: String(p.itemId),
                      reason: 'INVENTORY_FULL',
                      toast: claimRes.toast,
                    },
                  });
                } else {
                  sendJson(ws, {
                    type: 'GAME_EVENT',
                    senderId: 'SERVER',
                    event: 'LOOT_REMOVED',
                    payload: { itemId: String(p.itemId) },
                  });
                }
                break;
              }
              sendJson(ws, {
                type: 'GAME_EVENT',
                senderId: 'SERVER',
                event: 'PICKUP_GRANTED',
                payload: { item: claimRes.item },
              });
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
            if (msg.event === 'SPAWN_AIRDROP' && room.roomMode === 'PVP') {
              if (client.id === room.hostId) {
                room.sim.spawnPvpAirdrop(now, {
                  id: p.id,
                  x: p.x,
                  z: p.z,
                });
              }
              break;
            }
            if ((msg.event === 'OPEN_CHEST' || msg.event === 'OPEN_AIRDROP') && (p.chestInstanceId || p.airdropId)) {
              const cid = String(p.chestInstanceId || p.airdropId);
              const openRes = room.sim.openWorldChest(client.id, cid, now);
              sendJson(ws, {
                type: 'GAME_EVENT',
                senderId: 'SERVER',
                event: 'CHEST_OPEN_RESULT',
                payload: {
                  ok: openRes.ok,
                  reason: openRes.reason || null,
                  chestInstanceId: cid,
                  dropCount: openRes.drops?.length || 0,
                  drops: openRes.drops || [],
                },
              });
              break;
            }
            if ((msg.event === 'ACTIVATE_PORTAL' || msg.event === 'TELEPORT_PORTAL') && p.portalId) {
              const portalRes = room.sim.usePortal(client.id, String(p.portalId), {
                targetPortalId: p.targetPortalId ? String(p.targetPortalId) : null,
              });
              if (portalRes.ok) {
                const member = room.players.get(client.id);
                const pid = member?.profileId || member?.userId || (p.playerId ? String(p.playerId) : null);
                if (pid) {
                  characterItemsStore.grantPlayerUnlock(String(pid), 'PORTAL', String(portalRes.portalId), 'PORTAL_ACTIVATE').catch(() => {});
                  revealPortalFogForPlayer(
                    String(pid),
                    room.roomMode === 'PVP' ? 'pvp' : 'coop',
                    portalRes.destMapId || portalRes.sourceMapId,
                    portalRes.teleported || portalRes.mode === 'FIXED_DESTINATION' ? portalRes.destX : portalRes.sourceX,
                    portalRes.teleported || portalRes.mode === 'FIXED_DESTINATION' ? portalRes.destZ : portalRes.sourceZ,
                    portalRes.fogRevealRadius
                  ).catch(() => {});
                }
              }
              sendJson(ws, {
                type: 'GAME_EVENT',
                senderId: 'SERVER',
                event: 'PORTAL_RESULT',
                payload: portalRes,
              });
              break;
            }
            if (msg.event === 'NPC_INTERACT_START' && p.placementId) {
              const resNpc = room.sim.interactNpcStart(client.id, String(p.placementId));
              sendJson(ws, {
                type: 'GAME_EVENT',
                senderId: 'SERVER',
                event: 'NPC_INTERACT_ACK',
                payload: { ok: resNpc.ok, placementId: String(p.placementId) },
              });
              break;
            }
            if (msg.event === 'NPC_INTERACT_END') {
              room.sim.interactNpcEnd(client.id, p.placementId ? String(p.placementId) : null);
              break;
            }
            if (msg.event === 'NPC_ATTACK_ATTEMPT' && (p.placementId || p.npcId)) {
              const dmgRes = room.sim.applyNpcDamage(String(p.placementId || p.npcId), Number(p.damage || 0));
              sendJson(ws, {
                type: 'GAME_EVENT',
                senderId: 'SERVER',
                event: 'NPC_DAMAGE_RESULT',
                payload: dmgRes,
              });
              break;
            }
            if (msg.event === 'PLAYER_DAMAGED') {
              room.sim.notifyPlayerDamaged(client.id);
              break;
            }
            if (msg.event === 'QUERY_PLAYER_CONTEXT') {
              const member = room.players.get(client.id);
              const pMapId = member?.mapId || 'map_meadows_edge';
              const mapDef = room.sim._mapsById?.get(String(pMapId)) || null;
              const visibleBosses = room.sim.getVisibleBossesForPlayer(member).map((b) => ({
                id: b.id,
                name: b.name,
                mapId: b.mapId,
                hp: b.hp,
                maxHp: b.maxHp,
                phase: b.phase,
              }));
              sendJson(ws, {
                type: 'GAME_EVENT',
                senderId: 'SERVER',
                event: 'PLAYER_CONTEXT',
                payload: {
                  playerId: client.id,
                  mapId: pMapId,
                  themeConfig: mapDef?.themeConfig || {},
                  bgm: mapDef?.themeConfig?.bgm || mapDef?.slug || pMapId,
                  visibleBosses,
                },
              });
              break;
            }
          }

          if (msg.event === 'PVP_HIT_PLAYER' && msg.targetId) {
            const targetMember = room.players.get(String(msg.targetId));
            if (targetMember && targetMember.id !== client.id) {
              if (
                room.roomMode === 'PVP' &&
                targetMember.spawnProtectionUntil &&
                now < targetMember.spawnProtectionUntil
              ) {
                sendJson(ws, {
                  type: 'GAME_EVENT',
                  senderId: 'SERVER',
                  event: 'PVP_HIT_BLOCKED',
                  payload: {
                    reason: 'SPAWN_PROTECTION',
                    targetId: targetMember.id,
                    remainingMs: Math.max(0, targetMember.spawnProtectionUntil - now),
                  },
                });
                break;
              }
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
