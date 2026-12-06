-- ============================================================================
-- Migration 0006: NPCs, Stores, Multi-Currency Barter & Dynamic Events
-- Phase 6 (v1.6.0) — Strictly Idempotent, Complete Bilingual { vi, en } Seed Data
-- ============================================================================

-- 1. store_definitions
CREATE TABLE IF NOT EXISTS store_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  idle_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  placement_type TEXT NOT NULL DEFAULT 'NPC_BOUND' CHECK (
    placement_type IN ('WORLD_STRUCTURE', 'NPC_BOUND')
  ),
  zone_id TEXT REFERENCES zones(id) ON DELETE SET NULL,
  pos_x DOUBLE PRECISION NOT NULL DEFAULT 0,
  pos_z DOUBLE PRECISION NOT NULL DEFAULT 0,
  offers JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_definitions_zone
  ON store_definitions (zone_id);
CREATE INDEX IF NOT EXISTS idx_store_definitions_placement
  ON store_definitions (placement_type);

-- 2. npc_definitions
CREATE TABLE IF NOT EXISTS npc_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  npc_roles JSONB NOT NULL DEFAULT '["LORE_GUIDE"]'::jsonb,
  dialogue_tree_i18n JSONB NOT NULL DEFAULT '{}'::jsonb,
  store_id TEXT REFERENCES store_definitions(id) ON DELETE SET NULL,
  invulnerable BOOLEAN NOT NULL DEFAULT TRUE,
  safe_aura_radius_m DOUBLE PRECISION NOT NULL DEFAULT 6.0 CHECK (safe_aura_radius_m >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_npc_definitions_store
  ON npc_definitions (store_id);

-- 3. zone_npc_placements
CREATE TABLE IF NOT EXISTS zone_npc_placements (
  id TEXT PRIMARY KEY,
  zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  npc_id TEXT NOT NULL REFERENCES npc_definitions(id) ON DELETE CASCADE,
  movement_mode TEXT NOT NULL DEFAULT 'STATIC' CHECK (
    movement_mode IN ('STATIC', 'ROAM_POLYGON')
  ),
  pos_x DOUBLE PRECISION NOT NULL DEFAULT 0,
  pos_z DOUBLE PRECISION NOT NULL DEFAULT 0,
  facing_y DOUBLE PRECISION NOT NULL DEFAULT 0,
  roam_polygon JSONB NOT NULL DEFAULT '[]'::jsonb,
  roam_speed DOUBLE PRECISION NOT NULL DEFAULT 1.8 CHECK (roam_speed >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_zone_npc_placements_zone
  ON zone_npc_placements (zone_id);
CREATE INDEX IF NOT EXISTS idx_zone_npc_placements_npc
  ON zone_npc_placements (npc_id);

-- 4. event_definitions
CREATE TABLE IF NOT EXISTS event_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  objectives JSONB NOT NULL DEFAULT '[]'::jsonb,
  rewards JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_event_definitions_active
  ON event_definitions (is_active, start_at, end_at);

-- 5. player_event_progress
CREATE TABLE IF NOT EXISTS player_event_progress (
  player_id TEXT NOT NULL,
  event_id TEXT NOT NULL REFERENCES event_definitions(id) ON DELETE CASCADE,
  progress_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  claimed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_player_event_progress_player
  ON player_event_progress (player_id);

-- ============================================================================
-- SEED DATA FOR PHASE 6 (Bilingual { vi, en }, Ready to Test Full Loop)
-- ============================================================================

-- Seed a Store-unlockable Character & Event-unlockable Skin/Character so offers & events have valid refs
INSERT INTO character_definitions (
  id, name_i18n, info_i18n, description_i18n, lore_i18n,
  default_skin_id, base_stats, stamina_animation_rules,
  innate_skill_ids, starting_item_ids, unlock_type, is_active
)
VALUES (
  'sunblade_vanguard',
  '{"vi":"Kỵ Sĩ Dương Quang","en":"Sunblade Vanguard"}'::jsonb,
  '{"vi":"Công kích mạnh • 18 ô túi • Mở khóa tại Cửa Hàng","en":"Heavy Striker • 18 Bag Slots • Store Unlock"}'::jsonb,
  '{"vi":"Chiến binh tiên phong khoác giáp ánh sáng, chuyên dùng đại kiếm và sở hữu túi đồ rộng rãi.","en":"Frontline sentinel clad in radiant plate, wielding heavy blades with expanded carrying capacity."}'::jsonb,
  '{"vi":"Hậu duệ của đoàn hộ vệ Thánh Đăng từng bảo vệ biên ải phía đông.","en":"Heir to the Lantern Guard that once held the eastern frontier."}'::jsonb,
  NULL,
  '{
    "maxHp": 145,
    "baseAtk": 17,
    "baseDef": 6,
    "moveSpeed": 6.1,
    "agility": 10,
    "critRate": 0.12,
    "critMult": 1.6,
    "maxStamina": 110,
    "staminaRegenPerSec": 20,
    "staminaRegenDelayMs": 800,
    "exhaustedLockMs": 1450,
    "dashIframeMs": 300,
    "baseInventorySlots": 18
  }'::jsonb,
  '[
    { "actionOrClipKey": "dash_roll", "mode": "INSTANT", "cost": 26, "minStaminaRequired": 15 },
    { "actionOrClipKey": "run", "mode": "PER_SEC", "cost": 15, "minStaminaRequired": 5 },
    { "actionOrClipKey": "attack_heavy", "mode": "INSTANT", "cost": 16, "minStaminaRequired": 10 }
  ]'::jsonb,
  '[]'::jsonb,
  '["rusty-short-sword"]'::jsonb,
  'STORE',
  TRUE
)
ON CONFLICT (id) DO NOTHING;

-- Seed 1 Event-rewarded Model Skin (lightweight metadata record, valid FK ref)
INSERT INTO model_skins (
  id, category, owner_entity_id, name_i18n,
  scale, offset_y, rotation_y, animation_bindings, unlock_type, is_default
)
VALUES (
  'skin_dawnlight_cloak',
  'character',
  'forest_warden',
  '{"vi":"Áo Choàng Bình Minh","en":"Dawnlight Cloak"}'::jsonb,
  1.0,
  0.0,
  0.0,
  '{}'::jsonb,
  'EVENT',
  FALSE
)
ON CONFLICT (id) DO NOTHING;

-- Seed 2 Dynamic Events FIRST (so Store offers can optionally reference requiredEventId)
INSERT INTO event_definitions (
  id, name_i18n, description_i18n, lore_i18n,
  is_active, start_at, end_at, objectives, rewards
)
VALUES
  (
    'event_meadow_awakening',
    '{"vi":"Lễ Hội Khởi Nguyên Đồng Cỏ","en":"Meadow''s Edge Awakening"}'::jsonb,
    '{"vi":"Hạ gục quái vật, thu thập Ma Thạch Vụn và khám phá Rừng Thông để nhận Quang Thạch cùng Bột Quang Thạch.","en":"Defeat mobs, gather Cracked Mana Stones, and explore Whispering Pinewoods to earn Lumina Shards and Lumina Repair Dust."}'::jsonb,
    '{"vi":"Mỗi mùa gió mới, Hội Hiệp Sĩ lại phát động cuộc tuần tra giữ gìn rìa thảo nguyên.","en":"Each changing wind, the Wardens rally patrols to keep the meadow border safe."}'::jsonb,
    TRUE,
    NOW() - INTERVAL '1 day',
    NOW() + INTERVAL '365 days',
    '[
      {
        "objectiveId": "obj_kill_mobs",
        "type": "KILL_MOB",
        "targetId": null,
        "targetCount": 3,
        "label_i18n": { "vi": "Hạ gục 3 quái vật bất kỳ", "en": "Defeat 3 wild mobs" }
      },
      {
        "objectiveId": "obj_collect_mana",
        "type": "COLLECT_ITEM",
        "targetId": "mana_stone_fragment",
        "targetCount": 2,
        "label_i18n": { "vi": "Thu thập 2 Ma Thạch Vụn", "en": "Collect 2 Cracked Mana Stones" }
      },
      {
        "objectiveId": "obj_explore_woods",
        "type": "EXPLORE_ZONE",
        "targetId": "zone_whispering_woods",
        "targetCount": 1,
        "label_i18n": { "vi": "Khám phá Rừng Thông Thì Thầm", "en": "Explore Whispering Pinewoods" }
      }
    ]'::jsonb,
    '[
      { "rewardType": "CURRENCY", "refId": "lumina_shard", "qty": 120 },
      { "rewardType": "ITEM", "refId": "repair_lumina_dust", "qty": 2 }
    ]'::jsonb
  ),
  (
    'event_guardian_trial',
    '{"vi":"Thử Thách Cổ Vệ Thảo Nguyên","en":"Trial of the Ancient Guardian"}'::jsonb,
    '{"vi":"Đánh bại Thủ Lĩnh Cổ Vệ và mở khóa Cổng Rừng Thông để nhận Áo Choàng Bình Minh độc quyền.","en":"Defeat an Ancient Guardian boss and unlock the Pinewoods Waypoint to claim the exclusive Dawnlight Cloak skin."}'::jsonb,
    '{"vi":"Chỉ những Hiệp Sĩ đủ bản lĩnh vượt qua Cổ Vệ mới xứng đáng khoác sắc vàng Bình Minh.","en":"Only Wardens who best the Ancient Guardian earn the golden mantle of Dawnlight."}'::jsonb,
    TRUE,
    NOW() - INTERVAL '1 day',
    NOW() + INTERVAL '365 days',
    '[
      {
        "objectiveId": "obj_kill_boss",
        "type": "KILL_BOSS",
        "targetId": null,
        "targetCount": 1,
        "label_i18n": { "vi": "Hạ gục 1 Thủ Lĩnh Cổ Đại", "en": "Defeat 1 Ancient Boss" }
      },
      {
        "objectiveId": "obj_unlock_portal",
        "type": "UNLOCK_PORTAL",
        "targetId": "portal_woods_waypoint",
        "targetCount": 1,
        "label_i18n": { "vi": "Mở khóa Cổng Rừng Thông", "en": "Unlock Whispering Pinewoods Waypoint" }
      }
    ]'::jsonb,
    '[
      { "rewardType": "SKIN", "refId": "skin_dawnlight_cloak", "qty": 1 },
      { "rewardType": "CURRENCY", "refId": "lumina_shard", "qty": 200 }
    ]'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

