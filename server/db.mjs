import './loadEnv.mjs';
import crypto from 'node:crypto';
import pg from 'pg';
import {
  cloneDefaultGameConfig,
  getActiveGameConfig,
  sanitizeGameConfig,
  setActiveGameConfig,
} from './gameConfig.mjs';
import {
  ASSET_CATALOG,
  isValidAssetKey,
  sanitizeSkinTransform,
  validateGlbBuffer,
} from './assetCatalog.mjs';
import {
  cloneDefaultWorldRegionsConfig,
  sanitizeWorldRegionsConfig,
  validateWorldRegionsConfig,
} from '../shared/worldRegions.mjs';
import {
  DEFAULT_SEED_MAP_ASSETS,
  sanitizeMapAssetInput,
} from './mapAssets.mjs';
import {
  DEFAULT_SEED_CREATURE_ASSETS,
  sanitizeCreatureAssetInput,
} from './creatureAssets.mjs';
import {
  BUILTIN_SKILL_DEFINITIONS,
  sanitizeSkillDefinition,
} from '../shared/bossSkillTypes.mjs';
import { inspectGlbBuffer } from './glbInspector.mjs';
import { applyContentSnapshot } from './contentSnapshot.mjs';
import { seedDefaultItemsAndCurrencies } from './itemAssets.mjs';
import { seedDefaultCharactersAndSkins } from './characterAssets.mjs';
import { DEFAULT_SEED_WEATHER_PRESETS } from './weatherPresets.mjs';
import { sanitizeWeatherPreset } from '../shared/weatherTypes.mjs';
import {
  buildBuiltinNpcDefinitions,
  deleteNpcDefinition as dbDeleteNpcDefinition,
  listNpcDefinitions as dbListNpcDefinitions,
  seedBuiltinNpcDefinitions,
  upsertNpcDefinition as dbUpsertNpcDefinition,
} from './npcAssets.mjs';
import { sanitizeNpcDefinition } from '../shared/npcTypes.mjs';

const { Pool, Client } = pg;

const SESSION_TTL_DAYS = 30;
const SESSION_CACHE_TTL_MS = 10000;
const sessionCache = new Map();
const fallbackAdminSessions = new Map();

const ADMIN_SEED_USERNAME = normalizeUsername(process.env.ADMIN_USERNAME || 'admin') || 'admin';
const HAS_EXPLICIT_ADMIN_PASSWORD = Boolean(
  process.env.ADMIN_PASSWORD && String(process.env.ADMIN_PASSWORD).trim().length > 0
);
const ADMIN_SEED_PASSWORD = String(process.env.ADMIN_PASSWORD || 'Admin@123456').trim();
const ADMIN_FALLBACK_PROFILE_ID = 'admin_system_root';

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
ALTER TABLE players ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'USER';
ALTER TABLE players ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE players ADD COLUMN IF NOT EXISTS locked_reason TEXT;
ALTER TABLE players ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ;
ALTER TABLE players ADD COLUMN IF NOT EXISTS force_logout_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS game_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS asset_skin_versions (
  id BIGSERIAL PRIMARY KEY,
  asset_key TEXT NOT NULL,
  version_num INT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  filename TEXT NOT NULL,
  size_bytes INT NOT NULL,
  sha256 TEXT NOT NULL,
  scale REAL NOT NULL DEFAULT 1.0,
  offset_y REAL NOT NULL DEFAULT 0.0,
  rotation_y REAL NOT NULL DEFAULT 0.0,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  data BYTEA NOT NULL,
  uploaded_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (asset_key, version_num)
);

CREATE INDEX IF NOT EXISTS idx_asset_skins_key
  ON asset_skin_versions (asset_key, version_num DESC);
