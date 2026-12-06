-- Phase 5A (v1.5.0): Skills, Mobs, Bosses, Chests, Loot Tables & Portals
-- Strictly idempotent migration (safe to re-run multiple times). Legacy tables untouched.

-- 1. skill_definitions
CREATE TABLE IF NOT EXISTS skill_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  owner_scope TEXT NOT NULL DEFAULT 'UNIVERSAL' CHECK (
    owner_scope IN ('UNIVERSAL', 'CHARACTER', 'MOB', 'BOSS', 'WEAPON', 'ITEM', 'ASSET')
  ),
  delivery_type TEXT NOT NULL DEFAULT 'MELEE_ARC' CHECK (
    delivery_type IN (
      'MELEE_ARC',
      'PROJECTILE',
      'AOE_RING',
      'AOE_ZONE',
      'DASH_STRIKE',
      'BEAM',
      'SUMMON',
      'BUFF_SELF',
      'DEBUFF_TARGET'
    )
  ),
  cooldown_ms INTEGER NOT NULL DEFAULT 1500 CHECK (cooldown_ms >= 0),
  cast_time_ms INTEGER NOT NULL DEFAULT 0 CHECK (cast_time_ms >= 0),
  range_m DOUBLE PRECISION NOT NULL DEFAULT 3.0 CHECK (range_m >= 0),
  area_radius_m DOUBLE PRECISION NOT NULL DEFAULT 2.0 CHECK (area_radius_m >= 0),
  arc_deg DOUBLE PRECISION NOT NULL DEFAULT 90.0 CHECK (arc_deg >= 0 AND arc_deg <= 360),
  scale_with_entity BOOLEAN NOT NULL DEFAULT FALSE,
  damage_multiplier DOUBLE PRECISION NOT NULL DEFAULT 1.0 CHECK (damage_multiplier >= 0),
  flat_damage DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (flat_damage >= 0),
  status_effects JSONB NOT NULL DEFAULT '[]'::jsonb,
  stamina_cost_flat DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (stamina_cost_flat >= 0),
  stamina_cost_per_sec DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (stamina_cost_per_sec >= 0),
  animation_slot_key TEXT NOT NULL DEFAULT 'attack_primary',
  cast_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  projectile_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  impact_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  telegraph_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_skill_definitions_scope ON skill_definitions(owner_scope);
CREATE INDEX IF NOT EXISTS idx_skill_definitions_delivery ON skill_definitions(delivery_type);

