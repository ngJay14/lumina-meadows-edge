-- Migration 0009: 100% Data-Driven Character Roster, Dynamic 4-Skill Kits (Damage Zones),
-- Character Skins Wardrobe, Dynamic Shop/Exchange Pricing, and Player Unlocks.
-- Idempotent migration safe for repeated execution on local dev and production.

CREATE TABLE IF NOT EXISTS character_definitions (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  archetype TEXT NOT NULL DEFAULT 'CUSTOM',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  title_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  icon_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  default_skin_id TEXT NOT NULL DEFAULT '',
  base_stats_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  skills_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  unlock_config_json JSONB NOT NULL DEFAULT '{"mode":"FREE"}'::jsonb,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent compatibility columns for pre-existing character_definitions tables
ALTER TABLE character_definitions DROP CONSTRAINT IF EXISTS character_definitions_default_skin_id_fkey;
ALTER TABLE character_definitions DROP CONSTRAINT IF EXISTS character_definitions_unlock_type_check;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS archetype TEXT NOT NULL DEFAULT 'CUSTOM';
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS is_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS name_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS title_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS description_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS lore_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS icon_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS default_skin_id TEXT NOT NULL DEFAULT '';
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS base_stats_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS skills_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS unlock_config_json JSONB NOT NULL DEFAULT '{"mode":"FREE"}'::jsonb;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS is_builtin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE character_definitions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
UPDATE character_definitions SET slug = id WHERE slug IS NULL OR slug = '';
-- Hide legacy pre-existing empty/test rows that have no localized name
UPDATE character_definitions
SET is_enabled = FALSE
WHERE is_builtin = FALSE
  AND COALESCE(name_json->>'vi', '') = ''
  AND COALESCE(name_json->>'en', '') = '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_character_definitions_slug ON character_definitions(slug);
CREATE INDEX IF NOT EXISTS idx_character_definitions_enabled ON character_definitions(is_enabled, sort_order);

CREATE TABLE IF NOT EXISTS character_skins (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  character_id TEXT NOT NULL REFERENCES character_definitions(id) ON DELETE CASCADE,
  rarity TEXT NOT NULL DEFAULT 'COMMON',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  name_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  flavor_quote_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  origin_json JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  icon_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  model_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  default_model_path TEXT NOT NULL DEFAULT '',
  model_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  transform_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  animation_bindings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ambient_vfx_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  acquisition_json JSONB NOT NULL DEFAULT '{"mode":"FREE"}'::jsonb,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_character_skins_character ON character_skins(character_id, is_default DESC);

CREATE TABLE IF NOT EXISTS player_character_unlocks (
  player_id TEXT NOT NULL,
  unlock_type TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  unlocked_via TEXT NOT NULL DEFAULT 'DEFAULT',
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, unlock_type, ref_id)
);

CREATE INDEX IF NOT EXISTS idx_player_character_unlocks_player ON player_character_unlocks(player_id);

-- Persist player's selected character and per-character equipped skin on players table (safe additive columns)
ALTER TABLE players ADD COLUMN IF NOT EXISTS selected_character_id TEXT NOT NULL DEFAULT 'char_swordsman';
ALTER TABLE players ADD COLUMN IF NOT EXISTS selected_skins_json JSONB NOT NULL DEFAULT '{}'::jsonb;
