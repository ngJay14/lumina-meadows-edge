-- 0006_skill_definitions_compat_columns.sql
-- Idempotent upgrade for pre-existing `skill_definitions` tables that lacked
-- dynamic Boss Skill Blueprint columns (`slug`, `element`, `targeting_json`, etc.).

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
