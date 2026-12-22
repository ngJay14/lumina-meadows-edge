/**
 * Server-side 100% Data-Driven NPC Library (`npc_definitions` table).
 * Handles seeding 5 built-in bilingual NPCs, CRUD operations, and blob URL resolution.
 */

import { sanitizeNpcDefinition } from '../shared/npcTypes.mjs';

export function buildBuiltinNpcDefinitions() {
  return [
    sanitizeNpcDefinition({
      id: 'npc_merchant',
      slug: 'wandering_merchant',
      role: 'MERCHANT',
      isEnabled: true,
      sortOrder: 1,
      isBuiltin: true,
      name: { vi: 'Thương Nhân Aldric', en: 'Merchant Aldric' },
      title: { vi: 'Thương Nhân Lữ Hành', en: 'Wandering Merchant' },
      description: {
        vi: 'Bán nhu yếu phẩm, vũ khí và thu mua Ma Thạch với giá ưu đãi.',
        en: 'Sells supplies, weapons, and buys Mana Stones at fair rates.',
      },
      lore: {
        vi: 'Aldric đã đi qua mọi con đường từ Rừng Xanh đến Đồi Tuyết, mang theo hàng hóa hiếm và câu chuyện của các thương đoàn cổ.',
        en: 'Aldric has traveled every road from The Greenwood to Snowfell Hills, carrying rare wares and tales of ancient caravans.',
      },
      tags: ['shop', 'trade', 'merchant', 'starter'],
      defaultModelPath: '/models/npcs/npc_merchant.glb',
      transform: { scale: 1.0, offsetY: 0.0, rotationYDeg: 0 },
      animations: { idle: 'idle', walk: 'walk', talk: 'talk', greet: 'greet', trade: 'trade', work: 'work' },
      interaction: {
        interactRadius: 3.6,
        facePlayer: true,
        markerColorHex: '#f59e0b',
        defaultMovementMode: 'ROAM_RADIUS',
        defaultRoamRadius: 7.0,
        defaultMoveSpeed: 1.9,
        ambientBarks: [
          { vi: 'Hàng mới về đây! Đổi Ma Thạch lấy Quang Thạch nào!', en: 'Fresh wares! Trade your Mana Stones for Lumina Shards!' },
          { vi: 'Đừng ra khỏi vùng an toàn khi chưa mang đủ bình máu!', en: 'Never leave the sanctuary without enough potions!' },
        ],
      },
      services: {
        enabledServices: ['DIALOGUE_LORE', 'SHOP_BUY', 'TRADE_EXCHANGE', 'SHOP_SELL', 'BOUNTY_QUEST'],
        shopPriceMult: 1.0,
        sellBuybackMult: 1.1,
        manaStoneExchangeBonusPct: 10,
        acceptedSellTypes: ['WEAPON', 'MANA_STONE', 'CONSUMABLE_HP', 'CONSUMABLE_STAMINA'],
        healFee: 0,
        healHpPct: 0,
        healStaminaPct: 0,
        healCooldownSec: 120,
        blessingBuff: { stat: 'NONE', mult: 1.0, durationSec: 60 },
        repairDiscountPct: 0,
        waypointFee: 0,
      },
      shopOffers: [
        { id: 'offer_hp_pot', mode: 'BUY', itemId: 'item_health_potion', qty: 1, priceOverride: 25, discountPct: 0, minLevel: 1, maxStockPerSession: 0, enabled: true },
        { id: 'offer_stam_tonic', mode: 'BUY', itemId: 'item_stamina_tonic', qty: 1, priceOverride: 22, discountPct: 0, minLevel: 1, maxStockPerSession: 0, enabled: true },
        { id: 'offer_arrows', mode: 'BUY', itemId: 'item_arrow_bundle', qty: 1, priceOverride: 18, discountPct: 0, minLevel: 1, maxStockPerSession: 0, enabled: true },
        { id: 'offer_whetstone', mode: 'BUY', itemId: 'item_whetstone', qty: 1, priceOverride: 30, discountPct: 0, minLevel: 1, maxStockPerSession: 0, enabled: true },
        {
          id: 'barter_dew_elixir',
          mode: 'BARTER',
          itemId: 'item_stamina_elixir',
          qty: 2,
          priceOverride: 0,
          discountPct: 0,
          barterCosts: [{ itemId: 'mana_stone_dew', qty: 2 }],
          minLevel: 1,
          maxStockPerSession: 5,
          enabled: true,
        },
        {
          id: 'barter_rare_enhance',
          mode: 'BARTER',
          itemId: 'item_enhance_stone_rare',
          qty: 1,
          priceOverride: 0,
          discountPct: 0,
          barterCosts: [{ itemId: 'mana_stone_ember', qty: 3 }],
          minLevel: 2,
          maxStockPerSession: 3,
          enabled: true,
        },
      ],
      dialogue: {
        rootNodeId: 'root',
        nodes: [
          {
            id: 'root',
            speakerMood: 'FRIENDLY',
            loreTag: 'greeting',
            text: {
              vi: 'Chào người bạn trẻ! Ta là Aldric. Dù ngươi cần bình hồi phục, vũ khí mới hay muốn đổi Ma Thạch lấy hàng hiếm, ta đều sẵn sàng!',
              en: 'Welcome, young traveler! I am Aldric. Whether you need potions, new gear, or want to barter Mana Stones for rare goods, I have you covered!',
            },
            options: [
              { id: 'o_shop', label: { vi: 'Xem cửa hàng của ông', en: 'Browse your shop' }, nextNodeId: null, triggerService: 'SHOP_BUY' },
              { id: 'o_trade', label: { vi: 'Trao đổi vật phẩm (Barter)', en: 'Barter items' }, nextNodeId: null, triggerService: 'TRADE_EXCHANGE' },
              { id: 'o_lore', label: { vi: 'Kể ta nghe về vùng đất Lumina', en: 'Tell me about the lands of Lumina' }, nextNodeId: 'lore_1', triggerService: null },
              { id: 'o_quest', label: { vi: 'Ông có việc gì cần giúp không?', en: 'Do you have any bounties?' }, nextNodeId: null, triggerService: 'BOUNTY_QUEST' },
            ],
          },
          {
            id: 'lore_1',
            speakerMood: 'MYSTERIOUS',
            loreTag: 'world_history',
            text: {
              vi: 'Xưa kia thảo nguyên này yên bình lắm, cho đến khi 5 Thánh Địa Cổ bị bóng tối xâm thực. Quái vật mang theo Ma Thạch tụ tập quanh các dòng sông — nếu biết cách trao đổi, chúng là nguồn tài sản vô giá.',
              en: 'These meadows were once serene, until the 5 Ancient Sanctums fell to shadow. Monsters bearing Mana Stones now gather along the rivers — in the right hands, those stones are priceless.',
            },
            options: [
              { id: 'o_back', label: { vi: 'Quay lại', en: 'Back' }, nextNodeId: 'root', triggerService: null },
            ],
          },
        ],
      },
      quests: [
        {
          id: 'quest_aldric_slime_hunt',
          title: { vi: 'Dọn Đường Thương Buôn', en: 'Clear the Trade Road' },
          description: {
            vi: 'Hạ gục 4 quái vật bất kỳ quanh vùng để giữ an toàn cho đoàn buôn của Aldric.',
            en: 'Defeat 4 monsters anywhere in the wilds to keep Aldric’s caravan route safe.',
          },
          kind: 'KILL_MOB',
          targetId: 'ANY',
          targetLabel: { vi: 'Quái vật bất kỳ', en: 'Any Monster' },
          targetCount: 4,
          rewardCurrency: 85,
          rewardExp: 110,
          rewardItems: [{ itemId: 'item_health_potion', qty: 2 }],
          repeatable: true,
          enabled: true,
        },
      ],
    }),

    sanitizeNpcDefinition({
      id: 'npc_blacksmith',
      slug: 'master_blacksmith',
      role: 'BLACKSMITH',
      isEnabled: true,
      sortOrder: 2,
      isBuiltin: true,
      name: { vi: 'Thợ Rèn Borin', en: 'Blacksmith Borin' },
      title: { vi: 'Bậc Thầy Lò Rèn Cổ', en: 'Master of the Ancient Forge' },
      description: {
        vi: 'Sửa độ bền vũ khí với giá ưu đãi, thu mua vũ khí cũ và bán đá cường hóa.',
        en: 'Repairs weapon durability at a discount, buys old weapons, and sells enhancement stones.',
      },
      lore: {
        vi: 'Borin từng rèn vũ khí cho Đội Vệ Binh Thảo Nguyên. Tiếng búa của ông vang vọng như lời nhắc rằng thép tốt cứu sống chiến binh.',
        en: 'Borin once forged arms for the Meadow Wardens. His hammer echoes as a reminder that good steel saves lives.',
      },
      tags: ['forge', 'repair', 'blacksmith', 'starter'],
      defaultModelPath: '/models/npcs/npc_blacksmith.glb',
      transform: { scale: 1.05, offsetY: 0.0, rotationYDeg: 0 },
      animations: { idle: 'work', walk: 'walk', talk: 'talk', greet: 'greet', trade: 'trade', work: 'work' },
      interaction: {
        interactRadius: 3.6,
        facePlayer: true,
        markerColorHex: '#f97316',
        defaultMovementMode: 'STATIONARY',
        defaultRoamRadius: 0,
        defaultMoveSpeed: 1.6,
        ambientBarks: [
          { vi: 'Vũ khí cùn rồi à? Đưa lại đây ta sửa cho!', en: 'Blade getting dull? Bring it over and I will mend it!' },
          { vi: 'Đừng để độ bền về 0 giữa trận đánh Boss!', en: 'Never let durability hit 0 mid-Boss fight!' },
        ],
      },
      services: {
        enabledServices: ['DIALOGUE_LORE', 'FORGE_REPAIR', 'SHOP_BUY', 'SHOP_SELL', 'BOUNTY_QUEST'],
        shopPriceMult: 1.0,
        sellBuybackMult: 1.15,
        manaStoneExchangeBonusPct: 0,
        acceptedSellTypes: ['WEAPON'],
        healFee: 0,
        healHpPct: 0,
        healStaminaPct: 0,
        healCooldownSec: 120,
        blessingBuff: { stat: 'NONE', mult: 1.0, durationSec: 60 },
        repairDiscountPct: 25,
        waypointFee: 0,
      },
      shopOffers: [
        { id: 'bs_whetstone', mode: 'BUY', itemId: 'item_whetstone', qty: 1, priceOverride: 24, discountPct: 10, minLevel: 1, maxStockPerSession: 0, enabled: true },
        { id: 'bs_repair_dust', mode: 'BUY', itemId: 'item_repair_dust', qty: 1, priceOverride: 40, discountPct: 0, minLevel: 1, maxStockPerSession: 0, enabled: true },
        { id: 'bs_enh_common', mode: 'BUY', itemId: 'item_enhance_stone_common', qty: 1, priceOverride: 35, discountPct: 0, minLevel: 1, maxStockPerSession: 0, enabled: true },
      ],
      dialogue: {
        rootNodeId: 'root',
        nodes: [
          {
            id: 'root',
            speakerMood: 'NEUTRAL',
            loreTag: 'greeting',
            text: {
              vi: 'Hừm! Lưỡi kiếm của ngươi nhìn ổn đấy, nhưng chiến đấu nhiều sẽ mòn nhanh lắm. Cần sửa vũ khí, cường hóa hay bán đồ cũ?',
              en: 'Hmph! Your weapon looks decent, yet battle wears steel down fast. Need a repair, enhancement, or looking to sell spare gear?',
            },
            options: [
              { id: 'o_forge', label: { vi: 'Sửa & Rèn vũ khí', en: 'Repair & Forge' }, nextNodeId: null, triggerService: 'FORGE_REPAIR' },
              { id: 'o_sell', label: { vi: 'Bán vũ khí cũ', en: 'Sell old weapons' }, nextNodeId: null, triggerService: 'SHOP_SELL' },
              { id: 'o_lore', label: { vi: 'Bí quyết cường hóa an toàn?', en: 'Any forging tips?' }, nextNodeId: 'lore_forge', triggerService: null },
            ],
          },
          {
            id: 'lore_forge',
            speakerMood: 'FRIENDLY',
            loreTag: 'forge_tips',
            text: {
              vi: 'Cường hóa cấp +1 và +2 luôn thành công 100%. Từ +3 trở lên hãy dùng Đá Cường Hóa Hiếm hoặc Sử Thi để tăng tỷ lệ thành công!',
              en: 'Enhancements +1 and +2 are always safe. From +3 onward, bring Rare or Epic Enhancement Stones to boost your odds!',
            },
            options: [
              { id: 'o_back', label: { vi: 'Cảm ơn ông!', en: 'Thanks!' }, nextNodeId: 'root', triggerService: null },
            ],
          },
        ],
      },
      quests: [
        {
          id: 'quest_borin_boss',
          title: { vi: 'Thử Lửa Với Thủ Lĩnh', en: 'Trial Against a Guardian' },
          description: {
            vi: 'Đánh bại 1 Boss tại bất kỳ Thánh Địa nào để chứng minh sức mạnh vũ khí.',
            en: 'Defeat 1 Boss at any Sanctum to prove your weapon’s mettle.',
          },
          kind: 'KILL_BOSS',
          targetId: 'ANY',
          targetLabel: { vi: 'Boss Thánh Địa', en: 'Sanctum Boss' },
          targetCount: 1,
          rewardCurrency: 220,
          rewardExp: 300,
          rewardItems: [{ itemId: 'item_enhance_stone_rare', qty: 2 }],
          repeatable: true,
          enabled: true,
        },
      ],
    }),

    sanitizeNpcDefinition({
      id: 'npc_chronicler',
      slug: 'elder_chronicler',
      role: 'CHRONICLER',
      isEnabled: true,
      sortOrder: 3,
      isBuiltin: true,
      name: { vi: 'Học Giả Seraphina', en: 'Chronicler Seraphina' },
      title: { vi: 'Người Giữ Biên Niên Sử', en: 'Keeper of the Lumina Codex' },
      description: {
        vi: 'Lưu giữ cốt truyện thế giới, bí mật các vùng đất và ban phước hồi phục cho lữ khách.',
        en: 'Preserves world lore, biome secrets, and grants restorative blessings to travelers.',
      },
      lore: {
        vi: 'Seraphina đọc được dấu ấn Quang Minh cổ đại khắc trên các đền đài rải rác khắp 10 vùng đất của Lumina.',
        en: 'Seraphina deciphers ancient Lumina runes inscribed across the shrines of all ten regions.',
      },
      tags: ['lore', 'story', 'heal', 'blessing', 'starter'],
      defaultModelPath: '/models/npcs/npc_chronicler.glb',
      transform: { scale: 1.0, offsetY: 0.0, rotationYDeg: 0 },
      animations: { idle: 'idle', walk: 'walk', talk: 'talk', greet: 'greet', trade: 'trade', work: 'work' },
      interaction: {
        interactRadius: 3.6,
        facePlayer: true,
        markerColorHex: '#38bdf8',
        defaultMovementMode: 'ROAM_RADIUS',
        defaultRoamRadius: 5.0,
        defaultMoveSpeed: 1.6,
        ambientBarks: [
          { vi: 'Ánh sáng Lumina vẫn còn lưu giữ nhiều bí mật chưa ai khám phá...', en: 'The light of Lumina still holds many untold secrets...' },
        ],
      },
      services: {
        enabledServices: ['DIALOGUE_LORE', 'HEAL_BLESSING', 'WAYPOINT_GUIDE'],
        shopPriceMult: 1.0,
        sellBuybackMult: 1.0,
        manaStoneExchangeBonusPct: 0,
        acceptedSellTypes: [],
        healFee: 0,
        healHpPct: 1.0,
        healStaminaPct: 1.0,
        healCooldownSec: 120,
        blessingBuff: { stat: 'STAMINA_REGEN', mult: 1.35, durationSec: 90 },
        repairDiscountPct: 0,
        waypointFee: 0,
      },
      shopOffers: [],
      dialogue: {
        rootNodeId: 'root',
        nodes: [
          {
            id: 'root',
            speakerMood: 'FRIENDLY',
            loreTag: 'greeting',
            text: {
              vi: 'Ánh sáng soi đường cho ngươi, lữ khách. Ngươi muốn tìm hiểu lịch sử vùng đất này, hay cần ta ban phước hồi phục sức lực?',
              en: 'May the light guide you, traveler. Do you seek the history of these lands, or a restorative blessing?',
            },
            options: [
              { id: 'o_story1', label: { vi: 'Nguồn gốc của Lumina — Meadow’s Edge', en: 'Origin of Lumina — Meadow’s Edge' }, nextNodeId: 'story_origin', triggerService: null },
              { id: 'o_story2', label: { vi: 'Bí mật về 5 Thánh Địa Boss', en: 'Secrets of the 5 Boss Sanctums' }, nextNodeId: 'story_bosses', triggerService: null },
              { id: 'o_heal', label: { vi: 'Xin ban phước hồi phục', en: 'Request Healing & Blessing' }, nextNodeId: null, triggerService: 'HEAL_BLESSING' },
              { id: 'o_guide', label: { vi: 'Dẫn đường & Dịch chuyển', en: 'Guidance & Fast Travel' }, nextNodeId: null, triggerService: 'WAYPOINT_GUIDE' },
            ],
          },
          {
            id: 'story_origin',
            speakerMood: 'MYSTERIOUS',
            loreTag: 'origin',
            text: {
              vi: 'Hàng thế kỷ trước, một thiên thạch Quang Thạch rơi xuống giữa Thung Lũng Rừng Xanh, sinh ra dòng chảy ma lực nuôi dưỡng cả thảo nguyên, đầm lầy và tuyết sơn.',
              en: 'Centuries ago, a Lumina Shard meteor fell upon The Greenwood, birthing ley-lines that nourished meadows, fens, and snowy peaks alike.',
            },
            options: [
              { id: 'o_next', label: { vi: 'Chuyện gì đã xảy ra sau đó?', en: 'What happened next?' }, nextNodeId: 'story_bosses', triggerService: null },
              { id: 'o_back', label: { vi: 'Quay lại', en: 'Back' }, nextNodeId: 'root', triggerService: null },
            ],
          },
          {
            id: 'story_bosses',
            speakerMood: 'URGENT',
            loreTag: 'boss_lore',
            text: {
              vi: 'Những Thủ Lĩnh Cổ Đại từng bảo vệ các đền đài đã bị sương độc tha hóa. Khi bước vào vòng sáng Thánh Địa, hãy chú ý vòng cảnh báo đỏ dưới chân và né kịp thời!',
              en: 'The Ancient Guardians who once protected the shrines were corrupted by blight. When entering a Boss Sanctum, watch the red telegraph zones and dodge cleanly!',
            },
            options: [
              { id: 'o_back', label: { vi: 'Ta đã hiểu', en: 'Understood' }, nextNodeId: 'root', triggerService: null },
            ],
          },
        ],
      },
      quests: [],
    }),

    sanitizeNpcDefinition({
      id: 'npc_alchemist',
      slug: 'meadow_alchemist',
      role: 'ALCHEMIST',
      isEnabled: true,
      sortOrder: 4,
      isBuiltin: true,
      name: { vi: 'Dược Sư Lyra', en: 'Alchemist Lyra' },
      title: { vi: 'Dược Sư Thảo Nguyên', en: 'Meadow Herbalist & Alchemist' },
      description: {
        vi: 'Chuyên pha chế bình hồi máu, bình thể lực, ban phước tăng sát thương và trao đổi dược liệu.',
        en: 'Brews health & stamina elixirs, grants combat blessings, and trades herbal remedies.',
      },
      lore: {
        vi: 'Lyra thường dạo quanh Đồng Hoa tìm sương sớm và nấm phát sáng để điều chế những bình thuốc tốt nhất vùng biên ải.',
        en: 'Lyra roams Flower Meadow gathering morning dew and glowshrooms for her famed frontier elixirs.',
      },
      tags: ['alchemist', 'heal', 'potions', 'roaming'],
      defaultModelPath: '/models/npcs/npc_alchemist.glb',
      transform: { scale: 0.98, offsetY: 0.0, rotationYDeg: 0 },
      animations: { idle: 'idle', walk: 'walk', talk: 'talk', greet: 'greet', trade: 'trade', work: 'work' },
      interaction: {
        interactRadius: 3.5,
        facePlayer: true,
        markerColorHex: '#34d399',
        defaultMovementMode: 'ROAM_REGION',
        defaultRoamRadius: 24.0,
        defaultMoveSpeed: 2.0,
        ambientBarks: [
          { vi: 'Mùi hoa thảo dược hôm nay thơm thật đấy!', en: 'The meadow herbs smell wonderful today!' },
        ],
      },
      services: {
        enabledServices: ['DIALOGUE_LORE', 'HEAL_BLESSING', 'SHOP_BUY', 'TRADE_EXCHANGE'],
        shopPriceMult: 0.95,
        sellBuybackMult: 1.0,
        manaStoneExchangeBonusPct: 5,
        acceptedSellTypes: ['MANA_STONE'],
        healFee: 15,
        healHpPct: 1.0,
        healStaminaPct: 1.0,
        healCooldownSec: 90,
        blessingBuff: { stat: 'ATK', mult: 1.2, durationSec: 120 },
        repairDiscountPct: 0,
        waypointFee: 0,
      },
      shopOffers: [
        { id: 'alc_hp', mode: 'BUY', itemId: 'item_health_potion', qty: 1, priceOverride: 20, discountPct: 10, minLevel: 1, maxStockPerSession: 0, enabled: true },
        { id: 'alc_stam_elx', mode: 'BUY', itemId: 'item_stamina_elixir', qty: 1, priceOverride: 38, discountPct: 0, minLevel: 1, maxStockPerSession: 0, enabled: true },
        { id: 'alc_smoke', mode: 'BUY', itemId: 'item_smoke_bomb', qty: 1, priceOverride: 28, discountPct: 0, minLevel: 1, maxStockPerSession: 0, enabled: true },
      ],
      dialogue: {
        rootNodeId: 'root',
        nodes: [
          {
            id: 'root',
            speakerMood: 'FRIENDLY',
            loreTag: 'greeting',
            text: {
              vi: 'Ồ, có khách tới Đồng Hoa! Ta vừa pha xong mẻ thuốc mới — ngươi cần mua bình hồi phục hay nhận thuốc cường lực chiến đấu không?',
              en: 'Oh, a visitor to Flower Meadow! I just finished a fresh batch — need potions or a combat tonic blessing?',
            },
            options: [
              { id: 'o_heal', label: { vi: 'Hồi phục & Buff +20% ATK', en: 'Heal & +20% ATK Blessing' }, nextNodeId: null, triggerService: 'HEAL_BLESSING' },
              { id: 'o_shop', label: { vi: 'Mua dược phẩm', en: 'Buy Potions' }, nextNodeId: null, triggerService: 'SHOP_BUY' },
            ],
          },
        ],
      },
      quests: [],
    }),

    sanitizeNpcDefinition({
      id: 'npc_scout',
      slug: 'frontier_scout',
      role: 'SCOUT',
      isEnabled: true,
      sortOrder: 5,
      isBuiltin: true,
      name: { vi: 'Trinh Sát Kael', en: 'Scout Kael' },
      title: { vi: 'Trinh Sát Lữ Hành Toàn Bản Đồ', en: 'World-Roaming Frontier Scout' },
      description: {
        vi: 'Du hành khắp bản đồ, chia sẻ thông tin thời tiết/địa hình, dẫn đường dịch chuyển và giao nhiệm vụ thám hiểm.',
        en: 'Roams the open world, shares terrain intel, opens fast travel, and offers exploration bounties.',
      },
      lore: {
        vi: 'Kael không bao giờ đứng yên một chỗ quá lâu. Nếu bắt gặp anh ta trên đường, hãy tranh thủ nhận buff tốc chạy và mở cổng dịch chuyển!',
        en: 'Kael never stays in one camp for long. If you cross his path in the wilds, grab a speed blessing and fast-travel guidance!',
      },
      tags: ['scout', 'world_roam', 'waypoint', 'quest'],
      defaultModelPath: '/models/npcs/npc_scout.glb',
      transform: { scale: 1.0, offsetY: 0.0, rotationYDeg: 0 },
      animations: { idle: 'idle', walk: 'walk', talk: 'talk', greet: 'greet', trade: 'trade', work: 'work' },
      interaction: {
        interactRadius: 3.8,
        facePlayer: true,
        markerColorHex: '#a3e635',
        defaultMovementMode: 'ROAM_WORLD',
        defaultRoamRadius: 40.0,
        defaultMoveSpeed: 2.5,
        ambientBarks: [
          { vi: 'Gió đổi hướng rồi — phía trước có biến động đấy!', en: 'Wind is shifting — stay sharp ahead!' },
          { vi: 'Cần mở cổng dịch chuyển nhanh không, bạn đường?', en: 'Need a fast-travel route, fellow traveler?' },
        ],
      },
      services: {
        enabledServices: ['DIALOGUE_LORE', 'WAYPOINT_GUIDE', 'HEAL_BLESSING', 'BOUNTY_QUEST'],
        shopPriceMult: 1.0,
        sellBuybackMult: 1.0,
        manaStoneExchangeBonusPct: 0,
        acceptedSellTypes: [],
        healFee: 0,
        healHpPct: 0.5,
        healStaminaPct: 1.0,
        healCooldownSec: 150,
        blessingBuff: { stat: 'SPEED', mult: 1.22, durationSec: 100 },
        repairDiscountPct: 0,
        waypointFee: 0,
      },
      shopOffers: [],
      dialogue: {
        rootNodeId: 'root',
        nodes: [
          {
            id: 'root',
            speakerMood: 'FRIENDLY',
            loreTag: 'greeting',
            text: {
              vi: 'Gặp đúng người rồi! Ta đang tuần tra khắp các vùng biên ải. Muốn mở Cổng Dịch Chuyển, nhận buff tốc chạy hay nhận nhiệm vụ thám hiểm?',
              en: 'Good timing! I am scouting across the frontier. Need Fast Travel, a Speed Blessing, or an exploration bounty?',
            },
            options: [
              { id: 'o_wp', label: { vi: 'Mở Cổng Dịch Chuyển', en: 'Open Fast Travel' }, nextNodeId: null, triggerService: 'WAYPOINT_GUIDE' },
              { id: 'o_buff', label: { vi: 'Nhận Buff Tốc Chạy', en: 'Get Speed Blessing' }, nextNodeId: null, triggerService: 'HEAL_BLESSING' },
              { id: 'o_q', label: { vi: 'Nhận nhiệm vụ trinh sát', en: 'View Scout Bounties' }, nextNodeId: null, triggerService: 'BOUNTY_QUEST' },
            ],
          },
        ],
      },
      quests: [
        {
          id: 'quest_kael_explore',
          title: { vi: 'Thám Hiểm Vùng Đất Mới', en: 'Explore Uncharted Lands' },
          description: {
            vi: 'Đặt chân vào vùng Rừng Mùa Thu (Autumn Wood) để khảo sát địa hình.',
            en: 'Venture into Autumn Wood to survey the frontier.',
          },
          kind: 'VISIT_REGION',
          targetId: 'autumn_wood',
          targetLabel: { vi: 'Rừng Mùa Thu', en: 'Autumn Wood' },
          targetCount: 1,
          rewardCurrency: 100,
          rewardExp: 140,
          rewardItems: [{ itemId: 'item_stamina_elixir', qty: 1 }],
          repeatable: false,
          enabled: true,
        },
      ],
    }),
  ];
}

