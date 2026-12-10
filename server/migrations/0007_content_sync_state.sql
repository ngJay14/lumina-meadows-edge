-- 0007_content_sync_state.sql
-- Idempotent migration tracking the last applied Content-as-Code snapshot hash
-- so production deployments auto-sync authoring tables once per snapshot version
-- without touching player/runtime data.

CREATE TABLE IF NOT EXISTS content_sync_state (
  id TEXT PRIMARY KEY DEFAULT 'default',
  applied_snapshot_hash TEXT,
  sync_mode TEXT NOT NULL DEFAULT 'upsert',
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