-- Seed 2 Stores:
-- (A) NPC_BOUND Store: Thương Nhân & Thợ Rèn (Ma Thạch -> Quang Thạch, Vũ khí, Đá Mài/Bột Quang Thạch, Túi Không Gian Nhỏ, Nhân vật)
-- (B) WORLD_STRUCTURE Store: Đài Trao Đổi Quang Thạch đặt độc lập trong Trảng Cỏ Thánh Đường
INSERT INTO store_definitions (
  id, name_i18n, description_i18n, lore_i18n,
  skin_id, idle_vfx_id, placement_type, zone_id, pos_x, pos_z, offers
)
VALUES
  (
    'store_sanctuary_merchant',
    '{"vi":"Lò Rèn & Quầy Giao Dịch Thánh Đường","en":"Sanctuary Forge & Trade Post"}'::jsonb,
    '{"vi":"Đổi Ma Thạch lấy Quang Thạch, mua vật phẩm sửa đồ, Túi Không Gian Nhỏ, vũ khí và mở khóa Nhân vật.","en":"Trade Mana Stones for Lumina Shards, buy repair supplies, Minor Spatial Pouch, weapons, and unlock Characters."}'::jsonb,
    '{"vi":"Nơi mọi lữ khách dừng chân chỉnh trang trang bị trước khi tiến sâu vào rừng cổ.","en":"Where every traveler mends their gear and barters crystals before venturing into the wilds."}'::jsonb,
    NULL,
    'vfx_lumina_drop',
    'NPC_BOUND',
    'zone_sanctuary_glade',
    -10,
    8,
    '[
      {
        "offerId": "offer_mana_to_lumina",
        "outputType": "CURRENCY",
        "outputRefId": "lumina_shard",
        "outputQty": 25,
        "costs": [
          { "costType": "ITEM", "refId": "mana_stone_fragment", "qty": 2 }
        ],
        "stockLimitPerPlayer": null,
        "requiredEventId": null
      },
      {
        "offerId": "offer_verdant_to_dust",
        "outputType": "ITEM",
        "outputRefId": "repair_lumina_dust",
        "outputQty": 1,
        "costs": [
          { "costType": "ITEM", "refId": "mana_stone_verdant", "qty": 1 }
        ],
        "stockLimitPerPlayer": null,
        "requiredEventId": null
      },
      {
        "offerId": "offer_buy_whetstone",
        "outputType": "ITEM",
        "outputRefId": "repair_ancient_whetstone",
        "outputQty": 1,
        "costs": [
          { "costType": "CURRENCY", "refId": "lumina_shard", "qty": 20 }
        ],
        "stockLimitPerPlayer": null,
        "requiredEventId": null
      },
      {
        "offerId": "offer_buy_lumina_dust",
        "outputType": "ITEM",
        "outputRefId": "repair_lumina_dust",
        "outputQty": 1,
        "costs": [
          { "costType": "CURRENCY", "refId": "lumina_shard", "qty": 45 }
        ],
        "stockLimitPerPlayer": null,
        "requiredEventId": null
      },
      {
        "offerId": "offer_buy_spatial_pouch",
        "outputType": "ITEM",
        "outputRefId": "bag_minor_spatial_pouch",
        "outputQty": 1,
        "costs": [
          { "costType": "CURRENCY", "refId": "lumina_shard", "qty": 80 },
          { "costType": "ITEM", "refId": "mana_stone_fragment", "qty": 2 }
        ],
        "stockLimitPerPlayer": 3,
        "requiredEventId": null
      },
      {
        "offerId": "offer_buy_shortbow",
        "outputType": "WEAPON",
        "outputRefId": "hunters-shortbow",
        "outputQty": 1,
        "costs": [
          { "costType": "CURRENCY", "refId": "lumina_shard", "qty": 60 }
        ],
        "stockLimitPerPlayer": null,
        "requiredEventId": null
      },
      {
        "offerId": "offer_unlock_sunblade",
        "outputType": "CHARACTER",
        "outputRefId": "sunblade_vanguard",
        "outputQty": 1,
        "costs": [
          { "costType": "CURRENCY", "refId": "lumina_shard", "qty": 150 }
        ],
        "stockLimitPerPlayer": 1,
        "requiredEventId": null
      },
      {
        "offerId": "offer_unlock_dawnlight_cloak",
        "outputType": "SKIN",
        "outputRefId": "skin_dawnlight_cloak",
        "outputQty": 1,
        "costs": [
          { "costType": "CURRENCY", "refId": "lumina_shard", "qty": 100 },
          { "costType": "ITEM", "refId": "mana_stone_ancient_essence", "qty": 1 }
        ],
        "stockLimitPerPlayer": 1,
        "requiredEventId": null
      }
    ]'::jsonb
  ),
  (
    'store_crystal_obelisk',
    '{"vi":"Đài Trao Đổi Quang Thạch","en":"Lumina Exchange Obelisk"}'::jsonb,
    '{"vi":"Công trình trao đổi tự động trên bản đồ giúp quy đổi nhanh Ma Thạch và Đá Mài.","en":"Standalone world exchange obelisk for quick Mana Stone barter and whetstone resupply."}'::jsonb,
    '{"vi":"Khối trụ cổ tự vận hành nhờ dòng năng lượng từ Thánh Đường.","en":"An ancient monolith powered by the Sanctuary''s steady leyline."}'::jsonb,
    NULL,
    'vfx_lumina_drop',
    'WORLD_STRUCTURE',
    'zone_sanctuary_glade',
    14,
    -6,
    '[
      {
        "offerId": "obelisk_mana_to_lumina",
        "outputType": "CURRENCY",
        "outputRefId": "lumina_shard",
        "outputQty": 15,
        "costs": [
          { "costType": "ITEM", "refId": "mana_stone_fragment", "qty": 1 }
        ],
        "stockLimitPerPlayer": null,
        "requiredEventId": null
      },
      {
        "offerId": "obelisk_whetstone",
        "outputType": "ITEM",
        "outputRefId": "repair_ancient_whetstone",
        "outputQty": 1,
        "costs": [
          { "costType": "CURRENCY", "refId": "lumina_shard", "qty": 18 }
        ],
        "stockLimitPerPlayer": null,
        "requiredEventId": null
      }
    ]'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