-- 2. loot_tables
CREATE TABLE IF NOT EXISTS loot_tables (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL,
  entries JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. chest_definitions
CREATE TABLE IF NOT EXISTS chest_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  rarity TEXT NOT NULL DEFAULT 'COMMON' CHECK (rarity IN ('COMMON', 'RARE', 'EPIC', 'LEGENDARY')),
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  idle_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  open_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  open_animation_clip TEXT NOT NULL DEFAULT 'chest_open',
  despawn_after_open_sec INTEGER NOT NULL DEFAULT 30 CHECK (despawn_after_open_sec >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. portal_definitions
CREATE TABLE IF NOT EXISTS portal_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  idle_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  activate_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  teleport_mode TEXT NOT NULL DEFAULT 'FIXED_DESTINATION' CHECK (
    teleport_mode IN ('FIXED_DESTINATION', 'WAYPOINT_NETWORK')
  ),
  dest_map_id TEXT REFERENCES maps(id) ON DELETE SET NULL,
  dest_x DOUBLE PRECISION NOT NULL DEFAULT 0,
  dest_z DOUBLE PRECISION NOT NULL DEFAULT 0,
  unlocked_by_default BOOLEAN NOT NULL DEFAULT TRUE,
  zone_id TEXT REFERENCES zones(id) ON DELETE SET NULL,
  pos_x DOUBLE PRECISION NOT NULL DEFAULT 0,
  pos_z DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_portal_definitions_zone_id ON portal_definitions(zone_id);
CREATE INDEX IF NOT EXISTS idx_portal_definitions_dest_map_id ON portal_definitions(dest_map_id);

-- 5. mob_definitions
CREATE TABLE IF NOT EXISTS mob_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  default_skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  base_hp DOUBLE PRECISION NOT NULL DEFAULT 50 CHECK (base_hp >= 1),
  base_atk DOUBLE PRECISION NOT NULL DEFAULT 10 CHECK (base_atk >= 0),
  base_def DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (base_def >= 0),
  move_speed DOUBLE PRECISION NOT NULL DEFAULT 3.2 CHECK (move_speed >= 0),
  aggro_radius DOUBLE PRECISION NOT NULL DEFAULT 9.0 CHECK (aggro_radius >= 0),
  leash_radius DOUBLE PRECISION NOT NULL DEFAULT 18.0 CHECK (leash_radius >= 0),
  collider_config JSONB NOT NULL DEFAULT '{"primitive":"cylinder","radius":0.55,"halfHeight":0.85}'::jsonb,
  default_behavior TEXT NOT NULL DEFAULT 'AGGRESSIVE',
  available_skill_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  exp_reward INTEGER NOT NULL DEFAULT 25 CHECK (exp_reward >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. zone_mob_spawns
CREATE TABLE IF NOT EXISTS zone_mob_spawns (
  id TEXT PRIMARY KEY,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  mob_id TEXT NOT NULL REFERENCES mob_definitions(id) ON DELETE CASCADE,
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  override_name_i18n JSONB,
  override_description_i18n JSONB,
  override_lore_i18n JSONB,
  level_min INTEGER NOT NULL DEFAULT 1 CHECK (level_min >= 1),
  level_max INTEGER NOT NULL DEFAULT 5 CHECK (level_max >= level_min),
  hp DOUBLE PRECISION CHECK (hp IS NULL OR hp >= 1),
  base_damage DOUBLE PRECISION CHECK (base_damage IS NULL OR base_damage >= 0),
  spawn_count INTEGER NOT NULL DEFAULT 4 CHECK (spawn_count >= 0),
  respawn_sec INTEGER NOT NULL DEFAULT 30 CHECK (respawn_sec >= 0),
  spawn_area_polygon JSONB NOT NULL DEFAULT '[]'::jsonb,
  skills_config JSONB NOT NULL DEFAULT '[]'::jsonb,
  reward_mode TEXT NOT NULL DEFAULT 'DIRECT_DROP' CHECK (reward_mode IN ('DIRECT_DROP', 'CHEST_SPAWN')),
  loot_table_id TEXT REFERENCES loot_tables(id) ON DELETE SET NULL,
  chest_id TEXT REFERENCES chest_definitions(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_zone_mob_spawns_zone_id ON zone_mob_spawns(zone_id);
CREATE INDEX IF NOT EXISTS idx_zone_mob_spawns_mob_id ON zone_mob_spawns(mob_id);

-- 7. boss_definitions
CREATE TABLE IF NOT EXISTS boss_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  default_skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  base_hp DOUBLE PRECISION NOT NULL DEFAULT 450 CHECK (base_hp >= 1),
  base_atk DOUBLE PRECISION NOT NULL DEFAULT 26 CHECK (base_atk >= 0),
  base_def DOUBLE PRECISION NOT NULL DEFAULT 5 CHECK (base_def >= 0),
  move_speed DOUBLE PRECISION NOT NULL DEFAULT 3.4 CHECK (move_speed >= 0),
  aggro_radius DOUBLE PRECISION NOT NULL DEFAULT 14.0 CHECK (aggro_radius >= 0),
  leash_radius DOUBLE PRECISION NOT NULL DEFAULT 18.0 CHECK (leash_radius >= 0),
  collider_config JSONB NOT NULL DEFAULT '{"primitive":"cylinder","radius":1.35,"halfHeight":2.1}'::jsonb,
  default_behavior TEXT NOT NULL DEFAULT 'ARENA_GUARDIAN',
  available_skill_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  exp_reward INTEGER NOT NULL DEFAULT 250 CHECK (exp_reward >= 0),
  phases_config JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. zone_boss_placements
CREATE TABLE IF NOT EXISTS zone_boss_placements (
  id TEXT PRIMARY KEY,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  boss_id TEXT NOT NULL REFERENCES boss_definitions(id) ON DELETE CASCADE,
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  arena_x DOUBLE PRECISION NOT NULL DEFAULT 0,
  arena_z DOUBLE PRECISION NOT NULL DEFAULT 0,
  arena_radius DOUBLE PRECISION NOT NULL DEFAULT 14.0 CHECK (arena_radius >= 2),
  override_name_i18n JSONB,
  override_description_i18n JSONB,
  override_lore_i18n JSONB,
  hp DOUBLE PRECISION CHECK (hp IS NULL OR hp >= 1),
  base_damage DOUBLE PRECISION CHECK (base_damage IS NULL OR base_damage >= 0),
  skills_config JSONB NOT NULL DEFAULT '[]'::jsonb,
  phases_override JSONB NOT NULL DEFAULT '[]'::jsonb,
  boss_respawn_sec INTEGER CHECK (boss_respawn_sec IS NULL OR boss_respawn_sec >= 0),
  reward_mode TEXT NOT NULL DEFAULT 'CHEST_SPAWN' CHECK (reward_mode IN ('DIRECT_DROP', 'CHEST_SPAWN')),
  loot_table_id TEXT REFERENCES loot_tables(id) ON DELETE SET NULL,
  chest_id TEXT REFERENCES chest_definitions(id) ON DELETE SET NULL,
  spawn_portal_id TEXT REFERENCES portal_definitions(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_zone_boss_placements_zone_id ON zone_boss_placements(zone_id);
CREATE INDEX IF NOT EXISTS idx_zone_boss_placements_boss_id ON zone_boss_placements(boss_id);

-- Safely add FK from asset_definitions.harvest_loot_table_id -> loot_tables(id) if not already present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'asset_definitions_harvest_loot_table_id_fkey'
  ) THEN
    UPDATE asset_definitions
    SET harvest_loot_table_id = NULL
    WHERE harvest_loot_table_id IS NOT NULL
      AND harvest_loot_table_id NOT IN (SELECT id FROM loot_tables);

    ALTER TABLE asset_definitions
      ADD CONSTRAINT asset_definitions_harvest_loot_table_id_fkey
      FOREIGN KEY (harvest_loot_table_id) REFERENCES loot_tables(id) ON DELETE SET NULL;
  END IF;
END $$;

-- =============================================================================
-- STARTER SEED DATA FOR PHASE 5A (Idempotent: ON CONFLICT DO NOTHING)
-- =============================================================================

-- Starter Loot Tables (including RESOURCE_NODE harvest table)
INSERT INTO loot_tables (id, name_i18n, entries)
VALUES
  (
    'loot_crystal_harvest',
    '{"vi":"Thu Hoạch Quang Thạch","en":"Lumina Crystal Harvest"}'::jsonb,
    '[
      {"rewardType":"CURRENCY","refId":"cur_lumina_ember","minQty":5,"maxQty":12,"dropChance":1.0,"minMobLevel":1,"maxMobLevel":99},
      {"rewardType":"ITEM","refId":"item_mana_stone","minQty":1,"maxQty":2,"dropChance":0.65,"minMobLevel":1,"maxMobLevel":99}
    ]'::jsonb
  ),
  (
    'loot_meadow_mob_basic',
    '{"vi":"Chiến Lợi Phẩm Quái Đồng Cỏ","en":"Meadow Mob Drops"}'::jsonb,
    '[
      {"rewardType":"CURRENCY","refId":"cur_lumina_ember","minQty":6,"maxQty":16,"dropChance":1.0,"minMobLevel":1,"maxMobLevel":99},
      {"rewardType":"ITEM","refId":"item_healing_potion","minQty":1,"maxQty":1,"dropChance":0.35,"minMobLevel":1,"maxMobLevel":99}
    ]'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

-- Starter Skills covering ALL 9 delivery_type values (100% data-driven)
INSERT INTO skill_definitions (
  id, name_i18n, description_i18n, owner_scope, delivery_type,
  cooldown_ms, cast_time_ms, range_m, area_radius_m, arc_deg, scale_with_entity,
  damage_multiplier, flat_damage, status_effects, stamina_cost_flat, stamina_cost_per_sec,
  animation_slot_key, cast_vfx_id, projectile_vfx_id, impact_vfx_id, telegraph_config
)
VALUES
  (
    'skill_sun_cleave',
    '{"vi":"Trảm Ánh Dương","en":"Sunlit Cleave"}'::jsonb,
    '{"vi":"Vung vũ khí theo hình quạt phía trước gây sát thương diện rộng.","en":"Sweeps forward in a wide melee arc dealing area damage."}'::jsonb,
    'WEAPON', 'MELEE_ARC',
    900, 150, 2.8, 2.6, 120, TRUE,
    1.25, 6, '[]'::jsonb, 12, 0,
    'attack_heavy', NULL, NULL, NULL,
    '{"shape":"ARC","color":"#f59e0b","opacity":0.45}'::jsonb
  ),
  (
    'skill_lumina_bolt',
    '{"vi":"Mũi Tên Quang Thạch","en":"Lumina Bolt"}'::jsonb,
    '{"vi":"Phóng tia năng lượng bay thẳng về phía mục tiêu.","en":"Fires a focused energy projectile toward the target."}'::jsonb,
    'UNIVERSAL', 'PROJECTILE',
    1200, 200, 16.0, 0.55, 15, FALSE,
    1.0, 10, '[{"type":"BURN","durationMs":3000,"dps":5}]'::jsonb, 10, 0,
    'cast_projectile', NULL, NULL, NULL,
    '{"shape":"LINE","color":"#38bdf8","opacity":0.4}'::jsonb
  ),
  (
    'skill_seismic_ring',
    '{"vi":"Vòng Chấn Động","en":"Seismic Ring"}'::jsonb,
    '{"vi":"Tạo sóng xung kích vòng tròn xung quanh bản thân, tỷ lệ theo kích thước thực thể.","en":"Emits a circular shockwave around the caster that scales with entity size."}'::jsonb,
    'BOSS', 'AOE_RING',
    4500, 850, 0.0, 3.8, 360, TRUE,
    1.6, 18, '[{"type":"KNOCKBACK","strength":6.5}]'::jsonb, 20, 0,
    'skill_slam', NULL, NULL, NULL,
    '{"shape":"RING","color":"#ef4444","opacity":0.5}'::jsonb
  ),
  (
    'skill_blight_mire',
    '{"vi":"Vùng Bùn Độc","en":"Blight Mire Zone"}'::jsonb,
    '{"vi":"Triệu hồi vùng nguy hiểm trên mặt đất gây sát thương và làm chậm.","en":"Conjures a lingering hazard zone that damages and slows targets."}'::jsonb,
    'BOSS', 'AOE_ZONE',
    6000, 750, 12.0, 2.5, 360, TRUE,
    0.85, 8, '[{"type":"SLOW","durationMs":3500,"multiplier":0.6},{"type":"DOT","durationMs":4000,"dps":7}]'::jsonb, 18, 0,
    'cast_zone', NULL, NULL, NULL,
    '{"shape":"CIRCLE","color":"#a855f7","opacity":0.48,"durationMs":5000}'::jsonb
  ),
  (
    'skill_gale_dash',
    '{"vi":"Lướt Phong Trảm","en":"Gale Dash Strike"}'::jsonb,
    '{"vi":"Lao nhanh về phía trước và chém xuyên qua kẻ địch trên đường đi.","en":"Dashes forward while striking enemies along the path."}'::jsonb,
    'CHARACTER', 'DASH_STRIKE',
    3200, 100, 7.5, 1.8, 60, TRUE,
    1.35, 12, '[]'::jsonb, 22, 0,
    'dash_strike', NULL, NULL, NULL,
    '{"shape":"LINE","color":"#22c55e","opacity":0.42}'::jsonb
  ),
  (
    'skill_solar_beam',
    '{"vi":"Tia Quang Hủy Diệt","en":"Solar Ray Beam"}'::jsonb,
    '{"vi":"Bắn chùm tia năng lượng xuyên thẳng qua mọi mục tiêu trên đường ngắm.","en":"Channels a piercing beam along the aim line."}'::jsonb,
    'UNIVERSAL', 'BEAM',
    5500, 600, 14.0, 1.1, 10, TRUE,
    1.45, 14, '[{"type":"BURN","durationMs":2500,"dps":6}]'::jsonb, 15, 8,
    'cast_beam', NULL, NULL, NULL,
    '{"shape":"BEAM","color":"#facc15","opacity":0.55}'::jsonb
  ),
  (
    'skill_call_wisps',
    '{"vi":"Triệu Hồi Tinh Linh","en":"Call Meadow Wisps"}'::jsonb,
    '{"vi":"Triệu hồi đồng minh nhỏ hỗ trợ quanh vị trí thi triển.","en":"Summons allied spirits around the cast location."}'::jsonb,
    'BOSS', 'SUMMON',
    12000, 900, 5.0, 3.0, 360, FALSE,
    0.0, 0, '[]'::jsonb, 25, 0,
    'cast_summon', NULL, NULL, NULL,
    '{"shape":"CIRCLE","color":"#14b8a6","opacity":0.4,"summonCount":2,"summonRadius":3.2}'::jsonb
  ),
  (
    'skill_warden_aegis',
    '{"vi":"Khiên Quang Hộ Thân","en":"Warden Aegis"}'::jsonb,
    '{"vi":"Tự cường hóa bản thân, tăng tốc độ và hồi phục sinh lực.","en":"Empowers the caster with speed and restorative energy."}'::jsonb,
    'CHARACTER', 'BUFF_SELF',
    8000, 0, 0.0, 1.5, 360, FALSE,
    0.0, 0, '[{"type":"SPEED_BOOST","durationMs":5000,"multiplier":1.35},{"type":"HEAL","amount":25}]'::jsonb, 14, 0,
    'buff_self', NULL, NULL, NULL,
    '{"shape":"CIRCLE","color":"#34d399","opacity":0.35}'::jsonb
  ),
  (
    'skill_hex_snare',
    '{"vi":"Ấn Trói Bóng Tối","en":"Shadow Hex Snare"}'::jsonb,
    '{"vi":"Gắn lời nguyền làm chậm và suy yếu lên mục tiêu trong tầm.","en":"Applies a weakening and slowing hex to targets in range."}'::jsonb,
    'MOB', 'DEBUFF_TARGET',
    5000, 400, 10.0, 2.2, 360, TRUE,
    0.5, 4, '[{"type":"SLOW","durationMs":3000,"multiplier":0.55},{"type":"WEAKEN","durationMs":4000,"multiplier":0.8}]'::jsonb, 12, 0,
    'cast_debuff', NULL, NULL, NULL,
    '{"shape":"CIRCLE","color":"#c084fc","opacity":0.45}'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

-- Attach starter harvest_loot_table_id to lumina crystal node
UPDATE asset_definitions
SET harvest_loot_table_id = 'loot_crystal_harvest'
WHERE id = 'asset_lumina_crystal_node' AND harvest_loot_table_id IS NULL;

-- Ensure Whispering Bush uses canonical Phase 5A STEALTH config with revealOnAttackSec
UPDATE asset_definitions
SET special_effects = '[{"effectType":"STEALTH","radius":1.4,"revealOnAttackSec":2.5}]'::jsonb
WHERE id = 'asset_whisper_bush';

-- Ensure Lumina Crystal Node uses canonical Phase 5A RESOURCE_NODE config
UPDATE asset_definitions
SET special_effects = '[{"effectType":"RESOURCE_NODE","radius":1.8,"charges":3,"respawnSec":45}]'::jsonb
WHERE id = 'asset_lumina_crystal_node';

-- Starter Special Interactive Assets covering the remaining 7 effectTypes
INSERT INTO asset_definitions (
  id, is_special, name_i18n, description_i18n, lore_i18n,
  default_skin_id, animation_mode, collider_type, collider_config, special_effects, harvest_loot_table_id
)
VALUES
  (
    'asset_mire_swamp_patch',
    TRUE,
    '{"vi":"Vũng Lầy Rêu Bùn","en":"Mossy Mire Patch"}'::jsonb,
    '{"vi":"Làm chậm bước di chuyển của bất kỳ ai bước vào vùng cảm biến.","en":"Slows movement speed of anyone stepping inside its scaled sensor radius."}'::jsonb,
    '{"vi":"Đất ẩm ven suối giữ chân lữ khách vội vã.","en":"Waterlogged soil clinging to hurried boots."}'::jsonb,
    NULL, 'POOLED_TRIGGER', 'SENSOR_TRIGGER',
    '{"primitive":"cylinder","radius":1.8,"halfHeight":0.3,"offsetY":0.15,"color":"#4d7c0f"}'::jsonb,
    '[{"effectType":"SLOW","radius":1.8,"slowMultiplier":0.55,"durationMs":1500}]'::jsonb,
    NULL
  ),
  (
    'asset_thorn_bramble',
    TRUE,
    '{"vi":"Bụi Gai Độc","en":"Venom Thorn Bramble"}'::jsonb,
    '{"vi":"Gây sát thương liên tục khi đứng trong phạm vi gai nhọn.","en":"Deals periodic hazard damage to entities standing in range."}'::jsonb,
    '{"vi":"Loài dây gai mọc quanh tàn tích cổ.","en":"Barbed brambles encircling ancient ruins."}'::jsonb,
    NULL, 'POOLED_TRIGGER', 'SENSOR_TRIGGER',
    '{"primitive":"ball","radius":1.3,"offsetY":0.6,"color":"#991b1b"}'::jsonb,
    '[{"effectType":"DAMAGE_HAZARD","radius":1.3,"damagePerTick":8,"tickIntervalMs":800}]'::jsonb,
    NULL
  ),
  (
    'asset_wind_shrine_pad',
    TRUE,
    '{"vi":"Đài Gió Tăng Tốc","en":"Gale Shrine Pad"}'::jsonb,
    '{"vi":"Tăng tốc độ di chuyển tạm thời khi chạy qua.","en":"Grants a temporary movement speed burst upon passing through."}'::jsonb,
    '{"vi":"Luồng gió xanh nâng bước các Hiệp Sĩ tuần tra.","en":"Azure gusts lifting patrolling Wardens."}'::jsonb,
    NULL, 'POOLED_TRIGGER', 'SENSOR_TRIGGER',
    '{"primitive":"cylinder","radius":1.5,"halfHeight":0.4,"offsetY":0.2,"color":"#0ea5e9","emissive":"#38bdf8"}'::jsonb,
    '[{"effectType":"SPEED_BOOST","radius":1.5,"speedMultiplier":1.45,"durationMs":4000}]'::jsonb,
    NULL
  ),
  (
    'asset_sanctuary_spring',
    TRUE,
    '{"vi":"Suối Quang Hồi Phục","en":"Lumina Rest Spring"}'::jsonb,
    '{"vi":"Hồi phục sinh lực và thể lực khi đứng nghỉ trong vòng suối.","en":"Restores health and stamina while resting inside the spring."}'::jsonb,
    '{"vi":"Dòng suối ấm áp mang năng lượng chữa lành.","en":"Warm waters infused with restorative light."}'::jsonb,
    NULL, 'POOLED_TRIGGER', 'SENSOR_TRIGGER',
    '{"primitive":"cylinder","radius":2.0,"halfHeight":0.35,"offsetY":0.18,"color":"#10b981","emissive":"#34d399"}'::jsonb,
    '[{"effectType":"HEAL_REST","radius":2.0,"healPerTick":10,"staminaPerTick":15,"tickIntervalMs":1000}]'::jsonb,
    NULL
  ),
  (
    'asset_spring_mushroom',
    TRUE,
    '{"vi":"Nấm Đàn Hồi","en":"Bounce Cap Mushroom"}'::jsonb,
    '{"vi":"Bật tung nhân vật lên cao và về phía trước khi giẫm lên.","en":"Launches the player upward and forward when stepped on."}'::jsonb,
    '{"vi":"Tán nấm dẻo dai mọc trên sườn đồi ẩm ướt.","en":"Elastic caps thriving along damp hillsides."}'::jsonb,
    NULL, 'POOLED_TRIGGER', 'SENSOR_TRIGGER',
    '{"primitive":"cylinder","radius":1.2,"halfHeight":0.5,"offsetY":0.5,"color":"#ec4899","emissive":"#f472b6"}'::jsonb,
    '[{"effectType":"BOUNCE_PAD","radius":1.2,"impulseY":11.5,"impulseForward":6.0,"cooldownMs":900}]'::jsonb,
    NULL
  ),
  (
    'asset_ancient_pressure_plate',
    TRUE,
    '{"vi":"Bệ Đá Kích Hoạt Cổ","en":"Ancient Puzzle Plate"}'::jsonb,
    '{"vi":"Kích hoạt cơ chế giải đố hoặc mở khóa khu vực bí mật.","en":"Activates linked puzzle mechanisms or hidden seals."}'::jsonb,
    '{"vi":"Khắc cổ ngữ chỉ sáng lên khi có Hiệp Sĩ đứng đúng vị trí.","en":"Runic flagstones that glow under a Warden''s step."}'::jsonb,
    NULL, 'POOLED_TRIGGER', 'SENSOR_TRIGGER',
    '{"primitive":"cuboid","halfExtents":[1.1,0.2,1.1],"offsetY":0.1,"color":"#eab308","emissive":"#facc15"}'::jsonb,
    '[{"effectType":"PUZZLE_TRIGGER","radius":1.4,"puzzleGroup":"meadow_ruins","holdSec":0}]'::jsonb,
    NULL
  ),
  (
    'asset_steam_geyser',
    TRUE,
    '{"vi":"Mạch Hơi Nóng Chu Kỳ","en":"Periodic Steam Geyser"}'::jsonb,
    '{"vi":"Phun hơi nóng gây sát thương theo chu kỳ bật/tắt cố định.","en":"Erupts on a fixed active/idle cycle dealing hazard damage."}'::jsonb,
    '{"vi":"Nứt địa nhiệt phun trào nhịp nhàng dưới lòng thảo nguyên.","en":"Geothermal vents pulsing beneath the meadow crust."}'::jsonb,
    NULL, 'POOLED_TRIGGER', 'SENSOR_TRIGGER',
    '{"primitive":"cylinder","radius":1.6,"halfHeight":0.4,"offsetY":0.2,"color":"#f97316","emissive":"#fb923c"}'::jsonb,
    '[{"effectType":"PERIODIC_HAZARD","radius":1.6,"damage":18,"cycleMs":4000,"activeMs":1500,"warningMs":700}]'::jsonb,
    NULL
  )
ON CONFLICT (id) DO NOTHING;

-- Ensure Sanctuary Spring is enabled as HEAL_REST special asset if it pre-existed
UPDATE asset_definitions
SET is_special = TRUE,
    animation_mode = 'POOLED_TRIGGER',
    collider_type = 'SENSOR_TRIGGER',
    special_effects = '[{"effectType":"HEAL_REST","radius":2.0,"healPerTick":10,"staminaPerTick":15,"tickIntervalMs":1000}]'::jsonb
WHERE id = 'asset_sanctuary_spring' AND (is_special = FALSE OR jsonb_array_length(special_effects) = 0);

-- =============================================================================
-- PHASE 5B STARTER SEED DATA (Idempotent — No new tables)
-- =============================================================================

-- Fix legacy placeholder refs in starter loot tables so worldValidator passes 100%
UPDATE loot_tables
SET entries = '[
  {"rewardType":"CURRENCY","refId":"lumina_shard","minQty":5,"maxQty":12,"dropChance":1.0,"minMobLevel":1,"maxMobLevel":99},
  {"rewardType":"ITEM","refId":"mana_stone_fragment","minQty":1,"maxQty":2,"dropChance":0.7,"minMobLevel":1,"maxMobLevel":99}
]'::jsonb
WHERE id = 'loot_crystal_harvest';

-- Small mobs drop Mana Stones (zero direct primary currency Lumina Shard from small mobs)
UPDATE loot_tables
SET entries = '[
  {"rewardType":"ITEM","refId":"mana_stone_fragment","minQty":1,"maxQty":2,"dropChance":1.0,"minMobLevel":1,"maxMobLevel":10}
]'::jsonb
WHERE id = 'loot_meadow_mob_basic';

INSERT INTO loot_tables (id, name_i18n, entries)
VALUES
  (
    'loot_woods_mob_verdant',
    '{"vi":"Ma Thạch Rừng Xanh (Quái)","en":"Verdant Mana Stone Mob Drops"}'::jsonb,
    '[
      {"rewardType":"ITEM","refId":"mana_stone_verdant","minQty":1,"maxQty":2,"dropChance":1.0,"minMobLevel":3,"maxMobLevel":20},
      {"rewardType":"ITEM","refId":"mana_stone_fragment","minQty":1,"maxQty":3,"dropChance":0.65,"minMobLevel":1,"maxMobLevel":20}
    ]'::jsonb
  ),
  (
    'loot_boss_meadow_guardian',
    '{"vi":"Kho Báu Thủ Lĩnh Đồng Cỏ","en":"Meadow Guardian Boss Treasure"}'::jsonb,
    '[
      {"rewardType":"ITEM","refId":"mana_stone_ancient_essence","minQty":1,"maxQty":2,"dropChance":1.0,"minMobLevel":1,"maxMobLevel":99},
      {"rewardType":"ITEM","refId":"mana_stone_cinder","minQty":2,"maxQty":3,"dropChance":0.9,"minMobLevel":1,"maxMobLevel":99},
      {"rewardType":"CURRENCY","refId":"lumina_shard","minQty":45,"maxQty":80,"dropChance":1.0,"minMobLevel":1,"maxMobLevel":99}
    ]'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

-- Starter Chest Definitions (Shared FFA world drops on open)
INSERT INTO chest_definitions (
  id, name_i18n, description_i18n, rarity, skin_id, idle_vfx_id, open_vfx_id, open_animation_clip, despawn_after_open_sec
)
VALUES
  (
    'chest_meadow_common',
    '{"vi":"Rương Gỗ Thảo Nguyên","en":"Meadow Wooden Chest"}'::jsonb,
    '{"vi":"Rương chiến lợi phẩm chung phát sáng nhẹ trên mặt cỏ.","en":"Shared loot chest softly glowing across the meadow."}'::jsonb,
    'COMMON',
    NULL,
    'vfx_lumina_drop',
    'vfx_lumina_drop',
    'chest_open',
    25
  ),
  (
    'chest_boss_legendary',
    '{"vi":"Rương Cổ Thần Rực Sáng","en":"Radiant Ancient Boss Chest"}'::jsonb,
    '{"vi":"Xuất hiện sau khi hạ gục Thủ Lĩnh; mọi người chơi trong khu vực có thể tranh đoạt vật phẩm khi mở.","en":"Appears upon Boss defeat; spawns Shared FFA loot visible to all nearby players."}'::jsonb,
    'LEGENDARY',
    NULL,
    'vfx_lumina_drop',
    'vfx_lumina_drop',
    'chest_open',
    30
  )
ON CONFLICT (id) DO NOTHING;

-- Starter Hybrid Portals (FIXED_DESTINATION + WAYPOINT_NETWORK)
INSERT INTO portal_definitions (
  id, name_i18n, description_i18n, lore_i18n, skin_id, idle_vfx_id, activate_vfx_id,
  teleport_mode, dest_map_id, dest_x, dest_z, unlocked_by_default, zone_id, pos_x, pos_z
)
VALUES
  (
    'portal_sanctuary_hub',
    '{"vi":"Cổng Thánh Đường Khởi Nguyên","en":"Sanctuary Waypoint Portal"}'::jsonb,
    '{"vi":"Mạng lưới điểm dịch chuyển trung tâm nối liền các vùng đất đã mở khóa.","en":"Central waypoint network connecting all unlocked regions."}'::jsonb,
    '{"vi":"Cổng đá đầu tiên được các Hiệp Sĩ thắp sáng.","en":"The first stone archway lit by the Wardens."}'::jsonb,
    NULL, 'vfx_lumina_drop', 'vfx_lumina_drop',
    'WAYPOINT_NETWORK', 'map_meadows_edge', 0, 12, TRUE, 'zone_sanctuary_glade', 0, 12
  ),
  (
    'portal_woods_waypoint',
    '{"vi":"Cổng Rừng Thông Thì Thầm","en":"Whispering Pinewoods Waypoint"}'::jsonb,
    '{"vi":"Điểm dịch chuyển mở khóa sau khi hạ gục Thủ Lĩnh Rừng Thông.","en":"Waypoint unlocked permanently after defeating the Pinewoods Guardian."}'::jsonb,
    '{"vi":"Ánh sáng xanh lam xua tan màn sương cổ thụ.","en":"Azure light parting the ancient pine mist."}'::jsonb,
    NULL, 'vfx_lumina_drop', 'vfx_lumina_drop',
    'WAYPOINT_NETWORK', 'map_meadows_edge', -68, -52, FALSE, 'zone_whispering_woods', -68, -52
  ),
  (
    'portal_crystal_to_arena',
    '{"vi":"Cổng Đấu Trường Ánh Sáng","en":"Sunlit Arena Rift Portal"}'::jsonb,
    '{"vi":"Dịch chuyển cố định thẳng tới Đấu Trường Ánh Sáng.","en":"Fixed-destination rift straight to the Sunlit Arena."}'::jsonb,
    '{"vi":"Cánh cổng nối liền đồng cỏ yên bình với sàn đấu rực lửa.","en":"A rift linking the quiet slope to the proving grounds."}'::jsonb,
    NULL, 'vfx_lumina_drop', 'vfx_lumina_drop',
    'FIXED_DESTINATION', 'map_sunlit_arena', 0, 18, TRUE, 'zone_crystal_meadow', 92, 36
  ),
  (
    'portal_arena_return',
    '{"vi":"Cổng Trở Về Đồng Cỏ","en":"Return to Meadow''s Edge"}'::jsonb,
    '{"vi":"Dịch chuyển cố định quay lại Trảng Cỏ Thánh Đường.","en":"Fixed-destination portal back to Sanctuary Glade."}'::jsonb,
    '{"vi":"Lối thoát khỏi sàn đấu trở về nơi nghỉ chân.","en":"The return gate from the proving ring to sanctuary."}'::jsonb,
    NULL, 'vfx_lumina_drop', 'vfx_lumina_drop',
    'FIXED_DESTINATION', 'map_meadows_edge', 0, 16, TRUE, 'zone_arena_center', 0, 26
  )
ON CONFLICT (id) DO NOTHING;

-- Starter Mob Definitions
INSERT INTO mob_definitions (
  id, name_i18n, description_i18n, lore_i18n, default_skin_id,
  base_hp, base_atk, base_def, move_speed, aggro_radius, leash_radius,
  collider_config, default_behavior, available_skill_ids, exp_reward
)
VALUES
  (
    'mob_meadow_sprite',
    '{"vi":"Tinh Linh Đồng Cỏ","en":"Meadow Sprite"}'::jsonb,
    '{"vi":"Sinh vật năng lượng cơ bản thích nghi theo từng vùng đất.","en":"Elemental creature that adapts its traits to each zone."}'::jsonb,
    '{"vi":"Kết tinh từ bụi ma thạch trôi nổi khắp thảo nguyên.","en":"Formed from drifting mana stone dust across the plains."}'::jsonb,
    NULL,
    60, 11, 2, 3.3, 9.5, 18.0,
    '{"primitive":"cylinder","radius":0.55,"halfHeight":0.85}'::jsonb,
    'AGGRESSIVE',
    '["skill_sun_cleave","skill_hex_snare","skill_lumina_bolt"]'::jsonb,
    28
  ),
  (
    'mob_thorn_stalker',
    '{"vi":"Sói Gai Hoang Dã","en":"Thorn Stalker"}'::jsonb,
    '{"vi":"Thú săn mồi nhanh nhẹn chuyên lao chém tầm gần.","en":"Agile predator specializing in swift dash strikes."}'::jsonb,
    '{"vi":"Thường tuần tra theo bầy quanh rìa rừng thông.","en":"Hunts in packs along the pinewood edges."}'::jsonb,
    NULL,
    85, 15, 3, 4.1, 11.0, 20.0,
    '{"primitive":"cylinder","radius":0.62,"halfHeight":0.9}'::jsonb,
    'AGGRESSIVE',
    '["skill_gale_dash","skill_sun_cleave"]'::jsonb,
    38
  )
ON CONFLICT (id) DO NOTHING;

-- Starter Zone Mob Spawns (Same base mob `mob_meadow_sprite` overridden differently in 2 Zones!)
INSERT INTO zone_mob_spawns (
  id, zone_id, mob_id, skin_id,
  override_name_i18n, override_description_i18n, override_lore_i18n,
  level_min, level_max, hp, base_damage, spawn_count, respawn_sec,
  spawn_area_polygon, skills_config, reward_mode, loot_table_id, chest_id
)
VALUES
  (
    'spawn_woods_sprite',
    'zone_whispering_woods',
    'mob_meadow_sprite',
    NULL,
    '{"vi":"Tinh Linh Rừng Thông","en":"Pinewood Sprite"}'::jsonb,
    '{"vi":"Biến thể rừng thông có tốc độ ra đòn vừa phải và rớt Ma Thạch Vụn.","en":"Pinewood variant with balanced strikes dropping Mana Stone Fragments."}'::jsonb,
    '{"vi":"Ẩn mình dưới tán lá thông và phóng ấn làm chậm.","en":"Lurks beneath pine boughs casting slowing hexes."}'::jsonb,
    2, 5, 72, 13, 5, 25,
    '[{"x":-125,"z":-105},{"x":-25,"z":-105},{"x":-25,"z":-15},{"x":-125,"z":-15}]'::jsonb,
    '[
      {"skillId":"skill_sun_cleave","weight":0.65,"damage":13,"cooldownOverrideMs":1800},
      {"skillId":"skill_hex_snare","weight":0.35,"damage":10,"cooldownOverrideMs":4500}
    ]'::jsonb,
    'DIRECT_DROP',
    'loot_meadow_mob_basic',
    NULL
  ),
  (
    'spawn_crystal_sprite',
    'zone_crystal_meadow',
    'mob_meadow_sprite',
    NULL,
    '{"vi":"Tinh Linh Quang Thạch","en":"Crystal Slope Sprite"}'::jsonb,
    '{"vi":"Biến thể đồi tinh thể có máu cao, sát thương mạnh và rớt Ma Thạch Rừng Xanh.","en":"High-vitality crystal slope variant dropping Verdant Mana Stones."}'::jsonb,
    '{"vi":"Hấp thụ năng lượng quang thạch khiến cơ thể phát sáng rực rỡ.","en":"Infused with crystal resonance along the eastern slope."}'::jsonb,
    5, 8, 118, 22, 4, 30,
    '[{"x":36,"z":-16},{"x":132,"z":-16},{"x":132,"z":80},{"x":36,"z":80}]'::jsonb,
    '[
      {"skillId":"skill_lumina_bolt","weight":0.7,"damage":22,"cooldownOverrideMs":2000},
      {"skillId":"skill_sun_cleave","weight":0.3,"damage":18,"cooldownOverrideMs":1600}
    ]'::jsonb,
    'DIRECT_DROP',
    'loot_woods_mob_verdant',
    NULL
  ),
  (
    'spawn_woods_stalker',
    'zone_whispering_woods',
    'mob_thorn_stalker',
    NULL,
    NULL, NULL, NULL,
    3, 6, 95, 17, 3, 28,
    '[{"x":-135,"z":-110},{"x":-35,"z":-110},{"x":-35,"z":-10},{"x":-135,"z":-10}]'::jsonb,
    '[
      {"skillId":"skill_gale_dash","weight":0.55,"damage":18,"cooldownOverrideMs":3200},
      {"skillId":"skill_sun_cleave","weight":0.45,"damage":15,"cooldownOverrideMs":1500}
    ]'::jsonb,
    'DIRECT_DROP',
    'loot_meadow_mob_basic',
    NULL
  )
