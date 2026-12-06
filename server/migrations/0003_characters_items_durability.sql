-- ============================================================================
-- Migration 0003: Characters, Currencies, Items, Durability, Repair Rules & Player Unlocks
-- Phase 3 (v1.3.0) — Strictly Idempotent, Complete Bilingual { vi, en } Seed Data
-- ============================================================================

-- 1. character_definitions
CREATE TABLE IF NOT EXISTS character_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  info_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  default_skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  base_stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  stamina_animation_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  innate_skill_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  starting_item_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  unlock_type TEXT NOT NULL DEFAULT 'FREE' CHECK (unlock_type IN ('FREE', 'STORE', 'EVENT')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_character_definitions_active
  ON character_definitions (is_active, updated_at DESC);

-- 2. currencies
CREATE TABLE IF NOT EXISTS currencies (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  is_default_primary BOOLEAN NOT NULL DEFAULT FALSE,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  logo_blob_id BIGINT REFERENCES asset_blobs(id) ON DELETE SET NULL,
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  drop_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  max_stack INT NOT NULL DEFAULT 999999 CHECK (max_stack >= 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_currencies_single_primary
  ON currencies (is_default_primary)
  WHERE is_default_primary = TRUE;

-- 3. item_definitions
CREATE TABLE IF NOT EXISTS item_definitions (
  id TEXT PRIMARY KEY,
  item_type TEXT NOT NULL CHECK (
    item_type IN (
      'WEAPON',
      'CONSUMABLE',
      'MATERIAL_MANA_STONE',
      'REPAIR_ITEM',
      'BAG_UPGRADE',
      'TRAP',
      'KEY_ITEM'
    )
  ),
  weapon_class TEXT CHECK (
    weapon_class IS NULL
    OR weapon_class IN ('SWORD', 'GREATSWORD', 'BOW', 'STAFF', 'SPEAR', 'DAGGER', 'SHIELD')
  ),
  rarity TEXT NOT NULL DEFAULT 'COMMON' CHECK (
    rarity IN ('COMMON', 'RARE', 'EPIC', 'LEGENDARY')
  ),
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  lore_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  icon_blob_id BIGINT REFERENCES asset_blobs(id) ON DELETE SET NULL,
  default_skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  attached_skill_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  action_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  has_durability BOOLEAN NOT NULL DEFAULT FALSE,
  max_durability INT NOT NULL DEFAULT 0 CHECK (max_durability >= 0),
  durability_loss_per_use INT NOT NULL DEFAULT 0 CHECK (durability_loss_per_use >= 0),
  break_vfx_id TEXT REFERENCES vfx_definitions(id) ON DELETE SET NULL,
  stamina_cost_override JSONB,
  stackable BOOLEAN NOT NULL DEFAULT TRUE,
  max_stack INT NOT NULL DEFAULT 99 CHECK (max_stack >= 1),
  droppable BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_item_durability_unstackable
    CHECK (NOT has_durability OR (stackable = FALSE AND max_stack = 1))
);

CREATE INDEX IF NOT EXISTS idx_item_definitions_type_rarity
  ON item_definitions (item_type, rarity, updated_at DESC);

-- 4. item_repair_rules
CREATE TABLE IF NOT EXISTS item_repair_rules (
  id TEXT PRIMARY KEY,
  repair_item_id TEXT NOT NULL REFERENCES item_definitions(id) ON DELETE CASCADE,
  target_scope TEXT NOT NULL DEFAULT 'ALL_DURABLE' CHECK (
    target_scope IN ('ALL_DURABLE', 'ITEM_TYPE', 'WEAPON_CLASS', 'SPECIFIC_ITEM')
  ),
  target_filter_value TEXT,
  durability_restore_flat INT NOT NULL DEFAULT 0 CHECK (durability_restore_flat >= 0),
  durability_restore_pct REAL NOT NULL DEFAULT 0 CHECK (durability_restore_pct >= 0 AND durability_restore_pct <= 100),
  allow_overcap BOOLEAN NOT NULL DEFAULT FALSE,
  usable_in_inventory BOOLEAN NOT NULL DEFAULT TRUE,
  requires_store_or_npc BOOLEAN NOT NULL DEFAULT FALSE,
  currency_fee_id TEXT REFERENCES currencies(id) ON DELETE SET NULL,
  currency_fee_amount INT NOT NULL DEFAULT 0 CHECK (currency_fee_amount >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_item_repair_rules_item
  ON item_repair_rules (repair_item_id);

-- 5. player_unlocks
CREATE TABLE IF NOT EXISTS player_unlocks (
  player_id TEXT NOT NULL,
  unlock_type TEXT NOT NULL CHECK (unlock_type IN ('CHARACTER', 'SKIN', 'PORTAL')),
  ref_id TEXT NOT NULL,
  unlocked_via TEXT NOT NULL DEFAULT 'FREE',
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, unlock_type, ref_id)
);

CREATE INDEX IF NOT EXISTS idx_player_unlocks_player_type
  ON player_unlocks (player_id, unlock_type);

-- ============================================================================
-- DEFAULT BILINGUAL SEED DATA (Section 8 of ARCHITECTURE_SPEC.md)
-- ============================================================================

-- Seed VFX for weapon break & Lumina Shard drop
INSERT INTO vfx_definitions (id, name_i18n, description_i18n, vfx_type, shader_config, duration_ms, attach_socket, scale)
VALUES
  (
    'vfx_weapon_break',
    '{"vi":"Vỡ Vũ Khí","en":"Weapon Shatter"}'::jsonb,
    '{"vi":"Hiệu ứng mảnh kim loại và tia lửa văng ra khi vũ khí cạn độ bền.","en":"Metallic shards and sparks burst when a weapon breaks at 0 durability."}'::jsonb,
    'PROCEDURAL_SHADER',
    '{"color":"#f97316","secondaryColor":"#ef4444","ringRadius":1.8,"particles":18}'::jsonb,
    700,
    'RIGHT_HAND',
    1.1
  ),
  (
    'vfx_lumina_drop',
    '{"vi":"Ánh Quang Thạch","en":"Lumina Shard Glow"}'::jsonb,
    '{"vi":"Hào quang pha lê vàng xoay nhẹ khi Quang Thạch rơi xuống mặt đất.","en":"Spinning golden crystal aura when Lumina Shards drop on the ground."}'::jsonb,
    'PROCEDURAL_SHADER',
    '{"color":"#fbbf24","secondaryColor":"#fef08a","ringRadius":0.9,"spinSpeed":2.4}'::jsonb,
    1200,
    'GROUND',
    1.0
  )
ON CONFLICT (id) DO NOTHING;

-- Primary Currency: Quang Thạch / Lumina Shard
INSERT INTO currencies (id, slug, is_default_primary, name_i18n, description_i18n, lore_i18n, drop_vfx_id, max_stack)
VALUES (
  'lumina_shard',
  'lumina-shard',
  TRUE,
  '{"vi":"Quang Thạch","en":"Lumina Shard"}'::jsonb,
  '{"vi":"Đơn vị tiền tệ chính dùng để giao dịch, sửa chữa trang bị và mở khóa vật phẩm quý.","en":"Primary currency used for trading, repairing gear, and unlocking rare treasures."}'::jsonb,
  '{"vi":"Tinh thể ánh sáng kết tinh từ mảnh vỡ của Thánh Đăng Cổ Đại, luôn tỏa hơi ấm dịu nhẹ.","en":"Crystallized light fragments from the Ancient Lantern, forever radiating a gentle warmth."}'::jsonb,
  'vfx_lumina_drop',
  999999
)
ON CONFLICT (id) DO NOTHING;

-- 4 Seed Mana Stones (MATERIAL_MANA_STONE)
INSERT INTO item_definitions (
  id, item_type, weapon_class, rarity, name_i18n, description_i18n, lore_i18n,
  stats, has_durability, max_durability, durability_loss_per_use, stackable, max_stack, droppable
)
VALUES
  (
    'mana_stone_fragment',
    'MATERIAL_MANA_STONE',
    NULL,
    'COMMON',
    '{"vi":"Ma Thạch Vụn","en":"Cracked Mana Stone"}'::jsonb,
    '{"vi":"Ma thạch sơ cấp rơi từ quái vật cấp 1–5, dùng đổi Quang Thạch hoặc chế tác cơ bản.","en":"Low-grade mana stone dropped by Lv.1–5 mobs, traded for Lumina Shards or basic crafting."}'::jsonb,
    '{"vi":"Những mảnh tinh thể nhỏ tích tụ linh khí mờ nhạt ở vùng bìa rừng.","en":"Small crystal splinters holding faint ambient energy near the meadow border."}'::jsonb,
    '{"minMobLevel":1,"maxMobLevel":5,"tradeValue":5}'::jsonb,
    FALSE, 0, 0, TRUE, 99, TRUE
  ),
  (
    'mana_stone_verdant',
    'MATERIAL_MANA_STONE',
    NULL,
    'RARE',
    '{"vi":"Ma Thạch Rừng Xanh","en":"Verdant Mana Stone"}'::jsonb,
    '{"vi":"Ma thạch thuần khiết rơi từ quái vật cấp 6–10 trong các khu rừng sâu.","en":"Pure emerald mana stone dropped by Lv.6–10 creatures of the deep groves."}'::jsonb,
    '{"vi":"Ánh lục bảo bên trong viên đá vẫn rung động theo nhịp thở của cổ thụ.","en":"The emerald core inside pulses softly in rhythm with the ancient canopy."}'::jsonb,
    '{"minMobLevel":6,"maxMobLevel":10,"tradeValue":15}'::jsonb,
    FALSE, 0, 0, TRUE, 99, TRUE
  ),
  (
    'mana_stone_cinder',
    'MATERIAL_MANA_STONE',
    NULL,
    'EPIC',
    '{"vi":"Ma Thạch Tàn Tro","en":"Cinder Mana Stone"}'::jsonb,
    '{"vi":"Ma thạch rực lửa rơi từ quái tinh anh cấp 11–15 ở vùng tro tàn cổ.","en":"Smoldering mana stone dropped by Lv.11–15 elite beasts in the ashlands."}'::jsonb,
    '{"vi":"Kết tinh từ ngọn lửa chưa bao giờ tắt dưới lòng đại địa bị lãng quên.","en":"Forged from undying embers beneath the forgotten scorched earth."}'::jsonb,
    '{"minMobLevel":11,"maxMobLevel":15,"tradeValue":40}'::jsonb,
    FALSE, 0, 0, TRUE, 99, TRUE
  ),
  (
    'mana_stone_ancient_essence',
    'MATERIAL_MANA_STONE',
    NULL,
    'LEGENDARY',
    '{"vi":"Tinh Hoa Cổ Thần","en":"Ancient Essence"}'::jsonb,
    '{"vi":"Tinh hoa huyền thoại chỉ rơi từ Thủ Lĩnh Cổ Đại, dùng để rèn và đổi báu vật tối thượng.","en":"Mythic essence dropped exclusively by Ancient Bosses, used for top-tier forging and barter."}'::jsonb,
    '{"vi":"Một giọt ký ức cô đặc từ kỷ nguyên đầu tiên khi ánh sáng tách khỏi màn sương.","en":"A condensed drop of memory from the First Age when light parted the mist."}'::jsonb,
    '{"bossOnly":true,"tradeValue":120}'::jsonb,
    FALSE, 0, 0, TRUE, 99, TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- 2 Seed Repair Items (REPAIR_ITEM)
INSERT INTO item_definitions (
  id, item_type, weapon_class, rarity, name_i18n, description_i18n, lore_i18n,
  stats, has_durability, max_durability, durability_loss_per_use, stackable, max_stack, droppable
)
VALUES
  (
    'repair_ancient_whetstone',
    'REPAIR_ITEM',
    NULL,
    'COMMON',
    '{"vi":"Đá Mài Cổ","en":"Ancient Whetstone"}'::jsonb,
    '{"vi":"Khôi phục +40 độ bền trực tiếp trong túi đồ cho mọi vũ khí hoặc trang bị có độ bền.","en":"Restores +40 durability directly inside your inventory for any durable gear."}'::jsonb,
    '{"vi":"Phiến đá sa thạch mịn từng được các kỵ sĩ biên ải mang theo bên hông.","en":"A fine-grained sandstone block carried at the belt of frontier wardens."}'::jsonb,
    '{"restoreFlat":40,"usableInInventory":true}'::jsonb,
    FALSE, 0, 0, TRUE, 50, TRUE
  ),
  (
    'repair_lumina_dust',
    'REPAIR_ITEM',
    NULL,
    'RARE',
    '{"vi":"Bột Quang Thạch","en":"Lumina Repair Dust"}'::jsonb,
    '{"vi":"Phục hồi 100% độ bền trang bị khi sử dụng tại Thợ Rèn hoặc Cửa Hàng.","en":"Restores 100% durability when applied at a Blacksmith NPC or Store."}'::jsonb,
    '{"vi":"Bụi tinh thể nghiền mịn từ Quang Thạch giúp hàn gắn cả những vết nứt sâu nhất.","en":"Finely ground Lumina crystal dust capable of mending even the deepest fractures."}'::jsonb,
    '{"restorePct":100,"requiresStoreOrNpc":true}'::jsonb,
    FALSE, 0, 0, TRUE, 50, TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- Seed Repair Rules
INSERT INTO item_repair_rules (
  id, repair_item_id, target_scope, target_filter_value,
  durability_restore_flat, durability_restore_pct, allow_overcap,
  usable_in_inventory, requires_store_or_npc, currency_fee_id, currency_fee_amount
)
VALUES
  (
    'rule_ancient_whetstone',
    'repair_ancient_whetstone',
    'ALL_DURABLE',
    NULL,
    40,
    0,
    FALSE,
    TRUE,
    FALSE,
    NULL,
    0
  ),
  (
    'rule_lumina_dust',
    'repair_lumina_dust',
    'ALL_DURABLE',
    NULL,
    0,
    100,
    FALSE,
    FALSE,
    TRUE,
    'lumina_shard',
    25
  )
ON CONFLICT (id) DO NOTHING;

-- 1 Seed Bag Upgrade Item (BAG_UPGRADE)
INSERT INTO item_definitions (
  id, item_type, weapon_class, rarity, name_i18n, description_i18n, lore_i18n,
  stats, has_durability, max_durability, durability_loss_per_use, stackable, max_stack, droppable
)
VALUES (
  'bag_minor_spatial_pouch',
  'BAG_UPGRADE',
  NULL,
  'RARE',
  '{"vi":"Túi Không Gian Nhỏ","en":"Minor Spatial Pouch"}'::jsonb,
  '{"vi":"Mở rộng vĩnh viễn +4 ô túi đồ (không vượt quá giới hạn tối đa của máy chủ).","en":"Permanently expands inventory capacity by +4 slots (up to server maximum cap)."}'::jsonb,
  '{"vi":"Được khâu bằng chỉ ánh sáng, bên trong rộng hơn hẳn vẻ ngoài nhỏ nhắn.","en":"Stitched with threads of light, holding far more inside than its modest frame suggests."}'::jsonb,
  '{"bonusInventorySlots":4}'::jsonb,
  FALSE, 0, 0, TRUE, 10, TRUE
)
ON CONFLICT (id) DO NOTHING;

-- 2 Durable Starter Weapons (WEAPON, has_durability = TRUE, stackable = FALSE, max_stack = 1)
INSERT INTO item_definitions (
  id, item_type, weapon_class, rarity, name_i18n, description_i18n, lore_i18n,
  stats, has_durability, max_durability, durability_loss_per_use, break_vfx_id,
  stamina_cost_override, stackable, max_stack, droppable
)
VALUES
  (
    'rusty-short-sword',
    'WEAPON',
    'SWORD',
    'COMMON',
    '{"vi":"Kiếm Ngắn Cũ","en":"Rusty Short Sword"}'::jsonb,
    '{"vi":"Thanh kiếm cận chiến khởi đầu cân bằng, độ bền 100 điểm.","en":"Balanced starter melee blade with 100 durability."}'::jsonb,
    '{"vi":"Lưỡi thép sờn theo năm tháng nhưng vẫn đủ sắc để mở đường qua đồng cỏ.","en":"Timeworn steel that still keeps a dependable edge across the meadow."}'::jsonb,
    '{"damage":12,"range":2.5,"critBonus":0.04,"attackSpeed":1.05,"colorHex":"#94a3b8"}'::jsonb,
    TRUE, 100, 1, 'vfx_weapon_break',
    '{"attack_melee":0,"attack_heavy":16}'::jsonb,
    FALSE, 1, TRUE
  ),
  (
    'hunters-shortbow',
    'WEAPON',
    'BOW',
    'COMMON',
    '{"vi":"Cung Ngắn Thợ Săn","en":"Hunter''s Shortbow"}'::jsonb,
    '{"vi":"Cây cung tầm xa khởi đầu linh hoạt, độ bền 80 điểm.","en":"Agile starter ranged bow with 80 durability."}'::jsonb,
    '{"vi":"Uốn từ gỗ tần bì vùng rìa rừng, nhẹ tay khi kéo dây ngắm bắn.","en":"Bent from borderland ash wood, light to draw and steady in the wind."}'::jsonb,
    '{"damage":14,"range":16.0,"critBonus":0.08,"attackSpeed":1.0,"colorHex":"#b45309"}'::jsonb,
    TRUE, 80, 1, 'vfx_weapon_break',
    '{"bow_draw":12}'::jsonb,
    FALSE, 1, TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- Starter Character: Hiệp Sĩ Rừng / Forest Warden (16 default slots, stamina rules, 2 durable starter weapons)
INSERT INTO character_definitions (
  id, name_i18n, info_i18n, description_i18n, lore_i18n,
  default_skin_id, base_stats, stamina_animation_rules,
  innate_skill_ids, starting_item_ids, unlock_type, is_active
)
VALUES (
  'forest_warden',
  '{"vi":"Hiệp Sĩ Rừng","en":"Forest Warden"}'::jsonb,
  '{"vi":"Cân bằng • Kiếm & Cung • 16 ô túi","en":"Balanced • Sword & Bow • 16 Bag Slots"}'::jsonb,
  '{"vi":"Chiến binh linh hoạt thông thạo cả kiếm ngắn lẫn cung tên, sở hữu thể lực dẻo dai cho các pha lướt né.","en":"Versatile ranger skilled with both short sword and bow, boasting resilient stamina for agile dodges."}'::jsonb,
  '{"vi":"Người gác đền cuối cùng của Đồng Cỏ Khởi Nguyên, thề bảo vệ ngọn lửa Quang Thạch trước màn sương cổ.","en":"The last sentinel of Meadow''s Edge, sworn to guard the Lumina flame against the encroaching mist."}'::jsonb,
  NULL,
  '{
    "maxHp": 120,
    "baseAtk": 14,
    "baseDef": 4,
    "moveSpeed": 6.4,
    "agility": 12,
    "critRate": 0.1,
    "critMult": 1.5,
    "maxStamina": 100,
    "staminaRegenPerSec": 22,
    "staminaRegenDelayMs": 750,
    "exhaustedLockMs": 1400,
    "dashIframeMs": 320,
    "baseInventorySlots": 16
  }'::jsonb,
  '[
    { "actionOrClipKey": "dash_roll", "mode": "INSTANT", "cost": 25, "minStaminaRequired": 15 },
    { "actionOrClipKey": "run", "mode": "PER_SEC", "cost": 14, "minStaminaRequired": 5 },
    { "actionOrClipKey": "bow_draw", "mode": "PER_SEC", "cost": 12, "minStaminaRequired": 5 },
    { "actionOrClipKey": "attack_heavy", "mode": "INSTANT", "cost": 18, "minStaminaRequired": 12 }
  ]'::jsonb,
  '[]'::jsonb,
  '["rusty-short-sword", "hunters-shortbow"]'::jsonb,
  'FREE',
  TRUE
)
ON CONFLICT (id) DO NOTHING;
