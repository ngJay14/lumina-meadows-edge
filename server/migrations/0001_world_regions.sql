-- 0001_world_regions.sql
-- Idempotent migration for dynamic multi-region world map configuration.

CREATE TABLE IF NOT EXISTS world_map_configs (
  id TEXT PRIMARY KEY DEFAULT 'default',
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
