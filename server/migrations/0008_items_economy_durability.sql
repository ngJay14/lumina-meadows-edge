-- Migration 0008: Data-Driven Currencies, Mana Stones, Weapons & Items Library (Durability, Stamina, Dynamic Pricing)
-- Idempotent migration safe for repeated execution on local dev and production.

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
