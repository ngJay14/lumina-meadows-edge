-- Phase 8 (v1.8.0): Optional Performance Indexes for Hot Runtime & Admin Queries
-- 100% Idempotent (safe to re-run multiple times). Does NOT alter or drop any legacy tables.

-- 1. world_releases: speed up published/active scans (blob GC & release history)
CREATE INDEX IF NOT EXISTS idx_world_releases_status_active
  ON world_releases (status, is_active);

-- 2. player_fog_of_war: speed up per-player mode/map & recency lookups
CREATE INDEX IF NOT EXISTS idx_player_fog_of_war_player_mode_map
  ON player_fog_of_war (player_id, mode, map_id);

CREATE INDEX IF NOT EXISTS idx_player_fog_of_war_player_updated
  ON player_fog_of_war (player_id, updated_at DESC);

-- 3. player_event_progress: speed up claimed/unclaimed event queries per player
CREATE INDEX IF NOT EXISTS idx_player_event_progress_player_claimed
  ON player_event_progress (player_id, claimed_at);

-- 4. player_unlocks: speed up sorted unlock lists & O(1) unlock checks
CREATE INDEX IF NOT EXISTS idx_player_unlocks_player_unlocked_at
  ON player_unlocks (player_id, unlocked_at DESC);

CREATE INDEX IF NOT EXISTS idx_player_unlocks_lookup
  ON player_unlocks (player_id, unlock_type, ref_id);

-- 5. admin_audit_logs: speed up paginated audit feed & entity_type filtering
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_id_desc
  ON admin_audit_logs (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_entity_created
  ON admin_audit_logs (entity_type, created_at DESC);
