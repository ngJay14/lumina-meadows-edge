-- ============================================================================
-- Migration 0001: Release Engine, Hardened Blob Storage, Global Balance Draft & Admin Audit Logs
-- Phase 1 (v1.1.0) — Strictly Idempotent, Zero Destructive Drops on Legacy 9 Tables
-- ============================================================================

-- 0. Migration tracking table
CREATE TABLE IF NOT EXISTS schema_migrations (
  filename TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. world_releases: Immutable compiled manifests with single active pointer
CREATE TABLE IF NOT EXISTS world_releases (
  id BIGSERIAL PRIMARY KEY,
  version_number SERIAL NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED', 'ARCHIVED')),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  manifest_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  manifest_hash TEXT NOT NULL,
  published_by TEXT NOT NULL DEFAULT 'system',
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_world_releases_single_active
  ON world_releases (is_active)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_world_releases_version_desc
  ON world_releases (version_number DESC);

-- 2. global_balance_draft: Singleton (id = 1) working draft absorbing legacy game_config
CREATE TABLE IF NOT EXISTS global_balance_draft (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  balance_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_inventory_slots INT NOT NULL DEFAULT 16 CHECK (default_inventory_slots BETWEEN 4 AND 64),
  max_inventory_slots_cap INT NOT NULL DEFAULT 64 CHECK (max_inventory_slots_cap BETWEEN 4 AND 128),
  world_drop_despawn_sec INT NOT NULL DEFAULT 180 CHECK (world_drop_despawn_sec BETWEEN 15 AND 3600),
  unarmed_base_damage REAL NOT NULL DEFAULT 6.0 CHECK (unarmed_base_damage >= 1.0),
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed singleton row from legacy game_config (if present) without dropping game_config
INSERT INTO global_balance_draft (id, balance_config, updated_by, updated_at)
SELECT
  1,
  COALESCE((SELECT config FROM game_config WHERE id = 'default' LIMIT 1), '{}'::jsonb),
  COALESCE((SELECT updated_by FROM game_config WHERE id = 'default' LIMIT 1), 'system'),
  NOW()
ON CONFLICT (id) DO NOTHING;

-- 3. asset_blobs: Content-addressed BYTEA (or future external_url) with strict size caps
CREATE TABLE IF NOT EXISTS asset_blobs (
  id BIGSERIAL PRIMARY KEY,
  sha256 TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  byte_size INT NOT NULL CHECK (byte_size > 0 AND byte_size <= 5242880),
  data BYTEA,
  external_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_asset_blobs_payload_present
    CHECK (data IS NOT NULL OR external_url IS NOT NULL),
  CONSTRAINT chk_asset_blobs_icon_size
    CHECK (
      mime_type NOT LIKE 'image/%'
      OR byte_size <= 524288
    )
);

CREATE INDEX IF NOT EXISTS idx_asset_blobs_created_at
  ON asset_blobs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_asset_blobs_mime_type
  ON asset_blobs (mime_type);

-- 4. admin_audit_logs: Immutable audit trail for Draft edits, Publishes, Rollbacks, Blob GC & Imports
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (
    action IN ('UPDATE_DRAFT', 'PUBLISH', 'ROLLBACK', 'PRUNE_BLOBS', 'IMPORT_JSON')
  ),
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at
  ON admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action_created
  ON admin_audit_logs (action, created_at DESC);

-- 5. Non-destructive Room Pinning column on active_rooms
ALTER TABLE active_rooms
  ADD COLUMN IF NOT EXISTS pinned_release_id BIGINT;
