import crypto from 'node:crypto';
import pg from 'pg';

const { Pool, Client } = pg;

const SESSION_TTL_DAYS = 30;
const SESSION_CACHE_TTL_MS = 10000;
const sessionCache = new Map();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.startsWith('scrypt:')) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function normalizeUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase();
}

function isValidUsername(u) {
  return /^[a-z0-9_]{3,20}$/.test(u);
}

const DEFAULT_DB_NAME = process.env.PGDATABASE || 'lumina_game';
const PG_HOST = process.env.PGHOST || '127.0.0.1';
const PG_PORT = Number(process.env.PGPORT || 5432);
const PG_USER = process.env.PGUSER || process.env.USER || 'postgres';
const PG_PASSWORD = process.env.PGPASSWORD || undefined;
const PG_POOL_MAX = Math.max(4, Math.min(50, Number(process.env.PGPOOL_MAX || 20)));

let pool = null;
let dbReady = false;
let dbLastError = null;

// Short TTL in-memory read cache so hundreds of concurrent lobby clients share 1 SQL query
const readCache = new Map();
const CACHE_TTL_MS = 5000;

// Batched write-behind buffer for room chat logs (1 bulk INSERT every 2s instead of 1 query/message)
const chatWriteQueue = [];
const CHAT_FLUSH_INTERVAL_MS = 2000;
const CHAT_MAX_QUEUE = 500;
let chatFlushTimer = null;