ON CONFLICT (id) DO NOTHING;

-- Starter Boss Definition (with multi-phase phases_config)
INSERT INTO boss_definitions (
  id, name_i18n, description_i18n, lore_i18n, default_skin_id,
  base_hp, base_atk, base_def, move_speed, aggro_radius, leash_radius,
  collider_config, default_behavior, available_skill_ids, exp_reward, phases_config
)
VALUES
  (
    'boss_ancient_guardian',
    '{"vi":"Cổ Vệ Thảo Nguyên","en":"Ancient Meadow Guardian"}'::jsonb,
    '{"vi":"Thủ lĩnh cổ đại canh giữ cổng dịch chuyển với 2 giai đoạn chiến đấu.","en":"Ancient arena guardian protecting the portal across 2 combat phases."}'::jsonb,
    '{"vi":"Được tạo ra từ lõi Ma Thạch Cổ Thần để thử thách mọi Hiệp Sĩ.","en":"Forged from Ancient Essence to test worthy Wardens."}'::jsonb,
    NULL,
    650, 28, 6, 3.4, 15.0, 20.0,
    '{"primitive":"cylinder","radius":1.35,"halfHeight":2.1}'::jsonb,
    'ARENA_GUARDIAN',
    '["skill_seismic_ring","skill_blight_mire","skill_call_wisps"]'::jsonb,
    300,
    '[
      {
        "phase": 1,
        "hpThresholdPct": 100,
        "animationClip": "idle",
        "speedMultiplier": 1.0,
        "damageMultiplier": 1.0,
        "skills": [
          {"skillId": "skill_seismic_ring", "weight": 0.6, "damage": 28, "cooldownOverrideMs": 4200},
          {"skillId": "skill_blight_mire", "weight": 0.4, "damage": 22, "cooldownOverrideMs": 5500}
        ]
      },
      {
        "phase": 2,
        "hpThresholdPct": 50,
        "animationClip": "phase_shift",
        "speedMultiplier": 1.2,
        "damageMultiplier": 1.25,
        "skills": [
          {"skillId": "skill_seismic_ring", "weight": 0.45, "damage": 36, "cooldownOverrideMs": 3200},
          {"skillId": "skill_blight_mire", "weight": 0.35, "damage": 30, "cooldownOverrideMs": 4200},
          {"skillId": "skill_call_wisps", "weight": 0.2, "damage": 0, "cooldownOverrideMs": 10000}
        ]
      }
    ]'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

