-- Phase 4A (v1.4.0): World Maps, Zones, Asset Definitions, Zone Asset Spawns & Fog of War
-- Strictly idempotent migration (safe to re-run multiple times). Legacy tables untouched.

CREATE TABLE IF NOT EXISTS maps (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  map_type TEXT NOT NULL DEFAULT 'open_world' CHECK (map_type IN ('open_world', 'pvp_arena')),
  name_i18n JSONB NOT NULL,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  shape TEXT NOT NULL DEFAULT 'ROUNDED_RECT' CHECK (shape IN ('CIRCLE', 'ROUNDED_RECT', 'POLYGON')),
  origin_x DOUBLE PRECISION NOT NULL DEFAULT 0,
  origin_z DOUBLE PRECISION NOT NULL DEFAULT 0,
  width DOUBLE PRECISION NOT NULL DEFAULT 256,
  height DOUBLE PRECISION NOT NULL DEFAULT 256,
  polygon_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  blend_width DOUBLE PRECISION NOT NULL DEFAULT 32,
  blend_noise_scale DOUBLE PRECISION NOT NULL DEFAULT 0.04,
  theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS zones (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  name_i18n JSONB NOT NULL,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  shape TEXT NOT NULL DEFAULT 'CIRCLE' CHECK (shape IN ('CIRCLE', 'RECT', 'POLYGON')),
  center_x DOUBLE PRECISION NOT NULL DEFAULT 0,
  center_z DOUBLE PRECISION NOT NULL DEFAULT 0,
  radius DOUBLE PRECISION NOT NULL DEFAULT 48,
  polygon_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_level_min INTEGER NOT NULL DEFAULT 1,
  recommended_level_max INTEGER NOT NULL DEFAULT 5,
  fog_reveal_radius DOUBLE PRECISION NOT NULL DEFAULT 32,
  is_safe_zone BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_zones_map_id ON zones(map_id);

CREATE TABLE IF NOT EXISTS asset_definitions (
  id TEXT PRIMARY KEY,
  is_special BOOLEAN NOT NULL DEFAULT FALSE,
  name_i18n JSONB NOT NULL,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  default_skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  animation_mode TEXT NOT NULL DEFAULT 'NONE' CHECK (animation_mode IN ('NONE', 'SHADER_SWAY', 'POOLED_TRIGGER')),
  collider_type TEXT NOT NULL DEFAULT 'NONE' CHECK (collider_type IN ('NONE', 'SOLID_PRIMITIVE', 'SENSOR_TRIGGER')),
  collider_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  special_effects JSONB NOT NULL DEFAULT '[]'::jsonb,
  idle_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  trigger_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  harvest_loot_table_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safely upgrade pre-existing asset_definitions table without dropping legacy columns
ALTER TABLE asset_definitions ADD COLUMN IF NOT EXISTS is_special BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE asset_definitions ADD COLUMN IF NOT EXISTS lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb;
ALTER TABLE asset_definitions ADD COLUMN IF NOT EXISTS collider_type TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE asset_definitions ADD COLUMN IF NOT EXISTS harvest_loot_table_id TEXT;
ALTER TABLE asset_definitions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE asset_definitions DROP CONSTRAINT IF EXISTS asset_definitions_animation_mode_check;
UPDATE asset_definitions
SET animation_mode = 'NONE'
WHERE animation_mode IS NULL OR animation_mode NOT IN ('NONE', 'SHADER_SWAY', 'POOLED_TRIGGER');
ALTER TABLE asset_definitions
  ADD CONSTRAINT asset_definitions_animation_mode_check
  CHECK (animation_mode IN ('NONE', 'SHADER_SWAY', 'POOLED_TRIGGER'));

CREATE TABLE IF NOT EXISTS zone_asset_spawns (
  id TEXT PRIMARY KEY,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL REFERENCES asset_definitions(id) ON DELETE CASCADE,
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  placement_mode TEXT NOT NULL DEFAULT 'WHOLE_ZONE' CHECK (placement_mode IN ('WHOLE_ZONE', 'POLYGON_REGION')),
  region_polygon JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_count INTEGER NOT NULL DEFAULT 12 CHECK (target_count >= 0),
  frequency_weight DOUBLE PRECISION NOT NULL DEFAULT 1.0 CHECK (frequency_weight >= 0),
  min_spacing_m DOUBLE PRECISION NOT NULL DEFAULT 4.0 CHECK (min_spacing_m >= 0),
  scale_distribution JSONB NOT NULL DEFAULT '[
    {"label":"small","scale":0.8,"probability":0.25},
    {"label":"medium","scale":1.0,"probability":0.5},
    {"label":"large","scale":1.25,"probability":0.2},
    {"label":"giant","scale":1.6,"probability":0.05}
  ]'::jsonb,
  random_rotation_y BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_zone_asset_spawns_zone_id ON zone_asset_spawns(zone_id);
CREATE INDEX IF NOT EXISTS idx_zone_asset_spawns_asset_id ON zone_asset_spawns(asset_id);

CREATE TABLE IF NOT EXISTS player_fog_of_war (
  player_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('solo', 'coop')),
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  revealed_bitset BYTEA NOT NULL DEFAULT '\x'::bytea,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, mode, map_id)
);

-- =============================================================================
-- STARTER WORLD SEED DATA (Idempotent: ON CONFLICT DO NOTHING)
-- =============================================================================

-- 1. Starter Maps: 1 open_world (Meadow's Edge) + 1 pvp_arena (Sunlit Arena)
INSERT INTO maps (
  id, slug, map_type, name_i18n, description_i18n, lore_i18n,
  shape, origin_x, origin_z, width, height, polygon_points,
  blend_width, blend_noise_scale, theme_config, sort_order
)
VALUES
  (
    'map_meadows_edge',
    'meadows-edge',
    'open_world',
    '{"vi":"Đồng Cỏ Khởi Nguyên","en":"Meadow''s Edge"}'::jsonb,
    '{"vi":"Thảo nguyên yên bình ngập nắng nơi mọi Hiệp Sĩ bắt đầu hành trình khám phá Lumina.","en":"A sunlit frontier meadow where every Warden begins their journey across Lumina."}'::jsonb,
    '{"vi":"Tương truyền những tán cổ thụ nơi rìa đồng cỏ vẫn lưu giữ dư âm của Quang Thạch thuở sơ khai.","en":"Legend says the ancient canopies at the meadow''s rim still hum with the first Lumina Shards."}'::jsonb,
    'ROUNDED_RECT',
    0, 0, 384, 384,
    '[{"x":-192,"z":-192},{"x":192,"z":-192},{"x":192,"z":192},{"x":-192,"z":192}]'::jsonb,
    32, 0.035,
    '{"groundColor":"#6a994e","accentColor":"#a7c957","fogColor":"#cdeac0","skyTop":"#5fa8d3","skyHorizon":"#eaf4f4","ambientIntensity":0.75}'::jsonb,
    1
  ),
  (
    'map_sunlit_arena',
    'sunlit-arena',
    'pvp_arena',
    '{"vi":"Đấu Trường Ánh Sáng","en":"Sunlit Arena"}'::jsonb,
    '{"vi":"Đấu trường hình tròn cổ đại dành cho các trận giao đấu đối kháng giữa các Hiệp Sĩ.","en":"An ancient circular proving ground built for competitive Warden duels."}'::jsonb,
    '{"vi":"Mỗi phiến đá lát nền đều khắc tên những nhà vô địch từng giữ vững ngọn lửa Quang Thạch.","en":"Every flagstone bears the sigil of champions who defended the Lumina flame."}'::jsonb,
    'CIRCLE',
    0, 0, 128, 128,
    '[]'::jsonb,
    24, 0.05,
    '{"groundColor":"#c2b280","accentColor":"#e9d8a6","fogColor":"#f4e4c1","skyTop":"#3a86ff","skyHorizon":"#ffddd2","ambientIntensity":0.85}'::jsonb,
    2
  )
ON CONFLICT (id) DO NOTHING;

-- 2. Starter Zones
INSERT INTO zones (
  id, map_id, name_i18n, description_i18n, lore_i18n,
  shape, center_x, center_z, radius, polygon_points,
  recommended_level_min, recommended_level_max, fog_reveal_radius, is_safe_zone, sort_order
)
VALUES
  (
    'zone_sanctuary_glade',
    'map_meadows_edge',
    '{"vi":"Trảng Cỏ Thánh Đường","en":"Sanctuary Glade"}'::jsonb,
    '{"vi":"Vùng an toàn trung tâm quanh điện thờ khởi nguyên.","en":"Central safe glade surrounding the starting sanctuary."}'::jsonb,
    '{"vi":"Ánh sáng ấm áp tại đây giúp hồi phục sinh lực cho lữ khách.","en":"Warm light here gently restores weary travelers."}'::jsonb,
    'CIRCLE',
    0, 0, 56,
    '[]'::jsonb,
    1, 2, 40, TRUE, 1
  ),
  (
    'zone_whispering_woods',
    'map_meadows_edge',
    '{"vi":"Rừng Thông Thì Thầm","en":"Whispering Pinewoods"}'::jsonb,
    '{"vi":"Rừng thông rậm rạp với bụi cây ẩn nấp và các trụ đá cổ.","en":"Dense pinewoods dotted with swaying foliage and ancient stone pillars."}'::jsonb,
    '{"vi":"Gió thổi qua tán thông tạo thành thanh âm như lời dẫn đường cổ xưa.","en":"Wind threading through the pines sounds like ancient whispers."}'::jsonb,
    'POLYGON',
    -72, -56, 72,
    '[{"x":-148,"z":-128},{"x":-8,"z":-128},{"x":-8,"z":12},{"x":-148,"z":12}]'::jsonb,
    2, 5, 32, FALSE, 2
  ),
  (
    'zone_crystal_meadow',
    'map_meadows_edge',
    '{"vi":"Đồi Hoa Quang Thạch","en":"Lumina Blossom Slope"}'::jsonb,
    '{"vi":"Sườn đồi phía đông nở rộ hoa dại và mỏ tinh thể tương tác.","en":"Eastern meadow slope blooming with wildflowers and interactive crystal nodes."}'::jsonb,
    '{"vi":"Những cụm tinh thể rung lên khi Hiệp Sĩ tiến lại gần.","en":"Crystal clusters chime and resonate when Wardens draw near."}'::jsonb,
    'RECT',
    84, 32, 60,
    '[{"x":24,"z":-28},{"x":144,"z":-28},{"x":144,"z":92},{"x":24,"z":92}]'::jsonb,
    3, 7, 32, FALSE, 3
  ),
  (
    'zone_arena_center',
    'map_sunlit_arena',
    '{"vi":"Sàn Đấu Trung Tâm","en":"Central Proving Ring"}'::jsonb,
    '{"vi":"Khu vực giao tranh chính của Đấu Trường Ánh Sáng.","en":"Main combat ring of the Sunlit Arena."}'::jsonb,
    '{"vi":"Không có nơi ẩn náu ngoài những cột đá cổ ven đấu trường.","en":"Only weathered arena pillars offer cover from incoming strikes."}'::jsonb,
    'CIRCLE',
    0, 0, 52,
    '[]'::jsonb,
    1, 10, 64, FALSE, 1
  )
ON CONFLICT (id) DO NOTHING;

-- 3. Starter Asset Definitions (covering NONE, SHADER_SWAY, POOLED_TRIGGER + SOLID_PRIMITIVE, SENSOR_TRIGGER)
INSERT INTO asset_definitions (
  id, is_special, name_i18n, description_i18n, lore_i18n,
  default_skin_id, animation_mode, collider_type, collider_config, special_effects
)
VALUES
  (
    'asset_meadow_pine',
    FALSE,
    '{"vi":"Cây Thông Đồng Cỏ","en":"Meadow Pine Tree"}'::jsonb,
    '{"vi":"Cây thông xanh đung đưa nhẹ theo gió bằng Vertex Shader.","en":"Evergreen pine swaying gently in the wind via Vertex Shader."}'::jsonb,
    '{"vi":"Loài thông mọc khắp rìa Đồng Cỏ Khởi Nguyên.","en":"Native pines lining the borders of Meadow''s Edge."}'::jsonb,
    NULL,
    'SHADER_SWAY',
    'SOLID_PRIMITIVE',
    '{"primitive":"cylinder","radius":0.45,"halfHeight":1.6,"offsetY":1.6,"swayAmplitude":0.16,"swayFrequency":1.35,"color":"#2d6a4f","trunkColor":"#6c4a2f"}'::jsonb,
    '[]'::jsonb
  ),
  (
    'asset_mossy_boulder',
    FALSE,
    '{"vi":"Tảng Đá Phủ Rêu","en":"Mossy Boulder"}'::jsonb,
    '{"vi":"Tảng đá vững chắc tạo vật cản tự nhiên có collider tỷ lệ theo kích thước.","en":"Sturdy mossy rock providing natural cover with scale-matched collider."}'::jsonb,
    '{"vi":"Những tảng đá cổ sót lại từ thời kiến tạo thung lũng.","en":"Weathered stones left behind from the valley''s shaping."}'::jsonb,
    NULL,
    'NONE',
    'SOLID_PRIMITIVE',
    '{"primitive":"ball","radius":0.85,"offsetY":0.65,"color":"#7d8597"}'::jsonb,
    '[]'::jsonb
  ),
  (
    'asset_whisper_bush',
    TRUE,
    '{"vi":"Bụi Cây Ẩn Nấp","en":"Whispering Bush"}'::jsonb,
    '{"vi":"Bụi cây rậm rạp rung mạnh khi nhân vật đi xuyên qua (POOLED_TRIGGER).","en":"Dense foliage bush that rustles via pooled animated rig when triggered."}'::jsonb,
    '{"vi":"Nơi ẩn thân ưa thích của các trinh sát Rừng Thì Thầm.","en":"A favorite hiding spot for Whispering Pinewoods scouts."}'::jsonb,
    NULL,
    'POOLED_TRIGGER',
    'SENSOR_TRIGGER',
    '{"primitive":"ball","radius":1.05,"offsetY":0.7,"triggerDurationMs":750,"color":"#40916c"}'::jsonb,
    '[{"type":"STEALTH","radius":1.2}]'::jsonb
  ),
  (
    'asset_lumina_crystal_node',
    TRUE,
    '{"vi":"Mỏ Tinh Thể Quang Thạch","en":"Lumina Crystal Node"}'::jsonb,
    '{"vi":"Cụm tinh thể phát sáng phản hồi rung lắc khi tương tác (POOLED_TRIGGER).","en":"Glowing crystal cluster that plays a pooled harvest shake when triggered."}'::jsonb,
    '{"vi":"Kết tinh thuần khiết của năng lượng Quang Thạch mọc trồi trên mặt đất.","en":"Pure crystallized Lumina energy surfacing across the meadow."}'::jsonb,
    NULL,
    'POOLED_TRIGGER',
    'SOLID_PRIMITIVE',
    '{"primitive":"cuboid","halfExtents":[0.55,0.9,0.55],"offsetY":0.9,"triggerDurationMs":900,"color":"#f4d35e","emissive":"#f59e0b"}'::jsonb,
    '[{"type":"RESOURCE_NODE","charges":3}]'::jsonb
  ),
  (
    'asset_arena_pillar',
    FALSE,
    '{"vi":"Cột Đá Đấu Trường","en":"Arena Stone Pillar"}'::jsonb,
    '{"vi":"Cột đá cổ che chắn đòn tầm xa trong Đấu Trường Ánh Sáng.","en":"Ancient stone pillar providing ranged cover inside the Sunlit Arena."}'::jsonb,
    '{"vi":"Được dựng lên để thử thách khả năng di chuyển của các đấu sĩ.","en":"Erected to test the footwork of arena challengers."}'::jsonb,
    NULL,
    'NONE',
    'SOLID_PRIMITIVE',
    '{"primitive":"cylinder","radius":0.75,"halfHeight":2.2,"offsetY":2.2,"color":"#adb5bd"}'::jsonb,
    '[]'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

-- 4. Starter Zone Asset Spawns (covering WHOLE_ZONE + POLYGON_REGION + valid scale_distribution = 1.0)
INSERT INTO zone_asset_spawns (
  id, zone_id, asset_id, skin_id, placement_mode, region_polygon,
  target_count, frequency_weight, min_spacing_m, scale_distribution, random_rotation_y
)
VALUES
  (
    'spawn_woods_pines',
    'zone_whispering_woods',
    'asset_meadow_pine',
    NULL,
    'WHOLE_ZONE',
    '[]'::jsonb,
    42, 1.0, 7.5,
    '[
      {"label":"small","scale":0.78,"probability":0.25},
      {"label":"medium","scale":1.0,"probability":0.45},
      {"label":"large","scale":1.3,"probability":0.22},
      {"label":"giant","scale":1.65,"probability":0.08}
    ]'::jsonb,
    TRUE
  ),
  (
    'spawn_woods_bushes',
    'zone_whispering_woods',
    'asset_whisper_bush',
    NULL,
    'POLYGON_REGION',
    '[{"x":-132,"z":-108},{"x":-28,"z":-108},{"x":-28,"z":-12},{"x":-132,"z":-12}]'::jsonb,
    18, 1.0, 6.0,
    '[
      {"label":"small","scale":0.85,"probability":0.3},
      {"label":"medium","scale":1.0,"probability":0.5},
      {"label":"large","scale":1.25,"probability":0.15},
      {"label":"giant","scale":1.5,"probability":0.05}
    ]'::jsonb,
    TRUE
  ),
  (
    'spawn_slope_crystals',
    'zone_crystal_meadow',
    'asset_lumina_crystal_node',
    NULL,
    'POLYGON_REGION',
    '[{"x":42,"z":-16},{"x":128,"z":-16},{"x":128,"z":74},{"x":42,"z":74}]'::jsonb,
    16, 1.0, 8.0,
    '[
      {"label":"small","scale":0.8,"probability":0.2},
      {"label":"medium","scale":1.0,"probability":0.5},
      {"label":"large","scale":1.35,"probability":0.25},
      {"label":"giant","scale":1.75,"probability":0.05}
    ]'::jsonb,
    TRUE
  ),
  (
    'spawn_glade_boulders',
    'zone_sanctuary_glade',
    'asset_mossy_boulder',
    NULL,
    'WHOLE_ZONE',
    '[]'::jsonb,
    14, 1.0, 9.0,
    '[
      {"label":"small","scale":0.75,"probability":0.3},
      {"label":"medium","scale":1.0,"probability":0.45},
      {"label":"large","scale":1.35,"probability":0.2},
      {"label":"giant","scale":1.7,"probability":0.05}
    ]'::jsonb,
    TRUE
  ),
  (
    'spawn_arena_pillars',
    'zone_arena_center',
    'asset_arena_pillar',
    NULL,
    'WHOLE_ZONE',
    '[]'::jsonb,
    8, 1.0, 14.0,
    '[
      {"label":"small","scale":0.9,"probability":0.2},
      {"label":"medium","scale":1.0,"probability":0.6},
      {"label":"large","scale":1.2,"probability":0.15},
      {"label":"giant","scale":1.4,"probability":0.05}
    ]'::jsonb,
    FALSE
  )
ON CONFLICT (id) DO NOTHING;