function rowToNpcDef(row) {
  if (!row) return null;
  const blobSha = row.blob_sha256 || null;
  const iconSha = row.icon_blob_sha256 || null;
  const defaultPath = row.default_model_path || '/models/npcs/npc_merchant.glb';
  return sanitizeNpcDefinition({
    id: row.id,
    slug: row.slug,
    role: row.role,
    isEnabled: row.is_enabled,
    sortOrder: row.sort_order,
    name: row.name_i18n,
    title: row.title_i18n,
    description: row.description_i18n,
    lore: row.lore_i18n,
    tags: row.tags,
    defaultModelPath: defaultPath,
    blobSha256: blobSha,
    iconBlobSha256: iconSha,
    modelUrl: blobSha ? `/api/blobs/${blobSha}` : defaultPath,
    iconUrl: iconSha ? `/api/blobs/${iconSha}` : '',
    modelMeta: row.model_meta_json,
    transform: row.transform_json,
    animations: row.animation_json,
    interaction: row.interaction_json,
    services: row.services_json,
    shopOffers: row.shop_offers_json,
    dialogue: row.dialogue_json,
    quests: row.quests_json,
    isBuiltin: row.is_builtin,
  });
}

export async function seedBuiltinNpcDefinitions(pool) {
  const builtins = buildBuiltinNpcDefinitions();
  for (const npc of builtins) {
    await pool.query(
      `INSERT INTO npc_definitions (
        id, slug, role, is_enabled, sort_order,
        name_i18n, title_i18n, description_i18n, lore_i18n, tags,
        default_model_path, blob_sha256, icon_blob_sha256, model_meta_json,
        transform_json, animation_json, interaction_json, services_json,
        shop_offers_json, dialogue_json, quests_json, is_builtin, updated_by
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb,
        $11, $12, $13, $14::jsonb,
        $15::jsonb, $16::jsonb, $17::jsonb, $18::jsonb,
        $19::jsonb, $20::jsonb, $21::jsonb, TRUE, 'system_seed'
      ) ON CONFLICT (id) DO NOTHING`,
      [
        npc.id,
        npc.slug,
        npc.role,
        npc.isEnabled,
        npc.sortOrder,
        JSON.stringify(npc.name),
        JSON.stringify(npc.title),
        JSON.stringify(npc.description),
        JSON.stringify(npc.lore),
        JSON.stringify(npc.tags),
        npc.defaultModelPath,
        npc.blobSha256,
        npc.iconBlobSha256,
        JSON.stringify(npc.modelMeta || {}),
        JSON.stringify(npc.transform),
        JSON.stringify(npc.animations),
        JSON.stringify(npc.interaction),
        JSON.stringify(npc.services),
        JSON.stringify(npc.shopOffers),
        JSON.stringify(npc.dialogue),
        JSON.stringify(npc.quests),
      ]
    );
  }
}