-- Starter Zone Boss Placements (inside their parent Zones)
INSERT INTO zone_boss_placements (
  id, zone_id, boss_id, skin_id, arena_x, arena_z, arena_radius,
  override_name_i18n, override_description_i18n, override_lore_i18n,
  hp, base_damage, skills_config, phases_override,
  boss_respawn_sec, reward_mode, loot_table_id, chest_id, spawn_portal_id
)
VALUES
  (
    'placement_woods_guardian',
    'zone_whispering_woods',
    'boss_ancient_guardian',
    NULL,
    -72, -56, 16,
    '{"vi":"Cổ Vệ Rừng Thông","en":"Pinewoods Ancient Guardian"}'::jsonb,
    '{"vi":"Hạ gục để triệu hồi Rương Cổ Thần và mở khóa vĩnh viễn Cổng Rừng Thông.","en":"Defeat to spawn the Radiant Boss Chest and permanently unlock the Pinewoods Waypoint."}'::jsonb,
    '{"vi":"Tái sinh sau 45 giây để các Hiệp Sĩ có thể thử thách lại.","en":"Respawns every 45 seconds so Wardens may challenge it again."}'::jsonb,
    680, 30,
    '[]'::jsonb,
    '[]'::jsonb,
    45,
    'CHEST_SPAWN',
    'loot_boss_meadow_guardian',
    'chest_boss_legendary',
    'portal_woods_waypoint'
  ),
  (
    'placement_crystal_guardian',
    'zone_crystal_meadow',
    'boss_ancient_guardian',
    NULL,
    84, 32, 15,
    '{"vi":"Cổ Vệ Tinh Thể","en":"Crystalline Slope Guardian"}'::jsonb,
    '{"vi":"Thủ lĩnh chỉ hạ 1 lần mỗi bản lưu, rớt trực tiếp chiến lợi phẩm chung.","en":"One-time guardian per save dropping Shared FFA treasure directly."}'::jsonb,
    '{"vi":"Canh giữ cánh cổng dẫn tới Đấu Trường Ánh Sáng.","en":"Guards the rift leading to the Sunlit Arena."}'::jsonb,
    820, 36,
    '[]'::jsonb,
    '[]'::jsonb,
    NULL,
    'DIRECT_DROP',
    'loot_boss_meadow_guardian',
    NULL,
    'portal_crystal_to_arena'
  )
ON CONFLICT (id) DO NOTHING;
