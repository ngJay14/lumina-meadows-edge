-- 0005_skill_definitions.sql
-- Idempotent migration for 100% Data-Driven Skill Definitions Library (`skill_definitions`),
-- powering Boss dynamic skill loadouts (and extensible via owner_scope to MOB/CHARACTER/WEAPON).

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

CREATE INDEX IF NOT EXISTS idx_skill_definitions_owner_scope ON skill_definitions (owner_scope);
CREATE INDEX IF NOT EXISTS idx_skill_definitions_delivery_type ON skill_definitions (delivery_type);
