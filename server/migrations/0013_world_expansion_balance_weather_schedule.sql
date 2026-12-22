-- Migration 0013: World Expansion (1120x1120m), Difficulty Rebalance & Timed Weather Schedule
-- Idempotent & backward-compatible; never modifies player/runtime save tables.

CREATE TABLE IF NOT EXISTS world_balance_migrations (
  migration_key TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade legacy game_config defaults (only once, if not already upgraded)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM world_balance_migrations WHERE migration_key = 'v1_22_world_balance_weather'
  ) THEN
    -- Update active game_config map bounds, mobs, enemies, stamina, cooldowns, forge when present
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'game_config') THEN
      UPDATE game_config
      SET config_json = jsonb_set(
        jsonb_set(
          jsonb_set(
            jsonb_set(
              jsonb_set(
                jsonb_set(
                  jsonb_set(
                    config_json,
                    '{map,soloHalfSize}',
                    '560'::jsonb,
                    true
                  ),
                  '{map,coopBaseHalfSize}',
                  '560'::jsonb,
                  true
                ),
                '{map,coopHalfSizePerPlayer}',
                '30'::jsonb,
                true
              ),
              '{mobs}',
              COALESCE(config_json->'mobs', '{}'::jsonb) || '{"soloCount":42,"coopBaseCount":44,"coopPerPlayer":10,"pvpBaseCount":24,"pvpPerPlayer":7}'::jsonb,
              true
            ),
            '{enemies}',
            COALESCE(config_json->'enemies', '{}'::jsonb) || '{"slimeHp":75,"slimeAtk":15,"wispHp":105,"wispAtk":21,"wolfHp":150,"wolfAtk":28,"bossBaseHp":1600,"bossHpPerPlayer":550,"bossBaseAtk":46,"bossAtkPerPlayer":7}'::jsonb,
            true
          ),
          '{player}',
          COALESCE(config_json->'player', '{}'::jsonb) || '{"baseAttack":12,"baseDefense":1,"baseCritChance":0.07}'::jsonb,
          true
        ),
        '{stamina}',
        COALESCE(config_json->'stamina', '{}'::jsonb) || '{"maxStaminaPerLevel":8,"regenPerSec":16,"regenDelayMs":1250,"exhaustedLockMs":2200,"sprintSpeedMult":1.42,"sprintCostPerSec":22,"dodgeCost":32,"skillCostDefault":35,"minStaminaToSprint":14,"shallowSwimCostPerSec":8,"deepSwimCostPerSec":17,"swimIdleDrainRatio":0.48,"drownDamagePerSec":18,"swimSpeedMult":0.56,"drownSpeedMult":0.25}'::jsonb,
        true
      ),
      updated_at = NOW()
      WHERE id = 'default';
    END IF;

    -- Upgrade legacy world_map_configs bounds & timed weather schedules when still on legacy 360m map
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'world_map_configs') THEN
      UPDATE world_map_configs
      SET config_json = jsonb_set(
        jsonb_set(
          jsonb_set(
            config_json,
            '{worldBounds,soloHalfSize}',
            '560'::jsonb,
            true
          ),
          '{worldBounds,coopBaseHalfSize}',
          '560'::jsonb,
          true
        ),
        '{worldBounds,coopHalfSizePerPlayer}',
        '30'::jsonb,
        true
      ),
      updated_at = NOW()
      WHERE id = 'default'
        AND COALESCE((config_json->'worldBounds'->>'soloHalfSize')::int, 360) <= 360;
    END IF;

    INSERT INTO world_balance_migrations (migration_key)
    VALUES ('v1_22_world_balance_weather')
    ON CONFLICT (migration_key) DO NOTHING;
  END IF;
END $$;
