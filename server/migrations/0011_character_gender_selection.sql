-- Migration 0011: Data-Driven Character Gender Selection (Male / Female Models per Skin)
-- Idempotent migration safe for repeated execution on local dev and production.

ALTER TABLE character_definitions
  ADD COLUMN IF NOT EXISTS default_gender TEXT NOT NULL DEFAULT 'MALE';

ALTER TABLE character_skins
  ADD COLUMN IF NOT EXISTS female_model_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL;

ALTER TABLE character_skins
  ADD COLUMN IF NOT EXISTS female_default_model_path TEXT NOT NULL DEFAULT '';

ALTER TABLE players
  ADD COLUMN IF NOT EXISTS selected_genders_json JSONB NOT NULL DEFAULT '{}'::jsonb;
