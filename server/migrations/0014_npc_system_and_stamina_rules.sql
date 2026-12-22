-- Migration 0014: 100% Data-Driven NPC System (`npc_definitions`) & Move-Only Swimming Stamina Default
-- Idempotent & backward-compatible; never modifies player/runtime save tables.

CREATE TABLE IF NOT EXISTS npc_definitions (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'CUSTOM',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  title_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_model_path TEXT NOT NULL DEFAULT '/models/npcs/npc_merchant.glb',
  blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  icon_blob_sha256 TEXT REFERENCES asset_blobs(sha256) ON DELETE SET NULL,
  model_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  transform_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  animation_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  interaction_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  services_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  shop_offers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  dialogue_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  quests_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_npc_definitions_role ON npc_definitions (role);
CREATE INDEX IF NOT EXISTS idx_npc_definitions_enabled ON npc_definitions (is_enabled, sort_order);
CREATE INDEX IF NOT EXISTS idx_npc_definitions_blob_sha256 ON npc_definitions (blob_sha256) WHERE blob_sha256 IS NOT NULL;

-- Set swimIdleDrainRatio = 0 once on existing databases so standing still in water does not drain stamina
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'world_balance_migrations') THEN
    IF NOT EXISTS (
      SELECT 1 FROM world_balance_migrations WHERE migration_key = 'v1_23_swim_idle_zero_drain'
    ) THEN
      IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'game_config') THEN
        UPDATE game_config
        SET config_json = jsonb_set(
          COALESCE(config_json, '{}'::jsonb),
          '{stamina,swimIdleDrainRatio}',
          '0'::jsonb,
          true
        ),
        updated_at = NOW()
        WHERE id = 'default';
      END IF;

      INSERT INTO world_balance_migrations (migration_key)
      VALUES ('v1_23_swim_idle_zero_drain')
      ON CONFLICT (migration_key) DO NOTHING;
    END IF;
  END IF;
END $$;
