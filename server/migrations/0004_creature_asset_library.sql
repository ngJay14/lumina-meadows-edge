-- 0004_creature_asset_library.sql
-- Idempotent migration for 100% Data-Driven Monster & Boss Asset Library (`creature_assets`),
-- sharing hardened SHA-256 deduplicated `asset_blobs` with `map_assets`.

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