CREATE INDEX IF NOT EXISTS idx_asset_skins_active
  ON asset_skin_versions (asset_key) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS player_open_world_saves (
  profile_id TEXT PRIMARY KEY REFERENCES players(profile_id) ON DELETE CASCADE,
  save_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS world_map_configs (
  id TEXT PRIMARY KEY DEFAULT 'default',
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS asset_blobs (
  sha256 TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL DEFAULT 'model/gltf-binary',
  byte_size INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 5242880),
  filename TEXT NOT NULL DEFAULT 'model.glb',
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE asset_blobs ADD COLUMN IF NOT EXISTS filename TEXT NOT NULL DEFAULT 'model.glb';

CREATE TABLE IF NOT EXISTS map_assets (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  behavior_type TEXT NOT NULL DEFAULT 'DECORATIVE_SOLID',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_model_path TEXT NOT NULL DEFAULT '/models/prop_rock.glb',
  blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  model_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  transform_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  animation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  collider_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  placement_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  behavior_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_map_assets_behavior_type ON map_assets (behavior_type);
CREATE INDEX IF NOT EXISTS idx_map_assets_blob_sha256 ON map_assets (blob_sha256) WHERE blob_sha256 IS NOT NULL;

CREATE TABLE IF NOT EXISTS creature_assets (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL DEFAULT 'MOB',
  tier TEXT NOT NULL DEFAULT 'NORMAL',
  archetype TEXT NOT NULL DEFAULT 'MELEE_SWARM',
  element TEXT NOT NULL DEFAULT 'NONE',
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  title_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_model_path TEXT NOT NULL DEFAULT '/models/enemy_slime.glb',
  blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  model_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  transform_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  animation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  combat_stats_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_behavior_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  skills_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  rewards_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  vfx_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_creature_assets_category ON creature_assets (category);
CREATE INDEX IF NOT EXISTS idx_creature_assets_archetype ON creature_assets (archetype);
CREATE INDEX IF NOT EXISTS idx_creature_assets_blob_sha256 ON creature_assets (blob_sha256) WHERE blob_sha256 IS NOT NULL;

CREATE TABLE IF NOT EXISTS skill_definitions (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  owner_scope TEXT NOT NULL DEFAULT 'BOSS',
  delivery_type TEXT NOT NULL DEFAULT 'AOE_CIRCLE',
  element TEXT NOT NULL DEFAULT 'NONE',
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  targeting_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  timing_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  telegraph_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  presentation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  phase2_override_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE skill_definitions DROP CONSTRAINT IF EXISTS skill_definitions_delivery_type_check;
ALTER TABLE skill_definitions DROP CONSTRAINT IF EXISTS skill_definitions_owner_scope_check;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS owner_scope TEXT NOT NULL DEFAULT 'BOSS';
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS delivery_type TEXT NOT NULL DEFAULT 'AOE_CIRCLE';
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS element TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS targeting_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS timing_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS telegraph_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS payload_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS presentation_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS phase2_override_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS is_builtin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS updated_by TEXT;
ALTER TABLE skill_definitions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
UPDATE skill_definitions SET slug = id WHERE slug IS NULL OR slug = '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_skill_definitions_slug ON skill_definitions (slug);
CREATE INDEX IF NOT EXISTS idx_skill_definitions_owner_scope ON skill_definitions (owner_scope);
CREATE INDEX IF NOT EXISTS idx_skill_definitions_delivery_type ON skill_definitions (delivery_type);

CREATE TABLE IF NOT EXISTS currency_definitions (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  name_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  icon_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  model_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  default_model_path TEXT NOT NULL DEFAULT '',
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS item_definitions (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  item_type TEXT NOT NULL DEFAULT 'CONSUMABLE_HP',
  weapon_class TEXT,
  rarity TEXT NOT NULL DEFAULT 'COMMON',
  name_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  icon_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  model_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  default_model_path TEXT NOT NULL DEFAULT '',
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_item_definitions_type ON item_definitions(item_type);
CREATE INDEX IF NOT EXISTS idx_item_definitions_rarity ON item_definitions(rarity);

ALTER TABLE item_definitions DROP CONSTRAINT IF EXISTS item_definitions_item_type_check;
ALTER TABLE item_definitions DROP CONSTRAINT IF EXISTS item_definitions_weapon_class_check;
ALTER TABLE item_definitions DROP CONSTRAINT IF EXISTS chk_item_durability_unstackable;
ALTER TABLE item_definitions ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE item_definitions ADD COLUMN IF NOT EXISTS name_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE item_definitions ADD COLUMN IF NOT EXISTS description_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE item_definitions ADD COLUMN IF NOT EXISTS icon_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL;
ALTER TABLE item_definitions ADD COLUMN IF NOT EXISTS model_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL;
ALTER TABLE item_definitions ADD COLUMN IF NOT EXISTS default_model_path TEXT NOT NULL DEFAULT '';
ALTER TABLE item_definitions ADD COLUMN IF NOT EXISTS config_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE item_definitions ADD COLUMN IF NOT EXISTS is_builtin BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE item_definitions SET slug = id WHERE slug IS NULL OR slug = '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_item_definitions_slug ON item_definitions (slug);

ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS is_primary BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS name_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS description_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS icon_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL;
ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS model_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL;
ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS default_model_path TEXT NOT NULL DEFAULT '';
ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS config_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE currency_definitions ADD COLUMN IF NOT EXISTS is_builtin BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE currency_definitions SET slug = id WHERE slug IS NULL OR slug = '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_currency_definitions_slug ON currency_definitions (slug);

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

CREATE TABLE IF NOT EXISTS content_sync_state (
  id TEXT PRIMARY KEY DEFAULT 'default',
  applied_snapshot_hash TEXT,
  sync_mode TEXT NOT NULL DEFAULT 'upsert',
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
    // Run idempotent 0009, 0010 & 0011 Characters, Weapons, 4-Skill Kits, Skin VFX & Gender migrations
    try {
      const fsMod = await import('node:fs');
      const pathMod = await import('node:path');
      const urlMod = await import('node:url');
      const migDir = pathMod.join(pathMod.dirname(urlMod.fileURLToPath(import.meta.url)), 'migrations');
      for (const migFile of [
        '0009_characters_skins_skills.sql',
        '0010_character_weapons_and_skin_vfx.sql',
        '0011_character_gender_selection.sql',
      ]) {
        const migPath = pathMod.join(migDir, migFile);
        if (fsMod.existsSync(migPath)) {
          await pool.query(fsMod.readFileSync(migPath, 'utf8'));
        }
      }
    } catch (migErr) {
      console.warn('[Lumina DB] Migration 0009/0010 warning:', migErr instanceof Error ? migErr.message : migErr);
    }
    // Clear any stale active_rooms left over from a previous server crash/restart
    await pool.query('DELETE FROM active_rooms').catch(() => {});
    dbReady = true;
    dbLastError = null;

    await ensureAdminAccount();

    const autoSyncRaw = String(process.env.AUTO_SYNC_CONTENT_SNAPSHOT ?? '').trim().toLowerCase();
    const shouldAutoSyncSnapshot =
      autoSyncRaw === 'true' || autoSyncRaw === '1'
        ? true
        : autoSyncRaw === 'false' || autoSyncRaw === '0'
          ? false
          : process.env.NODE_ENV === 'production';

    if (shouldAutoSyncSnapshot) {
      const syncMode = String(process.env.CONTENT_SYNC_MODE || 'upsert').trim().toLowerCase();
      try {
        const syncResult = await applyContentSnapshot(pool, { mode: syncMode });
        if (syncResult.skipped) {
          if (syncResult.reason === 'already_applied') {
            console.log(
              `[Lumina DB] Content snapshot up to date (hash=${String(syncResult.snapshotHash || '').slice(0, 12)}).`
            );
          }
        } else {
          console.log(
            `[Lumina DB] Auto-synced content snapshot (hash=${String(syncResult.snapshotHash || '').slice(0, 12)}, mode=${syncResult.mode}):`,
            JSON.stringify(syncResult.stats)
          );
        }
      } catch (syncErr) {
        console.error(
          '[Lumina DB] Content snapshot auto-sync failed (continuing with existing DB state):',
          syncErr instanceof Error ? syncErr.message : syncErr
        );
      }
    }

    await loadPersistedGameConfig();
    await loadPersistedWorldRegions();
    await seedAndLoadMapAssets();
    await seedAndLoadWeatherPresets();
    await seedAndLoadCreatureAssets();
    await seedAndLoadSkillDefinitions();
    await seedAndLoadNpcDefinitions();
    await seedDefaultItemsAndCurrencies(pool);
    await seedDefaultCharactersAndSkins(pool);
    await loadActiveAssetManifest();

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

export function getDbPool() {
  return dbReady && pool ? pool : null;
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
    role: r.role === 'ADMIN' ? 'ADMIN' : 'USER',
    isLocked: Boolean(r.is_locked),
    lockedReason: r.locked_reason || null,
    lockedAt: r.locked_at || null,
    forceLogoutAt: r.force_logout_at || null,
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
    createdAt: r.created_at || null,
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
    if (row.is_locked) {
      return {
        ok: false,
        code: 'ACCOUNT_LOCKED',
        error: row.locked_reason
          ? `Tài khoản đã bị khóa: ${row.locked_reason}`
          : 'Tài khoản của bạn đã bị khóa bởi Quản trị viên.',
      };
    }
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

export async function loginAdmin({ username, password }) {
  const normUser = normalizeUsername(username);
  const rawPass = String(password || '');
  if (!normUser || !rawPass) {
    return {
      ok: false,
      code: 'INVALID_CREDENTIALS',
      error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu quản trị.',
    };
  }

  // Fallback in-memory admin auth if PostgreSQL is offline during local dev
  if (!dbReady || !pool) {
    if (normUser === ADMIN_SEED_USERNAME && rawPass === ADMIN_SEED_PASSWORD) {
      const token = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashSessionToken(token);
      const adminUser = {
        profileId: ADMIN_FALLBACK_PROFILE_ID,
        username: ADMIN_SEED_USERNAME,
        isRegistered: true,
        role: 'ADMIN',
        isLocked: false,
        lockedReason: null,
        lockedAt: null,
        forceLogoutAt: null,
        displayName: 'Administrator',
        cloakColor: '#d97706',
        language: 'vi',
        matchesPlayed: 0,
        pvpWins: 0,
        coopWins: 0,
        soloWins: 0,
        totalKills: 0,
        totalDeaths: 0,
        totalAssists: 0,
        totalMobKills: 0,
        totalDamageDealt: 0,
        totalDamageTaken: 0,
        totalHealingDone: 0,
        highestLevel: 1,
        bestScore: 0,
        lastLoginAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      fallbackAdminSessions.set(tokenHash, {
        user: adminUser,
        expiresAt: Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
      });
      return { ok: true, token, user: adminUser };
    }
    return {
      ok: false,
      code: 'INVALID_CREDENTIALS',
      error: 'Sai tài khoản hoặc mật khẩu Admin!',
    };
  }

  try {
    const res = await pool.query('SELECT * FROM players WHERE username = $1', [normUser]);
    if (res.rowCount === 0 || !verifyPassword(rawPass, res.rows[0].password_hash)) {
      return {
        ok: false,
        code: 'INVALID_CREDENTIALS',
        error: 'Sai tên đăng nhập hoặc mật khẩu Admin!',
      };
    }
    const row = res.rows[0];
    if (row.role !== 'ADMIN') {
      return {
        ok: false,
        code: 'FORBIDDEN',
        error: 'Tài khoản này không có quyền Quản trị viên (ADMIN).',
      };
    }
    if (row.is_locked) {
      return {
        ok: false,
        code: 'ACCOUNT_LOCKED',
        error: 'Tài khoản quản trị này đang bị khóa.',
      };
    }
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
    console.warn('[Lumina DB] loginAdmin failed:', err.message);
    return { ok: false, code: 'SERVER_ERROR', error: 'Không thể đăng nhập quản trị lúc này.' };
  }
}

export async function getUserBySessionToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const clean = rawToken.trim();
  if (clean.length < 32 || clean.length > 128) return null;
  const tokenHash = hashSessionToken(clean);

  const fallback = fallbackAdminSessions.get(tokenHash);
  if (fallback) {
    if (Date.now() < fallback.expiresAt) return fallback.user;
    fallbackAdminSessions.delete(tokenHash);
  }

  if (!dbReady || !pool) return null;

  const cached = sessionCache.get(tokenHash);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.user;
  }

  try {
    const res = await pool.query(
      `SELECT p.*
       FROM user_sessions s
       JOIN players p ON p.profile_id = s.profile_id
       WHERE s.token_hash = $1
         AND s.expires_at > NOW()
         AND p.is_locked = FALSE
         AND (p.force_logout_at IS NULL OR s.created_at >= p.force_logout_at)`,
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
  fallbackAdminSessions.delete(tokenHash);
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

export async function ensureAdminAccount() {
  if (!dbReady || !pool) return;
  try {
    const existing = await pool.query(
      'SELECT profile_id, role, password_hash, is_locked FROM players WHERE username = $1',
      [ADMIN_SEED_USERNAME]
    );
    if (existing.rowCount === 0) {
      const passHash = hashPassword(ADMIN_SEED_PASSWORD);
      const adminPid = `adm_${crypto.randomBytes(8).toString('hex')}`;
      await pool.query(
        `INSERT INTO players (
           profile_id, username, password_hash, display_name, cloak_color, language, role, updated_at
         )
         VALUES ($1, $2, $3, $4, '#d97706', 'vi', 'ADMIN', NOW())`,
        [adminPid, ADMIN_SEED_USERNAME, passHash, 'Administrator']
      );
      console.log(`[Lumina DB] Seeded default ADMIN account "${ADMIN_SEED_USERNAME}"`);
      return;
    }

    const row = existing.rows[0];
    const needsRoleFix = row.role !== 'ADMIN' || Boolean(row.is_locked);
    const needsPasswordSync =
      HAS_EXPLICIT_ADMIN_PASSWORD && !verifyPassword(ADMIN_SEED_PASSWORD, row.password_hash);

    if (needsRoleFix || needsPasswordSync) {
      const nextHash = needsPasswordSync ? hashPassword(ADMIN_SEED_PASSWORD) : row.password_hash;
      await pool.query(
        `UPDATE players
         SET role = 'ADMIN',
             is_locked = FALSE,
             locked_reason = NULL,
             locked_at = NULL,
             password_hash = $2,
             updated_at = NOW()
         WHERE profile_id = $1`,
        [row.profile_id, nextHash]
      );
      invalidateSessionCacheForProfile(row.profile_id);
      console.log(
        `[Lumina DB] Synced ADMIN account "${ADMIN_SEED_USERNAME}" (role=${needsRoleFix}, password=${needsPasswordSync})`
      );
    }
  } catch (err) {
    console.warn('[Lumina DB] ensureAdminAccount failed:', err.message);
  }
}

export async function isProfileLocked(profileId) {
  const pid = sanitizeProfileId(profileId);
  if (!dbReady || !pool || !pid) return { locked: false, reason: null };
  try {
    const res = await pool.query(
      'SELECT is_locked, locked_reason FROM players WHERE profile_id = $1',
      [pid]
    );
    if (res.rowCount === 0) return { locked: false, reason: null };
    return {
      locked: Boolean(res.rows[0].is_locked),
      reason: res.rows[0].locked_reason || null,
    };
  } catch {
    return { locked: false, reason: null };
  }
}

export async function adminListUsers({ search = '', filter = 'ALL', limit = 100, offset = 0 } = {}) {
  if (!dbReady || !pool) {
    return { users: [], total: 0, lockedCount: 0, registeredCount: 0 };
  }
  const safeLimit = Math.max(1, Math.min(200, Number(limit || 100)));
  const safeOffset = Math.max(0, Number(offset || 0));
  const cleanSearch = String(search || '').trim();
  const whereParts = [];
  const params = [];

  if (cleanSearch) {
    params.push(`%${cleanSearch}%`);
    const idx = params.length;
    whereParts.push(
      `(p.username ILIKE $${idx} OR p.display_name ILIKE $${idx} OR p.profile_id ILIKE $${idx})`
    );
  }

  const f = String(filter || 'ALL').toUpperCase();
  if (f === 'REGISTERED') {
    whereParts.push('p.username IS NOT NULL');
  } else if (f === 'LOCKED') {
    whereParts.push('p.is_locked = TRUE');
  } else if (f === 'ADMINS') {
    whereParts.push(`p.role = 'ADMIN'`);
  }

  const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

  try {
    const summaryRes = await pool.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE is_locked = TRUE)::int AS locked_count,
        COUNT(*) FILTER (WHERE username IS NOT NULL)::int AS registered_count
      FROM players
    `);

    const listParams = [...params, safeLimit, safeOffset];
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const rowsRes = await pool.query(
      `SELECT
         p.*,
         COALESCE(sc.active_sessions, 0)::int AS active_sessions
       FROM players p
       LEFT JOIN (
         SELECT profile_id, COUNT(*)::int AS active_sessions
         FROM user_sessions
         WHERE expires_at > NOW()
         GROUP BY profile_id
       ) sc ON sc.profile_id = p.profile_id
       ${whereSql}
       ORDER BY (p.role = 'ADMIN') DESC, p.is_locked DESC, p.last_login_at DESC NULLS LAST, p.updated_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      listParams
    );

    const s = summaryRes.rows[0] || { total: 0, locked_count: 0, registered_count: 0 };
    return {
      users: rowsRes.rows.map((r) => ({
        ...formatPlayerRow(r),
        activeSessions: Number(r.active_sessions || 0),
      })),
      total: Number(s.total || 0),
      lockedCount: Number(s.locked_count || 0),
      registeredCount: Number(s.registered_count || 0),
    };
  } catch (err) {
    console.warn('[Lumina DB] adminListUsers failed:', err.message);
    return { users: [], total: 0, lockedCount: 0, registeredCount: 0 };
  }
}

export async function adminResetUserPassword(profileId, newPassword) {
  if (!dbReady || !pool) {
    return { ok: false, error: 'PostgreSQL chưa sẵn sàng.' };
  }
  const pid = sanitizeProfileId(profileId);
  if (!pid) return { ok: false, error: 'Profile ID không hợp lệ.' };
  const rawPass = String(newPassword || '');
  if (rawPass.length < 6 || rawPass.length > 72) {
    return { ok: false, error: 'Mật khẩu mới phải từ 6 đến 72 ký tự.' };
  }

  try {
    const check = await pool.query(
      'SELECT profile_id, username FROM players WHERE profile_id = $1',
      [pid]
    );
    if (check.rowCount === 0) {
      return { ok: false, error: 'Không tìm thấy người dùng.' };
    }
    if (!check.rows[0].username) {
      return { ok: false, error: 'Tài khoản khách (Guest) chưa có tên đăng nhập nên không thể đặt mật khẩu.' };
    }
    const passHash = hashPassword(rawPass);
    await pool.query(
      `UPDATE players
       SET password_hash = $2,
           force_logout_at = NOW(),
           updated_at = NOW()
       WHERE profile_id = $1`,
      [pid, passHash]
    );
    await pool.query('DELETE FROM user_sessions WHERE profile_id = $1', [pid]);
    invalidateSessionCacheForProfile(pid);
    invalidateDbReadCache();
    return { ok: true, profileId: pid, username: check.rows[0].username };
  } catch (err) {
    console.warn('[Lumina DB] adminResetUserPassword failed:', err.message);
    return { ok: false, error: 'Không thể đặt lại mật khẩu lúc này.' };
  }
}

export async function adminForceLogoutUser(profileId) {
  if (!dbReady || !pool) {
    return { ok: false, error: 'PostgreSQL chưa sẵn sàng.' };
  }
  const pid = sanitizeProfileId(profileId);
  if (!pid) return { ok: false, error: 'Profile ID không hợp lệ.' };
  try {
    const delRes = await pool.query('DELETE FROM user_sessions WHERE profile_id = $1', [pid]);
    const upRes = await pool.query(
      `UPDATE players
       SET force_logout_at = NOW(),
           updated_at = NOW()
       WHERE profile_id = $1
       RETURNING *`,
      [pid]
    );
    if (upRes.rowCount === 0) {
      return { ok: false, error: 'Không tìm thấy người dùng.' };
    }
    invalidateSessionCacheForProfile(pid);
    invalidateDbReadCache();
    return {
      ok: true,
      revokedSessions: delRes.rowCount || 0,
      user: formatPlayerRow(upRes.rows[0]),
    };
  } catch (err) {
    console.warn('[Lumina DB] adminForceLogoutUser failed:', err.message);
    return { ok: false, error: 'Không thể force logout người dùng lúc này.' };
  }
}

export async function adminSetUserLock(profileId, locked, reason = '') {
  if (!dbReady || !pool) {
    return { ok: false, error: 'PostgreSQL chưa sẵn sàng.' };
  }
  const pid = sanitizeProfileId(profileId);
  if (!pid) return { ok: false, error: 'Profile ID không hợp lệ.' };
  const isLocked = Boolean(locked);
  const cleanReason = isLocked ? String(reason || '').trim().slice(0, 180) || 'Vi phạm quy định' : null;

  try {
    const upRes = await pool.query(
      `UPDATE players
       SET is_locked = $2,
           locked_reason = $3,
           locked_at = CASE WHEN $2 THEN NOW() ELSE NULL END,
           force_logout_at = CASE WHEN $2 THEN NOW() ELSE force_logout_at END,
           updated_at = NOW()
       WHERE profile_id = $1
       RETURNING *`,
      [pid, isLocked, cleanReason]
    );
    if (upRes.rowCount === 0) {
      return { ok: false, error: 'Không tìm thấy người dùng.' };
    }
    if (isLocked) {
      await pool.query('DELETE FROM user_sessions WHERE profile_id = $1', [pid]);
    }
    invalidateSessionCacheForProfile(pid);
    invalidateDbReadCache();
    return { ok: true, user: formatPlayerRow(upRes.rows[0]) };
  } catch (err) {
    console.warn('[Lumina DB] adminSetUserLock failed:', err.message);
    return { ok: false, error: 'Không thể cập nhật trạng thái khóa tài khoản.' };
  }
}

export async function loadPersistedGameConfig() {
  if (!dbReady || !pool) {
    return getActiveGameConfig();
  }
  try {
    const res = await pool.query(`SELECT config FROM game_config WHERE id = 'default'`);
    if (res.rowCount > 0 && res.rows[0].config) {
      return setActiveGameConfig(res.rows[0].config);
    }
    const defaults = cloneDefaultGameConfig();
    await pool.query(
      `INSERT INTO game_config (id, config, updated_by, updated_at)
       VALUES ('default', $1::jsonb, 'system', NOW())
       ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(defaults)]
    );
    return setActiveGameConfig(defaults);
  } catch (err) {
    console.warn('[Lumina DB] loadPersistedGameConfig failed:', err.message);
    return getActiveGameConfig();
  }
}

export async function savePersistedGameConfig(rawConfig, updatedBy = 'admin') {
  const sanitized = setActiveGameConfig(rawConfig);
  if (!dbReady || !pool) {
    return { ok: true, persisted: false, config: sanitized };
  }
  try {
    await pool.query(
      `INSERT INTO game_config (id, config, updated_by, updated_at)
       VALUES ('default', $1::jsonb, $2, NOW())
       ON CONFLICT (id) DO UPDATE SET
         config = EXCLUDED.config,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [JSON.stringify(sanitized), String(updatedBy || 'admin').slice(0, 40)]
    );
    return { ok: true, persisted: true, config: sanitized };
  } catch (err) {
    console.warn('[Lumina DB] savePersistedGameConfig failed:', err.message);
    return { ok: false, persisted: false, config: sanitized, error: 'Lưu DB thất bại (chỉ áp dụng RAM).' };
  }
}

export async function resetPersistedGameConfig(updatedBy = 'admin') {
  return savePersistedGameConfig(cloneDefaultGameConfig(), updatedBy);
}

// ============================================================================
// Dynamic Multi-Region World Map Configuration (PostgreSQL JSONB)
// ============================================================================
let activeWorldRegionsConfig = cloneDefaultWorldRegionsConfig();
let activeWorldRegionsVersion = 1;

export function getActiveWorldRegions() {
  return activeWorldRegionsConfig;
}

export function getActiveWorldRegionsVersion() {
  return activeWorldRegionsVersion;
}

export async function loadPersistedWorldRegions() {
  if (!dbReady || !pool) {
    return { config: activeWorldRegionsConfig, version: activeWorldRegionsVersion };
  }
  try {
    const res = await pool.query(
      `SELECT config_json, version FROM world_map_configs WHERE id = 'default'`
    );
    if (res.rowCount > 0 && res.rows[0].config_json && Object.keys(res.rows[0].config_json).length > 0) {
      activeWorldRegionsConfig = sanitizeWorldRegionsConfig(res.rows[0].config_json);
      activeWorldRegionsVersion = Number(res.rows[0].version) || 1;
      return { config: activeWorldRegionsConfig, version: activeWorldRegionsVersion };
    }
    const defaults = cloneDefaultWorldRegionsConfig();
    await pool.query(
      `INSERT INTO world_map_configs (id, config_json, version, updated_by, updated_at)
       VALUES ('default', $1::jsonb, 1, 'system', NOW())
       ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(defaults)]
    );
    activeWorldRegionsConfig = defaults;
    activeWorldRegionsVersion = 1;
    return { config: activeWorldRegionsConfig, version: activeWorldRegionsVersion };
  } catch (err) {
    console.warn('[Lumina DB] loadPersistedWorldRegions failed:', err.message);
    return { config: activeWorldRegionsConfig, version: activeWorldRegionsVersion };
  }
}

export async function savePersistedWorldRegions(rawConfig, updatedBy = 'admin') {
  const sanitized = sanitizeWorldRegionsConfig(rawConfig);
  const check = validateWorldRegionsConfig(sanitized);
  if (!check.valid) {
    return {
      ok: false,
      persisted: false,
      config: activeWorldRegionsConfig,
      version: activeWorldRegionsVersion,
      error: check.errors.join(' '),
    };
  }
  activeWorldRegionsConfig = sanitized;
  activeWorldRegionsVersion += 1;

  if (!dbReady || !pool) {
    return {
      ok: true,
      persisted: false,
      config: activeWorldRegionsConfig,
      version: activeWorldRegionsVersion,
    };
  }
  try {
    const res = await pool.query(
      `INSERT INTO world_map_configs (id, config_json, version, updated_by, updated_at)
       VALUES ('default', $1::jsonb, $2, $3, NOW())
       ON CONFLICT (id) DO UPDATE SET
         config_json = EXCLUDED.config_json,
         version = world_map_configs.version + 1,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING version`,
      [
        JSON.stringify(sanitized),
        activeWorldRegionsVersion,
        String(updatedBy || 'admin').slice(0, 40),
      ]
    );
    if (res.rowCount > 0 && res.rows[0].version) {
      activeWorldRegionsVersion = Number(res.rows[0].version) || activeWorldRegionsVersion;
    }
    return {
      ok: true,
      persisted: true,
      config: activeWorldRegionsConfig,
      version: activeWorldRegionsVersion,
    };
  } catch (err) {
    console.warn('[Lumina DB] savePersistedWorldRegions failed:', err.message);
    return {
      ok: false,
      persisted: false,
      config: activeWorldRegionsConfig,
      version: activeWorldRegionsVersion,
      error: 'Lưu DB thất bại (chỉ áp dụng RAM).',
    };
  }
}

export async function resetPersistedWorldRegions(updatedBy = 'admin') {
  return savePersistedWorldRegions(cloneDefaultWorldRegionsConfig(), updatedBy);
}

// ============================================================================
// 3D Asset Skin Version Management (PostgreSQL BYTEA + Bounded 24MB RAM Cache)
// ============================================================================
const MAX_BINARY_CACHE_BYTES = 24 * 1024 * 1024;
const assetBinaryCache = new Map(); // versionId -> { data: Buffer, filename, sha256, sizeBytes }
let assetBinaryCacheBytes = 0;
let activeAssetManifest = {}; // { [assetKey]: AssetOverrideEntry }

// In-memory fallback store when PostgreSQL is offline during local dev
let fallbackSkinSeq = 1;
const fallbackSkinVersions = new Map(); // id -> full record including Buffer

function cacheSkinBinary(versionId, entry) {
  const id = Number(versionId);
  if (!Number.isFinite(id) || !entry?.data) return;
  if (assetBinaryCache.has(id)) {
    const prev = assetBinaryCache.get(id);
    assetBinaryCacheBytes -= prev.sizeBytes || 0;
    assetBinaryCache.delete(id);
  }
  while (
    assetBinaryCacheBytes + entry.sizeBytes > MAX_BINARY_CACHE_BYTES &&
    assetBinaryCache.size > 0
  ) {
    const oldestKey = assetBinaryCache.keys().next().value;
    const oldest = assetBinaryCache.get(oldestKey);
    assetBinaryCacheBytes -= oldest?.sizeBytes || 0;
    assetBinaryCache.delete(oldestKey);
  }
  assetBinaryCache.set(id, entry);
  assetBinaryCacheBytes += entry.sizeBytes;
}

function evictSkinBinary(versionId) {
  const id = Number(versionId);
  const prev = assetBinaryCache.get(id);
  if (prev) {
    assetBinaryCacheBytes = Math.max(0, assetBinaryCacheBytes - (prev.sizeBytes || 0));
    assetBinaryCache.delete(id);
  }
}

function formatSkinMetaRow(r) {
  const id = Number(r.id);
  const versionNum = Number(r.version_num || 1);
  return {
    versionId: id,
    assetKey: r.asset_key,
    versionNum,
    label: r.label || `v${versionNum}`,
    filename: r.filename,
    sizeBytes: Number(r.size_bytes || 0),
    sha256: r.sha256,
    scale: Number(r.scale ?? 1.0),
    offsetY: Number(r.offset_y ?? 0.0),
    rotationY: Number(r.rotation_y ?? 0.0),
    isActive: Boolean(r.is_active),
    uploadedBy: r.uploaded_by || 'admin',
    createdAt: r.created_at,
    url: `/api/assets/v/${id}.glb`,
  };
}

function toManifestEntry(meta) {
  return {
    assetKey: meta.assetKey,
    versionId: meta.versionId,
    versionNum: meta.versionNum,
    label: meta.label,
    filename: meta.filename,
    sizeBytes: meta.sizeBytes,
    url: meta.url,
    scale: meta.scale,
    offsetY: meta.offsetY,
    rotationY: meta.rotationY,
    updatedAt: meta.createdAt,
  };
}

function rebuildFallbackManifest() {
  const next = {};
  for (const rec of fallbackSkinVersions.values()) {
    if (rec.is_active) {
      const meta = formatSkinMetaRow(rec);
      next[meta.assetKey] = toManifestEntry(meta);
    }
  }
  activeAssetManifest = next;
  return activeAssetManifest;
}

export function getActiveAssetManifest() {
  return activeAssetManifest;
}

export async function loadActiveAssetManifest() {
  if (!dbReady || !pool) {
    return rebuildFallbackManifest();
  }
  try {
    const res = await pool.query(
      `SELECT id, asset_key, version_num, label, filename, size_bytes, sha256,
              scale, offset_y, rotation_y, is_active, uploaded_by, created_at
       FROM asset_skin_versions
       WHERE is_active = TRUE`
    );
    const next = {};
    for (const row of res.rows) {
      const meta = formatSkinMetaRow(row);
      next[meta.assetKey] = toManifestEntry(meta);
    }
    activeAssetManifest = next;
    return activeAssetManifest;
  } catch (err) {
    console.warn('[Lumina DB] loadActiveAssetManifest failed:', err.message);
    return activeAssetManifest;
  }
}

export async function getAssetSkinBinary(versionId) {
  const id = Number(versionId);
  if (!Number.isInteger(id) || id <= 0) return null;

  const cached = assetBinaryCache.get(id);
  if (cached) {
    // Refresh LRU order
    assetBinaryCache.delete(id);
    assetBinaryCache.set(id, cached);
    return cached;
  }

  if (!dbReady || !pool) {
    const fb = fallbackSkinVersions.get(id);
    if (!fb) return null;
    const entry = {
      data: fb.data,
      filename: fb.filename,
      sha256: fb.sha256,
      sizeBytes: fb.size_bytes,
    };
    cacheSkinBinary(id, entry);
    return entry;
  }

  try {
    const res = await pool.query(
      `SELECT data, filename, sha256, size_bytes
       FROM asset_skin_versions
       WHERE id = $1`,
      [id]
    );
    if (res.rowCount === 0) return null;
    const row = res.rows[0];
    const data = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    const entry = {
      data,
      filename: row.filename,
      sha256: row.sha256,
      sizeBytes: Number(row.size_bytes || data.length),
    };
    cacheSkinBinary(id, entry);
    return entry;
  } catch (err) {
    console.warn('[Lumina DB] getAssetSkinBinary failed:', err.message);
    return null;
  }
}

export async function adminListAssetSkins() {
  let rows = [];
  if (!dbReady || !pool) {
    rows = Array.from(fallbackSkinVersions.values()).sort(
      (a, b) => b.version_num - a.version_num
    );
  } else {
    try {
      const res = await pool.query(
        `SELECT id, asset_key, version_num, label, filename, size_bytes, sha256,
                scale, offset_y, rotation_y, is_active, uploaded_by, created_at
         FROM asset_skin_versions
         ORDER BY asset_key ASC, version_num DESC`
      );
      rows = res.rows;
    } catch (err) {
      console.warn('[Lumina DB] adminListAssetSkins failed:', err.message);
      rows = [];
    }
  }

  const versionsByAsset = {};
  let totalBytes = 0;
  let activeBytes = 0;
  let activeCount = 0;

  for (const r of rows) {
    const meta = formatSkinMetaRow(r);
    if (!versionsByAsset[meta.assetKey]) versionsByAsset[meta.assetKey] = [];
    versionsByAsset[meta.assetKey].push(meta);
    totalBytes += meta.sizeBytes;
    if (meta.isActive) {
      activeBytes += meta.sizeBytes;
      activeCount += 1;
    }
  }

  return {
    ok: true,
    dbConnected: dbReady,
    catalog: ASSET_CATALOG,
    versionsByAsset,
    activeOverrides: getActiveAssetManifest(),
    stats: {
      totalBytes,
      activeBytes,
      inactiveBytes: Math.max(0, totalBytes - activeBytes),
      totalVersions: rows.length,
      activeCount,
    },
  };
}

export async function adminUploadAssetSkin({
  assetKey,
  filename = 'skin.glb',
  label = '',
  buffer,
  scale = 1.0,
  offsetY = 0.0,
  rotationY = 0.0,
  activate = true,
  uploadedBy = 'admin',
}) {
  if (!isValidAssetKey(assetKey)) {
    return { ok: false, error: `Asset key "${assetKey}" không tồn tại trong danh mục game.` };
  }
  const check = validateGlbBuffer(buffer);
  if (!check.ok) return { ok: false, error: check.error };

  const safeFilename =
    String(filename || `${assetKey}.glb`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80) || `${assetKey}.glb`;
  const cleanLabel = String(label || '').trim().slice(0, 60);
  const tr = sanitizeSkinTransform({ scale, offsetY, rotationY });
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const sizeBytes = buffer.length;
  const uploader = String(uploadedBy || 'admin').slice(0, 40);

  if (!dbReady || !pool) {
    let maxV = 0;
    for (const rec of fallbackSkinVersions.values()) {
      if (rec.asset_key === assetKey) {
        if (rec.version_num > maxV) maxV = rec.version_num;
        if (activate) rec.is_active = false;
      }
    }
    const id = fallbackSkinSeq++;
    const versionNum = maxV + 1;
    const rec = {
      id,
      asset_key: assetKey,
      version_num: versionNum,
      label: cleanLabel || `v${versionNum}`,
      filename: safeFilename,
      size_bytes: sizeBytes,
      sha256,
      scale: tr.scale,
      offset_y: tr.offsetY,
      rotation_y: tr.rotationY,
      is_active: Boolean(activate),
      data: Buffer.from(buffer),
      uploaded_by: uploader,
      created_at: new Date().toISOString(),
    };
    fallbackSkinVersions.set(id, rec);
    cacheSkinBinary(id, { data: rec.data, filename: safeFilename, sha256, sizeBytes });
    rebuildFallbackManifest();
    return {
      ok: true,
      persisted: false,
      version: formatSkinMetaRow(rec),
      activeOverrides: getActiveAssetManifest(),
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const maxRes = await client.query(
      'SELECT COALESCE(MAX(version_num), 0)::int AS max_v FROM asset_skin_versions WHERE asset_key = $1',
      [assetKey]
    );
    const nextVersion = Number(maxRes.rows[0]?.max_v || 0) + 1;
    if (activate) {
      await client.query(
        'UPDATE asset_skin_versions SET is_active = FALSE WHERE asset_key = $1 AND is_active = TRUE',
        [assetKey]
      );
    }
    const ins = await client.query(
      `INSERT INTO asset_skin_versions (
         asset_key, version_num, label, filename, size_bytes, sha256,
         scale, offset_y, rotation_y, is_active, data, uploaded_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id, asset_key, version_num, label, filename, size_bytes, sha256,
                 scale, offset_y, rotation_y, is_active, uploaded_by, created_at`,
      [
        assetKey,
        nextVersion,
        cleanLabel || `v${nextVersion}`,
        safeFilename,
        sizeBytes,
        sha256,
        tr.scale,
        tr.offsetY,
        tr.rotationY,
        Boolean(activate),
        buffer,
        uploader,
      ]
    );
    await client.query('COMMIT');
    const meta = formatSkinMetaRow(ins.rows[0]);
    cacheSkinBinary(meta.versionId, {
      data: Buffer.from(buffer),
      filename: safeFilename,
      sha256,
      sizeBytes,
    });
    await loadActiveAssetManifest();
    return {
      ok: true,
      persisted: true,
      version: meta,
      activeOverrides: getActiveAssetManifest(),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn('[Lumina DB] adminUploadAssetSkin failed:', err.message);
    return { ok: false, error: 'Không thể lưu file skin .glb vào database.' };
  } finally {
    client.release();
  }
}

export async function adminActivateAssetSkinVersion(versionId) {
  const id = Number(versionId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'Version ID không hợp lệ.' };

  if (!dbReady || !pool) {
    const target = fallbackSkinVersions.get(id);
    if (!target) return { ok: false, error: 'Không tìm thấy phiên bản skin.' };
    for (const rec of fallbackSkinVersions.values()) {
      if (rec.asset_key === target.asset_key) rec.is_active = rec.id === id;
    }
    rebuildFallbackManifest();
    return {
      ok: true,
      version: formatSkinMetaRow(target),
      activeOverrides: getActiveAssetManifest(),
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const check = await client.query(
      'SELECT id, asset_key FROM asset_skin_versions WHERE id = $1',
      [id]
    );
    if (check.rowCount === 0) {
      await client.query('ROLLBACK');
      return { ok: false, error: 'Không tìm thấy phiên bản skin.' };
    }
    const assetKey = check.rows[0].asset_key;
    await client.query(
      'UPDATE asset_skin_versions SET is_active = FALSE WHERE asset_key = $1 AND is_active = TRUE',
      [assetKey]
    );
    const up = await client.query(
      `UPDATE asset_skin_versions
       SET is_active = TRUE
       WHERE id = $1
       RETURNING id, asset_key, version_num, label, filename, size_bytes, sha256,
                 scale, offset_y, rotation_y, is_active, uploaded_by, created_at`,
      [id]
    );
    await client.query('COMMIT');
    await loadActiveAssetManifest();
    return {
      ok: true,
      version: formatSkinMetaRow(up.rows[0]),
      activeOverrides: getActiveAssetManifest(),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn('[Lumina DB] adminActivateAssetSkinVersion failed:', err.message);
    return { ok: false, error: 'Không thể kích hoạt phiên bản skin.' };
  } finally {
    client.release();
  }
}

export async function adminUpdateAssetSkinTransform(versionId, raw = {}) {
  const id = Number(versionId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'Version ID không hợp lệ.' };
  const tr = sanitizeSkinTransform(raw);
  const hasLabel = typeof raw.label === 'string' && raw.label.trim().length > 0;
  const cleanLabel = hasLabel ? raw.label.trim().slice(0, 60) : null;

  if (!dbReady || !pool) {
    const target = fallbackSkinVersions.get(id);
    if (!target) return { ok: false, error: 'Không tìm thấy phiên bản skin.' };
    target.scale = tr.scale;
    target.offset_y = tr.offsetY;
    target.rotation_y = tr.rotationY;
    if (cleanLabel) target.label = cleanLabel;
    rebuildFallbackManifest();
    return {
      ok: true,
      version: formatSkinMetaRow(target),
      activeOverrides: getActiveAssetManifest(),
    };
  }

  try {
    const up = await pool.query(
      `UPDATE asset_skin_versions
       SET scale = $2,
           offset_y = $3,
           rotation_y = $4,
           label = COALESCE($5, label)
       WHERE id = $1
       RETURNING id, asset_key, version_num, label, filename, size_bytes, sha256,
                 scale, offset_y, rotation_y, is_active, uploaded_by, created_at`,
      [id, tr.scale, tr.offsetY, tr.rotationY, cleanLabel]
    );
    if (up.rowCount === 0) return { ok: false, error: 'Không tìm thấy phiên bản skin.' };
    await loadActiveAssetManifest();
    return {
      ok: true,
      version: formatSkinMetaRow(up.rows[0]),
      activeOverrides: getActiveAssetManifest(),
    };
  } catch (err) {
    console.warn('[Lumina DB] adminUpdateAssetSkinTransform failed:', err.message);
    return { ok: false, error: 'Không thể cập nhật thông số hiển thị skin.' };
  }
}

export async function adminResetAssetSkin(assetKey) {
  if (!isValidAssetKey(assetKey)) {
    return { ok: false, error: 'Asset key không hợp lệ.' };
  }
  if (!dbReady || !pool) {
    for (const rec of fallbackSkinVersions.values()) {
      if (rec.asset_key === assetKey) rec.is_active = false;
    }
    rebuildFallbackManifest();
    return { ok: true, activeOverrides: getActiveAssetManifest() };
  }
  try {
    await pool.query(
      'UPDATE asset_skin_versions SET is_active = FALSE WHERE asset_key = $1 AND is_active = TRUE',
      [assetKey]
    );
    await loadActiveAssetManifest();
    return { ok: true, activeOverrides: getActiveAssetManifest() };
  } catch (err) {
    console.warn('[Lumina DB] adminResetAssetSkin failed:', err.message);
    return { ok: false, error: 'Không thể khôi phục skin mặc định.' };
  }
}

export async function adminDeleteAssetSkinVersion(versionId) {
  const id = Number(versionId);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'Version ID không hợp lệ.' };

  if (!dbReady || !pool) {
    const rec = fallbackSkinVersions.get(id);
    if (!rec) return { ok: false, error: 'Không tìm thấy phiên bản skin.' };
    fallbackSkinVersions.delete(id);
    evictSkinBinary(id);
    rebuildFallbackManifest();
    return {
      ok: true,
      freedBytes: rec.size_bytes,
      wasActive: Boolean(rec.is_active),
      activeOverrides: getActiveAssetManifest(),
    };
  }

  try {
    const del = await pool.query(
      `DELETE FROM asset_skin_versions
       WHERE id = $1
       RETURNING id, asset_key, size_bytes, is_active`,
      [id]
    );
    if (del.rowCount === 0) return { ok: false, error: 'Không tìm thấy phiên bản skin.' };
    evictSkinBinary(id);
    await loadActiveAssetManifest();
    return {
      ok: true,
      freedBytes: Number(del.rows[0].size_bytes || 0),
      wasActive: Boolean(del.rows[0].is_active),
      activeOverrides: getActiveAssetManifest(),
    };
  } catch (err) {
    console.warn('[Lumina DB] adminDeleteAssetSkinVersion failed:', err.message);
    return { ok: false, error: 'Không thể xóa phiên bản skin.' };
  }
}

export async function adminPruneInactiveAssetSkins(assetKey = null) {
  if (assetKey && !isValidAssetKey(assetKey)) {
    return { ok: false, error: 'Asset key không hợp lệ.' };
  }

  if (!dbReady || !pool) {
    let deletedCount = 0;
    let freedBytes = 0;
    for (const [id, rec] of Array.from(fallbackSkinVersions.entries())) {
      if (!rec.is_active && (!assetKey || rec.asset_key === assetKey)) {
        fallbackSkinVersions.delete(id);
        evictSkinBinary(id);
        deletedCount += 1;
        freedBytes += rec.size_bytes || 0;
      }
    }
    return { ok: true, deletedCount, freedBytes };
  }

  try {
    const res = assetKey
      ? await pool.query(
          `DELETE FROM asset_skin_versions
           WHERE is_active = FALSE AND asset_key = $1
           RETURNING id, size_bytes`,
          [assetKey]
        )
      : await pool.query(
          `DELETE FROM asset_skin_versions
           WHERE is_active = FALSE
           RETURNING id, size_bytes`
        );
    let freedBytes = 0;
    for (const r of res.rows) {
      evictSkinBinary(r.id);
      freedBytes += Number(r.size_bytes || 0);
    }
    return { ok: true, deletedCount: res.rowCount || 0, freedBytes };
  } catch (err) {
    console.warn('[Lumina DB] adminPruneInactiveAssetSkins failed:', err.message);
    return { ok: false, error: 'Không thể dọn dẹp các phiên bản skin cũ.' };
  }
}

function normalizeSaveSlots(raw, fallbackUpdatedAt = null) {
  if (!raw || typeof raw !== 'object') {
    return { solo: null, coop: null };
  }
  if (raw.schemaVersion === 2) {
    return {
      solo: raw.solo && typeof raw.solo === 'object' ? raw.solo : null,
      coop: raw.coop && typeof raw.coop === 'object' ? raw.coop : null,
    };
  }
  // Backwards compatibility for legacy v1 single-slot saves -> treat as Solo (or Co-op if tagged)
  const legacyMode = raw.mode === 'COOP' ? 'coop' : 'solo';
  const hydrated = {
    ...raw,
    mode: legacyMode === 'coop' ? 'COOP' : 'SOLO',
    savedAt: raw.savedAt || fallbackUpdatedAt || new Date().toISOString(),
  };
  return legacyMode === 'coop' ? { solo: null, coop: hydrated } : { solo: hydrated, coop: null };
}

export async function getPlayerOpenWorldSaves(profileId) {
  const pid = sanitizeProfileId(profileId);
  if (!dbReady || !pool || !pid) return { solo: null, coop: null };
  try {
    const res = await pool.query(
      'SELECT save_data, updated_at FROM player_open_world_saves WHERE profile_id = $1',
      [pid]
    );
    if (res.rowCount === 0) return { solo: null, coop: null };
    return normalizeSaveSlots(res.rows[0].save_data, res.rows[0].updated_at);
  } catch (err) {
    console.warn('[Lumina DB] getPlayerOpenWorldSaves failed:', err.message);
    return { solo: null, coop: null };
  }
}

export async function getPlayerOpenWorldSave(profileId, mode = 'SOLO') {
  const slots = await getPlayerOpenWorldSaves(profileId);
  return mode === 'COOP' ? slots.coop : slots.solo;
}

export async function upsertPlayerOpenWorldSave(profileId, rawSave, mode = 'SOLO') {
  const pid = sanitizeProfileId(profileId);
  if (!dbReady || !pool || !pid) {
    return { ok: false, error: 'PostgreSQL chưa sẵn sàng.' };
  }
  if (!rawSave || typeof rawSave !== 'object') {
    return { ok: false, error: 'Dữ liệu lưu không hợp lệ.' };
  }
  const slotKey = mode === 'COOP' || rawSave.mode === 'COOP' ? 'coop' : 'solo';
  const savedAt = new Date().toISOString();
  try {
    const existing = await getPlayerOpenWorldSaves(pid);
    const nextEnvelope = {
      schemaVersion: 2,
      solo: existing.solo,
      coop: existing.coop,
    };
    nextEnvelope[slotKey] = {
      ...rawSave,
      mode: slotKey === 'coop' ? 'COOP' : 'SOLO',
      savedAt,
    };
    const serialized = JSON.stringify(nextEnvelope);
    if (serialized.length > 128 * 1024) {
      return { ok: false, error: 'Dữ liệu tiến trình vượt quá giới hạn 128 KB.' };
    }
    const res = await pool.query(
      `INSERT INTO player_open_world_saves (profile_id, save_data, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (profile_id) DO UPDATE SET
         save_data = EXCLUDED.save_data,
         updated_at = NOW()
       RETURNING updated_at`,
      [pid, serialized]
    );
    return {
      ok: true,
      mode: slotKey === 'coop' ? 'COOP' : 'SOLO',
      savedAt: res.rows[0]?.updated_at || savedAt,
    };
  } catch (err) {
    console.warn('[Lumina DB] upsertPlayerOpenWorldSave failed:', err.message);
    return { ok: false, error: 'Không thể lưu tiến trình vào database.' };
  }
}

export async function deletePlayerOpenWorldSave(profileId, mode = 'SOLO') {
  const pid = sanitizeProfileId(profileId);
  if (!dbReady || !pool || !pid) return { ok: true };
  try {
    if (mode === 'ALL') {
      await pool.query('DELETE FROM player_open_world_saves WHERE profile_id = $1', [pid]);
      return { ok: true };
    }
    const existing = await getPlayerOpenWorldSaves(pid);
    const slotKey = mode === 'COOP' ? 'coop' : 'solo';
    const nextEnvelope = {
      schemaVersion: 2,
      solo: slotKey === 'solo' ? null : existing.solo,
      coop: slotKey === 'coop' ? null : existing.coop,
    };
    if (!nextEnvelope.solo && !nextEnvelope.coop) {
      await pool.query('DELETE FROM player_open_world_saves WHERE profile_id = $1', [pid]);
    } else {
      await pool.query(
        `UPDATE player_open_world_saves SET save_data = $2::jsonb, updated_at = NOW() WHERE profile_id = $1`,
        [pid, JSON.stringify(nextEnvelope)]
      );
    }
    return { ok: true };
  } catch (err) {
    console.warn('[Lumina DB] deletePlayerOpenWorldSave failed:', err.message);
    return { ok: false, error: 'Không thể xóa tiến trình đã lưu.' };
  }
}

// =============================================================================
// MAP ASSET LIBRARY & HARDENED SHA-256 BLOB STORAGE (32MB Server LRU)
// =============================================================================

const BLOB_LRU_MAX_BYTES = 32 * 1024 * 1024;
const blobLruMap = new Map(); // sha256 -> { buffer, mimeType, filename, byteSize }
let blobLruCurrentBytes = 0;

let activeMapAssetsList = DEFAULT_SEED_MAP_ASSETS.map((a) => ({
  ...a,
  modelUrl: a.blobSha256 ? `/api/blobs/${a.blobSha256}` : a.defaultModelPath,
}));
let activeMapAssetsVersion = 1;

function putBlobInLru(sha256, entry) {
  if (!entry?.buffer) return;
  if (blobLruMap.has(sha256)) {
    const old = blobLruMap.get(sha256);
    blobLruCurrentBytes -= old.byteSize;
    blobLruMap.delete(sha256);
  }
  while (blobLruCurrentBytes + entry.byteSize > BLOB_LRU_MAX_BYTES && blobLruMap.size > 0) {
    const oldestKey = blobLruMap.keys().next().value;
    const oldestVal = blobLruMap.get(oldestKey);
    blobLruCurrentBytes -= oldestVal.byteSize;
    blobLruMap.delete(oldestKey);
  }
  blobLruMap.set(sha256, entry);
  blobLruCurrentBytes += entry.byteSize;
}

function getBlobFromLru(sha256) {
  const entry = blobLruMap.get(sha256);
  if (!entry) return null;
  // Refresh LRU order
  blobLruMap.delete(sha256);
  blobLruMap.set(sha256, entry);
  return entry;
}

function mapAssetRowToDto(row) {
  const raw = {
    id: row.id,
    slug: row.slug,
    name: row.name_i18n,
    description: row.description_i18n,
    lore: row.lore_i18n,
    behaviorType: row.behavior_type,
    tags: row.tags,
    defaultModelPath: row.default_model_path,
    blobSha256: row.blob_sha256 || null,
    modelMeta: row.model_meta_json,
    transform: row.transform_json,
    animation: row.animation_json,
    collider: row.collider_json,
    placement: row.placement_json,
    behaviorConfig: row.behavior_config_json,
    isBuiltin: Boolean(row.is_builtin),
  };
  const clean = sanitizeMapAssetInput(raw, { id: row.id, isBuiltin: Boolean(row.is_builtin) });
  return {
    ...clean,
    updatedBy: row.updated_by || null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export function getActiveMapAssets() {
  return activeMapAssetsList;
}

export function getActiveMapAssetsVersion() {
  return activeMapAssetsVersion;
}

export async function seedAndLoadMapAssets() {
  if (!dbReady || !pool) return activeMapAssetsList;
  try {
    for (const seed of DEFAULT_SEED_MAP_ASSETS) {
      await pool.query(
        `INSERT INTO map_assets (
           id, slug, name_i18n, description_i18n, lore_i18n,
           behavior_type, tags, default_model_path, blob_sha256,
           model_meta_json, transform_json, animation_json,
           collider_json, placement_json, behavior_config_json,
           is_builtin, updated_by, updated_at
         )
         VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7::jsonb,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,TRUE,'system',NOW())
         ON CONFLICT (id) DO NOTHING`,
        [
          seed.id,
          seed.slug,
          JSON.stringify(seed.name),
          JSON.stringify(seed.description),
          JSON.stringify(seed.lore),
          seed.behaviorType,
          JSON.stringify(seed.tags),
          seed.defaultModelPath,
          seed.blobSha256,
          JSON.stringify(seed.modelMeta),
          JSON.stringify(seed.transform),
          JSON.stringify(seed.animation),
          JSON.stringify(seed.collider),
          JSON.stringify(seed.placement),
          JSON.stringify(seed.behaviorConfig),
        ]
      );
      // Upgrade untouched system-seeded built-ins whose animation mode was previously NONE
      if (seed.animation?.mode && seed.animation.mode !== 'NONE') {
        await pool.query(
          `UPDATE map_assets
           SET animation_json = $2::jsonb
           WHERE id = $1
             AND is_builtin = TRUE
             AND updated_by = 'system'
             AND COALESCE(animation_json->>'mode', 'NONE') = 'NONE'`,
          [seed.id, JSON.stringify(seed.animation)]
        );
      }
    }
    const res = await pool.query(
      `SELECT id, slug, name_i18n, description_i18n, lore_i18n,
              behavior_type, tags, default_model_path, blob_sha256,
              model_meta_json, transform_json, animation_json,
              collider_json, placement_json, behavior_config_json,
              is_builtin, updated_by, updated_at
       FROM map_assets
       ORDER BY is_builtin DESC, updated_at DESC, id ASC`
    );
    activeMapAssetsList = res.rows.map(mapAssetRowToDto);
    activeMapAssetsVersion += 1;
    return activeMapAssetsList;
  } catch (err) {
    console.warn('[Lumina DB] seedAndLoadMapAssets failed:', err.message);
    return activeMapAssetsList;
  }
}

export async function storeMapAssetGlbBlob(buffer, filename = 'model.glb') {
  const inspected = inspectGlbBuffer(buffer);
  if (!inspected.ok) {
    return { ok: false, error: inspected.error };
  }
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const cleanFilename = String(filename || 'model.glb')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 100);
  const modelMeta = {
    ...inspected.meta,
    filename: cleanFilename,
  };

  putBlobInLru(sha256, {
    buffer,
    mimeType: 'model/gltf-binary',
    filename: cleanFilename,
    byteSize: buffer.length,
  });

  if (dbReady && pool) {
    try {
      await pool.query(
        `INSERT INTO asset_blobs (sha256, mime_type, byte_size, filename, data)
         VALUES ($1, 'model/gltf-binary', $2, $3, $4)
         ON CONFLICT (sha256) DO NOTHING`,
        [sha256, buffer.length, cleanFilename, buffer]
      );
    } catch (err) {
      console.warn('[Lumina DB] storeMapAssetGlbBlob failed:', err.message);
      return { ok: false, error: 'Không thể lưu file .glb vào database.' };
    }
  }

  return {
    ok: true,
    sha256,
    url: `/api/blobs/${sha256}`,
    byteSize: buffer.length,
    filename: cleanFilename,
    modelMeta,
  };
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
]);
const MAX_AUDIO_BLOB_BYTES = 5 * 1024 * 1024; // 5MB cap

export async function storeAudioAssetBlob(buffer, rawMimeType = 'audio/mpeg', filename = 'bgm.mp3') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) {
    return { ok: false, error: 'File audio trống hoặc không hợp lệ.' };
  }
  if (buffer.length > MAX_AUDIO_BLOB_BYTES) {
    return { ok: false, error: 'File audio vượt quá giới hạn 5MB.' };
  }
  const lowerName = String(filename || 'bgm.mp3').toLowerCase();
  let mimeType = String(rawMimeType || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
    if (lowerName.endsWith('.mp3')) mimeType = 'audio/mpeg';
    else if (lowerName.endsWith('.ogg')) mimeType = 'audio/ogg';
    else if (lowerName.endsWith('.wav')) mimeType = 'audio/wav';
    else {
      return { ok: false, error: 'Chỉ hỗ trợ file audio định dạng .mp3, .ogg hoặc .wav.' };
    }
  }
  if (mimeType === 'audio/mp3') mimeType = 'audio/mpeg';
  if (mimeType === 'audio/wave' || mimeType === 'audio/x-wav') mimeType = 'audio/wav';

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const cleanFilename = String(filename || 'bgm.mp3')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 100);

  putBlobInLru(sha256, {
    buffer,
    mimeType,
    filename: cleanFilename,
    byteSize: buffer.length,
  });

  if (dbReady && pool) {
    try {
      await pool.query(
        `INSERT INTO asset_blobs (sha256, mime_type, byte_size, filename, data)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (sha256) DO NOTHING`,
        [sha256, mimeType, buffer.length, cleanFilename, buffer]
      );
    } catch (err) {
      console.warn('[Lumina DB] storeAudioAssetBlob failed:', err.message);
      return { ok: false, error: 'Không thể lưu file audio vào database.' };
    }
  }

  return {
    ok: true,
    sha256,
    url: `/api/blobs/${sha256}`,
    byteSize: buffer.length,
    mimeType,
    filename: cleanFilename,
  };
}

export async function getAssetBlobBySha256(sha256) {
  if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) return null;
  const cached = getBlobFromLru(sha256);
  if (cached) return cached;
  if (!dbReady || !pool) return null;
  try {
    const res = await pool.query(
      `SELECT sha256, mime_type, byte_size, filename, data
       FROM asset_blobs
       WHERE sha256 = $1
       LIMIT 1`,
      [sha256]
    );
    if (res.rowCount === 0) return null;
    const row = res.rows[0];
    const entry = {
      buffer: row.data,
      mimeType: row.mime_type || 'model/gltf-binary',
      filename: row.filename || 'model.glb',
      byteSize: Number(row.byte_size || row.data?.length || 0),
    };
    putBlobInLru(sha256, entry);
    return entry;
  } catch (err) {
    console.warn('[Lumina DB] getAssetBlobBySha256 failed:', err.message);
    return null;
  }
}

export async function getMapAssetStorageStats() {
  if (!dbReady || !pool) {
    let bytes = 0;
    for (const v of blobLruMap.values()) bytes += v.byteSize;
    return {
      totalBlobs: blobLruMap.size,
      totalBytes: bytes,
      orphanBlobs: 0,
      dbConnected: false,
    };
  }
  try {
    const terrainShas = Array.from(
      new Set(
        (activeWorldRegionsConfig?.terrainMaterials || [])
          .map((m) => m?.blobSha256)
          .filter((s) => typeof s === 'string' && s.length === 64)
      )
    );
    const res = await pool.query(
      `
      SELECT
        COUNT(*)::int AS total_blobs,
        COALESCE(SUM(byte_size), 0)::bigint AS total_bytes,
        COUNT(*) FILTER (
          WHERE NOT EXISTS (
            SELECT 1 FROM map_assets m WHERE m.blob_sha256 = asset_blobs.sha256
          )
          AND NOT EXISTS (
            SELECT 1 FROM creature_assets c WHERE c.blob_sha256 = asset_blobs.sha256
          )
          AND NOT (asset_blobs.sha256 = ANY($1::text[]))
        )::int AS orphan_blobs
      FROM asset_blobs
    `,
      [terrainShas]
    );
    const row = res.rows[0] || {};
    return {
      totalBlobs: Number(row.total_blobs || 0),
      totalBytes: Number(row.total_bytes || 0),
      orphanBlobs: Number(row.orphan_blobs || 0),
      dbConnected: true,
    };
  } catch (err) {
    console.warn('[Lumina DB] getMapAssetStorageStats failed:', err.message);
    return { totalBlobs: 0, totalBytes: 0, orphanBlobs: 0, dbConnected: false };
  }
}

export async function upsertMapAsset(rawInput, adminName = 'admin') {
  const existing = activeMapAssetsList.find(
    (a) => a.id === rawInput?.id || (rawInput?.slug && a.slug === String(rawInput.slug).trim().toLowerCase())
  );
  const clean = sanitizeMapAssetInput(rawInput, existing || null);

  if (dbReady && pool) {
    try {
      // Check slug collision with a different ID
      const slugCheck = await pool.query(
        `SELECT id FROM map_assets WHERE slug = $1 AND id <> $2 LIMIT 1`,
        [clean.slug, clean.id]
      );
      if (slugCheck.rowCount > 0) {
        return { ok: false, error: `Mã slug "${clean.slug}" đã tồn tại ở asset khác.` };
      }

      const res = await pool.query(
        `INSERT INTO map_assets (
           id, slug, name_i18n, description_i18n, lore_i18n,
           behavior_type, tags, default_model_path, blob_sha256,
           model_meta_json, transform_json, animation_json,
           collider_json, placement_json, behavior_config_json,
           is_builtin, updated_by, updated_at
         )
         VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7::jsonb,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15::jsonb,$16,$17,NOW())
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           name_i18n = EXCLUDED.name_i18n,
           description_i18n = EXCLUDED.description_i18n,
           lore_i18n = EXCLUDED.lore_i18n,
           behavior_type = EXCLUDED.behavior_type,
           tags = EXCLUDED.tags,
           default_model_path = EXCLUDED.default_model_path,
           blob_sha256 = EXCLUDED.blob_sha256,
           model_meta_json = EXCLUDED.model_meta_json,
           transform_json = EXCLUDED.transform_json,
           animation_json = EXCLUDED.animation_json,
           collider_json = EXCLUDED.collider_json,
           placement_json = EXCLUDED.placement_json,
           behavior_config_json = EXCLUDED.behavior_config_json,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
         RETURNING id, slug, name_i18n, description_i18n, lore_i18n,
                   behavior_type, tags, default_model_path, blob_sha256,
                   model_meta_json, transform_json, animation_json,
                   collider_json, placement_json, behavior_config_json,
                   is_builtin, updated_by, updated_at`,
        [
          clean.id,
          clean.slug,
          JSON.stringify(clean.name),
          JSON.stringify(clean.description),
          JSON.stringify(clean.lore),
          clean.behaviorType,
          JSON.stringify(clean.tags),
          clean.defaultModelPath,
          clean.blobSha256,
          JSON.stringify(clean.modelMeta),
          JSON.stringify(clean.transform),
          JSON.stringify(clean.animation),
          JSON.stringify(clean.collider),
          JSON.stringify(clean.placement),
          JSON.stringify(clean.behaviorConfig),
          Boolean(clean.isBuiltin),
          String(adminName || 'admin').slice(0, 64),
        ]
      );
      const saved = mapAssetRowToDto(res.rows[0]);
      await seedAndLoadMapAssets();
      return {
        ok: true,
        asset: saved,
        assets: activeMapAssetsList,
        version: activeMapAssetsVersion,
      };
    } catch (err) {
      console.warn('[Lumina DB] upsertMapAsset failed:', err.message);
      return { ok: false, error: `Không thể lưu asset: ${err.message}` };
    }
  }

  // In-memory fallback
  const saved = {
    ...clean,
    updatedBy: String(adminName || 'admin'),
    updatedAt: new Date().toISOString(),
  };
  const idx = activeMapAssetsList.findIndex((a) => a.id === saved.id);
  if (idx >= 0) activeMapAssetsList[idx] = saved;
  else activeMapAssetsList.unshift(saved);
  activeMapAssetsVersion += 1;
  return {
    ok: true,
    asset: saved,
    assets: activeMapAssetsList,
    version: activeMapAssetsVersion,
  };
}

export async function deleteMapAsset(assetId) {
  const id = String(assetId || '').trim().toLowerCase();
  if (!id) return { ok: false, error: 'Thiếu ID asset.' };

  const target = activeMapAssetsList.find((a) => a.id === id);
  if (target?.isBuiltin) {
    return {
      ok: false,
      error: 'Không thể xóa Asset gốc mặc định (bạn vẫn có thể sửa model/thông số hoặc gỡ khỏi vùng bản đồ).',
    };
  }

  if (dbReady && pool) {
    try {
      const res = await pool.query('DELETE FROM map_assets WHERE id = $1 AND is_builtin = FALSE RETURNING id', [id]);
      if (res.rowCount === 0) {
        return { ok: false, error: 'Không tìm thấy asset hoặc đây là asset mặc định.' };
      }
      await seedAndLoadMapAssets();
      return { ok: true, assets: activeMapAssetsList, version: activeMapAssetsVersion };
    } catch (err) {
      console.warn('[Lumina DB] deleteMapAsset failed:', err.message);
      return { ok: false, error: 'Không thể xóa asset khỏi database.' };
    }
  }

  activeMapAssetsList = activeMapAssetsList.filter((a) => a.id !== id);
  activeMapAssetsVersion += 1;
  return { ok: true, assets: activeMapAssetsList, version: activeMapAssetsVersion };
}

// ---------------------------------------------------------------------------
// Data-Driven Weather Presets Library (`weather_presets`)
// ---------------------------------------------------------------------------
let activeWeatherPresetsList = DEFAULT_SEED_WEATHER_PRESETS.map((w) => formatWeatherPresetUrls(structuredClone(w)));
let activeWeatherPresetsVersion = 1;

function formatWeatherPresetUrls(preset) {
  const particleModelUrl = preset.particleBlobSha256
    ? `/api/blobs/${preset.particleBlobSha256}`
    : preset.defaultParticleModelPath || null;
  const footprintModelUrl = preset.footprints?.blobSha256
    ? `/api/blobs/${preset.footprints.blobSha256}`
    : preset.footprints?.defaultModelPath || null;
  return {
    ...preset,
    particleModelUrl,
    footprints: {
      ...preset.footprints,
      modelUrl: footprintModelUrl,
    },
  };
}

function mapWeatherPresetRow(row) {
  const clean = sanitizeWeatherPreset({
    id: row.id,
    slug: row.slug,
    name: row.name_i18n,
    description: row.description_i18n,
    category: row.category,
    iconKey: row.icon_key,
    defaultParticleModelPath: row.default_particle_model_path,
    particleBlobSha256: row.particle_blob_sha256,
    particleModelMeta: row.particle_model_meta_json,
    particles: row.particles_json,
    footprints: row.footprints_json,
    atmosphere: row.atmosphere_json,
    playerEffects: row.player_effects_json,
    isBuiltin: Boolean(row.is_builtin),
  });
  return {
    ...formatWeatherPresetUrls(clean),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

export function getActiveWeatherPresets() {
  return activeWeatherPresetsList;
}

export function getActiveWeatherPresetsVersion() {
  return activeWeatherPresetsVersion;
}

export async function seedAndLoadWeatherPresets() {
  if (!dbReady || !pool) return activeWeatherPresetsList;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS weather_presets (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name_i18n JSONB NOT NULL,
        description_i18n JSONB NOT NULL,
        category TEXT NOT NULL DEFAULT 'PRECIPITATION',
        icon_key TEXT NOT NULL DEFAULT 'clear',
        default_particle_model_path TEXT,
        particle_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
        particle_model_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        particles_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        footprints_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        atmosphere_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        player_effects_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_builtin BOOLEAN NOT NULL DEFAULT false,
        updated_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    for (const seed of DEFAULT_SEED_WEATHER_PRESETS) {
      await pool.query(
        `INSERT INTO weather_presets (
          id, slug, name_i18n, description_i18n, category, icon_key,
          default_particle_model_path, particle_blob_sha256, particle_model_meta_json,
          particles_json, footprints_json, atmosphere_json, player_effects_json,
          is_builtin, updated_by
        ) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14,'system')
        ON CONFLICT (id) DO NOTHING`,
        [
          seed.id,
          seed.slug,
          JSON.stringify(seed.name),
          JSON.stringify(seed.description),
          seed.category,
          seed.iconKey,
          seed.defaultParticleModelPath,
          seed.particleBlobSha256,
          JSON.stringify(seed.particleModelMeta || {}),
          JSON.stringify(seed.particles || {}),
          JSON.stringify(seed.footprints || {}),
          JSON.stringify(seed.atmosphere || {}),
          JSON.stringify(seed.playerEffects || {}),
          true,
        ]
      );
    }

    const res = await pool.query(
      `SELECT id, slug, name_i18n, description_i18n, category, icon_key,
              default_particle_model_path, particle_blob_sha256, particle_model_meta_json,
              particles_json, footprints_json, atmosphere_json, player_effects_json,
              is_builtin, updated_at
       FROM weather_presets
       ORDER BY is_builtin DESC, created_at ASC, id ASC`
    );
    activeWeatherPresetsList = res.rows.map(mapWeatherPresetRow);
    activeWeatherPresetsVersion += 1;
  } catch (err) {
    console.warn('[Lumina DB] seedAndLoadWeatherPresets failed:', err.message);
  }
  return activeWeatherPresetsList;
}

export async function upsertWeatherPreset(rawInput, updatedBy = 'admin') {
  const existing = activeWeatherPresetsList.find((w) => w.id === String(rawInput?.id || '').trim().toLowerCase()) || null;
  const clean = sanitizeWeatherPreset(rawInput, existing);
  const formatted = formatWeatherPresetUrls(clean);

  if (dbReady && pool) {
    try {
      await pool.query(
        `INSERT INTO weather_presets (
          id, slug, name_i18n, description_i18n, category, icon_key,
          default_particle_model_path, particle_blob_sha256, particle_model_meta_json,
          particles_json, footprints_json, atmosphere_json, player_effects_json,
          is_builtin, updated_by, updated_at
        ) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,NOW())
        ON CONFLICT (id) DO UPDATE SET
          slug = EXCLUDED.slug,
          name_i18n = EXCLUDED.name_i18n,
          description_i18n = EXCLUDED.description_i18n,
          category = EXCLUDED.category,
          icon_key = EXCLUDED.icon_key,
          default_particle_model_path = EXCLUDED.default_particle_model_path,
          particle_blob_sha256 = EXCLUDED.particle_blob_sha256,
          particle_model_meta_json = EXCLUDED.particle_model_meta_json,
          particles_json = EXCLUDED.particles_json,
          footprints_json = EXCLUDED.footprints_json,
          atmosphere_json = EXCLUDED.atmosphere_json,
          player_effects_json = EXCLUDED.player_effects_json,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()`,
        [
          clean.id,
          clean.slug,
          JSON.stringify(clean.name),
          JSON.stringify(clean.description),
          clean.category,
          clean.iconKey,
          clean.defaultParticleModelPath,
          clean.particleBlobSha256,
          JSON.stringify(clean.particleModelMeta || {}),
          JSON.stringify(clean.particles || {}),
          JSON.stringify(clean.footprints || {}),
          JSON.stringify(clean.atmosphere || {}),
          JSON.stringify(clean.playerEffects || {}),
          clean.isBuiltin,
          updatedBy,
        ]
      );
      await seedAndLoadWeatherPresets();
      const saved = activeWeatherPresetsList.find((w) => w.id === clean.id) || formatted;
      return { ok: true, preset: saved, presets: activeWeatherPresetsList, version: activeWeatherPresetsVersion };
    } catch (err) {
      console.warn('[Lumina DB] upsertWeatherPreset failed:', err.message);
      return { ok: false, error: 'Không thể lưu cấu hình thời tiết vào database.' };
    }
  }

  const idx = activeWeatherPresetsList.findIndex((w) => w.id === formatted.id);
  if (idx >= 0) activeWeatherPresetsList[idx] = formatted;
  else activeWeatherPresetsList.push(formatted);
  activeWeatherPresetsVersion += 1;
  return { ok: true, preset: formatted, presets: activeWeatherPresetsList, version: activeWeatherPresetsVersion };
}

export async function deleteWeatherPreset(weatherId) {
  const id = String(weatherId || '').trim().toLowerCase();
  if (!id) return { ok: false, error: 'Thiếu ID thời tiết.' };
  const target = activeWeatherPresetsList.find((w) => w.id === id);
  if (target?.isBuiltin) {
    return { ok: false, error: 'Không thể xóa thời tiết mặc định (bạn có thể chỉnh sửa thông số).' };
  }
  if (dbReady && pool) {
    try {
      const res = await pool.query('DELETE FROM weather_presets WHERE id = $1 AND is_builtin = FALSE RETURNING id', [id]);
      if (res.rowCount === 0) return { ok: false, error: 'Không tìm thấy thời tiết hoặc đây là mẫu gốc.' };
      await seedAndLoadWeatherPresets();
      return { ok: true, presets: activeWeatherPresetsList, version: activeWeatherPresetsVersion };
    } catch (err) {
      console.warn('[Lumina DB] deleteWeatherPreset failed:', err.message);
      return { ok: false, error: 'Không thể xóa thời tiết.' };
    }
  }
  activeWeatherPresetsList = activeWeatherPresetsList.filter((w) => w.id !== id);
  activeWeatherPresetsVersion += 1;
  return { ok: true, presets: activeWeatherPresetsList, version: activeWeatherPresetsVersion };
}

export async function resetWeatherPresetsToDefault(updatedBy = 'admin') {
  if (dbReady && pool) {
    try {
      for (const seed of DEFAULT_SEED_WEATHER_PRESETS) {
        await pool.query(
          `INSERT INTO weather_presets (
            id, slug, name_i18n, description_i18n, category, icon_key,
            default_particle_model_path, particle_blob_sha256, particle_model_meta_json,
            particles_json, footprints_json, atmosphere_json, player_effects_json,
            is_builtin, updated_by, updated_at
          ) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,TRUE,$14,NOW())
          ON CONFLICT (id) DO UPDATE SET
            name_i18n = EXCLUDED.name_i18n,
            description_i18n = EXCLUDED.description_i18n,
            category = EXCLUDED.category,
            icon_key = EXCLUDED.icon_key,
            default_particle_model_path = EXCLUDED.default_particle_model_path,
            particle_blob_sha256 = NULL,
            particle_model_meta_json = EXCLUDED.particle_model_meta_json,
            particles_json = EXCLUDED.particles_json,
            footprints_json = EXCLUDED.footprints_json,
            atmosphere_json = EXCLUDED.atmosphere_json,
            player_effects_json = EXCLUDED.player_effects_json,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()`,
          [
            seed.id,
            seed.slug,
            JSON.stringify(seed.name),
            JSON.stringify(seed.description),
            seed.category,
            seed.iconKey,
            seed.defaultParticleModelPath,
            null,
            JSON.stringify(seed.particleModelMeta || {}),
            JSON.stringify(seed.particles || {}),
            JSON.stringify(seed.footprints || {}),
            JSON.stringify(seed.atmosphere || {}),
            JSON.stringify(seed.playerEffects || {}),
            updatedBy,
          ]
        );
      }
      await seedAndLoadWeatherPresets();
      return { ok: true, presets: activeWeatherPresetsList, version: activeWeatherPresetsVersion };
    } catch (err) {
      console.warn('[Lumina DB] resetWeatherPresetsToDefault failed:', err.message);
      return { ok: false, error: 'Không thể khôi phục thời tiết mặc định.' };
    }
  }
  activeWeatherPresetsList = DEFAULT_SEED_WEATHER_PRESETS.map((w) => formatWeatherPresetUrls(structuredClone(w)));
  activeWeatherPresetsVersion += 1;
  return { ok: true, presets: activeWeatherPresetsList, version: activeWeatherPresetsVersion };
}

function collectTerrainBlobUsageMap() {
  const map = new Map();
  const mats = activeWorldRegionsConfig?.terrainMaterials || [];
  for (const m of mats) {
    if (typeof m?.blobSha256 === 'string' && m.blobSha256.length === 64) {
      const list = map.get(m.blobSha256) || [];
      list.push({
        source: 'TERRAIN',
        id: m.id,
        name: m.name?.vi || m.name?.en || m.id,
        kind: m.kind,
      });
      map.set(m.blobSha256, list);
    }
  }
  return map;
}

export async function listAssetBlobsWithUsage() {
  const terrainMap = collectTerrainBlobUsageMap();
  if (!dbReady || !pool) {
    const blobs = [];
    for (const [sha256, v] of blobLruMap.entries()) {
      const usedBy = [];
      for (const a of activeMapAssetsList) {
        if (a.blobSha256 === sha256) {
          usedBy.push({ source: 'MAP_ASSET', id: a.id, name: a.name?.vi || a.id });
        }
      }
      for (const c of activeCreatureAssetsList) {
        if (c.blobSha256 === sha256) {
          usedBy.push({ source: 'CREATURE', id: c.id, name: c.name?.vi || c.id });
        }
      }
      const tList = terrainMap.get(sha256);
      if (tList) usedBy.push(...tList);
      blobs.push({
        sha256,
        filename: v.filename || 'model.glb',
        mimeType: v.mimeType || 'model/gltf-binary',
        byteSize: Number(v.byteSize || 0),
        createdAt: null,
        isOrphan: usedBy.length === 0,
        usedBy,
      });
    }
    const storage = await getMapAssetStorageStats();
    return { ok: true, blobs, storage };
  }
  try {
    const [blobRes, mapRes, creatureRes, itemRes, currencyRes, skinRes, cfgRes] = await Promise.all([
      pool.query(
        `SELECT sha256, mime_type, byte_size, filename, created_at
         FROM asset_blobs
         ORDER BY created_at DESC`
      ),
      pool.query(
        `SELECT id, name_i18n, blob_sha256 FROM map_assets WHERE blob_sha256 IS NOT NULL`
      ),
      pool.query(
        `SELECT id, name_i18n, blob_sha256 FROM creature_assets WHERE blob_sha256 IS NOT NULL`
      ),
      pool.query(
        `SELECT id, name_i18n, model_blob_sha256, icon_blob_sha256 FROM item_definitions`
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, name_i18n, model_blob_sha256, icon_blob_sha256 FROM currency_definitions`
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, name_i18n, model_blob_sha256, icon_blob_sha256 FROM character_skins`
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT config FROM game_config WHERE id = 'default' LIMIT 1`
      ).catch(() => ({ rows: [] })),
    ]);

    const usageBySha = new Map();
    const pushUse = (sha, entry) => {
      if (!sha) return;
      const arr = usageBySha.get(sha) || [];
      arr.push(entry);
      usageBySha.set(sha, arr);
    };
    for (const r of mapRes.rows) {
      pushUse(r.blob_sha256, {
        source: 'MAP_ASSET',
        id: r.id,
        name: r.name_i18n?.vi || r.name_i18n?.en || r.id,
      });
    }
    for (const r of creatureRes.rows) {
      pushUse(r.blob_sha256, {
        source: 'CREATURE',
        id: r.id,
        name: r.name_i18n?.vi || r.name_i18n?.en || r.id,
      });
    }
    for (const r of itemRes.rows) {
      const label = r.name_i18n?.vi || r.name_i18n?.en || r.id;
      if (r.model_blob_sha256) pushUse(r.model_blob_sha256, { source: 'ITEM', id: r.id, name: label });
      if (r.icon_blob_sha256) pushUse(r.icon_blob_sha256, { source: 'ITEM', id: r.id, name: `${label} (Icon)` });
    }
    for (const r of currencyRes.rows) {
      const label = r.name_i18n?.vi || r.name_i18n?.en || r.id;
      if (r.model_blob_sha256) pushUse(r.model_blob_sha256, { source: 'CURRENCY', id: r.id, name: label });
      if (r.icon_blob_sha256) pushUse(r.icon_blob_sha256, { source: 'CURRENCY', id: r.id, name: `${label} (Icon)` });
    }
    for (const r of skinRes.rows) {
      const label = r.name_i18n?.vi || r.name_i18n?.en || r.id;
      if (r.model_blob_sha256) pushUse(r.model_blob_sha256, { source: 'CHARACTER_SKIN', id: r.id, name: label });
      if (r.icon_blob_sha256) pushUse(r.icon_blob_sha256, { source: 'CHARACTER_SKIN', id: r.id, name: `${label} (Icon)` });
    }
    const cfgAudio = cfgRes.rows[0]?.config?.audio?.contexts;
    if (cfgAudio && typeof cfgAudio === 'object') {
      for (const [ctxKey, ctxObj] of Object.entries(cfgAudio)) {
        const tracks = Array.isArray(ctxObj?.tracks) ? ctxObj.tracks : [];
        for (const tr of tracks) {
          if (tr?.blobSha256) {
            pushUse(tr.blobSha256, {
              source: 'AUDIO_BGM',
              id: `${ctxKey}:${tr.id}`,
              name: `BGM ${ctxKey}: ${tr.title?.vi || tr.id}`,
            });
          }
        }
      }
    }
    for (const [sha, list] of terrainMap.entries()) {
      for (const item of list) pushUse(sha, item);
    }

    let totalBytes = 0;
    let orphanBlobs = 0;
    const blobs = blobRes.rows.map((row) => {
      const usedBy = usageBySha.get(row.sha256) || [];
      const byteSize = Number(row.byte_size || 0);
      totalBytes += byteSize;
      const isOrphan = usedBy.length === 0;
      if (isOrphan) orphanBlobs += 1;
      return {
        sha256: row.sha256,
        filename: row.filename || 'model.glb',
        mimeType: row.mime_type || 'model/gltf-binary',
        byteSize,
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
        isOrphan,
        usedBy,
      };
    });

    return {
      ok: true,
      blobs,
      storage: {
        totalBlobs: blobs.length,
        totalBytes,
        orphanBlobs,
        dbConnected: true,
      },
    };
  } catch (err) {
    console.warn('[Lumina DB] listAssetBlobsWithUsage failed:', err.message);
    return { ok: false, error: `Không thể đọc danh sách blob: ${err.message}`, blobs: [] };
  }
}

export async function deleteAssetBlobBySha256(sha256) {
  if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
    return { ok: false, error: 'Mã SHA-256 không hợp lệ.' };
  }
  const terrainMap = collectTerrainBlobUsageMap();
  if (terrainMap.has(sha256)) {
    return { ok: false, error: 'Blob đang được sử dụng bởi Vật liệu địa hình, không thể xoá.' };
  }
  if (!dbReady || !pool) {
    const old = blobLruMap.get(sha256);
    if (!old) return { ok: false, error: 'Không tìm thấy blob.' };
    blobLruCurrentBytes -= old.byteSize;
    blobLruMap.delete(sha256);
    return { ok: true, deletedCount: 1, freedBytes: old.byteSize };
  }
  try {
    const res = await pool.query(
      `
      DELETE FROM asset_blobs
      WHERE sha256 = $1
      AND NOT EXISTS (
        SELECT 1 FROM map_assets m WHERE m.blob_sha256 = asset_blobs.sha256
      )
      AND NOT EXISTS (
        SELECT 1 FROM creature_assets c WHERE c.blob_sha256 = asset_blobs.sha256
      )
      RETURNING sha256, byte_size
      `,
      [sha256]
    );
    if ((res.rowCount || 0) === 0) {
      return {
        ok: false,
        error: 'Blob không tồn tại hoặc đang được một Asset khác sử dụng.',
      };
    }
    const freedBytes = Number(res.rows[0]?.byte_size || 0);
    if (blobLruMap.has(sha256)) {
      const old = blobLruMap.get(sha256);
      blobLruCurrentBytes -= old.byteSize;
      blobLruMap.delete(sha256);
    }
    return { ok: true, deletedCount: 1, freedBytes };
  } catch (err) {
    console.warn('[Lumina DB] deleteAssetBlobBySha256 failed:', err.message);
    return { ok: false, error: `Không thể xoá blob: ${err.message}` };
  }
}

export async function pruneOrphanAssetBlobs() {
  if (!dbReady || !pool) {
    return { ok: true, deletedCount: 0, freedBytes: 0 };
  }
  try {
    const terrainShas = Array.from(collectTerrainBlobUsageMap().keys());
    const sql =
      terrainShas.length > 0
        ? `
          DELETE FROM asset_blobs
          WHERE NOT EXISTS (
            SELECT 1 FROM map_assets m WHERE m.blob_sha256 = asset_blobs.sha256
          )
          AND NOT EXISTS (
            SELECT 1 FROM creature_assets c WHERE c.blob_sha256 = asset_blobs.sha256
          )
          AND NOT (asset_blobs.sha256 = ANY($1::text[]))
          RETURNING sha256, byte_size
        `
        : `
          DELETE FROM asset_blobs
          WHERE NOT EXISTS (
            SELECT 1 FROM map_assets m WHERE m.blob_sha256 = asset_blobs.sha256
          )
          AND NOT EXISTS (
            SELECT 1 FROM creature_assets c WHERE c.blob_sha256 = asset_blobs.sha256
          )
          RETURNING sha256, byte_size
        `;
    const res = terrainShas.length > 0 ? await pool.query(sql, [terrainShas]) : await pool.query(sql);
    let freedBytes = 0;
    for (const row of res.rows) {
      freedBytes += Number(row.byte_size || 0);
      if (blobLruMap.has(row.sha256)) {
        const old = blobLruMap.get(row.sha256);
        blobLruCurrentBytes -= old.byteSize;
        blobLruMap.delete(row.sha256);
      }
    }
    return {
      ok: true,
      deletedCount: res.rowCount || 0,
      freedBytes,
    };
  } catch (err) {
    console.warn('[Lumina DB] pruneOrphanAssetBlobs failed:', err.message);
    return { ok: false, error: `Không thể dọn dẹp blob thừa: ${err.message}` };
  }
}

// ============================================================================
// CREATURE (MONSTER & BOSS) ASSET LIBRARY (`creature_assets`)
// ============================================================================

let activeCreatureAssetsList = DEFAULT_SEED_CREATURE_ASSETS.map((c) => ({
  ...c,
  modelUrl: c.blobSha256 ? `/api/blobs/${c.blobSha256}` : c.defaultModelPath,
}));
let activeCreatureAssetsVersion = 1;

function mapCreatureAssetRow(row) {
  const sanitized = sanitizeCreatureAssetInput(
    {
      id: row.id,
      slug: row.slug,
      category: row.category,
      tier: row.tier,
      archetype: row.archetype,
      element: row.element,
      name: row.name_i18n,
      title: row.title_i18n,
      description: row.description_i18n,
      lore: row.lore_i18n,
      tags: row.tags,
      defaultModelPath: row.default_model_path,
      blobSha256: row.blob_sha256,
      modelMeta: row.model_meta_json,
      transform: row.transform_json,
      animation: row.animation_json,
      combat: row.combat_stats_json,
      ai: row.ai_behavior_json,
      skills: row.skills_json,
      rewards: row.rewards_json,
      vfx: row.vfx_json,
    },
    { id: row.id, slug: row.slug, isBuiltin: Boolean(row.is_builtin) }
  );
  return {
    ...sanitized,
    modelUrl: sanitized.blobSha256 ? `/api/blobs/${sanitized.blobSha256}` : sanitized.defaultModelPath,
    updatedBy: row.updated_by || null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export function getActiveCreatureAssets() {
  return activeCreatureAssetsList;
}

export function getActiveCreatureAssetsVersion() {
  return activeCreatureAssetsVersion;
}

export async function seedAndLoadCreatureAssets() {
  if (!dbReady || !pool) return activeCreatureAssetsList;
  try {
    for (const seed of DEFAULT_SEED_CREATURE_ASSETS) {
      await pool.query(
        `INSERT INTO creature_assets (
          id, slug, category, tier, archetype, element,
          name_i18n, title_i18n, description_i18n, lore_i18n, tags,
          default_model_path, blob_sha256, model_meta_json,
          transform_json, animation_json, combat_stats_json,
          ai_behavior_json, skills_json, rewards_json, vfx_json,
          is_builtin, updated_by, updated_at
        )
        VALUES (
          $1,$2,$3,$4,$5,$6,
          $7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,
          $12,$13,$14::jsonb,
          $15::jsonb,$16::jsonb,$17::jsonb,
          $18::jsonb,$19::jsonb,$20::jsonb,$21::jsonb,
          TRUE,'system',NOW()
        )
        ON CONFLICT (id) DO NOTHING`,
        [
          seed.id,
          seed.slug,
          seed.category,
          seed.tier,
          seed.archetype,
          seed.element,
          JSON.stringify(seed.name),
          JSON.stringify(seed.title),
          JSON.stringify(seed.description),
          JSON.stringify(seed.lore),
          JSON.stringify(seed.tags),
          seed.defaultModelPath,
          seed.blobSha256,
          JSON.stringify(seed.modelMeta),
          JSON.stringify(seed.transform),
          JSON.stringify(seed.animation),
          JSON.stringify(seed.combat),
          JSON.stringify(seed.ai),
          JSON.stringify(seed.skills),
          JSON.stringify(seed.rewards),
          JSON.stringify(seed.vfx),
        ]
      );
    }

    const res = await pool.query(
      `SELECT id, slug, category, tier, archetype, element,
              name_i18n, title_i18n, description_i18n, lore_i18n, tags,
              default_model_path, blob_sha256, model_meta_json,
              transform_json, animation_json, combat_stats_json,
              ai_behavior_json, skills_json, rewards_json, vfx_json,
              is_builtin, updated_by, updated_at
       FROM creature_assets
       ORDER BY is_builtin DESC, category ASC, updated_at DESC`
    );
    activeCreatureAssetsList = res.rows.map(mapCreatureAssetRow);
    activeCreatureAssetsVersion += 1;
    return activeCreatureAssetsList;
  } catch (err) {
    console.warn('[Lumina DB] seedAndLoadCreatureAssets failed:', err.message);
    return activeCreatureAssetsList;
  }
}

export async function upsertCreatureAsset(rawInput, adminName = 'admin') {
  const existing = activeCreatureAssetsList.find(
    (c) => c.id === rawInput?.id || (rawInput?.slug && c.slug === rawInput.slug)
  );
  const clean = sanitizeCreatureAssetInput(rawInput, existing || null);
  const resolved = {
    ...clean,
    modelUrl: clean.blobSha256 ? `/api/blobs/${clean.blobSha256}` : clean.defaultModelPath,
    updatedBy: adminName,
    updatedAt: new Date().toISOString(),
  };

  if (dbReady && pool) {
    try {
      const conflict = await pool.query(
        `SELECT id FROM creature_assets WHERE slug = $1 AND id <> $2 LIMIT 1`,
        [clean.slug, clean.id]
      );
      if (conflict.rowCount > 0) {
        return { ok: false, error: `Mã slug "${clean.slug}" đã tồn tại ở Quái/Boss khác.` };
      }

      await pool.query(
        `INSERT INTO creature_assets (
          id, slug, category, tier, archetype, element,
          name_i18n, title_i18n, description_i18n, lore_i18n, tags,
          default_model_path, blob_sha256, model_meta_json,
          transform_json, animation_json, combat_stats_json,
          ai_behavior_json, skills_json, rewards_json, vfx_json,
          is_builtin, updated_by, updated_at
        )
        VALUES (
          $1,$2,$3,$4,$5,$6,
          $7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,
          $12,$13,$14::jsonb,
          $15::jsonb,$16::jsonb,$17::jsonb,
          $18::jsonb,$19::jsonb,$20::jsonb,$21::jsonb,
          $22,$23,NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          slug = EXCLUDED.slug,
          category = EXCLUDED.category,
          tier = EXCLUDED.tier,
          archetype = EXCLUDED.archetype,
          element = EXCLUDED.element,
          name_i18n = EXCLUDED.name_i18n,
          title_i18n = EXCLUDED.title_i18n,
          description_i18n = EXCLUDED.description_i18n,
          lore_i18n = EXCLUDED.lore_i18n,
          tags = EXCLUDED.tags,
          default_model_path = EXCLUDED.default_model_path,
          blob_sha256 = EXCLUDED.blob_sha256,
          model_meta_json = EXCLUDED.model_meta_json,
          transform_json = EXCLUDED.transform_json,
          animation_json = EXCLUDED.animation_json,
          combat_stats_json = EXCLUDED.combat_stats_json,
          ai_behavior_json = EXCLUDED.ai_behavior_json,
          skills_json = EXCLUDED.skills_json,
          rewards_json = EXCLUDED.rewards_json,
          vfx_json = EXCLUDED.vfx_json,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()`,
        [
          clean.id,
          clean.slug,
          clean.category,
          clean.tier,
          clean.archetype,
          clean.element,
          JSON.stringify(clean.name),
          JSON.stringify(clean.title),
          JSON.stringify(clean.description),
          JSON.stringify(clean.lore),
          JSON.stringify(clean.tags),
          clean.defaultModelPath,
          clean.blobSha256,
          JSON.stringify(clean.modelMeta),
          JSON.stringify(clean.transform),
          JSON.stringify(clean.animation),
          JSON.stringify(clean.combat),
          JSON.stringify(clean.ai),
          JSON.stringify(clean.skills),
          JSON.stringify(clean.rewards),
          JSON.stringify(clean.vfx),
          Boolean(clean.isBuiltin),
          adminName,
        ]
      );
    } catch (err) {
      console.warn('[Lumina DB] upsertCreatureAsset failed:', err.message);
      return { ok: false, error: `Lỗi lưu PostgreSQL: ${err.message}` };
    }
  }

  const idx = activeCreatureAssetsList.findIndex((c) => c.id === resolved.id);
  if (idx >= 0) {
    activeCreatureAssetsList[idx] = resolved;
  } else {
    activeCreatureAssetsList = [resolved, ...activeCreatureAssetsList];
  }
  activeCreatureAssetsVersion += 1;

  return {
    ok: true,
    creature: resolved,
    creatures: activeCreatureAssetsList,
    version: activeCreatureAssetsVersion,
    persisted: Boolean(dbReady && pool),
  };
}

export async function deleteCreatureAsset(id) {
  const target = activeCreatureAssetsList.find((c) => c.id === id);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy Quái/Boss này.' };
  }
  if (target.isBuiltin) {
    return { ok: false, error: 'Không thể xóa Quái/Boss mặc định của hệ thống (bạn có thể sửa hoặc nhân bản).' };
  }
  if (dbReady && pool) {
    try {
      await pool.query('DELETE FROM creature_assets WHERE id = $1 AND is_builtin = FALSE', [id]);
    } catch (err) {
      console.warn('[Lumina DB] deleteCreatureAsset failed:', err.message);
      return { ok: false, error: `Lỗi xóa PostgreSQL: ${err.message}` };
    }
  }
  activeCreatureAssetsList = activeCreatureAssetsList.filter((c) => c.id !== id);
  activeCreatureAssetsVersion += 1;
  return { ok: true, creatures: activeCreatureAssetsList, version: activeCreatureAssetsVersion };
}

// ============================================================================
// DYNAMIC SKILL DEFINITIONS LIBRARY (`skill_definitions`)
// ============================================================================

let activeSkillDefinitionsList = BUILTIN_SKILL_DEFINITIONS.map((s) => sanitizeSkillDefinition(s, s));
let activeSkillDefinitionsVersion = 1;

function mapSkillDefinitionRow(row) {
  return sanitizeSkillDefinition(
    {
      id: row.id,
      slug: row.slug,
      ownerScope: row.owner_scope,
      deliveryType: row.delivery_type,
      element: row.element,
      name: row.name_i18n,
      description: row.description_i18n,
      targeting: row.targeting_json,
      timing: row.timing_json,
      telegraph: row.telegraph_json,
      payload: row.payload_json,
      presentation: row.presentation_json,
      phase2Override: row.phase2_override_json,
      isBuiltin: Boolean(row.is_builtin),
      updatedBy: row.updated_by || null,
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    },
    { id: row.id, slug: row.slug, isBuiltin: Boolean(row.is_builtin) }
  );
}

export function getActiveSkillDefinitions() {
  return activeSkillDefinitionsList;
}

export function getActiveSkillDefinitionsVersion() {
  return activeSkillDefinitionsVersion;
}

export async function seedAndLoadSkillDefinitions() {
  if (!dbReady || !pool) return activeSkillDefinitionsList;
  try {
    for (const seed of BUILTIN_SKILL_DEFINITIONS) {
      await pool.query(
        `INSERT INTO skill_definitions (
          id, slug, owner_scope, delivery_type, element,
          name_i18n, description_i18n,
          targeting_json, timing_json, telegraph_json,
          payload_json, presentation_json, phase2_override_json,
          is_builtin, updated_by, updated_at
        )
        VALUES (
          $1,$2,$3,$4,$5,
          $6::jsonb,$7::jsonb,
          $8::jsonb,$9::jsonb,$10::jsonb,
          $11::jsonb,$12::jsonb,$13::jsonb,
          TRUE,'system',NOW()
        )
        ON CONFLICT (id) DO NOTHING`,
        [
          seed.id,
          seed.slug,
          seed.ownerScope,
          seed.deliveryType,
          seed.element,
          JSON.stringify(seed.name),
          JSON.stringify(seed.description),
          JSON.stringify(seed.targeting),
          JSON.stringify(seed.timing),
          JSON.stringify(seed.telegraph),
          JSON.stringify(seed.payload),
          JSON.stringify(seed.presentation),
          JSON.stringify(seed.phase2Override || {}),
        ]
      );
    }

    const res = await pool.query(
      `SELECT id, slug, owner_scope, delivery_type, element,
              name_i18n, description_i18n,
              targeting_json, timing_json, telegraph_json,
              payload_json, presentation_json, phase2_override_json,
              is_builtin, updated_by, updated_at
       FROM skill_definitions
       ORDER BY is_builtin DESC, updated_at DESC`
    );
    activeSkillDefinitionsList = res.rows.map(mapSkillDefinitionRow);
    activeSkillDefinitionsVersion += 1;
    return activeSkillDefinitionsList;
  } catch (err) {
    console.warn('[Lumina DB] seedAndLoadSkillDefinitions failed:', err.message);
    return activeSkillDefinitionsList;
  }
}

export async function upsertSkillDefinition(rawInput, adminName = 'admin') {
  const existing = activeSkillDefinitionsList.find(
    (s) => s.id === rawInput?.id || (rawInput?.slug && s.slug === rawInput.slug)
  );
  const clean = sanitizeSkillDefinition(rawInput, existing || null);
  const resolved = {
    ...clean,
    updatedBy: adminName,
    updatedAt: new Date().toISOString(),
  };

  if (dbReady && pool) {
    try {
      const slugConflict = await pool.query(
        'SELECT id FROM skill_definitions WHERE slug = $1 AND id <> $2 LIMIT 1',
        [resolved.slug, resolved.id]
      );
      if (slugConflict.rows.length > 0) {
        return { ok: false, error: `Mã slug kỹ năng "${resolved.slug}" đã tồn tại.` };
      }

      await pool.query(
        `INSERT INTO skill_definitions (
          id, slug, owner_scope, delivery_type, element,
          name_i18n, description_i18n,
          targeting_json, timing_json, telegraph_json,
          payload_json, presentation_json, phase2_override_json,
          is_builtin, updated_by, updated_at
        )
        VALUES (
          $1,$2,$3,$4,$5,
          $6::jsonb,$7::jsonb,
          $8::jsonb,$9::jsonb,$10::jsonb,
          $11::jsonb,$12::jsonb,$13::jsonb,
          $14,$15,NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          slug = EXCLUDED.slug,
          owner_scope = EXCLUDED.owner_scope,
          delivery_type = EXCLUDED.delivery_type,
          element = EXCLUDED.element,
          name_i18n = EXCLUDED.name_i18n,
          description_i18n = EXCLUDED.description_i18n,
          targeting_json = EXCLUDED.targeting_json,
          timing_json = EXCLUDED.timing_json,
          telegraph_json = EXCLUDED.telegraph_json,
          payload_json = EXCLUDED.payload_json,
          presentation_json = EXCLUDED.presentation_json,
          phase2_override_json = EXCLUDED.phase2_override_json,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()`,
        [
          resolved.id,
          resolved.slug,
          resolved.ownerScope,
          resolved.deliveryType,
          resolved.element,
          JSON.stringify(resolved.name),
          JSON.stringify(resolved.description),
          JSON.stringify(resolved.targeting),
          JSON.stringify(resolved.timing),
          JSON.stringify(resolved.telegraph),
          JSON.stringify(resolved.payload),
          JSON.stringify(resolved.presentation),
          JSON.stringify(resolved.phase2Override || {}),
          resolved.isBuiltin,
          adminName,
        ]
      );
    } catch (err) {
      console.warn('[Lumina DB] upsertSkillDefinition failed:', err.message);
      return { ok: false, error: `Lỗi lưu PostgreSQL: ${err.message}` };
    }
  }

  const idx = activeSkillDefinitionsList.findIndex((s) => s.id === resolved.id);
  if (idx >= 0) {
    activeSkillDefinitionsList = [
      ...activeSkillDefinitionsList.slice(0, idx),
      resolved,
      ...activeSkillDefinitionsList.slice(idx + 1),
    ];
  } else {
    activeSkillDefinitionsList = [resolved, ...activeSkillDefinitionsList];
  }
  activeSkillDefinitionsVersion += 1;
  return {
    ok: true,
    skill: resolved,
    skills: activeSkillDefinitionsList,
    version: activeSkillDefinitionsVersion,
    persisted: Boolean(dbReady && pool),
  };
}

export async function deleteSkillDefinition(id) {
  const target = activeSkillDefinitionsList.find((s) => s.id === id);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy kỹ năng này.' };
  }
  if (target.isBuiltin) {
    return { ok: false, error: 'Không thể xóa kỹ năng mặc định của hệ thống (bạn có thể chỉnh sửa hoặc nhân bản).' };
  }
  // Check if any boss is currently referencing this skill in skillSlots or phases.onEnterSkillId
  const usedBy = activeCreatureAssetsList.find((c) => {
    const slots = c?.skills?.skillSlots || [];
    const phases = c?.skills?.phases || [];
    return (
      slots.some((sl) => sl.skillId === id) ||
      phases.some((ph) => ph.onEnterSkillId === id)
    );
  });
  if (usedBy) {
    return {
      ok: false,
      error: `Kỹ năng đang được gắn cho Boss "${usedBy.name?.vi || usedBy.slug}". Hãy gỡ khỏi Boss trước khi xóa.`,
    };
  }
  if (dbReady && pool) {
    try {
      await pool.query('DELETE FROM skill_definitions WHERE id = $1 AND is_builtin = FALSE', [id]);
    } catch (err) {
      console.warn('[Lumina DB] deleteSkillDefinition failed:', err.message);
      return { ok: false, error: `Lỗi xóa PostgreSQL: ${err.message}` };
    }
  }
  activeSkillDefinitionsList = activeSkillDefinitionsList.filter((s) => s.id !== id);
  activeSkillDefinitionsVersion += 1;
  return {
    ok: true,
    skills: activeSkillDefinitionsList,
    version: activeSkillDefinitionsVersion,
  };
}

// ---------------------------------------------------------------------------
// Data-Driven NPC Library (`npc_definitions`)
// ---------------------------------------------------------------------------
let activeNpcDefinitionsList = buildBuiltinNpcDefinitions();
let activeNpcDefinitionsVersion = 1;

export function getActiveNpcDefinitions() {
  return activeNpcDefinitionsList;
}

export function getActiveNpcDefinitionsVersion() {
  return activeNpcDefinitionsVersion;
}

export async function seedAndLoadNpcDefinitions() {
  if (!dbReady || !pool) return activeNpcDefinitionsList;
  try {
    await seedBuiltinNpcDefinitions(pool);
    activeNpcDefinitionsList = await dbListNpcDefinitions(pool, { onlyEnabled: false });
    activeNpcDefinitionsVersion += 1;
  } catch (err) {
    console.warn('[Lumina DB] seedAndLoadNpcDefinitions failed:', err.message);
  }
  return activeNpcDefinitionsList;
}

export async function upsertNpcAsset(rawNpc, updatedBy = 'admin') {
  const clean = sanitizeNpcDefinition(rawNpc);
  if (dbReady && pool) {
    try {
      const saved = await dbUpsertNpcDefinition(pool, clean, updatedBy);
      activeNpcDefinitionsList = await dbListNpcDefinitions(pool, { onlyEnabled: false });
      activeNpcDefinitionsVersion += 1;
      return {
        ok: true,
        npc: saved,
        npcs: activeNpcDefinitionsList,
        version: activeNpcDefinitionsVersion,
      };
    } catch (err) {
      console.warn('[Lumina DB] upsertNpcAsset failed:', err.message);
      return { ok: false, error: `Lỗi lưu NPC vào PostgreSQL: ${err.message}` };
    }
  }
  const idx = activeNpcDefinitionsList.findIndex((n) => n.id === clean.id);
  if (idx >= 0) activeNpcDefinitionsList[idx] = clean;
  else activeNpcDefinitionsList.push(clean);
  activeNpcDefinitionsVersion += 1;
  return {
    ok: true,
    npc: clean,
    npcs: activeNpcDefinitionsList,
    version: activeNpcDefinitionsVersion,
  };
}

export async function deleteNpcAsset(id) {
  if (dbReady && pool) {
    try {
      const deleted = await dbDeleteNpcDefinition(pool, id);
      if (!deleted) {
        return { ok: false, error: 'Không tìm thấy NPC hoặc không thể xóa NPC mặc định.' };
      }
      activeNpcDefinitionsList = await dbListNpcDefinitions(pool, { onlyEnabled: false });
      activeNpcDefinitionsVersion += 1;
      return {
        ok: true,
        npcs: activeNpcDefinitionsList,
        version: activeNpcDefinitionsVersion,
      };
    } catch (err) {
      console.warn('[Lumina DB] deleteNpcAsset failed:', err.message);
      return { ok: false, error: `Lỗi xóa NPC: ${err.message}` };
    }
  }
  activeNpcDefinitionsList = activeNpcDefinitionsList.filter((n) => n.id !== id || n.isBuiltin);
  activeNpcDefinitionsVersion += 1;
  return {
    ok: true,
    npcs: activeNpcDefinitionsList,
    version: activeNpcDefinitionsVersion,
  };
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