-- Seed 2 Invulnerable NPCs:
-- (1) STATIC Merchant + Blacksmith + Lore Guide (Thương Nhân & Thợ Rèn Orin)
-- (2) ROAM_POLYGON Lore Guide & Event Giver (Học Giả Tuần Tra Lyra)
INSERT INTO npc_definitions (
  id, name_i18n, description_i18n, lore_i18n,
  skin_id, npc_roles, dialogue_tree_i18n, store_id, invulnerable, safe_aura_radius_m
)
VALUES
  (
    'npc_master_orin',
    '{"vi":"Thợ Rèn & Thương Nhân Orin","en":"Orin the Forge Merchant"}'::jsonb,
    '{"vi":"Bậc thầy rèn vũ khí và thu mua Ma Thạch tại Trảng Cỏ Thánh Đường.","en":"Master blacksmith and Mana Stone merchant stationed at Sanctuary Glade."}'::jsonb,
    '{"vi":"Orin từng rèn thanh kiếm ánh sáng đầu tiên cho Hội Hiệp Sĩ Rừng.","en":"Orin once forged the very first radiant blades for the Forest Wardens."}'::jsonb,
    NULL,
    '["MERCHANT","BLACKSMITH_REPAIR","LORE_GUIDE"]'::jsonb,
    '{
      "startNodeId": "greeting",
      "nodes": {
        "greeting": {
          "speaker": { "vi": "Thợ Rèn Orin", "en": "Blacksmith Orin" },
          "text": {
            "vi": "Chào mừng Hiệp Sĩ! Lò rèn Thánh Đường luôn đỏ lửa. Ngươi muốn trao đổi Ma Thạch, sửa vũ khí bằng Bột Quang Thạch hay nghe chuyện về vùng đất này?",
            "en": "Welcome, Warden! The Sanctuary forge burns bright. Care to trade Mana Stones, restore your blade with Lumina Dust, or hear tales of these lands?"
          },
          "choices": [
            {
              "id": "open_store",
              "label": { "vi": "Mở Quầy Giao Dịch", "en": "Open Trade Post" },
              "action": "OPEN_STORE"
            },
            {
              "id": "open_repair",
              "label": { "vi": "Sửa Chữa Trang Bị (Thợ Rèn)", "en": "Blacksmith Repair" },
              "action": "OPEN_REPAIR"
            },
            {
              "id": "ask_lore",
              "label": { "vi": "Kể ta nghe về Quang Thạch", "en": "Tell me about Lumina Shards" },
              "nextNodeId": "lore_lumina"
            },
            {
              "id": "farewell",
              "label": { "vi": "Tạm biệt", "en": "Farewell" },
              "action": "CLOSE"
            }
          ]
        },
        "lore_lumina": {
          "speaker": { "vi": "Thợ Rèn Orin", "en": "Blacksmith Orin" },
          "text": {
            "vi": "Quái nhỏ ngoài bìa rừng chỉ rơi Ma Thạch. Hãy mang chúng về đây đổi lấy Quang Thạch, hoặc dùng Bột Quang Thạch tại lò rèn để phục hồi 100% độ bền vũ khí.",
            "en": "Wild mobs only drop Mana Stones. Bring them back here to exchange for Lumina Shards, or apply Lumina Repair Dust at my anvil to restore 100% weapon durability."
          },
          "choices": [
            {
              "id": "back_greeting",
              "label": { "vi": "Quay lại", "en": "Back" },
              "nextNodeId": "greeting"
            },
            {
              "id": "close_lore",
              "label": { "vi": "Ta hiểu rồi", "en": "Understood" },
              "action": "CLOSE"
            }
          ]
        }
      }
    }'::jsonb,
    'store_sanctuary_merchant',
    TRUE,
    8.0
  ),
  (
    'npc_scout_lyra',
    '{"vi":"Học Giả Tuần Tra Lyra","en":"Patrol Scholar Lyra"}'::jsonb,
    '{"vi":"Người ghi chép sự kiện và tuần tra quanh Trảng Cỏ Thánh Đường.","en":"Chronicle keeper and event guide patrolling Sanctuary Glade."}'::jsonb,
    '{"vi":"Lyra luôn mang theo bản đồ cổ để theo dõi các biến động trong khu rừng.","en":"Lyra carries ancient charts tracking every shift across the forest."}'::jsonb,
    NULL,
    '["LORE_GUIDE","EVENT_GIVER"]'::jsonb,
    '{
      "startNodeId": "intro",
      "nodes": {
        "intro": {
          "speaker": { "vi": "Học Giả Lyra", "en": "Scholar Lyra" },
          "text": {
            "vi": "Hiệp Sĩ! Đừng quên kiểm tra bảng Sự Kiện & Thành Tựu. Hoàn thành mục tiêu sẽ giúp ngươi nhận Quang Thạch, vật phẩm quý và cả Áo Choàng Bình Minh!",
            "en": "Warden! Be sure to check the Events & Achievements board. Completing objectives grants Lumina Shards, rare items, and the Dawnlight Cloak!"
          },
          "choices": [
            {
              "id": "open_events",
              "label": { "vi": "Xem Bảng Sự Kiện", "en": "Open Events Board" },
              "action": "OPEN_EVENTS"
            },
            {
              "id": "bye",
              "label": { "vi": "Hẹn gặp lại", "en": "See you around" },
              "action": "CLOSE"
            }
          ]
        }
      }
    }'::jsonb,
    NULL,
    TRUE,
    5.0
  )
ON CONFLICT (id) DO NOTHING;

-- Seed 2 Zone NPC Placements inside `zone_sanctuary_glade` (center 0,0 radius 56):
-- (1) STATIC Orin at (-10, 8)
-- (2) ROAM_POLYGON Lyra patrolling a clean convex quad inside Sanctuary Glade
INSERT INTO zone_npc_placements (
  id, zone_id, npc_id, movement_mode, pos_x, pos_z, facing_y, roam_polygon, roam_speed
)
VALUES
  (
    'npc_place_orin_sanctuary',
    'zone_sanctuary_glade',
    'npc_master_orin',
    'STATIC',
    -10, 8, 0.75,
    '[]'::jsonb,
    0
  ),
  (
    'npc_place_lyra_patrol',
    'zone_sanctuary_glade',
    'npc_scout_lyra',
    'ROAM_POLYGON',
    8, 10, 0,
    '[{"x":4,"z":6},{"x":16,"z":6},{"x":16,"z":18},{"x":4,"z":18}]'::jsonb,
    1.8
  )
ON CONFLICT (id) DO NOTHING;
