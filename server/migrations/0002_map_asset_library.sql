-- 0002_map_asset_library.sql
-- Idempotent migration for hardened SHA-256 asset_blobs and Data-Driven map_assets repository.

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
