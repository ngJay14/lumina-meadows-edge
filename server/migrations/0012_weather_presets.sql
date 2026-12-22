-- Migration 0012: Data-Driven Weather Presets & 3D Particle/Footprint Assets
-- Idempotent & backward-compatible; safe to run on every server boot.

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

CREATE INDEX IF NOT EXISTS idx_weather_presets_category ON weather_presets(category);