function getCached(key) {
  const entry = readCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    readCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs = CACHE_TTL_MS) {
  readCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function invalidateDbReadCache() {
  readCache.clear();
}

function getPoolConfig(database = DEFAULT_DB_NAME) {
  if (process.env.DATABASE_URL) {
    const url = process.env.DATABASE_URL;
    const needsSsl =
      process.env.PGSSL === 'true' ||
      /sslmode=(require|verify-ca|verify-full)/i.test(url) ||
      /neon\.tech|supabase\.co|aivencloud\.com|render\.com/i.test(url);
    return {
      connectionString: url,
      max: PG_POOL_MAX,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    };
  }
  return {
    host: PG_HOST,
    port: PG_PORT,
    user: PG_USER,
    password: PG_PASSWORD,
    database,
    max: PG_POOL_MAX,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 4500,
  };
}

/**
 * Ensures the target local PostgreSQL database exists when not using an external managed DATABASE_URL.
 */
async function ensureLocalDatabaseExists() {
  if (process.env.DATABASE_URL) return;
  const safeName = DEFAULT_DB_NAME.replace(/[^a-zA-Z0-9_]/g, '');
  if (!safeName) return;

  const adminClient = new Client({
    host: PG_HOST,
    port: PG_PORT,
    user: PG_USER,
    password: PG_PASSWORD,
    database: 'postgres',
    connectionTimeoutMillis: 4000,
  });

  try {
    await adminClient.connect();
    const res = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [safeName]
    );
    if (res.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${safeName}"`);
      console.log(`[Lumina DB] Created local PostgreSQL database "${safeName}"`);
    }
  } finally {
    await adminClient.end().catch(() => {});
  }
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS players (
  profile_id TEXT PRIMARY KEY,
  username TEXT UNIQUE,
  password_hash TEXT,
  display_name TEXT NOT NULL,
  cloak_color TEXT NOT NULL DEFAULT '#b83227',
  language TEXT NOT NULL DEFAULT 'vi',
  matches_played INT NOT NULL DEFAULT 0,
  pvp_wins INT NOT NULL DEFAULT 0,
  coop_wins INT NOT NULL DEFAULT 0,
  solo_wins INT NOT NULL DEFAULT 0,
  total_kills INT NOT NULL DEFAULT 0,
  total_deaths INT NOT NULL DEFAULT 0,
  total_assists INT NOT NULL DEFAULT 0,
  total_mob_kills INT NOT NULL DEFAULT 0,
  total_damage_dealt BIGINT NOT NULL DEFAULT 0,
  total_damage_taken BIGINT NOT NULL DEFAULT 0,
  total_healing_done BIGINT NOT NULL DEFAULT 0,
  highest_level INT NOT NULL DEFAULT 1,
  best_score INT NOT NULL DEFAULT 0,
  last_login_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE players ADD COLUMN IF NOT EXISTS username TEXT UNIQUE;
ALTER TABLE players ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE players ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES players(profile_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
  id BIGSERIAL PRIMARY KEY,
  room_code TEXT,
  mode TEXT NOT NULL,
  difficulty_preset TEXT NOT NULL DEFAULT 'NORMAL',
  player_count INT NOT NULL DEFAULT 1,
  winner_name TEXT,
  victory BOOLEAN NOT NULL DEFAULT FALSE,
  duration_sec INT NOT NULL DEFAULT 0,
  ended_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS match_participants (
  id BIGSERIAL PRIMARY KEY,
  match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  profile_id TEXT REFERENCES players(profile_id) ON DELETE SET NULL,
  player_name TEXT NOT NULL,
  cloak_color TEXT NOT NULL DEFAULT '#b83227',
  level INT NOT NULL DEFAULT 1,
  kills INT NOT NULL DEFAULT 0,
  deaths INT NOT NULL DEFAULT 0,
  assists INT NOT NULL DEFAULT 0,
  mob_kills INT NOT NULL DEFAULT 0,
  damage_dealt INT NOT NULL DEFAULT 0,
  damage_taken INT NOT NULL DEFAULT 0,
  healing_done INT NOT NULL DEFAULT 0,
  placement INT,
  death_cause TEXT,
  won BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS room_chat_logs (
  id BIGSERIAL PRIMARY KEY,
  room_code TEXT NOT NULL,
  profile_id TEXT,
  sender_name TEXT NOT NULL,
  cloak_color TEXT NOT NULL DEFAULT '#fbbf24',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS active_rooms (
  room_code TEXT PRIMARY KEY,
  host_name TEXT NOT NULL,
  room_mode TEXT NOT NULL,
  difficulty_preset TEXT NOT NULL DEFAULT 'NORMAL',
  player_count INT NOT NULL DEFAULT 1,
  started BOOLEAN NOT NULL DEFAULT FALSE,
  match_ended BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_players_rank
  ON players (pvp_wins DESC, coop_wins DESC, total_kills DESC, total_damage_dealt DESC);
CREATE INDEX IF NOT EXISTS idx_matches_ended
  ON matches (ended_at DESC);
CREATE INDEX IF NOT EXISTS idx_match_participants_profile
  ON match_participants (profile_id, match_id DESC);
CREATE INDEX IF NOT EXISTS idx_chat_room_created
  ON room_chat_logs (room_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_profile
  ON user_sessions (profile_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires
  ON user_sessions (expires_at);
`;

async function flushChatWriteQueue() {
  if (!dbReady || !pool || chatWriteQueue.length === 0) return;
  const batch = chatWriteQueue.splice(0, 100);
  const values = [];
  const placeholders = [];
  for (let i = 0; i < batch.length; i++) {
    const row = batch[i];
    const base = i * 5;
    placeholders.push(`($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`);
    values.push(row.roomCode, row.profileId, row.senderName, row.cloakColor, row.message);
  }
  try {
    await pool.query(
      `INSERT INTO room_chat_logs (room_code, profile_id, sender_name, cloak_color, message)
       VALUES ${placeholders.join(', ')}`,
      values
    );
  } catch (err) {
    console.warn('[Lumina DB] Chat batch flush failed:', err.message);
  }
}

export async function initDatabase() {
  try {
    await ensureLocalDatabaseExists();
    pool = new Pool(getPoolConfig(DEFAULT_DB_NAME));
    pool.on('error', (err) => {
      dbLastError = err.message;
      console.warn('[Lumina DB] Pool error:', err.message);
    });

    await pool.query('SELECT 1');
    await pool.query(SCHEMA_SQL);
    // Clear any stale active_rooms left over from a previous server crash/restart
    await pool.query('DELETE FROM active_rooms').catch(() => {});
    dbReady = true;
    dbLastError = null;

    if (!chatFlushTimer) {
      chatFlushTimer = setInterval(() => {
        void flushChatWriteQueue();
      }, CHAT_FLUSH_INTERVAL_MS);
      chatFlushTimer.unref?.();
    }

    console.log(
      `[Lumina DB] PostgreSQL connected (${process.env.DATABASE_URL ? 'DATABASE_URL' : `${PG_HOST}:${PG_PORT}/${DEFAULT_DB_NAME}`}, pool max=${PG_POOL_MAX})`
    );
    return true;
  } catch (err) {
    dbReady = false;
    dbLastError = err instanceof Error ? err.message : String(err);
    console.warn(
      `[Lumina DB] PostgreSQL unavailable (${dbLastError}) — running in pure in-memory fallback mode.`
    );
    return false;
  }
}

export function getDbStatus() {
  return {
    connected: dbReady,
    database: process.env.DATABASE_URL ? 'DATABASE_URL' : DEFAULT_DB_NAME,
    poolTotal: pool ? pool.totalCount : 0,
    poolIdle: pool ? pool.idleCount : 0,
    poolWaiting: pool ? pool.waitingCount : 0,
    lastError: dbLastError,
  };
}

export function sanitizeProfileId(raw) {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48);
  return clean.length >= 6 ? clean : null;
}

export async function upsertPlayerProfile({
  profileId,
  displayName,
  cloakColor = '#b83227',
  language = 'vi',
}) {
  const pid = sanitizeProfileId(profileId);
  if (!dbReady || !pool || !pid) return null;
  const cleanName = String(displayName || 'Warden').trim().slice(0, 20) || 'Warden';
  const cleanCloak = String(cloakColor || '#b83227').slice(0, 16);
  const cleanLang = language === 'en' ? 'en' : 'vi';

  try {
    const res = await pool.query(
      `INSERT INTO players (profile_id, display_name, cloak_color, language, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (profile_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         cloak_color = EXCLUDED.cloak_color,
         language = EXCLUDED.language,
         updated_at = NOW()
       RETURNING *`,
      [pid, cleanName, cleanCloak, cleanLang]
    );
    const formatted = formatPlayerRow(res.rows[0]);
    invalidateSessionCacheForProfile(pid);
    invalidateDbReadCache();
    return formatted;
  } catch (err) {
    console.warn('[Lumina DB] upsertPlayerProfile failed:', err.message);
    return null;
  }
}

function formatPlayerRow(r) {
  if (!r) return null;
  return {
    profileId: r.profile_id,
    username: r.username || null,
    isRegistered: Boolean(r.username),
    displayName: r.display_name,
    cloakColor: r.cloak_color,
    language: r.language,
    matchesPlayed: Number(r.matches_played || 0),
    pvpWins: Number(r.pvp_wins || 0),
    coopWins: Number(r.coop_wins || 0),
    soloWins: Number(r.solo_wins || 0),
    totalKills: Number(r.total_kills || 0),
    totalDeaths: Number(r.total_deaths || 0),
    totalAssists: Number(r.total_assists || 0),
    totalMobKills: Number(r.total_mob_kills || 0),
    totalDamageDealt: Number(r.total_damage_dealt || 0),
    totalDamageTaken: Number(r.total_damage_taken || 0),
    totalHealingDone: Number(r.total_healing_done || 0),
    highestLevel: Number(r.highest_level || 1),
    bestScore: Number(r.best_score || 0),
    lastLoginAt: r.last_login_at || null,
    updatedAt: r.updated_at,
  };
}

async function createSessionForProfile(clientOrPool, profileId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await clientOrPool.query(
    `INSERT INTO user_sessions (token_hash, profile_id, expires_at)
     VALUES ($1, $2, $3)`,
    [tokenHash, profileId, expiresAt]
  );
  // Keep at most 10 active sessions per user & prune expired tokens lazily
  await clientOrPool
    .query(
      `DELETE FROM user_sessions
       WHERE expires_at <= NOW()
          OR token_hash IN (
            SELECT token_hash FROM user_sessions
            WHERE profile_id = $1
            ORDER BY created_at DESC
            OFFSET 10
          )`,
      [profileId]
    )
    .catch(() => {});
  return rawToken;
}

export async function registerUser({
  username,
  password,
  displayName,
  cloakColor = '#b83227',
  language = 'vi',
  guestProfileId = null,
}) {
  if (!dbReady || !pool) {
    return { ok: false, code: 'DB_OFFLINE', error: 'PostgreSQL chưa sẵn sàng.' };
  }
  const normUser = normalizeUsername(username);
  if (!isValidUsername(normUser)) {
    return {
      ok: false,
      code: 'INVALID_USERNAME',
      error: 'Tên đăng nhập phải từ 3–20 ký tự (chữ thường, số hoặc dấu _).',
    };
  }
  const rawPass = String(password || '');
  if (rawPass.length < 6 || rawPass.length > 72) {
    return {
      ok: false,
      code: 'WEAK_PASSWORD',
      error: 'Mật khẩu phải có từ 6 đến 72 ký tự.',
    };
  }
  const cleanName = String(displayName || normUser).trim().slice(0, 20) || normUser;
  const cleanCloak = String(cloakColor || '#b83227').slice(0, 16);
  const cleanLang = language === 'en' ? 'en' : 'vi';
  const passHash = hashPassword(rawPass);
  const guestPid = sanitizeProfileId(guestProfileId);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT 1 FROM players WHERE username = $1', [normUser]);
    if (existing.rowCount > 0) {
      await client.query('ROLLBACK');
      return {
        ok: false,
        code: 'USERNAME_TAKEN',
        error: `Tên đăng nhập "${normUser}" đã được sử dụng!`,
      };
    }

    // If the browser already played as a guest, upgrade that guest profile so all past matches stay linked!
    let playerRow = null;
    if (guestPid) {
      const guestCheck = await client.query(
        'SELECT profile_id FROM players WHERE profile_id = $1 AND username IS NULL',
        [guestPid]
      );
      if (guestCheck.rowCount > 0) {
        const up = await client.query(
          `UPDATE players
           SET username = $2,
               password_hash = $3,
               display_name = $4,
               cloak_color = $5,
               language = $6,
               last_login_at = NOW(),
               updated_at = NOW()
           WHERE profile_id = $1
           RETURNING *`,
          [guestPid, normUser, passHash, cleanName, cleanCloak, cleanLang]
        );
        playerRow = up.rows[0];
      }
    }

    if (!playerRow) {
      const newProfileId = `u_${crypto.randomBytes(10).toString('hex')}`;
      const ins = await client.query(
        `INSERT INTO players (
           profile_id, username, password_hash, display_name, cloak_color, language, last_login_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
         RETURNING *`,
        [newProfileId, normUser, passHash, cleanName, cleanCloak, cleanLang]
      );
      playerRow = ins.rows[0];
    }

    const token = await createSessionForProfile(client, playerRow.profile_id);
    await client.query('COMMIT');
    invalidateDbReadCache();
    return {
      ok: true,
      token,
      user: formatPlayerRow(playerRow),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err && err.code === '23505') {
      return {
        ok: false,
        code: 'USERNAME_TAKEN',
        error: `Tên đăng nhập "${normUser}" đã tồn tại!`,
      };
    }
    console.warn('[Lumina DB] registerUser failed:', err.message);
    return { ok: false, code: 'SERVER_ERROR', error: 'Không thể đăng ký lúc này.' };
  } finally {
    client.release();
  }
}

export async function loginUser({ username, password }) {
  if (!dbReady || !pool) {
    return { ok: false, code: 'DB_OFFLINE', error: 'PostgreSQL chưa sẵn sàng.' };
  }
  const normUser = normalizeUsername(username);
  const rawPass = String(password || '');
  if (!normUser || !rawPass) {
    return {
      ok: false,
      code: 'INVALID_CREDENTIALS',
      error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.',
    };
  }

  try {
    const res = await pool.query('SELECT * FROM players WHERE username = $1', [normUser]);
    if (res.rowCount === 0 || !verifyPassword(rawPass, res.rows[0].password_hash)) {
      return {
        ok: false,
        code: 'INVALID_CREDENTIALS',
        error: 'Sai tên đăng nhập hoặc mật khẩu!',
      };
    }
    const row = res.rows[0];
    await pool.query('UPDATE players SET last_login_at = NOW() WHERE profile_id = $1', [
      row.profile_id,
    ]);
    const token = await createSessionForProfile(pool, row.profile_id);
    return {
      ok: true,
      token,
      user: formatPlayerRow({ ...row, last_login_at: new Date().toISOString() }),
    };
  } catch (err) {
    console.warn('[Lumina DB] loginUser failed:', err.message);
    return { ok: false, code: 'SERVER_ERROR', error: 'Không thể đăng nhập lúc này.' };
  }
}

export async function getUserBySessionToken(rawToken) {
  if (!dbReady || !pool || !rawToken || typeof rawToken !== 'string') return null;
  const clean = rawToken.trim();
  if (clean.length < 32 || clean.length > 128) return null;
  const tokenHash = hashSessionToken(clean);

  const cached = sessionCache.get(tokenHash);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.user;
  }

  try {
    const res = await pool.query(
      `SELECT p.*
       FROM user_sessions s
       JOIN players p ON p.profile_id = s.profile_id
       WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
      [tokenHash]
    );
    if (res.rowCount === 0) {
      sessionCache.delete(tokenHash);
      return null;
    }
    const user = formatPlayerRow(res.rows[0]);
    sessionCache.set(tokenHash, { user, expiresAt: Date.now() + SESSION_CACHE_TTL_MS });
    return user;
  } catch {
    return null;
  }
}

export async function logoutSession(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return;
  const tokenHash = hashSessionToken(rawToken.trim());
  sessionCache.delete(tokenHash);
  if (!dbReady || !pool) return;
  try {
    await pool.query('DELETE FROM user_sessions WHERE token_hash = $1', [tokenHash]);
  } catch {
    // ignore
  }
}

export function invalidateSessionCacheForProfile(profileId) {
  for (const [key, entry] of sessionCache.entries()) {
    if (entry.user?.profileId === profileId) {
      sessionCache.delete(key);
    }
  }
}

/**
 * Queues a chat message for batched async persistence (0ms impact on real-time WS broadcast).
 */
export function queueChatLog({ roomCode, profileId, senderName, cloakColor, message }) {
  if (!dbReady) return;
  if (chatWriteQueue.length >= CHAT_MAX_QUEUE) {
    chatWriteQueue.shift();
  }
  chatWriteQueue.push({
    roomCode: String(roomCode || '').slice(0, 12),
    profileId: sanitizeProfileId(profileId),
    senderName: String(senderName || 'Warden').slice(0, 20),
    cloakColor: String(cloakColor || '#fbbf24').slice(0, 16),
    message: String(message || '').slice(0, 140),
  });
}

export async function getRecentRoomChat(roomCode, limit = 25) {
  if (!dbReady || !pool) return [];
  const safeLimit = Math.max(1, Math.min(50, Number(limit || 25)));
  try {
    const res = await pool.query(
      `SELECT id, profile_id, sender_name, cloak_color, message, created_at
       FROM room_chat_logs
       WHERE room_code = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [String(roomCode || '').slice(0, 12), safeLimit]
    );
    return res.rows.reverse().map((r) => ({
      id: `db-chat-${r.id}`,
      senderId: r.profile_id || `hist-${r.id}`,
      senderName: r.sender_name,
      cloakColor: r.cloak_color,
      text: r.message,
      createdAt: new Date(r.created_at).getTime(),
    }));
  } catch {
    return [];
  }
}

/**
 * Persists a finished Solo / Co-op / PvP match and atomically updates all participant career stats.
 * Runs inside a single short transaction off the WebSocket hot path.
 */
export async function recordCompletedMatch({
  roomCode = null,
  mode,
  difficultyPreset = 'NORMAL',
  winnerName = null,
  victory = false,
  durationSec = 0,
  participants = [],
}) {
  if (!dbReady || !pool || participants.length === 0) return null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const matchRes = await client.query(
      `INSERT INTO matches (room_code, mode, difficulty_preset, player_count, winner_name, victory, duration_sec)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        roomCode ? String(roomCode).slice(0, 12) : null,
        String(mode || 'SOLO').slice(0, 10),
        String(difficultyPreset || 'NORMAL').slice(0, 16),
        participants.length,
        winnerName ? String(winnerName).slice(0, 24) : null,
        Boolean(victory),
        Math.max(0, Math.round(Number(durationSec || 0))),
      ]
    );
    const matchId = matchRes.rows[0].id;

    for (const p of participants) {
      const pid = sanitizeProfileId(p.profileId);
      const name = String(p.name || 'Warden').trim().slice(0, 20) || 'Warden';
      const cloak = String(p.cloakColor || '#b83227').slice(0, 16);
      const level = Math.max(1, Math.round(Number(p.level || 1)));
      const kills = Math.max(0, Math.round(Number(p.kills || 0)));
      const deaths = Math.max(0, Math.round(Number(p.deaths || 0)));
      const assists = Math.max(0, Math.round(Number(p.assists || 0)));
      const mobKills = Math.max(0, Math.round(Number(p.mobKills || 0)));
      const dmgDealt = Math.max(0, Math.round(Number(p.damageDealt || 0)));
      const dmgTaken = Math.max(0, Math.round(Number(p.damageTaken || 0)));
      const healing = Math.max(0, Math.round(Number(p.healingDone || 0)));
      const placement = typeof p.placement === 'number' ? Math.round(p.placement) : null;
      const deathCause = p.deathCause ? String(p.deathCause).slice(0, 80) : null;
      const won = Boolean(p.won);

      const score =
        kills * 150 +
        assists * 50 +
        mobKills * 15 +
        Math.round(dmgDealt / 25) +
        (won ? 300 : 0);

      if (pid) {
        await client.query(
          `INSERT INTO players (
             profile_id, display_name, cloak_color,
             matches_played, pvp_wins, coop_wins, solo_wins,
             total_kills, total_deaths, total_assists, total_mob_kills,
             total_damage_dealt, total_damage_taken, total_healing_done,
             highest_level, best_score, updated_at
           )
           VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW())
           ON CONFLICT (profile_id) DO UPDATE SET
             display_name = EXCLUDED.display_name,
             cloak_color = EXCLUDED.cloak_color,
             matches_played = players.matches_played + 1,
             pvp_wins = players.pvp_wins + EXCLUDED.pvp_wins,
             coop_wins = players.coop_wins + EXCLUDED.coop_wins,
             solo_wins = players.solo_wins + EXCLUDED.solo_wins,
             total_kills = players.total_kills + EXCLUDED.total_kills,
             total_deaths = players.total_deaths + EXCLUDED.total_deaths,
             total_assists = players.total_assists + EXCLUDED.total_assists,
             total_mob_kills = players.total_mob_kills + EXCLUDED.total_mob_kills,
             total_damage_dealt = players.total_damage_dealt + EXCLUDED.total_damage_dealt,
             total_damage_taken = players.total_damage_taken + EXCLUDED.total_damage_taken,
             total_healing_done = players.total_healing_done + EXCLUDED.total_healing_done,
             highest_level = GREATEST(players.highest_level, EXCLUDED.highest_level),
             best_score = GREATEST(players.best_score, EXCLUDED.best_score),
             updated_at = NOW()`,
          [
            pid,
            name,
            cloak,
            mode === 'PVP' && won ? 1 : 0,
            mode === 'COOP' && won ? 1 : 0,
            mode === 'SOLO' && won ? 1 : 0,
            kills,
            deaths,
            assists,
            mobKills,
            dmgDealt,
            dmgTaken,
            healing,
            level,
            score,
          ]
        );
      }

      await client.query(
        `INSERT INTO match_participants (
           match_id, profile_id, player_name, cloak_color,
           level, kills, deaths, assists, mob_kills,
           damage_dealt, damage_taken, healing_done,
           placement, death_cause, won
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          matchId,
          pid,
          name,
          cloak,
          level,
          kills,
          deaths,
          assists,
          mobKills,
          dmgDealt,
          dmgTaken,
          healing,
          placement,
          deathCause,
          won,
        ]
      );
    }

    await client.query('COMMIT');
    invalidateDbReadCache();
    for (const p of participants) {
      const pid = sanitizeProfileId(p.profileId);
      if (pid) invalidateSessionCacheForProfile(pid);
    }
    return Number(matchId);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn('[Lumina DB] recordCompletedMatch failed:', err.message);
    return null;
  } finally {
    client.release();
  }
}

export async function getLeaderboard(mode = 'ALL', limit = 20) {
  if (!dbReady || !pool) return [];
  const safeMode = ['ALL', 'PVP', 'COOP', 'SOLO'].includes(String(mode).toUpperCase())
    ? String(mode).toUpperCase()
    : 'ALL';
  const safeLimit = Math.max(1, Math.min(50, Number(limit || 20)));
  const cacheKey = `lb:${safeMode}:${safeLimit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  let orderBy = '(pvp_wins + coop_wins + solo_wins) DESC, best_score DESC, total_kills DESC, total_damage_dealt DESC';
  if (safeMode === 'PVP') {
    orderBy = 'pvp_wins DESC, total_kills DESC, total_damage_dealt DESC';
  } else if (safeMode === 'COOP') {
    orderBy = 'coop_wins DESC, total_damage_dealt DESC, total_healing_done DESC';
  } else if (safeMode === 'SOLO') {
    orderBy = 'solo_wins DESC, highest_level DESC, total_mob_kills DESC';
  }

  try {
    const res = await pool.query(
      `SELECT *
       FROM players
       WHERE matches_played > 0
       ORDER BY ${orderBy}
       LIMIT $1`,
      [safeLimit]
    );
    const formatted = res.rows.map(formatPlayerRow);
    setCached(cacheKey, formatted);
    return formatted;
  } catch (err) {
    console.warn('[Lumina DB] getLeaderboard failed:', err.message);
    return [];
  }
}

export async function getRecentMatches({ profileId = null, limit = 15 } = {}) {
  if (!dbReady || !pool) return [];
  const pid = sanitizeProfileId(profileId);
  const safeLimit = Math.max(1, Math.min(30, Number(limit || 15)));
  const cacheKey = `matches:${pid || 'ALL'}:${safeLimit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    const matchRes = pid
      ? await pool.query(
          `SELECT DISTINCT m.*
           FROM matches m
           JOIN match_participants mp ON mp.match_id = m.id
           WHERE mp.profile_id = $1
           ORDER BY m.ended_at DESC
           LIMIT $2`,
          [pid, safeLimit]
        )
      : await pool.query(
          `SELECT *
           FROM matches
           ORDER BY ended_at DESC
           LIMIT $1`,
          [safeLimit]
        );

    if (matchRes.rows.length === 0) {
      setCached(cacheKey, []);
      return [];
    }

    const matchIds = matchRes.rows.map((m) => m.id);
    const partRes = await pool.query(
      `SELECT *
       FROM match_participants
       WHERE match_id = ANY($1::bigint[])
       ORDER BY COALESCE(placement, 99) ASC, damage_dealt DESC`,
      [matchIds]
    );

    const byMatch = new Map();
    for (const row of partRes.rows) {
      const list = byMatch.get(row.match_id) || [];
      list.push({
        profileId: row.profile_id,
        playerName: row.player_name,
        cloakColor: row.cloak_color,
        level: Number(row.level || 1),
        kills: Number(row.kills || 0),
        deaths: Number(row.deaths || 0),
        assists: Number(row.assists || 0),
        mobKills: Number(row.mob_kills || 0),
        damageDealt: Number(row.damage_dealt || 0),
        damageTaken: Number(row.damage_taken || 0),
        healingDone: Number(row.healing_done || 0),
        placement: row.placement !== null ? Number(row.placement) : null,
        deathCause: row.death_cause || null,
        won: Boolean(row.won),
      });
      byMatch.set(row.match_id, list);
    }

    const result = matchRes.rows.map((m) => ({
      id: Number(m.id),
      roomCode: m.room_code,
      mode: m.mode,
      difficultyPreset: m.difficulty_preset,
      playerCount: Number(m.player_count || 1),
      winnerName: m.winner_name,
      victory: Boolean(m.victory),
      durationSec: Number(m.duration_sec || 0),
      endedAt: m.ended_at,
      participants: byMatch.get(m.id) || [],
    }));

    setCached(cacheKey, result);
    return result;
  } catch (err) {
    console.warn('[Lumina DB] getRecentMatches failed:', err.message);
    return [];
  }
}

export async function getPlayerProfile(profileId) {
  const pid = sanitizeProfileId(profileId);
  if (!dbReady || !pool || !pid) return null;
  const cacheKey = `profile:${pid}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  try {
    const res = await pool.query('SELECT * FROM players WHERE profile_id = $1', [pid]);
    if (res.rowCount === 0) return null;
    const formatted = formatPlayerRow(res.rows[0]);
    setCached(cacheKey, formatted);
    return formatted;
  } catch (err) {
    console.warn('[Lumina DB] getPlayerProfile failed:', err.message);
    return null;
  }
}

export async function upsertActiveRoom({
  roomCode,
  hostName,
  roomMode,
  difficultyPreset = 'NORMAL',
  playerCount = 1,
  started = false,
  matchEnded = false,
}) {
  if (!dbReady || !pool || !roomCode) return;
  try {
    await pool.query(
      `INSERT INTO active_rooms (
         room_code, host_name, room_mode, difficulty_preset, player_count, started, match_ended, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (room_code) DO UPDATE SET
         host_name = EXCLUDED.host_name,
         room_mode = EXCLUDED.room_mode,
         difficulty_preset = EXCLUDED.difficulty_preset,
         player_count = EXCLUDED.player_count,
         started = EXCLUDED.started,
         match_ended = EXCLUDED.match_ended,
         updated_at = NOW()`,
      [
        String(roomCode).slice(0, 12),
        String(hostName || 'Warden').slice(0, 20),
        String(roomMode || 'COOP').slice(0, 10),
        String(difficultyPreset || 'NORMAL').slice(0, 16),
        Math.max(0, Math.round(Number(playerCount || 0))),
        Boolean(started),
        Boolean(matchEnded),
      ]
    );
  } catch (err) {
    console.warn('[Lumina DB] upsertActiveRoom failed:', err.message);
  }
}

/**
 * Deletes an empty / finished room from PostgreSQL (active_rooms + transient room_chat_logs)
 * while keeping permanent player career stats & match history intact.
 */
export async function deleteClosedRoomFromDb(roomCode) {
  if (!roomCode) return;
  const code = String(roomCode).slice(0, 12);
  // Drop any queued chat logs for this closed room so they don't get flushed back into DB
  for (let i = chatWriteQueue.length - 1; i >= 0; i--) {
    if (chatWriteQueue[i].roomCode === code) {
      chatWriteQueue.splice(i, 1);
    }
  }
  if (!dbReady || !pool) return;
  try {
    await pool.query('DELETE FROM active_rooms WHERE room_code = $1', [code]);
    await pool.query('DELETE FROM room_chat_logs WHERE room_code = $1', [code]);
  } catch (err) {
    console.warn('[Lumina DB] deleteClosedRoomFromDb failed:', err.message);
  }
}

export async function closeDatabase() {
  if (chatFlushTimer) {
    clearInterval(chatFlushTimer);
    chatFlushTimer = null;
  }
  await flushChatWriteQueue();
  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
    dbReady = false;
  }
}
