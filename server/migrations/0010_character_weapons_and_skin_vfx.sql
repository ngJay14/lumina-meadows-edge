-- Migration 0010: Class-Restricted Primary/Secondary Weapon Configuration & Multi-Layer Skin VFX
-- Idempotent migration safe for repeated execution on local dev and production.

ALTER TABLE character_definitions
  ADD COLUMN IF NOT EXISTS weapon_config_json JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE character_skins
  ADD COLUMN IF NOT EXISTS skin_vfx_json JSONB NOT NULL DEFAULT '{}'::jsonb;