export async function listNpcDefinitions(pool, { onlyEnabled = false } = {}) {
  const res = await pool.query(
    `SELECT * FROM npc_definitions ${onlyEnabled ? 'WHERE is_enabled = TRUE' : ''} ORDER BY sort_order ASC, id ASC`
  );
  return res.rows.map(rowToNpcDef).filter(Boolean);
}

export async function getNpcDefinitionById(pool, id) {
  const res = await pool.query(`SELECT * FROM npc_definitions WHERE id = $1 LIMIT 1`, [String(id || '')]);
  return res.rows.length > 0 ? rowToNpcDef(res.rows[0]) : null;
}

export async function upsertNpcDefinition(pool, raw, updatedBy = 'admin') {
  const npc = sanitizeNpcDefinition(raw);
  const res = await pool.query(
    `INSERT INTO npc_definitions (
      id, slug, role, is_enabled, sort_order,
      name_i18n, title_i18n, description_i18n, lore_i18n, tags,
      default_model_path, blob_sha256, icon_blob_sha256, model_meta_json,
      transform_json, animation_json, interaction_json, services_json,
      shop_offers_json, dialogue_json, quests_json, is_builtin, updated_by, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb,
      $11, $12, $13, $14::jsonb,
      $15::jsonb, $16::jsonb, $17::jsonb, $18::jsonb,
      $19::jsonb, $20::jsonb, $21::jsonb, $22, $23, NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      slug = EXCLUDED.slug,
      role = EXCLUDED.role,
      is_enabled = EXCLUDED.is_enabled,
      sort_order = EXCLUDED.sort_order,
      name_i18n = EXCLUDED.name_i18n,
      title_i18n = EXCLUDED.title_i18n,
      description_i18n = EXCLUDED.description_i18n,
      lore_i18n = EXCLUDED.lore_i18n,
      tags = EXCLUDED.tags,
      default_model_path = EXCLUDED.default_model_path,
      blob_sha256 = EXCLUDED.blob_sha256,
      icon_blob_sha256 = EXCLUDED.icon_blob_sha256,
      model_meta_json = EXCLUDED.model_meta_json,
      transform_json = EXCLUDED.transform_json,
      animation_json = EXCLUDED.animation_json,
      interaction_json = EXCLUDED.interaction_json,
      services_json = EXCLUDED.services_json,
      shop_offers_json = EXCLUDED.shop_offers_json,
      dialogue_json = EXCLUDED.dialogue_json,
      quests_json = EXCLUDED.quests_json,
      updated_by = EXCLUDED.updated_by,
      updated_at = NOW()
    RETURNING *`,
    [
      npc.id,
      npc.slug,
      npc.role,
      npc.isEnabled,
      npc.sortOrder,
      JSON.stringify(npc.name),
      JSON.stringify(npc.title),
      JSON.stringify(npc.description),
      JSON.stringify(npc.lore),
      JSON.stringify(npc.tags),
      npc.defaultModelPath,
      npc.blobSha256,
      npc.iconBlobSha256,
      JSON.stringify(npc.modelMeta || {}),
      JSON.stringify(npc.transform),
      JSON.stringify(npc.animations),
      JSON.stringify(npc.interaction),
      JSON.stringify(npc.services),
      JSON.stringify(npc.shopOffers),
      JSON.stringify(npc.dialogue),
      JSON.stringify(npc.quests),
      npc.isBuiltin,
      String(updatedBy || 'admin'),
    ]
  );
  return rowToNpcDef(res.rows[0]);
}

export async function deleteNpcDefinition(pool, id) {
  const res = await pool.query(
    `DELETE FROM npc_definitions WHERE id = $1 AND is_builtin = FALSE RETURNING id`,
    [String(id || '')]
  );
  return res.rowCount > 0;
}
