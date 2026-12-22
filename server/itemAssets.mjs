/**
 * Data-Driven Weapons, Items, Currencies & 10 Seed Mana Stones Library (Server Source of Truth).
 * Stored in PostgreSQL (`currency_definitions`, `item_definitions`), with binary `.glb` and 2D icons
 * stored in content-addressed `asset_blobs` and synced via `contentSnapshot.mjs`.
 */

import crypto from 'node:crypto';
import {
  ITEM_ELEMENTS,
  ITEM_RARITIES,
  ITEM_TYPES,
  MAX_ITEM_GLB_BYTES,
  MAX_ITEM_ICON_BYTES,
  REPAIR_TARGET_SCOPES,
  WEAPON_CLASSES,
  sanitizeSlug,
} from '../shared/itemAssetTypes.mjs';
import { ASSET_AMBIENT_VFX_PRESETS } from '../shared/mapAssetTypes.mjs';
import { inspectGlbBuffer } from './glbInspector.mjs';

const DEFAULT_TRANSFORM = {
  defaultScale: 1.0,
  offsetY: 0,
  rotationYDeg: 0,
  tintHex: '',
  emissiveHex: '',
};

const DEFAULT_ANIM = {
  idleDropClip: '',
  equipSwingClip: '',
  useClip: '',
  breakClip: '',
  animSpeed: 1.0,
  crossfadeSec: 0.15,
};

const DEFAULT_VFX = {
  preset: 'NONE',
  color: '#facc15',
  intensity: 1.0,
  speed: 1.0,
  radius: 0.9,
};

export function getDefaultModelPathForItem(itemType, weaponClass = null) {
  if (itemType === 'WEAPON') {
    if (weaponClass === 'BOW') return '/models/weapon_bow.glb';
    if (weaponClass === 'CROSSBOW') return '/models/weapon_scout_crossbow.glb';
    if (weaponClass === 'SHIELD') return '/models/weapon_oak_buckler.glb';
    if (weaponClass === 'DAGGER') return '/models/weapon_iron_fang_dagger.glb';
    if (weaponClass === 'THROWING') return '/models/weapon_shadow_kunai.glb';
    if (weaponClass === 'STAFF') return '/models/weapon_oak_staff.glb';
    if (weaponClass === 'ORB') return '/models/weapon_lumina_orb.glb';
    if (weaponClass === 'GRIMOIRE') return '/models/weapon_ashfall_grimoire.glb';
    return '/models/weapon_sword.glb';
  }
  if (itemType === 'CONSUMABLE_HP') return '/models/item_health_potion.glb';
  if (itemType === 'CONSUMABLE_STAMINA') return '/models/item_stamina_tonic.glb';
  if (itemType === 'TORCH') return '/models/torch.glb';
  if (itemType === 'TACTICAL') return '/models/item_smoke_bomb.glb';
  if (itemType === 'AMMO') return '/models/item_arrow_bundle.glb';
  if (itemType === 'REPAIR_ITEM') return '/models/item_whetstone.glb';
  if (itemType === 'MANA_STONE') return '/models/mana_stone_void.glb';
  if (itemType === 'ENHANCE_STONE') return '/models/item_enhance_stone_common.glb';
  return '';
}

const BUILTIN_ITEM_ICON_IDS = new Set([
  'mana_stone_fragment',
  'mana_stone_moss',
  'mana_stone_dew',
  'mana_stone_forest',
  'mana_stone_frost',
  'mana_stone_amber',
  'mana_stone_ember',
  'mana_stone_void',
  'mana_stone_bloodmoon',
  'mana_stone_ancient',
  'rusty-short-sword',
  'meadow-blade',
  'sunfire-claymore',
  'luminas-lightbringer',
  'hunters-shortbow',
  'starlight-longbow',
  'oak-buckler',
  'aegis-kite-shield',
  'frostbrand-blade',
  'windrunner-bow',
  'scout-hand-crossbow',
  'astral-repeater',
  'iron-fang-dagger',
  'venom-stiletto',
  'bloodmoon-twinblade',
  'shadow-kunai',
  'eclipse-shuriken',
  'apprentice-oak-staff',
  'frost-scepter',
  'astral-archstaff',
  'lumina-focus-orb',
  'ashfall-grimoire',
  'item_health_potion',
  'item_stamina_tonic',
  'item_stamina_elixir',
  'item_night_torch',
  'item_smoke_bomb',
  'item_bear_trap',
  'item_arrow_bundle',
  'item_whetstone',
  'item_repair_dust',
  'item_enhance_stone_common',
  'item_enhance_stone_rare',
  'item_enhance_stone_epic',
  'item_enhance_stone_legendary',
]);

export function getDefaultIconPathForItem(id, itemType, weaponClass = null) {
  if (id && BUILTIN_ITEM_ICON_IDS.has(id)) {
    return `/icons/items/${id}.png`;
  }
  if (itemType === 'WEAPON') {
    if (weaponClass === 'BOW') return '/icons/items/hunters-shortbow.png';
    if (weaponClass === 'CROSSBOW') return '/icons/items/scout-hand-crossbow.png';
    if (weaponClass === 'SHIELD') return '/icons/items/oak-buckler.png';
    if (weaponClass === 'DAGGER') return '/icons/items/iron-fang-dagger.png';
    if (weaponClass === 'THROWING') return '/icons/items/shadow-kunai.png';
    if (weaponClass === 'STAFF') return '/icons/items/apprentice-oak-staff.png';
    if (weaponClass === 'ORB') return '/icons/items/lumina-focus-orb.png';
    if (weaponClass === 'GRIMOIRE') return '/icons/items/ashfall-grimoire.png';
    return '/icons/items/rusty-short-sword.png';
  }
  if (itemType === 'CONSUMABLE_HP') return '/icons/items/item_health_potion.png';
  if (itemType === 'CONSUMABLE_STAMINA') return '/icons/items/item_stamina_tonic.png';
  if (itemType === 'TORCH') return '/icons/items/item_night_torch.png';
  if (itemType === 'TACTICAL') return '/icons/items/item_smoke_bomb.png';
  if (itemType === 'AMMO') return '/icons/items/item_arrow_bundle.png';
  if (itemType === 'REPAIR_ITEM') return '/icons/items/item_whetstone.png';
  if (itemType === 'MANA_STONE') return '/icons/items/mana_stone_void.png';
  if (itemType === 'ENHANCE_STONE') return '/icons/items/item_enhance_stone_common.png';
  return '';
}

function makeSeedCurrency() {
  return {
    id: 'currency_lumina_shard',
    slug: 'lumina_shard',
    isPrimary: true,
    name: { vi: 'Quang Thạch', en: 'Lumina Shard' },
    description: {
      vi: 'Tinh thể ánh sáng lưu thông trong toàn vùng Lumina, đổi từ Ma Thạch để mua sắm trang bị, vật phẩm và cường hóa vũ khí.',
      en: 'Radiant crystal currency across Lumina, exchanged from Mana Stones for gear, items, and weapon forging.',
    },
    element: 'LIGHT',
    flavorQuote: {
      vi: '“Khi bóng tối lan tràn từ Rìa Thảo Nguyên, một mảnh Quang Thạch đủ giữ ấm cả một đoàn lữ hành.”',
      en: '“When darkness creeps from Meadow’s Edge, a single Lumina Shard keeps an entire caravan warm.”',
    },
    lore: {
      vi: 'Quang Thạch là phần tinh khiết còn sót lại sau khi Đại Đền Ánh Sáng nứt vỡ nhiều thế kỷ trước. Khác với Ma Thạch hoang dại ẩn trong cơ thể quái vật, Quang Thạch đã được các thợ rèn cổ thanh lọc hoàn toàn tạp khí, tỏa ra ánh vàng dịu nhẹ và ổn định. Mọi thương nhân, thợ rèn và Người Gác Đền trên khắp vùng đất Lumina đều công nhận nó là thước đo giá trị tối thượng.',
      en: 'Lumina Shards are pure crystalline remnants left behind when the Great Sun Shrine fractured centuries ago. Unlike wild Mana Stones found inside monsters, these shards have been purified of blight by ancient smiths, radiating a steady golden warmth. Every merchant, blacksmith, and Warden across Lumina recognizes them as the realm’s highest standard of exchange.',
    },
    origin: {
      vi: 'Đổi từ Ma Thạch tại Cửa Hàng / Bàn Rèn, mở Rương Kho Báu hoặc tiêu diệt Quái & Boss.',
      en: 'Exchanged from Mana Stones at Shops/Forges, looted from Treasure Chests, or earned from Monsters & Bosses.',
    },
    usageTip: {
      vi: 'Hãy gom Ma Thạch rơi từ quái rồi mang về Bàn Rèn Cổ để đổi lấy Quang Thạch, ưu tiên nâng cấp vũ khí chính và mua Đá Mài Cổ.',
      en: 'Gather Mana Stones from monsters and exchange them at an Ancient Forge to fund weapon upgrades and repair supplies.',
    },
    symbol: '✦',
    colorHex: '#facc15',
    iconBlobSha256: null,
    iconUrl: '/icons/items/currency_lumina_shard.png',
    modelBlobSha256: null,
    defaultModelPath: '/models/currency_lumina_shard.glb',
    modelUrl: '/models/currency_lumina_shard.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM, defaultScale: 0.9 },
    ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#facc15', intensity: 1.1, speed: 1.1, radius: 0.85 },
    maxStack: 999999,
    isBuiltin: true,
  };
}

function makeManaStone(
  id,
  slug,
  rarity,
  viName,
  enName,
  viDesc,
  enDesc,
  colorHex,
  exchangeValue,
  tier,
  vfxPreset = 'ARCANE_ORBS',
  meta = {}
) {
  const defaultModelPath = `/models/${id}.glb`;
  return {
    id,
    slug,
    itemType: 'MANA_STONE',
    weaponClass: null,
    rarity,
    name: { vi: viName, en: enName },
    description: { vi: viDesc, en: enDesc },
    element: meta.element || 'VOID',
    flavorQuote: meta.flavorQuote || { vi: '', en: '' },
    lore: meta.lore || { vi: '', en: '' },
    origin: meta.origin || { vi: '', en: '' },
    usageTip: meta.usageTip || {
      vi: 'Mang đến Cửa Hàng hoặc Bàn Rèn Cổ [B] → tab Đổi Ma Thạch để quy đổi sang Quang Thạch.',
      en: 'Bring to a Shop or Ancient Forge [B] → Mana Stones tab to exchange for Lumina Shards.',
    },
    colorHex,
    iconBlobSha256: null,
    iconUrl: `/icons/items/${id}.png`,
    modelBlobSha256: null,
    defaultModelPath,
    modelUrl: defaultModelPath,
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM, defaultScale: 0.85 },
    animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: vfxPreset, color: colorHex, intensity: 0.95, speed: 1.0, radius: 0.75 },
    stats: { exchangeValue, tier },
    buyPrice: 0,
    sellPrice: exchangeValue,
    shopEnabled: false,
    stackable: true,
    maxStack: 999,
    cooldownSec: 0,
    isBuiltin: true,
  };
}

export const DEFAULT_SEED_CURRENCIES = [makeSeedCurrency()];

export const DEFAULT_SEED_ITEMS = [
  // ===== 10 DISTINCT MANA STONES (MA THẠCH) =====
  makeManaStone(
    'mana_stone_fragment', 'mana_stone_fragment', 'COMMON',
    'Ma Thạch Vụn', 'Cracked Mana Fragment',
    'Mảnh ma thạch thô rơi từ quái yếu vùng đồng cỏ. Đổi lấy Quang Thạch tại Cửa Hàng.',
    'Rough mana shard dropped by meadow slimes. Exchange for Lumina Shards at a Shop.',
    '#94a3b8', 8, 1, 'GOLDEN_SPARKLE',
    {
      element: 'NONE',
      flavorQuote: { vi: '“Nhỏ bé và nứt nẻ, nhưng vẫn còn giữ chút dư âm ma lực của thảo nguyên.”', en: '“Small and fractured, yet still humming with faint meadow mana.”' },
      lore: {
        vi: 'Khi các sinh vật cấp thấp như Slime Thảo Nguyên hấp thụ linh khí dư thừa từ đất cỏ, tinh thể ma năng kết tụ không trọn vẹn thành những mảnh vụn xám bạc. Dù giá trị đơn lẻ khiêm tốn, các lữ khách mới vào nghề thường tích góp từng nắm để trang trải bình máu đầu tiên.',
        en: 'When low-tier creatures like Meadow Slimes absorb stray ambient mana from the grass, it forms rough silver-gray fragments. Modest on their own, rookie Wardens gather handfuls to afford their very first healing potions.',
      },
      origin: { vi: 'Rơi phổ biến từ Slime Thảo Nguyên và quái cấp thấp.', en: 'Common drop from Meadow Slimes and low-tier monsters.' },
    }
  ),
  makeManaStone(
    'mana_stone_moss', 'mana_stone_moss', 'COMMON',
    'Ma Thạch Rêu Xanh', 'Mossy Mana Pebble',
    'Viên ma thạch thấm đẫm sinh khí rừng cây, thường thấy ở quái hệ thảo.',
    'Moss-infused mana pebble saturated with forest vitality.',
    '#4ade80', 12, 2, 'HEAL_MOTES',
    {
      element: 'NATURE',
      flavorQuote: { vi: '“Cầm trong tay sẽ nghe thấy mùi cỏ non sau cơn mưa đầu mùa.”', en: '“Hold it close and you can smell fresh grass after spring rain.”' },
      lore: {
        vi: 'Trải qua nhiều mùa mưa nắng dưới tán sồi cổ thụ, những viên ma thạch bị rễ cây và rêu phong ôm trọn, hấp thụ dòng sinh khí thanh khiết của khu rừng. Các dược sư ở Lumina thường nghiền chúng làm chất xúc tác điều chế thuốc hồi phục.',
        en: 'Seasoned beneath ancient oaks, these pebbles become wrapped in living moss and forest vitality. Lumina herbalists prize them as catalysts for restorative brews.',
      },
      origin: { vi: 'Rơi từ quái vùng Rừng Sồi và các sinh vật hệ Thảo Mộc.', en: 'Dropped by Oakwood creatures and Nature-attuned monsters.' },
    }
  ),
  makeManaStone(
    'mana_stone_dew', 'mana_stone_dew', 'COMMON',
    'Ma Thạch Sương Mai', 'Morning Dew Crystal',
    'Tinh thể ma năng trong suốt kết tụ từ sương sớm bên bờ suối.',
    'Translucent mana crystal condensed from lakeside morning mist.',
    '#38bdf8', 16, 3, 'WIND_SWIRL',
    {
      element: 'WIND',
      flavorQuote: { vi: '“Trong veo như giọt sương đầu ngày, mát lạnh ngay cả giữa trưa hè.”', en: '“Clear as dawn dew, cool to the touch even at high noon.”' },
      lore: {
        vi: 'Mỗi khi bình minh ló rạng trên dòng suối Lumina, hơi nước mang theo ma lực gió nhẹ ngưng tụ thành tinh thể xanh ngọc bích. Thương nhân ưa chuộng chúng vì nguồn năng lượng êm dịu, dễ tinh luyện thành Quang Thạch.',
        en: 'At sunrise along Lumina’s streams, wind-charged mist condenses into pale azure crystals. Merchants value them for their calm energy, easily refined into Lumina Shards.',
      },
      origin: { vi: 'Rơi từ quái ven suối, đầm lầy và khu vực Đền Gió.', en: 'Dropped by riverside monsters and creatures near Wind Shrines.' },
    }
  ),
  makeManaStone(
    'mana_stone_forest', 'mana_stone_forest', 'RARE',
    'Ma Thạch Rừng Xanh', 'Verdant Forest Stone',
    'Lõi ma lực nguyên chất rơi từ Tinh Linh Đá Cổ và quái tầm xa.',
    'Pure arcane core dropped by Stone Wisps and ranged casters.',
    '#22c55e', 28, 4, 'ARCANE_ORBS',
    {
      element: 'NATURE',
      flavorQuote: { vi: '“Nhịp đập xanh thẳm của rừng già chưa từng ngừng lại.”', en: '“The deep emerald pulse of the old woods never fades.”' },
      lore: {
        vi: 'Là trái tim năng lượng giúp Tinh Linh Đá Cổ lơ lửng và phóng ra tia ma pháp. Bên trong viên ngọc lục bảo là những đường vân lá phát sáng lấp lánh như mạch máu của cả đại ngàn cổ xưa.',
        en: 'The arcane heart that keeps Stone Wisps aloft and fuels their bolts. Inside the emerald crystal shimmer leaf-like veins echoing the pulse of the primeval forest.',
      },
      origin: { vi: 'Rơi từ Tinh Linh Đá Cổ (Stone Wisp) và quái tầm xa.', en: 'Dropped by Stone Wisps and ranged arcane monsters.' },
    }
  ),
  makeManaStone(
    'mana_stone_frost', 'mana_stone_frost', 'RARE',
    'Ma Thạch Băng Giá', 'Frostbite Mana Shard',
    'Mảnh tinh thể lạnh buốt phát ra ánh sáng lam huyền bí.',
    'Chilling azure shard radiating glacial mana.',
    '#60a5fa', 35, 5, 'WIND_SWIRL',
    {
      element: 'FROST',
      flavorQuote: { vi: '“Hơi lạnh kết băng cả đầu ngón tay kẻ chạm vào không phòng bị.”', en: '“Its glacial chill bites the fingertips of the careless.”' },
      lore: {
        vi: 'Hình thành tại những khe núi quanh năm phủ sương lạnh phía bắc Thảo Nguyên. Cấu trúc tinh thể sắc cạnh của nó có khả năng lưu giữ lượng ma lực gấp nhiều lần ma thạch thông thường, khiến các thợ rèn sẵn sàng trả giá cao.',
        en: 'Formed in frost-choked ravines north of the Meadow. Its razor-sharp lattice holds far denser mana than ordinary stones, commanding a high price from forge masters.',
      },
      origin: { vi: 'Rơi từ quái tinh anh vùng cao nguyên lạnh và rương hiếm.', en: 'Dropped by highland elites and rare treasure chests.' },
    }
  ),
  makeManaStone(
    'mana_stone_amber', 'mana_stone_amber', 'RARE',
    'Ma Thạch Hổ Phách', 'Solar Amber Stone',
    'Viên hổ phách chứa năng lượng mặt trời cổ đại, giá trị quy đổi cao.',
    'Sun-charged amber stone prized by wandering merchants.',
    '#f59e0b', 45, 6, 'GOLDEN_SPARKLE',
    {
      element: 'LIGHT',
      flavorQuote: { vi: '“Tựa như giọt nắng bị thời gian đóng băng từ kỷ nguyên đầu tiên.”', en: '“Like a drop of sunlight frozen in time from the First Age.”' },
      lore: {
        vi: 'Nhựa thông cổ đại thấm đẫm ánh dương trước ngày Đền Ánh Sáng sụp đổ đã hóa thạch thành loại hổ phách phát quang này. Chỉ cần đặt gần Bàn Rèn Cổ, ánh vàng bên trong sẽ cộng hưởng rực rỡ như ngọn lửa hồi sinh.',
        en: 'Ancient pine resin steeped in sunlight before the Great Shrine’s fall fossilized into luminous amber. Near an Ancient Forge, its golden core resonates like rekindled flame.',
      },
      origin: { vi: 'Rơi từ quái tinh anh ban ngày, rương cổ và khu tàn tích.', en: 'Dropped by daytime elites, ancient chests, and ruin guardians.' },
    }
  ),
  makeManaStone(
    'mana_stone_ember', 'mana_stone_ember', 'EPIC',
    'Ma Thạch Tàn Tro', 'Cinder Ember Core',
    'Hạt nhân rực lửa rơi từ Sói Ma Hắc Ám và quái tinh anh.',
    'Smoldering core dropped by Blight Wolves and elite hunters.',
    '#fb923c', 65, 7, 'FIRE_EMBERS',
    {
      element: 'FIRE',
      flavorQuote: { vi: '“Tro tàn tưởng đã tắt, nhưng chỉ cần một cơn gió là bùng thành bão lửa.”', en: '“Seemingly dying ash—yet one breath of wind turns it into wildfire.”' },
      lore: {
        vi: 'Ẩn sâu trong lồng ngực của loài Sói Ma Hắc Ám là hạt nhân rực đỏ luôn âm ỉ cháy suốt đêm dài. Nhiệt lượng mãnh liệt của nó giúp thợ rèn nung chảy cả thép cổ, biến nó thành mặt hàng được săn đón bậc nhất.',
        en: 'Deep inside a Blight Wolf’s chest smolders a fiery core that never cools through the night. Its intense heat can smelt ancient alloy, making it fiercely sought after.',
      },
      origin: { vi: 'Rơi từ Sói Ma Hắc Ám (Blight Wolf) và quái săn mồi tinh anh.', en: 'Dropped by Blight Wolves and elite nocturnal hunters.' },
    }
  ),
  makeManaStone(
    'mana_stone_void', 'mana_stone_void', 'EPIC',
    'Ma Thạch Hư Không', 'Void Rift Crystal',
    'Tinh thể tím thẫm dao động giữa khe nứt không gian, rất hiếm gặp.',
    'Deep violet crystal humming with unstable rift energy.',
    '#a855f7', 90, 8, 'ARCANE_ORBS',
    {
      element: 'VOID',
      flavorQuote: { vi: '“Nhìn quá lâu vào lõi tím ấy, ngươi sẽ thấy bầu trời sao đảo ngược.”', en: '“Stare too long into its violet heart and the stars appear inverted.”' },
      lore: {
        vi: 'Kết tinh tại những nơi ranh giới giữa Thảo Nguyên và Hư Không bị xé rách. Viên tinh thể luôn khẽ rung lên ở tần số siêu nhiên, bẻ cong ánh sáng xung quanh và mang giá trị quy đổi khổng lồ.',
        en: 'Crystallized where the boundary between the Meadow and the Void tears thin. It vibrates at an eerie frequency, bending nearby light and fetching an immense exchange rate.',
      },
      origin: { vi: 'Rơi hiếm từ quái đêm, khu vực Sương Độc và Rương Tiếp Tế.', en: 'Rare drop from night stalkers, Toxic Fog zones, and Airdrop Chests.' },
    }
  ),
  makeManaStone(
    'mana_stone_bloodmoon', 'mana_stone_bloodmoon', 'LEGENDARY',
    'Ma Thạch Huyết Nguyệt', 'Bloodmoon Core',
    'Kết tinh từ ma khí đêm trăng máu, tỏa ra hào quang đỏ rực.',
    'Crystallized crimson aura forged under a bloodmoon sky.',
    '#ef4444', 140, 9, 'FIRE_EMBERS',
    {
      element: 'BLOOD',
      flavorQuote: { vi: '“Đêm trăng nhuốm đỏ, mọi sinh linh đều cúi đầu trước cơn thịnh nộ cổ xưa.”', en: '“Beneath a crimson moon, all creatures bow to ancient fury.”' },
      lore: {
        vi: 'Chỉ xuất hiện khi ma khí tích tụ cực đại dưới ánh trăng máu hoặc trong những trận tử chiến với Thủ Lĩnh bóng tối. Sắc đỏ thẫm bên trong xoáy cuộn như dòng huyết mạch của quái thú huyền thoại.',
        en: 'Born only when dark aura peaks beneath a bloodmoon or in mortal clashes with shadowed sovereigns. Its crimson core swirls like the lifeblood of mythic beasts.',
      },
      origin: { vi: 'Rơi từ Boss khu vực, quái tinh anh ban đêm và Rương Huyền Thoại.', en: 'Dropped by Region Bosses, night elites, and Legendary Chests.' },
    }
  ),
  makeManaStone(
    'mana_stone_ancient', 'mana_stone_ancient', 'LEGENDARY',
    'Tinh Hoa Cổ Thần', 'Ancient Sovereign Essence',
    'Lõi ma thạch tối thượng rơi từ Boss Thủ Lĩnh, đổi được lượng lớn Quang Thạch.',
    'Supreme essence dropped by Region Bosses, worth a fortune in Lumina Shards.',
    '#facc15', 220, 10, 'GOLDEN_SPARKLE',
    {
      element: 'LIGHT',
      flavorQuote: { vi: '“Mảnh quyền năng thuần khiết nhất còn sót lại từ thời các Cổ Thần canh giữ Lumina.”', en: '“The purest fragment of authority left from the era of Lumina’s Ancient Sovereigns.”' },
      lore: {
        vi: 'Đây không đơn thuần là ma thạch, mà là kết tinh ý chí hàng nghìn năm của các Boss Thủ Lĩnh thống trị từng vùng đất. Ánh kim rực rỡ của Tinh Hoa Cổ Thần có thể đổi lấy gia tài Quang Thạch đủ để cường hóa cả bộ trang bị lên đỉnh cao.',
        en: 'More than a mere stone, this is the millennia-old will of a Region Sovereign condensed into radiance. Exchanging a single core grants enough Lumina Shards to forge an entire arsenal to its peak.',
      },
      origin: { vi: 'Chiến lợi phẩm tối thượng khi đánh bại Boss Thủ Lĩnh.', en: 'Supreme trophy earned by defeating Region Bosses.' },
    }
  ),

  // ===== WEAPONS (WITH DURABILITY & STAMINA COST) =====
  {
    id: 'rusty-short-sword',
    slug: 'rusty_short_sword',
    itemType: 'WEAPON',
    weaponClass: 'SWORD',
    rarity: 'COMMON',
    name: { vi: 'Kiếm Ngắn Cũ', en: 'Rusty Short Sword' },
    description: { vi: 'Thanh kiếm ngắn cơ bản dành cho lữ khách mới vào đồng cỏ. Nhẹ tay, dễ kiểm soát combo cận chiến.', en: 'Reliable starter blade for meadow wanderers. Lightweight and easy to control in melee combos.' },
    element: 'NONE',
    flavorQuote: { vi: '“Vết gỉ trên lưỡi thép là dấu ấn của trăm trận tuần tra giữ yên Rìa Thảo Nguyên.”', en: '“Every fleck of rust marks a hundred patrols keeping Meadow’s Edge safe.”' },
    lore: {
      vi: 'Từng là vũ khí tiêu chuẩn của đội dân quân bảo vệ làng ven thảo nguyên trước khi màn sương hắc ám tràn về. Tuy lưỡi kiếm đã ngả màu thời gian, độ cân bằng chuẩn xác vẫn giúp người mới tập dễ dàng tung ra cú Lướt Chém [R] gọn gàng.',
      en: 'Once standard issue for the frontier militia guarding the meadow villages before the blight arrived. Though weathered by time, its crisp balance lets newcomers execute clean Dash Slashes [R].',
    },
    origin: { vi: 'Trang bị khởi đầu của Người Gác Đền hoặc mua tại Cửa Hàng.', en: 'Starter gear for every Warden, or purchased at any Shop.' },
    usageTip: { vi: 'Dùng Lướt Chém [R] để áp sát Tinh Linh Đá Cổ hoặc thoát khỏi vòng vây Slime. Đừng quên mài kiếm khi độ bền xuống dưới 25%!', en: 'Use Dash Slash [R] to close in on Stone Wisps or break out of packs. Repair it once durability dips below 25%!' },
    colorHex: '#bdc3c7',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_sword.glb', modelUrl: '/models/weapon_sword.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: {
      damageBonus: 5, attackSpeedMultiplier: 1.0, critChanceBonus: 0, range: 2.0,
      weaponArt: 'DASH_SLASH', staminaCostAttack: 0, staminaCostSkill: 25,
      hasDurability: true, maxDurability: 60, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 40, sellPrice: 15, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'meadow-blade',
    slug: 'meadow_blade',
    itemType: 'WEAPON',
    weaponClass: 'SWORD',
    rarity: 'RARE',
    name: { vi: 'Kiếm Thảo Nguyên', en: 'Meadow Blade' },
    description: { vi: 'Lưỡi kiếm sắc bén tôi luyện bằng tinh chất rừng xanh, tốc độ vung nhanh và tăng tỷ lệ chí mạng.', en: 'Keen blade tempered with verdant forest essence, offering brisk swing speed and bonus crit chance.' },
    element: 'NATURE',
    flavorQuote: { vi: '“Sắc bén như ngọn gió lướt qua biển cỏ lục bảo.”', en: '“Swift as a breeze slicing across an emerald sea of grass.”' },
    lore: {
      vi: 'Được các thợ rèn kiểm lâm rèn bằng cách nhúng thép nóng vào nước suối pha bột Ma Thạch Rêu Xanh. Lưỡi kiếm mang ánh lục dịu mắt, nhẹ bẫng trên tay giúp chiến binh duy trì nhịp tấn công liên hoàn mà ít hao sức.',
      en: 'Forged by ranger-smiths who quenched glowing steel in spring water laced with Mossy Mana dust. Its subtle emerald sheen and featherlight poise let warriors chain rapid strikes effortlessly.',
    },
    origin: { vi: 'Mua tại Cửa Hàng, rơi từ quái vùng Đồng Cỏ hoặc mở Rương Hiếm.', en: 'Bought at Shops, dropped by Meadow monsters, or found in Rare Chests.' },
    usageTip: { vi: 'Tốc đánh 1.1× và +5% Chí mạng rất hợp lối đánh cơ động. Kết hợp Né [Space] + Lướt Chém [R] để dồn sát thương liên tục.', en: '1.1× attack speed and +5% Crit shine in agile hit-and-run playstyles. Pair Dodge [Space] with Dash Slash [R].' },
    colorHex: '#2ecc71',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_meadow_blade.glb', modelUrl: '/models/weapon_meadow_blade.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: {
      damageBonus: 12, attackSpeedMultiplier: 1.1, critChanceBonus: 0.05, range: 2.2,
      weaponArt: 'DASH_SLASH', staminaCostAttack: 0, staminaCostSkill: 28,
      hasDurability: true, maxDurability: 95, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 110, sellPrice: 45, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'sunfire-claymore',
    slug: 'sunfire_claymore',
    itemType: 'WEAPON',
    weaponClass: 'GREATSWORD',
    rarity: 'EPIC',
    name: { vi: 'Đại Kiếm Thái Dương', en: 'Sunfire Claymore' },
    description: { vi: 'Đại kiếm nặng tầm đánh xa, tung tuyệt kỹ Xoáy Lửa Thái Dương quét sạch kẻ thù xung quanh.', en: 'Heavy long-reach greatsword unleashing sweeping Solar Whirlwinds that clear surrounding foes.' },
    element: 'FIRE',
    flavorQuote: { vi: '“Một nhát chém nặng tựa bình minh giáng xuống bầy bóng tối.”', en: '“One swing heavy as dawn crashing down upon the shadow horde.”' },
    lore: {
      vi: 'Tương truyền được rèn tại lò lửa thiêng trên đỉnh Đồi Mặt Trời bằng lõi Ma Thạch Tàn Tro. Sức nặng uy mãnh của lưỡi đại kiếm đòi hỏi đôi tay vững chãi, nhưng đổi lại mỗi vòng xoay của nó đều kéo theo luồng lửa thiêu rụi cả bầy quái vây quanh.',
      en: 'Said to be hammered at the Suncrest kiln using a Cinder Ember Core. Its immense heft demands steady hands, yet every sweeping arc trails searing flames that scatter entire packs.',
    },
    origin: { vi: 'Mua tại Cửa Hàng cao cấp, rơi từ Rương Tiếp Tế hoặc quái tinh anh.', en: 'Purchased at Shops, looted from Airdrop Chests, or dropped by elites.' },
    usageTip: { vi: 'Tận dụng tầm đánh 2.8m để giữ khoảng cách an toàn. Khi bị nhiều quái áp sát, kích hoạt Xoáy Lửa Thái Dương [R] để dọn sạch vòng vây.', en: 'Leverage its 2.8m reach to space enemies out. Trigger Solar Whirlwind [R] whenever surrounded.' },
    colorHex: '#e67e22',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_sunfire_claymore.glb', modelUrl: '/models/weapon_sunfire_claymore.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM, defaultScale: 1.15 }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'FIRE_EMBERS', color: '#f97316', intensity: 0.9, speed: 1.0, radius: 0.9 },
    stats: {
      damageBonus: 24, attackSpeedMultiplier: 0.85, critChanceBonus: 0.1, range: 2.8,
      weaponArt: 'SOLAR_WHIRLWIND', staminaCostAttack: 0, staminaCostSkill: 35,
      hasDurability: true, maxDurability: 135, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 260, sellPrice: 110, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'luminas-lightbringer',
    slug: 'luminas_lightbringer',
    itemType: 'WEAPON',
    weaponClass: 'SWORD',
    rarity: 'LEGENDARY',
    name: { vi: 'Thánh Kiếm Ánh Sáng', en: "Lumina's Lightbringer" },
    description: { vi: 'Thánh kiếm huyền thoại tốc đánh cực cao, chí mạng vượt trội và phóng Sóng Quang Năng xuyên thấu mọi kẻ thù.', en: 'Legendary radiant blade with blazing swing speed, high crit, and piercing Radiant Waves.' },
    element: 'LIGHT',
    flavorQuote: { vi: '“Bóng tối có thể nuốt chửng bầu trời, nhưng không bao giờ dập tắt được lưỡi gươm của Lumina.”', en: '“Darkness may swallow the sky, yet it can never extinguish Lumina’s blade.”' },
    lore: {
      vi: 'Thánh vật tối cao từng thuộc về vị Người Gác Đền Đầu Tiên đã phong ấn Thủ Lĩnh Hắc Ám nhiều thế kỷ trước. Thân kiếm được đúc từ Quang Thạch thuần khiết kết hợp Tinh Hoa Cổ Thần; mỗi khi rút khỏi vỏ, ánh kim rực rỡ xua tan cả màn sương đêm dày đặc nhất.',
      en: 'The supreme relic once wielded by the First Warden who sealed the Shadow Sovereign centuries ago. Cast from pure Lumina Shards and Sovereign Essence, drawing it pierces even the thickest midnight gloom.',
    },
    origin: { vi: 'Chiến lợi phẩm Huyền Thoại khi đánh bại Boss Thủ Lĩnh hoặc mở Rương Tiếp Tế.', en: 'Legendary reward from defeating Region Bosses or claiming Airdrop Chests.' },
    usageTip: { vi: 'Giữ sẵn Bột Quang Thạch trong túi để phục hồi 100% độ bền cho Thánh Kiếm — đừng bao giờ để vũ khí Huyền Thoại bị gãy giữa trận Boss!', en: 'Keep Lumina Repair Dust handy to restore 100% durability—never let a Legendary blade shatter mid-Boss!' },
    colorHex: '#f1c40f',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_lightbringer.glb', modelUrl: '/models/weapon_lightbringer.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM, defaultScale: 1.05 }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#facc15', intensity: 1.2, speed: 1.2, radius: 1.0 },
    stats: {
      damageBonus: 38, attackSpeedMultiplier: 1.2, critChanceBonus: 0.2, range: 2.6,
      weaponArt: 'RADIANT_WAVE', staminaCostAttack: 0, staminaCostSkill: 35,
      hasDurability: true, maxDurability: 210, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 520, sellPrice: 240, shopEnabled: false, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'hunters-shortbow',
    slug: 'hunters_shortbow',
    itemType: 'WEAPON',
    weaponClass: 'BOW',
    rarity: 'COMMON',
    name: { vi: 'Cung Thợ Săn', en: "Hunter's Shortbow" },
    description: { vi: 'Cây cung gỗ nhẹ dễ ngắm bắn từ xa bằng chuột phải [RMB], thích hợp tỉa máu quái trước khi áp sát.', en: 'Lightweight wooden bow fired with [RMB], ideal for poking enemies safely from afar.' },
    element: 'WIND',
    flavorQuote: { vi: '“Cánh cung uốn từ gỗ tần bì dẻo dai, nghe tiếng dây bật là biết con mồi khó thoát.”', en: '“Bent from supple ashwood—when its string sings, prey seldom escapes.”' },
    lore: {
      vi: 'Vũ khí quen thuộc của những thợ săn sống dọc rìa rừng sồi Lumina. Thiết kế gọn nhẹ giúp xạ thủ vừa di chuyển né đòn vừa tung những phát bắn chuẩn xác, đặc biệt hiệu quả để kéo lẻ quái vật khỏi đàn.',
      en: 'The trusted companion of hunters along Lumina’s oakwood border. Its compact frame lets archers weave and fire on the move, perfect for pulling lone foes away from a pack.',
    },
    origin: { vi: 'Trang bị khởi đầu của Người Gác Đền hoặc mua tại Cửa Hàng.', en: 'Starter ranged weapon for every Warden, or purchased at Shops.' },
    usageTip: { vi: 'Giữ khoảng cách với Boss khi Boss sắp tung đòn diện rộng rồi bắn tỉa bằng [RMB]. Mũi tên tự hồi dần theo thời gian.', en: 'Step back during Boss AoE wind-ups and keep dealing damage with [RMB]. Arrows passively regenerate over time.' },
    colorHex: '#a0522d',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_bow.glb', modelUrl: '/models/weapon_bow.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: {
      damageBonus: 6, attackSpeedMultiplier: 1.0, critChanceBonus: 0, range: 14,
      weaponArt: 'STARLIGHT_VOLLEY', staminaCostAttack: 0, staminaCostSkill: 28,
      hasDurability: true, maxDurability: 70, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 45, sellPrice: 18, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'starlight-longbow',
    slug: 'starlight_longbow',
    itemType: 'WEAPON',
    weaponClass: 'BOW',
    rarity: 'EPIC',
    name: { vi: 'Trường Cung Ánh Sao', en: 'Starlight Longbow' },
    description: { vi: 'Trường cung khảm tinh thạch hư không, tầm bắn siêu xa 18m và tung Loạt Tên Ánh Sao chí mạng cao.', en: 'Void-inlaid longbow with 18m reach, unleashing high-crit Starlight Volleys.' },
    element: 'VOID',
    flavorQuote: { vi: '“Mỗi mũi tên rời dây đều vẽ nên một vệt sao băng giữa đêm tối Lumina.”', en: '“Every arrow loosed carves a falling star across Lumina’s night sky.”' },
    lore: {
      vi: 'Chế tác bởi các nhà chiêm tinh cổ đại từ cành cây nguyệt quế bạc và mảnh Ma Thạch Hư Không. Dây cung phát ánh tím huyền ảo, có thể khuếch đại một mũi tên thành cơn mưa tinh quang giáng xuống đầu kẻ địch ở cự ly xa.',
      en: 'Crafted by ancient stargazers from silver laurel and Void Rift shards. Its luminous violet string splits a single shot into a barrage of starlight bolts at extreme range.',
    },
    origin: { vi: 'Mua tại Cửa Hàng cao cấp, mở Rương Tiếp Tế hoặc rơi từ quái tinh anh.', en: 'Purchased at Shops, claimed from Airdrop Chests, or dropped by elites.' },
    usageTip: { vi: 'Đặt Bẫy Gấu [F] để trói chân kẻ địch rồi tung Loạt Tên Ánh Sao để tối đa hóa toàn bộ sát thương chí mạng.', en: 'Root enemies with a Bear Trap [F] before firing Starlight Volley to land every critical arrow.' },
    colorHex: '#9b59b6',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_starlight_longbow.glb', modelUrl: '/models/weapon_starlight_longbow.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#a855f7', intensity: 0.9, speed: 1.0, radius: 0.85 },
    stats: {
      damageBonus: 20, attackSpeedMultiplier: 1.15, critChanceBonus: 0.15, range: 18,
      weaponArt: 'STARLIGHT_VOLLEY', staminaCostAttack: 0, staminaCostSkill: 32,
      hasDurability: true, maxDurability: 140, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 240, sellPrice: 100, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  // ===== 16 CLASS-SPECIFIC WEAPONS (SWORDSMAN / RANGER / ROGUE / MAGE) =====
  {
    id: 'oak-buckler',
    slug: 'oak_buckler',
    itemType: 'WEAPON',
    weaponClass: 'SHIELD',
    rarity: 'COMMON',
    name: { vi: 'Khiên Gỗ Sồi', en: 'Oak Buckler' },
    description: { vi: 'Khiên gỗ nhẹ cho Kiếm Sĩ cầm tay trái [RMB], húc khiên đẩy lùi kẻ địch và giảm 40% sát thương nhận vào.', en: 'Lightweight wooden buckler for Swordsmen [RMB]: bash foes back while gaining brief damage reduction.' },
    element: 'NATURE',
    colorHex: '#d97706',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_oak_buckler.glb', modelUrl: '/models/weapon_oak_buckler.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: {
      damageBonus: 6, attackSpeedMultiplier: 1.0, critChanceBonus: 0.02, range: 2.3,
      staminaCostAttack: 12, staminaCostSkill: 22,
      hasDurability: true, maxDurability: 80, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 40, sellPrice: 16, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'aegis-kite-shield',
    slug: 'aegis_kite_shield',
    itemType: 'WEAPON',
    weaponClass: 'SHIELD',
    rarity: 'EPIC',
    name: { vi: 'Khiên Thánh Aegis', en: 'Aegis Kite Shield' },
    description: { vi: 'Khiên thánh khảm Quang Thạch của Kiếm Sĩ, húc khiên diện rộng tạo chấn động ánh sáng và tăng giáp cực mạnh.', en: 'Lumina-inlaid kite shield delivering radiant wide bashes and sturdy frontal protection.' },
    element: 'LIGHT',
    colorHex: '#38bdf8',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_aegis_kite_shield.glb', modelUrl: '/models/weapon_aegis_kite_shield.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#38bdf8', intensity: 0.9, speed: 1.0, radius: 0.75 },
    stats: {
      damageBonus: 18, attackSpeedMultiplier: 1.05, critChanceBonus: 0.08, range: 2.8,
      staminaCostAttack: 12, staminaCostSkill: 26,
      hasDurability: true, maxDurability: 150, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 210, sellPrice: 88, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'frostbrand-blade',
    slug: 'frostbrand_blade',
    itemType: 'WEAPON',
    weaponClass: 'SWORD',
    rarity: 'RARE',
    name: { vi: 'Băng Kiếm Hàn Sương', en: 'Frostbrand Blade' },
    description: { vi: 'Thanh kiếm tinh thể băng sắc bén cho Kiếm Sĩ, tốc độ chém nhanh và tỷ lệ chí mạng ổn định.', en: 'Crystalline frost blade for Swordsmen with crisp swing speed and keen critical precision.' },
    element: 'FROST',
    colorHex: '#38bdf8',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_frostbrand_blade.glb', modelUrl: '/models/weapon_frostbrand_blade.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#38bdf8', intensity: 0.85, speed: 1.0, radius: 0.7 },
    stats: {
      damageBonus: 15, attackSpeedMultiplier: 1.12, critChanceBonus: 0.08, range: 2.35,
      weaponArt: 'DASH_SLASH', staminaCostAttack: 0, staminaCostSkill: 26,
      hasDurability: true, maxDurability: 105, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 115, sellPrice: 48, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'windrunner-bow',
    slug: 'windrunner_bow',
    itemType: 'WEAPON',
    weaponClass: 'BOW',
    rarity: 'RARE',
    name: { vi: 'Cung Truy Phong', en: 'Windrunner Bow' },
    description: { vi: 'Cung rừng xanh khảm ngọc gió dành cho Cung Thủ, tốc độ bắn cực nhanh và tầm bắn xa 16m.', en: 'Emerald wind-carved recurve bow for Rangers with brisk draw speed and 16m range.' },
    element: 'WIND',
    colorHex: '#4ade80',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_windrunner_bow.glb', modelUrl: '/models/weapon_windrunner_bow.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'WIND_SWIRL', color: '#4ade80', intensity: 0.85, speed: 1.1, radius: 0.75 },
    stats: {
      damageBonus: 13, attackSpeedMultiplier: 1.18, critChanceBonus: 0.1, range: 16,
      weaponArt: 'STARLIGHT_VOLLEY', staminaCostAttack: 0, staminaCostSkill: 26,
      hasDurability: true, maxDurability: 100, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 110, sellPrice: 46, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'scout-hand-crossbow',
    slug: 'scout_hand_crossbow',
    itemType: 'WEAPON',
    weaponClass: 'CROSSBOW',
    rarity: 'COMMON',
    name: { vi: 'Nỏ Trinh Sát', en: 'Scout Hand Crossbow' },
    description: { vi: 'Nỏ tay gọn nhẹ làm vũ khí phụ [RMB] cho Cung Thủ, bắn tên nhanh liên tục ở cự ly trung bình.', en: 'Compact secondary hand crossbow [RMB] for Rangers, loosing rapid mid-range bolts.' },
    element: 'NONE',
    colorHex: '#94a3b8',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_scout_crossbow.glb', modelUrl: '/models/weapon_scout_crossbow.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: {
      damageBonus: 7, attackSpeedMultiplier: 1.32, critChanceBonus: 0.05, range: 13,
      staminaCostAttack: 0, staminaCostSkill: 24,
      hasDurability: true, maxDurability: 75, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 50, sellPrice: 20, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'astral-repeater',
    slug: 'astral_repeater',
    itemType: 'WEAPON',
    weaponClass: 'CROSSBOW',
    rarity: 'LEGENDARY',
    name: { vi: 'Liên Nỏ Tinh Vân', en: 'Astral Repeater' },
    description: { vi: 'Liên nỏ huyền thoại nạp tinh thể ánh sao dành cho Cung Thủ, tốc độ bắn siêu tốc và chí mạng hủy diệt.', en: 'Legendary crystal-fed repeater crossbow for Rangers with blazing fire rate and lethal crits.' },
    element: 'VOID',
    colorHex: '#c084fc',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_astral_repeater.glb', modelUrl: '/models/weapon_astral_repeater.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#c084fc', intensity: 1.1, speed: 1.2, radius: 0.85 },
    stats: {
      damageBonus: 30, attackSpeedMultiplier: 1.42, critChanceBonus: 0.22, range: 16,
      weaponArt: 'STARLIGHT_VOLLEY', staminaCostAttack: 0, staminaCostSkill: 32,
      hasDurability: true, maxDurability: 200, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 460, sellPrice: 200, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'iron-fang-dagger',
    slug: 'iron_fang_dagger',
    itemType: 'WEAPON',
    weaponClass: 'DAGGER',
    rarity: 'COMMON',
    name: { vi: 'Dao Găm Nanh Sắt', en: 'Iron Fang Dagger' },
    description: { vi: 'Dao găm nhẹ tốc độ ra đòn cực nhanh dành cho Đạo Chích (hoặc vũ khí phụ cận chiến cho Cung Thủ).', en: 'Swift curved iron dagger for Rogues (or emergency melee backup for Rangers).' },
    element: 'NONE',
    colorHex: '#cbd5e1',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_iron_fang_dagger.glb', modelUrl: '/models/weapon_iron_fang_dagger.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: {
      damageBonus: 6, attackSpeedMultiplier: 1.38, critChanceBonus: 0.08, range: 1.85,
      weaponArt: 'DASH_SLASH', staminaCostAttack: 0, staminaCostSkill: 20,
      hasDurability: true, maxDurability: 65, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 40, sellPrice: 16, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'venom-stiletto',
    slug: 'venom_stiletto',
    itemType: 'WEAPON',
    weaponClass: 'DAGGER',
    rarity: 'RARE',
    name: { vi: 'Chủy Thủ Độc Nha', en: 'Venom Stiletto' },
    description: { vi: 'Chủy thủ tẩm tinh chất độc rừng sâu dành cho Đạo Chích, tốc đánh cao và chí mạng sắc lẹm.', en: 'Venom-etched stiletto for Rogues offering blistering strike speed and sharp crits.' },
    element: 'NATURE',
    colorHex: '#22c55e',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_venom_stiletto.glb', modelUrl: '/models/weapon_venom_stiletto.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'TOXIC_SPORES', color: '#22c55e', intensity: 0.9, speed: 1.1, radius: 0.65 },
    stats: {
      damageBonus: 14, attackSpeedMultiplier: 1.44, critChanceBonus: 0.14, range: 2.0,
      weaponArt: 'DASH_SLASH', staminaCostAttack: 0, staminaCostSkill: 22,
      hasDurability: true, maxDurability: 95, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 120, sellPrice: 50, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'bloodmoon-twinblade',
    slug: 'bloodmoon_twinblade',
    itemType: 'WEAPON',
    weaponClass: 'DAGGER',
    rarity: 'LEGENDARY',
    name: { vi: 'Song Nhận Huyết Nguyệt', en: 'Bloodmoon Twinblade' },
    description: { vi: 'Thánh vật của Thích Khách Huyết Nguyệt, tốc độ chém siêu phàm và tỷ lệ chí mạng cực đỉnh.', en: 'Legendary crimson curved blade of the Bloodmoon Order with unmatched strike velocity and crit.' },
    element: 'BLOOD',
    colorHex: '#fb7185',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_bloodmoon_twinblade.glb', modelUrl: '/models/weapon_bloodmoon_twinblade.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'FIRE_EMBERS', color: '#fb7185', intensity: 1.15, speed: 1.2, radius: 0.8 },
    stats: {
      damageBonus: 34, attackSpeedMultiplier: 1.52, critChanceBonus: 0.28, range: 2.25,
      weaponArt: 'DASH_SLASH', staminaCostAttack: 0, staminaCostSkill: 28,
      hasDurability: true, maxDurability: 200, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 500, sellPrice: 225, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'shadow-kunai',
    slug: 'shadow_kunai',
    itemType: 'WEAPON',
    weaponClass: 'THROWING',
    rarity: 'COMMON',
    name: { vi: 'Phi Tiêu Bóng Đêm', en: 'Shadow Kunai' },
    description: { vi: 'Vũ khí phụ [RMB] cho Đạo Chích, phóng phi tiêu xoay tốc độ cao không tốn mũi tên.', en: 'Secondary throwing kunai [RMB] for Rogues—fires spinning blades without consuming bow arrows.' },
    element: 'VOID',
    colorHex: '#a855f7',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_shadow_kunai.glb', modelUrl: '/models/weapon_shadow_kunai.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: {
      damageBonus: 7, attackSpeedMultiplier: 1.35, critChanceBonus: 0.1, range: 12,
      staminaCostAttack: 0, staminaCostSkill: 20,
      hasDurability: true, maxDurability: 80, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 45, sellPrice: 18, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'eclipse-shuriken',
    slug: 'eclipse_shuriken',
    itemType: 'WEAPON',
    weaponClass: 'THROWING',
    rarity: 'EPIC',
    name: { vi: 'Phi Tiêu Nhật Thực', en: 'Eclipse Shuriken' },
    description: { vi: 'Phi tiêu 4 cánh khảm đá Nhật Thực dành cho Đạo Chích, phóng luồng đao xoay chí mạng cực cao.', en: 'Four-bladed eclipse star for Rogues delivering lethal high-crit spinning throws.' },
    element: 'BLOOD',
    colorHex: '#f43f5e',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_eclipse_shuriken.glb', modelUrl: '/models/weapon_eclipse_shuriken.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#f43f5e', intensity: 1.0, speed: 1.25, radius: 0.75 },
    stats: {
      damageBonus: 21, attackSpeedMultiplier: 1.45, critChanceBonus: 0.2, range: 14,
      staminaCostAttack: 0, staminaCostSkill: 26,
      hasDurability: true, maxDurability: 145, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 230, sellPrice: 95, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'apprentice-oak-staff',
    slug: 'apprentice_oak_staff',
    itemType: 'WEAPON',
    weaponClass: 'STAFF',
    rarity: 'COMMON',
    name: { vi: 'Trượng Gỗ Tập Sự', en: 'Apprentice Oak Staff' },
    description: { vi: 'Trượng phép khởi đầu của Pháp Sư, phóng cầu ma thuật tầm xa bằng [LMB] không cần mũi tên.', en: 'Starter arcane oak staff for Mages, casting rhythmic magic bolts on [LMB] with no arrow cost.' },
    element: 'WIND',
    colorHex: '#38bdf8',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_oak_staff.glb', modelUrl: '/models/weapon_oak_staff.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#38bdf8', intensity: 0.75, speed: 0.9, radius: 0.65 },
    stats: {
      damageBonus: 8, attackSpeedMultiplier: 1.05, critChanceBonus: 0.05, range: 13.5,
      staminaCostAttack: 0, staminaCostSkill: 24,
      hasDurability: true, maxDurability: 75, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 45, sellPrice: 18, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'frost-scepter',
    slug: 'frost_scepter',
    itemType: 'WEAPON',
    weaponClass: 'STAFF',
    rarity: 'RARE',
    name: { vi: 'Quyền Trượng Băng Tinh', en: 'Frost Scepter' },
    description: { vi: 'Quyền trượng bạc khảm pha lê băng dành cho Pháp Sư, cầu ma pháp bay nhanh và sát thương cao.', en: 'Silver frost-crystal scepter for Mages projecting swift, high-damage arcane bolts.' },
    element: 'FROST',
    colorHex: '#22d3ee',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_frost_scepter.glb', modelUrl: '/models/weapon_frost_scepter.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#22d3ee', intensity: 0.95, speed: 1.05, radius: 0.78 },
    stats: {
      damageBonus: 17, attackSpeedMultiplier: 1.15, critChanceBonus: 0.12, range: 15,
      staminaCostAttack: 0, staminaCostSkill: 28,
      hasDurability: true, maxDurability: 110, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 135, sellPrice: 56, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'astral-archstaff',
    slug: 'astral_archstaff',
    itemType: 'WEAPON',
    weaponClass: 'STAFF',
    rarity: 'LEGENDARY',
    name: { vi: 'Đại Trượng Tinh Quang', en: 'Astral Archstaff' },
    description: { vi: 'Đại trượng huyền thoại của Tháp Tinh Quang, phóng tinh cầu ma thuật hủy diệt tầm siêu xa 17m.', en: 'Legendary Astral Spire archstaff unleashing devastating long-range 17m celestial bolts.' },
    element: 'VOID',
    colorHex: '#c084fc',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_astral_archstaff.glb', modelUrl: '/models/weapon_astral_archstaff.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#c084fc', intensity: 1.2, speed: 1.15, radius: 0.9 },
    stats: {
      damageBonus: 36, attackSpeedMultiplier: 1.22, critChanceBonus: 0.22, range: 17,
      staminaCostAttack: 0, staminaCostSkill: 34,
      hasDurability: true, maxDurability: 210, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 520, sellPrice: 235, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'lumina-focus-orb',
    slug: 'lumina_focus_orb',
    itemType: 'WEAPON',
    weaponClass: 'ORB',
    rarity: 'COMMON',
    name: { vi: 'Pháp Cầu Quang Năng', en: 'Lumina Focus Orb' },
    description: { vi: 'Pháp cầu bay quanh tay trái [RMB] của Pháp Sư, phóng xung ma pháp bùng nổ ở tầm trung.', en: 'Floating arcane focus orb [RMB] for Mages, unleashing mid-range energy bursts.' },
    element: 'LIGHT',
    colorHex: '#38bdf8',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_lumina_orb.glb', modelUrl: '/models/weapon_lumina_orb.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#38bdf8', intensity: 0.9, speed: 1.1, radius: 0.7 },
    stats: {
      damageBonus: 9, attackSpeedMultiplier: 1.15, critChanceBonus: 0.08, range: 12,
      staminaCostAttack: 0, staminaCostSkill: 22,
      hasDurability: true, maxDurability: 80, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 50, sellPrice: 20, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'ashfall-grimoire',
    slug: 'ashfall_grimoire',
    itemType: 'WEAPON',
    weaponClass: 'GRIMOIRE',
    rarity: 'EPIC',
    name: { vi: 'Ma Thư Tàn Tro', en: 'Ashfall Grimoire' },
    description: { vi: 'Cuốn ma thư cổ bay lơ lửng trên tay trái Pháp Sư [RMB], giải phóng xung lửa ma pháp chí mạng cao.', en: 'Floating ember-bound spellbook [RMB] for Mages discharging high-crit arcane surges.' },
    element: 'FIRE',
    colorHex: '#f97316',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/weapon_ashfall_grimoire.glb', modelUrl: '/models/weapon_ashfall_grimoire.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'FIRE_EMBERS', color: '#f97316', intensity: 1.05, speed: 1.15, radius: 0.8 },
    stats: {
      damageBonus: 23, attackSpeedMultiplier: 1.2, critChanceBonus: 0.18, range: 14,
      staminaCostAttack: 0, staminaCostSkill: 28,
      hasDurability: true, maxDurability: 145, durabilityLossPerHit: 1, lowDurabilityWarnPct: 25,
    },
    buyPrice: 245, sellPrice: 105, shopEnabled: true, stackable: false, maxStack: 1, cooldownSec: 0, isBuiltin: true,
  },

  // ===== CONSUMABLES, TORCH, TACTICAL, AMMO =====
  {
    id: 'item_health_potion',
    slug: 'health_potion',
    itemType: 'CONSUMABLE_HP',
    weaponClass: null,
    rarity: 'COMMON',
    name: { vi: 'Bình Máu', en: 'Health Potion' },
    description: { vi: 'Hồi ngay 40% HP tối đa khi sử dụng [Q].', en: 'Instantly restores 40% max HP when used [Q].' },
    element: 'NATURE',
    flavorQuote: { vi: '“Vị ngọt thanh của quả mọng đỏ hòa cùng nhựa sồi ấm áp.”', en: '“The sweet tang of crimson meadow berries steeped with warm oak sap.”' },
    lore: {
      vi: 'Bài thuốc truyền thống của các dược sư làng Lumina, chưng cất từ hoa hồi sinh mọc ven Đền Ánh Sáng. Một ngụm nhỏ cũng đủ khép miệng vết thương và đẩy lùi cơn choáng giữa trận chiến.',
      en: 'A time-tested remedy brewed by Lumina apothecaries from restorative blossoms growing near the Sun Shrine. One swift draught seals wounds and steadies a faltering pulse.',
    },
    origin: { vi: 'Mua tại Cửa Hàng [B], rơi từ quái vật hoặc mở Rương Kho Báu.', en: 'Bought at Shops [B], dropped by monsters, or found in Chests.' },
    usageTip: { vi: 'Bấm nhanh [Q] ngay khi HP xuống dưới 50% để tránh bị Boss kết liễu bằng đòn diện rộng.', en: 'Press [Q] as soon as HP dips below 50% to avoid getting burst down by Boss slams.' },
    colorHex: '#fb7185',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_health_potion.glb', modelUrl: '/models/item_health_potion.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'HEAL_MOTES', color: '#4ade80', intensity: 0.7, speed: 1.0, radius: 0.65 },
    stats: { healPct: 0.4, healFlat: 0 },
    buyPrice: 20, sellPrice: 8, shopEnabled: true, stackable: true, maxStack: 20, cooldownSec: 1.5, isBuiltin: true,
  },
  {
    id: 'item_stamina_tonic',
    slug: 'stamina_tonic',
    itemType: 'CONSUMABLE_STAMINA',
    weaponClass: null,
    rarity: 'COMMON',
    name: { vi: 'Nước Suối Tinh Khiết', en: 'Spring Stamina Tonic' },
    description: { vi: 'Hồi ngay 45 Thể Lực và tăng +30% tốc độ hồi thể lực trong 8 giây [C].', en: 'Restores 45 Stamina and grants +30% stamina regen for 8s [C].' },
    element: 'WIND',
    flavorQuote: { vi: '“Múc từ mạch ngầm dưới chân Đền Gió, uống vào nhẹ bẫng đôi chân.”', en: '“Drawn from aquifers beneath the Wind Shrine—makes every stride feel weightless.”' },
    lore: {
      vi: 'Dòng nước khoáng trong vắt chảy qua lớp đá Ma Thạch Sương Mai hấp thụ năng lượng gió nhẹ. Các trinh sát đường dài luôn đeo vài bình bên hông để duy trì nhịp chạy nước rút và lăn né liên tục.',
      en: 'Mineral water filtered through beds of Morning Dew Crystals absorbs gentle wind essence. Long-range scouts carry flasks on their belts to sustain sprints and dodges.',
    },
    origin: { vi: 'Mua tại Cửa Hàng [B] hoặc nhặt từ quái vùng Đồng Cỏ.', en: 'Purchased at Shops [B] or looted from Meadow creatures.' },
    usageTip: { vi: 'Uống [C] ngay trước khi tung chuỗi Né + Tuyệt Kỹ [R] để không bao giờ rơi vào trạng thái Kiệt Sức.', en: 'Drink [C] right before chaining Dodge + Weapon Art [R] to stay clear of Exhaustion.' },
    colorHex: '#38bdf8',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_stamina_tonic.glb', modelUrl: '/models/item_stamina_tonic.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'WIND_SWIRL', color: '#38bdf8', intensity: 0.8, speed: 1.2, radius: 0.65 },
    stats: { staminaRestoreFlat: 45, staminaRestorePct: 0, staminaRegenBuffMult: 1.3, staminaRegenBuffSec: 8, clearsExhausted: false },
    buyPrice: 18, sellPrice: 7, shopEnabled: true, stackable: true, maxStack: 20, cooldownSec: 2.0, isBuiltin: true,
  },
  {
    id: 'item_stamina_elixir',
    slug: 'stamina_elixir',
    itemType: 'CONSUMABLE_STAMINA',
    weaponClass: null,
    rarity: 'RARE',
    name: { vi: 'Trà Thảo Mộc Rừng', en: 'Forest Herbal Elixir' },
    description: { vi: 'Hồi 100% Thể Lực, xóa ngay trạng thái Kiệt Sức và tăng +50% hồi thể lực trong 12s.', en: 'Restores 100% Stamina, clears Exhausted lock, and grants +50% regen for 12s.' },
    element: 'NATURE',
    flavorQuote: { vi: '“Một chén trà rừng đủ đánh thức ý chí chiến binh ngay giữa bờ vực kiệt quệ.”', en: '“One draught of forest tea rekindles a warrior’s resolve from the brink of collapse.”' },
    lore: {
      vi: 'Ủ từ lá bạc hà cổ, rễ sâm thảo nguyên và tinh chất Ma Thạch Rêu Xanh. Thứ trà xanh ngọc này là bí dược của hội Người Gác Đền, giúp phá bỏ tức thì cảm giác nặng nề khi cạn kiệt thể lực trong trận đấu Boss kéo dài.',
      en: 'Steeped from wild mint, meadow ginseng, and Mossy Mana essence. This emerald elixir is the Wardens’ secret brew for shattering exhaustion locks during grueling Boss fights.',
    },
    origin: { vi: 'Mua tại Cửa Hàng [B] hoặc tìm thấy trong Rương Hiếm.', en: 'Bought at Shops [B] or discovered in Rare Chests.' },
    usageTip: { vi: 'Giữ lại cho những pha nguy cấp: khi thanh Thể Lực nhấp nháy đỏ KIỆT SỨC, uống ngay để lấy lại toàn bộ khả năng lăn né!', en: 'Save for emergencies: when your stamina bar flashes EXHAUSTED, drink this to immediately regain full dodge mobility!' },
    colorHex: '#06b6d4',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_stamina_elixir.glb', modelUrl: '/models/item_stamina_elixir.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'WIND_SWIRL', color: '#06b6d4', intensity: 1.0, speed: 1.4, radius: 0.75 },
    stats: { staminaRestoreFlat: 0, staminaRestorePct: 1.0, staminaRegenBuffMult: 1.5, staminaRegenBuffSec: 12, clearsExhausted: true },
    buyPrice: 42, sellPrice: 18, shopEnabled: true, stackable: true, maxStack: 15, cooldownSec: 3.0, isBuiltin: true,
  },
  {
    id: 'item_night_torch',
    slug: 'night_torch',
    itemType: 'TORCH',
    weaponClass: null,
    rarity: 'COMMON',
    name: { vi: 'Đuốc Soi Đêm', en: 'Night Torch' },
    description: { vi: 'Thắp sáng mở rộng tầm nhìn ban đêm trong 20 giây [T].', en: 'Illuminates the darkness for 20 seconds [T].' },
    element: 'FIRE',
    flavorQuote: { vi: '“Đừng bước vào bóng đêm Lumina khi không mang theo ngọn lửa trên tay.”', en: '“Never step into Lumina’s night without a flame in hand.”' },
    lore: {
      vi: 'Quấn vải tẩm nhựa thông và bột than nắng, ngọn đuốc cháy bền bỉ ngay cả trong sương ẩm ban đêm. Ánh sáng ấm áp của nó không chỉ soi rõ địa hình mà còn làm lộ diện kẻ thù ẩn nấp trên bản đồ nhỏ.',
      en: 'Wrapped in pine-resin cloth dusted with sun-charcoal, this torch burns steadily even in damp midnight mist, revealing terrain hazards and lurking foes on the minimap.',
    },
    origin: { vi: 'Trang bị cơ bản hoặc mua tại Cửa Hàng [B].', en: 'Standard field kit or purchased at Shops [B].' },
    usageTip: { vi: 'Thắp Đuốc [T] ngay khi trời chuyển đêm hoặc khi săn Sói Ma Hắc Ám để tăng gấp đôi tầm phát hiện trên bản đồ nhỏ.', en: 'Light a Torch [T] at nightfall or when hunting Blight Wolves to double your minimap detection radius.' },
    colorHex: '#fb923c',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/torch.glb', modelUrl: '/models/torch.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'FIRE_EMBERS', color: '#fb923c', intensity: 0.85, speed: 1.1, radius: 0.6 },
    stats: { durationSec: 20, lightRadius: 14, lightIntensity: 2.2 },
    buyPrice: 15, sellPrice: 6, shopEnabled: true, stackable: true, maxStack: 5, cooldownSec: 1.0, isBuiltin: true,
  },
  {
    id: 'item_smoke_bomb',
    slug: 'smoke_bomb',
    itemType: 'TACTICAL',
    weaponClass: null,
    rarity: 'RARE',
    name: { vi: 'Bom Khói', en: 'Smoke Bomb' },
    description: { vi: 'Tạo màn khói dày che giấu vị trí trong 6 giây [F].', en: 'Deploys a dense concealment cloud for 6 seconds [F].' },
    element: 'VOID',
    flavorQuote: { vi: '“Biến mất trong chớp mắt, để lại kẻ săn mồi chém vào hư vô.”', en: '“Vanish in a heartbeat, leaving pursuers slashing at empty air.”' },
    lore: {
      vi: 'Quả cầu đất nung nhồi bột nấm sương và tro đen từ vùng đầm lầy. Khi đập xuống đất, nó giải phóng đám mây khói đặc quánh làm rối loạn tầm nhìn của quái vật lẫn đối thủ PvP.',
      en: 'A clay sphere packed with mist-shroom spores and bog ash. Shattering it releases a blinding cloud that breaks line of sight against monsters and PvP rivals alike.',
    },
    origin: { vi: 'Mua tại Cửa Hàng [B] hoặc nhặt từ Rương Chiến Thuật.', en: 'Purchased at Shops [B] or looted from Tactical Chests.' },
    usageTip: { vi: 'Ném Bom Khói [F] khi bị truy đuổi gắt gao để cắt đuôi, hồi máu bằng [Q] hoặc đổi góc bắn cung bất ngờ.', en: 'Drop a Smoke Bomb [F] under heavy pressure to break aggro, drink a potion [Q], or reposition.' },
    colorHex: '#a78bfa',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_smoke_bomb.glb', modelUrl: '/models/item_smoke_bomb.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: { tacticalKind: 'SMOKE_BOMB', effectRadius: 4.5, durationSec: 6 },
    buyPrice: 25, sellPrice: 10, shopEnabled: true, stackable: true, maxStack: 2, cooldownSec: 2.0, isBuiltin: true,
  },
  {
    id: 'item_bear_trap',
    slug: 'bear_trap',
    itemType: 'TACTICAL',
    weaponClass: null,
    rarity: 'RARE',
    name: { vi: 'Bẫy Gấu', en: 'Bear Trap' },
    description: { vi: 'Đặt bẫy gây sát thương và trói chân kẻ địch đạp phải trong 2.5 giây [F].', en: 'Places a hidden trap that damages and roots enemies for 2.5s [F].' },
    element: 'NONE',
    flavorQuote: { vi: '“Tiếng răng sắt khép lại là dấu chấm hết cho kẻ liều lĩnh lao tới.”', en: '“The snap of iron jaws ends any reckless charge.”' },
    lore: {
      vi: 'Bộ hàm sắt lò xo rèn dày dặn do thợ săn vùng biên giới chế tạo để cầm chân Sói Ma Hắc Ám. Một khi mục tiêu giẫm trúng, chiếc bẫy khóa cứng bước di chuyển và mở ra cơ hội kết liễu hoàn hảo.',
      en: 'Heavy spring-loaded iron jaws forged by frontier trappers to halt charging Blight Wolves. Once triggered, it locks prey in place for an easy finisher.',
    },
    origin: { vi: 'Mua tại Cửa Hàng [B] hoặc mở Rương Chiến Thuật.', en: 'Purchased at Shops [B] or looted from Tactical Chests.' },
    usageTip: { vi: 'Đặt Bẫy Gấu [F] ngay trên đường lao tới của Sói Ma hoặc đối thủ PvP, sau đó dồn trọn combo cung hoặc đại kiếm.', en: 'Set a Bear Trap [F] along a charging enemy’s path, then unload your heaviest bow or greatsword combo.' },
    colorHex: '#f87171',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/bear_trap.glb', modelUrl: '/models/bear_trap.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: { tacticalKind: 'BEAR_TRAP', effectRadius: 1.4, damage: 20, rootSec: 2.5 },
    buyPrice: 28, sellPrice: 12, shopEnabled: true, stackable: true, maxStack: 2, cooldownSec: 2.0, isBuiltin: true,
  },
  {
    id: 'item_arrow_bundle',
    slug: 'arrow_bundle',
    itemType: 'AMMO',
    weaponClass: null,
    rarity: 'COMMON',
    name: { vi: 'Hồi Đầy Mũi Tên', en: 'Arrow Quiver Refill' },
    description: { vi: 'Bổ sung đầy ống tên ngay lập tức cho vũ khí cung.', en: 'Instantly refills your arrow quiver to maximum capacity.' },
    element: 'WIND',
    flavorQuote: { vi: '“Lông vũ cắt chuẩn gió, đầu mũi thép mài sáng loáng.”', en: '“Cleanly fletched for true flight, tipped with honed steel.”' },
    lore: {
      vi: 'Bó tên bọc da được các thợ làm cung Lumina chuẩn bị sẵn cho những trận phòng thủ dài hơi. Chỉ cần một thao tác nạp nhanh là ống tên lại đầy ắp sẵn sàng khai hỏa.',
      en: 'A leather-bound bundle crafted by Lumina fletchers for prolonged skirmishes. One quick restock brings your quiver straight back to full.',
    },
    origin: { vi: 'Mua trực tiếp tại Cửa Hàng [B].', en: 'Purchased directly at Shops [B].' },
    usageTip: { vi: 'Hữu ích khi bạn bắn liên tục bằng Trường Cung Ánh Sao và không muốn chờ mũi tên tự hồi phục.', en: 'Great when firing non-stop with the Starlight Longbow instead of waiting for passive arrow regeneration.' },
    colorHex: '#facc15',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_arrow_bundle.glb', modelUrl: '/models/item_arrow_bundle.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM }, ambientVfx: { ...DEFAULT_VFX },
    stats: { ammoAmount: 30 },
    buyPrice: 12, sellPrice: 4, shopEnabled: true, stackable: true, maxStack: 99, cooldownSec: 0, isBuiltin: true,
  },

  // ===== REPAIR ITEMS (PHỤC HỒI ĐỘ BỀN VŨ KHÍ) =====
  {
    id: 'item_whetstone',
    slug: 'ancient_whetstone',
    itemType: 'REPAIR_ITEM',
    weaponClass: null,
    rarity: 'COMMON',
    name: { vi: 'Đá Mài Cổ', en: 'Ancient Whetstone' },
    description: { vi: 'Khôi phục +40 Độ Bền cho một vũ khí bất kỳ ngay trong Túi Đồ hoặc Bàn Rèn.', en: 'Restores +40 Durability to any weapon right from your Inventory or Forge.' },
    element: 'NONE',
    flavorQuote: { vi: '“Lưỡi kiếm sắc nhất cũng cần viên đá mài tốt bên mình.”', en: '“Even the keenest blade relies on a trusty whetstone.”' },
    lore: {
      vi: 'Cắt từ phiến đá hạt mịn khai thác gần các tàn tích cổ vùng Lumina. Chỉ vài đường mài dứt khoát là các vết mẻ trên lưỡi kiếm hay cánh cung được làm phẳng, kéo dài tuổi thọ vũ khí trong chuyến thám hiểm xa.',
      en: 'Hewn from fine-grained stone near Lumina’s ancient ruins. A few brisk strokes smooth out nicks and fractures, extending any weapon’s life deep in the wilds.',
    },
    origin: { vi: 'Mua tại Cửa Hàng [B] hoặc nhặt từ Rương Kho Báu.', en: 'Purchased at Shops [B] or looted from Treasure Chests.' },
    usageTip: { vi: 'Luôn mang theo ít nhất 2 viên Đá Mài Cổ. Mở Túi Đồ [I] → chọn vũ khí bị mòn → bấm nút sửa ngay giữa hành trình.', en: 'Always carry at least 2 Whetstones. Open Inventory [I] → select a worn weapon → repair on the spot.' },
    colorHex: '#34d399',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_whetstone.glb', modelUrl: '/models/item_whetstone.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#34d399', intensity: 0.8, speed: 1.0, radius: 0.65 },
    stats: { repairFlat: 40, repairPct: 0, targetScope: 'ALL_WEAPONS', usableInInventory: true },
    buyPrice: 25, sellPrice: 10, shopEnabled: true, stackable: true, maxStack: 20, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'item_repair_dust',
    slug: 'lumina_repair_dust',
    itemType: 'REPAIR_ITEM',
    weaponClass: null,
    rarity: 'RARE',
    name: { vi: 'Bột Quang Thạch', en: 'Lumina Repair Dust' },
    description: { vi: 'Phục hồi 100% Độ Bền cho vũ khí đang chọn, kể cả vũ khí Sử Thi và Huyền Thoại.', en: 'Restores 100% Durability to the selected weapon, including Epic and Legendary gear.' },
    element: 'LIGHT',
    flavorQuote: { vi: '“Ánh sáng lỏng len vào từng vết nứt, tái sinh vũ khí như lúc vừa rời lò rèn.”', en: '“Liquid radiance flows into every fracture, restoring a blade as if freshly forged.”' },
    lore: {
      vi: 'Tinh luyện từ vụn Quang Thạch nguyên chất nghiền siêu mịn trộn cùng nhựa hổ phách. Khi rắc lên vũ khí bị hư tổn nặng, các hạt sáng tự động hàn gắn cấu trúc kim loại và ma năng về trạng thái hoàn hảo 100%.',
      en: 'Refined from ultra-fine Lumina Shard dust blended with solar amber resin. Sprinkled onto damaged gear, its glowing grains knit steel and arcane core back to 100% perfection.',
    },
    origin: { vi: 'Mua tại Cửa Hàng [B] hoặc rơi từ Rương Hiếm / Boss.', en: 'Bought at Shops [B] or dropped by Rare Chests and Bosses.' },
    usageTip: { vi: 'Tiết kiệm Bột Quang Thạch cho vũ khí Sử Thi / Huyền Thoại có độ bền tối đa cao (135–210) để đạt hiệu quả tối đa.', en: 'Save Lumina Repair Dust for high-durability Epic and Legendary weapons (135–210 max) to maximize value.' },
    colorHex: '#2dd4bf',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_repair_dust.glb', modelUrl: '/models/item_repair_dust.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#2dd4bf', intensity: 1.1, speed: 1.2, radius: 0.75 },
    stats: { repairFlat: 0, repairPct: 1.0, targetScope: 'ALL_WEAPONS', usableInInventory: true },
    buyPrice: 65, sellPrice: 28, shopEnabled: true, stackable: true, maxStack: 10, cooldownSec: 0, isBuiltin: true,
  },

  // ===== ENHANCEMENT STONES (ĐÁ CƯỜNG HÓA VŨ KHÍ THEO ĐỘ HIẾM) =====
  {
    id: 'item_enhance_stone_common',
    slug: 'crude_enhancement_stone',
    itemType: 'ENHANCE_STONE',
    weaponClass: null,
    rarity: 'COMMON',
    name: { vi: 'Đá Cường Hóa Sơ Cấp', en: 'Crude Enhancement Stone' },
    description: {
      vi: 'Nguyên liệu rèn cơ bản dùng tại Bàn Rèn để cường hóa vũ khí. Hiệu quả chuẩn 1.0×, phù hợp cho các cấp cường hóa đầu.',
      en: 'Basic forge stone used at an Ancient Forge to upgrade weapons. Standard 1.0× power multiplier, ideal for early upgrades.',
    },
    element: 'FIRE',
    flavorQuote: {
      vi: '“Tia lửa đầu tiên của lò rèn cổ luôn bắt đầu từ những phiến đá thô mộc nhất.”',
      en: '“Every ancient forge fire begins with the humblest hearthstone.”',
    },
    lore: {
      vi: 'Đá quặng giàu hổ phách lửa khai thác quanh các lò rèn bỏ hoang ở bìa rừng Lumina, được bọc đai sắt để giữ nhiệt năng ổn định khi tôi luyện lưỡi kiếm và cánh cung.',
      en: 'Amber-rich forge ore quarried near abandoned hearths along Meadow’s Edge, bound in iron bands to hold steady heat while tempering blades and bows.',
    },
    origin: {
      vi: 'Mua tại Cửa Hàng [B], rơi từ Rương Kho Báu hoặc quái vật tinh anh.',
      en: 'Purchased at Shops [B], looted from Treasure Chests, or dropped by elite monsters.',
    },
    usageTip: {
      vi: 'Dùng cho các cấp an toàn (+1 → +3) để tiết kiệm Quang Thạch trước khi chuyển sang Đá Cường Hóa cao cấp hơn.',
      en: 'Use for safe levels (+1 → +3) to conserve Lumina Shards before switching to higher-tier Enhancement Stones.',
    },
    colorHex: '#f59e0b',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_enhance_stone_common.glb', modelUrl: '/models/item_enhance_stone_common.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'EMBER_RISE', color: '#f59e0b', intensity: 0.9, speed: 1.0, radius: 0.65 },
    stats: { enhanceSuccessBonus: 0, enhancePowerMult: 1.0, enhanceProtectLevel: false, enhanceMaxTargetLevel: 0 },
    buyPrice: 15, sellPrice: 6, shopEnabled: true, stackable: true, maxStack: 99, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'item_enhance_stone_rare',
    slug: 'refined_enhancement_stone',
    itemType: 'ENHANCE_STONE',
    weaponClass: null,
    rarity: 'RARE',
    name: { vi: 'Đá Cường Hóa Tinh Luyện', en: 'Refined Enhancement Stone' },
    description: {
      vi: 'Tinh thể rèn xanh lam tinh khiết. Cộng +10% tỉ lệ thành công và tăng 1.15× sức mạnh cường hóa cho vũ khí.',
      en: 'Purified azure forge crystal. Grants +10% upgrade success rate and 1.15× enhancement stat gain.',
    },
    element: 'FROST',
    flavorQuote: {
      vi: '“Lửa nóng định hình thép, nhưng tinh thể lam mới quyết định độ sắc bén.”',
      en: '“Fire shapes the steel, yet azure crystal decides the keenness of its edge.”',
    },
    lore: {
      vi: 'Tinh lọc từ mạch tinh thể sâu dưới lòng sông Lumina rồi nẹp trong khung thép bạc. Khi đặt lên Bàn Rèn, luồng năng lượng tinh khiết giảm thiểu nứt vỡ và tăng mật độ sát thương.',
      en: 'Refined from deep riverbed crystal veins and clasped in bright steel. On the forge anvil, its pure resonance reduces fractures and amplifies weapon output.',
    },
    origin: {
      vi: 'Mua tại Cửa Hàng [B] hoặc rơi từ Rương Hiếm và Boss.',
      en: 'Purchased at Shops [B] or dropped by Rare Chests and Bosses.',
    },
    usageTip: {
      vi: 'Rất hiệu quả khi nâng cấp vũ khí từ +2 trở lên để vừa tăng tỉ lệ thành công vừa nhận thêm chỉ số thưởng.',
      en: 'Highly effective from +2 onward to boost both success chance and bonus weapon stats.',
    },
    colorHex: '#38bdf8',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_enhance_stone_rare.glb', modelUrl: '/models/item_enhance_stone_rare.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'ARCANE_ORBS', color: '#38bdf8', intensity: 1.05, speed: 1.1, radius: 0.72 },
    stats: { enhanceSuccessBonus: 0.1, enhancePowerMult: 1.15, enhanceProtectLevel: false, enhanceMaxTargetLevel: 0 },
    buyPrice: 35, sellPrice: 15, shopEnabled: true, stackable: true, maxStack: 99, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'item_enhance_stone_epic',
    slug: 'runic_enhancement_stone',
    itemType: 'ENHANCE_STONE',
    weaponClass: null,
    rarity: 'EPIC',
    name: { vi: 'Đá Cường Hóa Cổ Ngữ', en: 'Runic Enhancement Stone' },
    description: {
      vi: 'Tinh thể cổ ngữ tím rực. Cộng +20% tỉ lệ thành công, 1.30× sức mạnh cường hóa và BẢO VỆ CẤP nếu cường hóa thất bại.',
      en: 'Violet runic crystal. Grants +20% success rate, 1.30× enhancement power, and PROTECTS upgrade level on failure.',
    },
    element: 'VOID',
    flavorQuote: {
      vi: '“Cổ ngữ phong ấn giữ nguyên linh hồn vũ khí, ngay cả khi ngọn lửa rèn nổi giận.”',
      en: '“Ancient runes safeguard a weapon’s spirit even when the forge flame rebels.”',
    },
    lore: {
      vi: 'Khắc hai vòng cổ ngữ lơ lửng quanh lõi thạch anh hư không bởi các thợ rèn Cổ Tự. Dù nhát búa cường hóa có thất bại ở cấp cao, vòng cổ ngữ vẫn hấp thụ chấn động để vũ khí không bị rớt cấp.',
      en: 'Inscribed with twin levitating rune halos around a void-quartz core by elder runesmiths. Even if a high-tier strike fails, the runes absorb the shock so the weapon never loses its level.',
    },
    origin: {
      vi: 'Mua tại Cửa Hàng [B] với giá cao hoặc rơi từ Boss Vùng.',
      en: 'Purchased at Shops [B] for a premium price or dropped by Regional Bosses.',
    },
    usageTip: {
      vi: 'Ưu tiên dùng cho vũ khí cấp cao (+3 → +5) để tận dụng +20% tỉ lệ thành công và lá chắn bảo vệ cấp.',
      en: 'Save for high-tier upgrades (+3 → +5) to benefit from +20% success chance and level protection.',
    },
    colorHex: '#a855f7',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_enhance_stone_epic.glb', modelUrl: '/models/item_enhance_stone_epic.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'VOID_MIST', color: '#a855f7', intensity: 1.25, speed: 1.2, radius: 0.78 },
    stats: { enhanceSuccessBonus: 0.2, enhancePowerMult: 1.3, enhanceProtectLevel: true, enhanceMaxTargetLevel: 0 },
    buyPrice: 75, sellPrice: 32, shopEnabled: true, stackable: true, maxStack: 99, cooldownSec: 0, isBuiltin: true,
  },
  {
    id: 'item_enhance_stone_legendary',
    slug: 'mythic_forge_crystal',
    itemType: 'ENHANCE_STONE',
    weaponClass: null,
    rarity: 'LEGENDARY',
    name: { vi: 'Tinh Thể Rèn Thần Thoại', en: 'Mythic Forge Crystal' },
    description: {
      vi: 'Báu vật rèn tối thượng mang ánh sáng mặt trời. Cộng +35% tỉ lệ thành công, 1.50× sức mạnh cường hóa và BẢO VỆ CẤP tuyệt đối.',
      en: 'Supreme solar forge relic. Grants +35% success rate, 1.50× enhancement power, and absolute LEVEL PROTECTION.',
    },
    element: 'LIGHT',
    flavorQuote: {
      vi: '“Một nhát búa chạm vào Tinh Thể Thần Thoại đủ đánh thức sức mạnh ngủ yên hàng thiên niên kỷ.”',
      en: '“One hammer strike upon a Mythic Crystal awakens power dormant for millennia.”',
    },
    lore: {
      vi: 'Kết tinh từ trái tim của lò rèn Thái Dương cổ đại, bao bọc bởi vương miện giáp vàng phượng hoàng. Truyền thuyết kể rằng mọi thánh kiếm của Lumina đều từng được tôi luyện qua loại tinh thể này.',
      en: 'Crystallized from the heart of the ancient Solar Forge and crowned in phoenix-gold plates. Legend tells that every sacred blade of Lumina was tempered with one.',
    },
    origin: {
      vi: 'Mua tại Cửa Hàng [B] hoặc phần thưởng hiếm khi hạ gục Boss.',
      en: 'Available at Shops [B] or as a rare reward from defeating Bosses.',
    },
    usageTip: {
      vi: 'Dành riêng cho vũ khí chủ lực (Sử Thi / Huyền Thoại) khi chinh phục các mốc +4, +5 trở lên để tối đa hóa chỉ số.',
      en: 'Reserve for your main Epic/Legendary weapons when pushing +4, +5 and beyond to maximize stat gains.',
    },
    colorHex: '#facc15',
    iconBlobSha256: null, iconUrl: null, modelBlobSha256: null,
    defaultModelPath: '/models/item_enhance_stone_legendary.glb', modelUrl: '/models/item_enhance_stone_legendary.glb',
    modelMeta: { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] },
    transform: { ...DEFAULT_TRANSFORM }, animation: { ...DEFAULT_ANIM },
    ambientVfx: { preset: 'GOLDEN_SPARKLE', color: '#facc15', intensity: 1.45, speed: 1.35, radius: 0.85 },
    stats: { enhanceSuccessBonus: 0.35, enhancePowerMult: 1.5, enhanceProtectLevel: true, enhanceMaxTargetLevel: 0 },
    buyPrice: 150, sellPrice: 65, shopEnabled: true, stackable: true, maxStack: 99, cooldownSec: 0, isBuiltin: true,
  },
];

function clampNum(raw, fallback, min, max, decimals = 2) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(min, Math.min(max, n));
  const f = Math.pow(10, decimals);
  return Math.round(clamped * f) / f;
}

function sanitizeLocalized(raw, fallback = { vi: '', en: '' }, maxLen = 200) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const vi = String(src.vi ?? fallback?.vi ?? '').trim().slice(0, maxLen);
  const en = String(src.en ?? fallback?.en ?? vi).trim().slice(0, maxLen);
  return { vi: vi || en, en: en || vi };
}

function sanitizeElement(raw, fallback = 'NONE') {
  if (ITEM_ELEMENTS.includes(raw)) return raw;
  return ITEM_ELEMENTS.includes(fallback) ? fallback : 'NONE';
}

function sanitizeVfx(raw, fallback = DEFAULT_VFX) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const preset = ASSET_AMBIENT_VFX_PRESETS.includes(src.preset) ? src.preset : (fallback.preset || 'NONE');
  return {
    preset,
    color: String(src.color ?? fallback.color ?? '#facc15').slice(0, 16),
    intensity: clampNum(src.intensity, fallback.intensity ?? 1, 0.1, 2.5, 2),
    speed: clampNum(src.speed, fallback.speed ?? 1, 0.1, 3.0, 2),
    radius: clampNum(src.radius, fallback.radius ?? 0.85, 0.2, 5.0, 2),
  };
}

function sanitizeTransform(raw, fallback = DEFAULT_TRANSFORM) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    defaultScale: clampNum(src.defaultScale, fallback.defaultScale ?? 1, 0.1, 6, 2),
    offsetY: clampNum(src.offsetY, fallback.offsetY ?? 0, -5, 5, 2),
    rotationYDeg: clampNum(src.rotationYDeg, fallback.rotationYDeg ?? 0, -360, 360, 1),
    tintHex: String(src.tintHex ?? fallback.tintHex ?? '').slice(0, 16),
    emissiveHex: String(src.emissiveHex ?? fallback.emissiveHex ?? '').slice(0, 16),
  };
}

export function sanitizeCurrencyInput(raw, existing = null) {
  const id = String(raw?.id ?? existing?.id ?? `currency_${Date.now().toString(36)}`).trim().slice(0, 64);
  const slug = sanitizeSlug(raw?.slug ?? existing?.slug ?? id, 'currency');
  const iconBlobSha256 = raw?.iconBlobSha256 !== undefined ? (raw.iconBlobSha256 || null) : (existing?.iconBlobSha256 ?? null);
  const modelBlobSha256 = raw?.modelBlobSha256 !== undefined ? (raw.modelBlobSha256 || null) : (existing?.modelBlobSha256 ?? null);
  const defaultModelPath =
    String(raw?.defaultModelPath ?? existing?.defaultModelPath ?? '').trim().slice(0, 240) ||
    '/models/currency_lumina_shard.glb';
  return {
    id,
    slug,
    isPrimary: raw?.isPrimary !== undefined ? Boolean(raw.isPrimary) : Boolean(existing?.isPrimary ?? false),
    name: sanitizeLocalized(raw?.name, existing?.name ?? { vi: 'Tiền Tệ Mới', en: 'New Currency' }, 120),
    description: sanitizeLocalized(raw?.description, existing?.description ?? { vi: '', en: '' }, 400),
    element: sanitizeElement(raw?.element, existing?.element ?? 'LIGHT'),
    flavorQuote: sanitizeLocalized(raw?.flavorQuote, existing?.flavorQuote ?? { vi: '', en: '' }, 240),
    lore: sanitizeLocalized(raw?.lore, existing?.lore ?? { vi: '', en: '' }, 1200),
    origin: sanitizeLocalized(raw?.origin, existing?.origin ?? { vi: '', en: '' }, 240),
    usageTip: sanitizeLocalized(raw?.usageTip, existing?.usageTip ?? { vi: '', en: '' }, 320),
    symbol: String(raw?.symbol ?? existing?.symbol ?? '✦').trim().slice(0, 6) || '✦',
    colorHex: String(raw?.colorHex ?? existing?.colorHex ?? '#facc15').slice(0, 16),
    iconBlobSha256,
    iconUrl: iconBlobSha256 ? `/api/blobs/${iconBlobSha256}` : '/icons/items/currency_lumina_shard.png',
    modelBlobSha256,
    defaultModelPath,
    modelUrl: modelBlobSha256 ? `/api/blobs/${modelBlobSha256}` : defaultModelPath,
    modelMeta: raw?.modelMeta && typeof raw.modelMeta === 'object' ? raw.modelMeta : (existing?.modelMeta ?? { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] }),
    transform: sanitizeTransform(raw?.transform, existing?.transform ?? DEFAULT_TRANSFORM),
    ambientVfx: sanitizeVfx(raw?.ambientVfx, existing?.ambientVfx ?? DEFAULT_VFX),
    maxStack: clampNum(raw?.maxStack, existing?.maxStack ?? 999999, 100, 99999999, 0),
    isBuiltin: Boolean(existing?.isBuiltin ?? raw?.isBuiltin ?? false),
  };
}

export function sanitizeItemInput(raw, existing = null) {
  const id = String(raw?.id ?? existing?.id ?? `item_${Date.now().toString(36)}`).trim().slice(0, 64);
  const slug = sanitizeSlug(raw?.slug ?? existing?.slug ?? id, 'item');
  const itemType = ITEM_TYPES.includes(raw?.itemType) ? raw.itemType : (existing?.itemType ?? 'CONSUMABLE_HP');
  const weaponClass = itemType === 'WEAPON'
    ? (WEAPON_CLASSES.includes(raw?.weaponClass) ? raw.weaponClass : (existing?.weaponClass ?? 'SWORD'))
    : null;
  const rarity = ITEM_RARITIES.includes(raw?.rarity) ? raw.rarity : (existing?.rarity ?? 'COMMON');
  const iconBlobSha256 = raw?.iconBlobSha256 !== undefined ? (raw.iconBlobSha256 || null) : (existing?.iconBlobSha256 ?? null);
  const modelBlobSha256 = raw?.modelBlobSha256 !== undefined ? (raw.modelBlobSha256 || null) : (existing?.modelBlobSha256 ?? null);
  const defaultModelPath =
    String(raw?.defaultModelPath ?? existing?.defaultModelPath ?? '').trim().slice(0, 240) ||
    getDefaultModelPathForItem(itemType, weaponClass);
  const animSrc = raw?.animation && typeof raw.animation === 'object' ? raw.animation : (existing?.animation ?? DEFAULT_ANIM);
  const statsSrc = raw?.stats && typeof raw.stats === 'object' ? raw.stats : (existing?.stats ?? {});

  const stats = {};
  if (itemType === 'WEAPON') {
    stats.damageBonus = clampNum(statsSrc.damageBonus, 10, 1, 500, 0);
    stats.attackSpeedMultiplier = clampNum(statsSrc.attackSpeedMultiplier, 1.0, 0.4, 2.5, 2);
    stats.critChanceBonus = clampNum(statsSrc.critChanceBonus, 0, 0, 1.0, 2);
    stats.range = clampNum(statsSrc.range, weaponClass === 'BOW' ? 14 : 2.2, 1.0, 30, 2);
    stats.weaponArt = ['DASH_SLASH', 'SOLAR_WHIRLWIND', 'RADIANT_WAVE', 'STARLIGHT_VOLLEY'].includes(statsSrc.weaponArt)
      ? statsSrc.weaponArt
      : (weaponClass === 'BOW' ? 'STARLIGHT_VOLLEY' : weaponClass === 'GREATSWORD' ? 'SOLAR_WHIRLWIND' : 'DASH_SLASH');
    stats.staminaCostAttack = clampNum(statsSrc.staminaCostAttack, 0, 0, 50, 0);
    stats.staminaCostSkill = clampNum(statsSrc.staminaCostSkill, 30, 0, 100, 0);
    stats.hasDurability = statsSrc.hasDurability !== false;
    stats.maxDurability = clampNum(statsSrc.maxDurability, 80, 5, 1000, 0);
    stats.durabilityLossPerHit = clampNum(statsSrc.durabilityLossPerHit, 1, 0, 25, 0);
    stats.lowDurabilityWarnPct = clampNum(statsSrc.lowDurabilityWarnPct, 25, 5, 60, 0);
  } else if (itemType === 'CONSUMABLE_HP') {
    stats.healPct = clampNum(statsSrc.healPct, 0.4, 0, 1.0, 2);
    stats.healFlat = clampNum(statsSrc.healFlat, 0, 0, 1000, 0);
  } else if (itemType === 'CONSUMABLE_STAMINA') {
    stats.staminaRestoreFlat = clampNum(statsSrc.staminaRestoreFlat, 45, 0, 500, 0);
    stats.staminaRestorePct = clampNum(statsSrc.staminaRestorePct, 0, 0, 1.0, 2);
    stats.staminaRegenBuffMult = clampNum(statsSrc.staminaRegenBuffMult, 1.3, 1.0, 4.0, 2);
    stats.staminaRegenBuffSec = clampNum(statsSrc.staminaRegenBuffSec, 8, 0, 120, 1);
    stats.clearsExhausted = Boolean(statsSrc.clearsExhausted);
  } else if (itemType === 'TORCH') {
    stats.durationSec = clampNum(statsSrc.durationSec, 20, 5, 180, 0);
    stats.lightRadius = clampNum(statsSrc.lightRadius, 14, 4, 32, 1);
    stats.lightIntensity = clampNum(statsSrc.lightIntensity, 2.2, 0.5, 6, 2);
  } else if (itemType === 'TACTICAL') {
    stats.tacticalKind = statsSrc.tacticalKind === 'BEAR_TRAP' ? 'BEAR_TRAP' : 'SMOKE_BOMB';
    stats.effectRadius = clampNum(statsSrc.effectRadius, 4.5, 0.8, 16, 1);
    stats.durationSec = clampNum(statsSrc.durationSec, 6, 1, 60, 1);
    stats.damage = clampNum(statsSrc.damage, 20, 0, 300, 0);
    stats.rootSec = clampNum(statsSrc.rootSec, 2.5, 0, 10, 1);
  } else if (itemType === 'AMMO') {
    stats.ammoAmount = clampNum(statsSrc.ammoAmount, 30, 1, 200, 0);
  } else if (itemType === 'REPAIR_ITEM') {
    stats.repairFlat = clampNum(statsSrc.repairFlat, 40, 0, 1000, 0);
    stats.repairPct = clampNum(statsSrc.repairPct, 0, 0, 1.0, 2);
    stats.targetScope = REPAIR_TARGET_SCOPES.includes(statsSrc.targetScope) ? statsSrc.targetScope : 'ALL_WEAPONS';
    stats.targetItemId = String(statsSrc.targetItemId ?? '').trim().slice(0, 64);
    stats.usableInInventory = statsSrc.usableInInventory !== false;
  } else if (itemType === 'MANA_STONE') {
    stats.exchangeValue = clampNum(statsSrc.exchangeValue, 10, 1, 100000, 0);
    stats.tier = clampNum(statsSrc.tier, 1, 1, 20, 0);
  } else if (itemType === 'ENHANCE_STONE') {
    stats.enhanceSuccessBonus = clampNum(statsSrc.enhanceSuccessBonus, 0, 0, 1.0, 2);
    stats.enhancePowerMult = clampNum(statsSrc.enhancePowerMult, 1.0, 0.5, 3.0, 2);
    stats.enhanceProtectLevel = Boolean(statsSrc.enhanceProtectLevel);
    stats.enhanceMaxTargetLevel = clampNum(statsSrc.enhanceMaxTargetLevel, 0, 0, 20, 0);
  }

  const stackable = itemType === 'WEAPON' ? false : (raw?.stackable !== undefined ? Boolean(raw.stackable) : (existing?.stackable ?? true));

  return {
    id,
    slug,
    itemType,
    weaponClass,
    rarity,
    name: sanitizeLocalized(raw?.name, existing?.name ?? { vi: 'Vật Phẩm Mới', en: 'New Item' }, 120),
    description: sanitizeLocalized(raw?.description, existing?.description ?? { vi: '', en: '' }, 400),
    element: sanitizeElement(raw?.element, existing?.element ?? 'NONE'),
    flavorQuote: sanitizeLocalized(raw?.flavorQuote, existing?.flavorQuote ?? { vi: '', en: '' }, 240),
    lore: sanitizeLocalized(raw?.lore, existing?.lore ?? { vi: '', en: '' }, 1200),
    origin: sanitizeLocalized(raw?.origin, existing?.origin ?? { vi: '', en: '' }, 240),
    usageTip: sanitizeLocalized(raw?.usageTip, existing?.usageTip ?? { vi: '', en: '' }, 320),
    colorHex: String(raw?.colorHex ?? existing?.colorHex ?? '#facc15').slice(0, 16),
    iconBlobSha256,
    iconUrl: iconBlobSha256 ? `/api/blobs/${iconBlobSha256}` : (getDefaultIconPathForItem(id, itemType, weaponClass) || null),
    modelBlobSha256,
    defaultModelPath,
    modelUrl: modelBlobSha256 ? `/api/blobs/${modelBlobSha256}` : defaultModelPath,
    modelMeta: raw?.modelMeta && typeof raw.modelMeta === 'object' ? raw.modelMeta : (existing?.modelMeta ?? { meshCount: 0, triangleCount: 0, nodeNames: [], animations: [] }),
    transform: sanitizeTransform(raw?.transform, existing?.transform ?? DEFAULT_TRANSFORM),
    animation: {
      idleDropClip: String(animSrc.idleDropClip ?? '').trim().slice(0, 80),
      equipSwingClip: String(animSrc.equipSwingClip ?? '').trim().slice(0, 80),
      useClip: String(animSrc.useClip ?? '').trim().slice(0, 80),
      breakClip: String(animSrc.breakClip ?? '').trim().slice(0, 80),
      animSpeed: clampNum(animSrc.animSpeed, 1.0, 0.25, 3.0, 2),
      crossfadeSec: clampNum(animSrc.crossfadeSec, 0.15, 0.02, 0.6, 2),
    },
    ambientVfx: sanitizeVfx(raw?.ambientVfx, existing?.ambientVfx ?? DEFAULT_VFX),
    stats,
    buyPrice: clampNum(raw?.buyPrice, existing?.buyPrice ?? 20, 0, 999999, 0),
    sellPrice: clampNum(raw?.sellPrice, existing?.sellPrice ?? (itemType === 'MANA_STONE' ? stats.exchangeValue : 8), 0, 999999, 0),
    shopEnabled: raw?.shopEnabled !== undefined ? Boolean(raw.shopEnabled) : Boolean(existing?.shopEnabled ?? (itemType !== 'MANA_STONE')),
    stackable,
    maxStack: stackable ? clampNum(raw?.maxStack, existing?.maxStack ?? 99, 1, 9999, 0) : 1,
    cooldownSec: clampNum(raw?.cooldownSec, existing?.cooldownSec ?? 0, 0, 120, 1),
    isBuiltin: Boolean(existing?.isBuiltin ?? raw?.isBuiltin ?? false),
  };
}

function currencyFromRow(row) {
  const cfg = row.config_json && typeof row.config_json === 'object' ? row.config_json : {};
  return sanitizeCurrencyInput({
    id: row.id,
    slug: row.slug,
    isPrimary: row.is_primary,
    name: row.name_json,
    description: row.description_json,
    iconBlobSha256: row.icon_blob_sha256,
    modelBlobSha256: row.model_blob_sha256,
    defaultModelPath: row.default_model_path,
    ...cfg,
    isBuiltin: row.is_builtin,
  });
}

function itemFromRow(row) {
  const cfg = row.config_json && typeof row.config_json === 'object' ? row.config_json : {};
  return sanitizeItemInput({
    id: row.id,
    slug: row.slug,
    itemType: row.item_type,
    weaponClass: row.weapon_class,
    rarity: row.rarity,
    name: row.name_json,
    description: row.description_json,
    iconBlobSha256: row.icon_blob_sha256,
    modelBlobSha256: row.model_blob_sha256,
    defaultModelPath: row.default_model_path,
    ...cfg,
    isBuiltin: row.is_builtin,
  });
}

let activeCurrencies = DEFAULT_SEED_CURRENCIES.map((c) => sanitizeCurrencyInput(c));
let activeItems = DEFAULT_SEED_ITEMS.map((it) => sanitizeItemInput(it));
let itemCatalogVersion = 1;

export function getActiveItemCatalog() {
  return {
    currencies: activeCurrencies,
    items: activeItems,
    version: itemCatalogVersion,
  };
}

export function getActiveItemById(id) {
  return activeItems.find((i) => i.id === id) || null;
}

export async function seedDefaultItemsAndCurrencies(pool) {
  if (!pool) return getActiveItemCatalog();
  for (const rawC of DEFAULT_SEED_CURRENCIES) {
    const c = sanitizeCurrencyInput(rawC);
    const cfg = {
      symbol: c.symbol,
      colorHex: c.colorHex,
      element: c.element,
      flavorQuote: c.flavorQuote,
      lore: c.lore,
      origin: c.origin,
      usageTip: c.usageTip,
      modelMeta: c.modelMeta,
      transform: c.transform,
      ambientVfx: c.ambientVfx,
      maxStack: c.maxStack,
    };
    await pool.query(
      `INSERT INTO currency_definitions
        (id, slug, is_primary, name_json, description_json, icon_blob_sha256, model_blob_sha256, default_model_path, config_json, is_builtin)
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9::jsonb,$10)
       ON CONFLICT (id) DO UPDATE SET
        default_model_path = EXCLUDED.default_model_path
       WHERE currency_definitions.default_model_path = '' AND currency_definitions.model_blob_sha256 IS NULL`,
      [c.id, c.slug, c.isPrimary, JSON.stringify(c.name), JSON.stringify(c.description), c.iconBlobSha256, c.modelBlobSha256, c.defaultModelPath, JSON.stringify(cfg), c.isBuiltin]
    );
    const lorePatch = {
      element: c.element,
      flavorQuote: c.flavorQuote,
      lore: c.lore,
      origin: c.origin,
      usageTip: c.usageTip,
    };
    await pool.query(
      `UPDATE currency_definitions
       SET config_json = config_json || $2::jsonb
       WHERE id = $1
         AND COALESCE(config_json->'lore'->>'vi', '') = ''`,
      [c.id, JSON.stringify(lorePatch)]
    );
  }
  for (const rawI of DEFAULT_SEED_ITEMS) {
    const it = sanitizeItemInput(rawI);
    const cfg = {
      colorHex: it.colorHex,
      element: it.element,
      flavorQuote: it.flavorQuote,
      lore: it.lore,
      origin: it.origin,
      usageTip: it.usageTip,
      modelMeta: it.modelMeta,
      transform: it.transform,
      animation: it.animation,
      ambientVfx: it.ambientVfx,
      stats: it.stats,
      buyPrice: it.buyPrice,
      sellPrice: it.sellPrice,
      shopEnabled: it.shopEnabled,
      stackable: it.stackable,
      maxStack: it.maxStack,
      cooldownSec: it.cooldownSec,
    };
    await pool.query(
      `INSERT INTO item_definitions
        (id, slug, item_type, weapon_class, rarity, name_json, description_json, icon_blob_sha256, model_blob_sha256, default_model_path, config_json, is_builtin)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11::jsonb,$12)
       ON CONFLICT (id) DO UPDATE SET
        slug = EXCLUDED.slug,
        item_type = EXCLUDED.item_type,
        weapon_class = EXCLUDED.weapon_class,
        rarity = EXCLUDED.rarity,
        name_json = EXCLUDED.name_json,
        description_json = EXCLUDED.description_json,
        default_model_path = EXCLUDED.default_model_path,
        config_json = EXCLUDED.config_json,
        is_builtin = EXCLUDED.is_builtin
       WHERE item_definitions.config_json = '{}'::jsonb OR item_definitions.item_type = 'MATERIAL_MANA_STONE'`,
      [it.id, it.slug, it.itemType, it.weaponClass, it.rarity, JSON.stringify(it.name), JSON.stringify(it.description), it.iconBlobSha256, it.modelBlobSha256, it.defaultModelPath, JSON.stringify(cfg), it.isBuiltin]
    );
    const itemLorePatch = {
      element: it.element,
      flavorQuote: it.flavorQuote,
      lore: it.lore,
      origin: it.origin,
      usageTip: it.usageTip,
    };
    await pool.query(
      `UPDATE item_definitions
       SET config_json = config_json || $2::jsonb
       WHERE id = $1
         AND COALESCE(config_json->'lore'->>'vi', '') = ''`,
      [it.id, JSON.stringify(itemLorePatch)]
    );
    if (it.defaultModelPath) {
      await pool.query(
        `UPDATE item_definitions
         SET default_model_path = $2
         WHERE id = $1
           AND model_blob_sha256 IS NULL
           AND (default_model_path = '' OR default_model_path IN ('/models/weapon_sword.glb', '/models/weapon_bow.glb'))`,
        [it.id, it.defaultModelPath]
      );
    }
  }
  return reloadItemCatalogFromDb(pool);
}

export async function reloadItemCatalogFromDb(pool) {
  if (!pool) return getActiveItemCatalog();
  const [cRes, iRes] = await Promise.all([
    pool.query('SELECT * FROM currency_definitions ORDER BY is_primary DESC, created_at ASC'),
    pool.query('SELECT * FROM item_definitions ORDER BY item_type ASC, created_at ASC'),
  ]);
  activeCurrencies = cRes.rows.length > 0 ? cRes.rows.map(currencyFromRow) : DEFAULT_SEED_CURRENCIES.map((c) => sanitizeCurrencyInput(c));
  activeItems = iRes.rows.length > 0 ? iRes.rows.map(itemFromRow) : DEFAULT_SEED_ITEMS.map((i) => sanitizeItemInput(i));
  itemCatalogVersion += 1;
  return getActiveItemCatalog();
}

export async function upsertCurrencyInDb(pool, rawInput) {
  const existing = activeCurrencies.find((c) => c.id === rawInput?.id) || null;
  const c = sanitizeCurrencyInput(rawInput, existing);
  if (pool) {
    if (c.isPrimary) {
      await pool.query('UPDATE currency_definitions SET is_primary = FALSE WHERE id <> $1', [c.id]);
    }
    const cfg = {
      symbol: c.symbol,
      colorHex: c.colorHex,
      element: c.element,
      flavorQuote: c.flavorQuote,
      lore: c.lore,
      origin: c.origin,
      usageTip: c.usageTip,
      modelMeta: c.modelMeta,
      transform: c.transform,
      ambientVfx: c.ambientVfx,
      maxStack: c.maxStack,
    };
    await pool.query(
      `INSERT INTO currency_definitions
        (id, slug, is_primary, name_json, description_json, icon_blob_sha256, model_blob_sha256, default_model_path, config_json, is_builtin, updated_at)
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9::jsonb,$10,NOW())
       ON CONFLICT (id) DO UPDATE SET
        slug = EXCLUDED.slug,
        is_primary = EXCLUDED.is_primary,
        name_json = EXCLUDED.name_json,
        description_json = EXCLUDED.description_json,
        icon_blob_sha256 = EXCLUDED.icon_blob_sha256,
        model_blob_sha256 = EXCLUDED.model_blob_sha256,
        default_model_path = EXCLUDED.default_model_path,
        config_json = EXCLUDED.config_json,
        updated_at = NOW()`,
      [c.id, c.slug, c.isPrimary, JSON.stringify(c.name), JSON.stringify(c.description), c.iconBlobSha256, c.modelBlobSha256, c.defaultModelPath, JSON.stringify(cfg), c.isBuiltin]
    );
    await reloadItemCatalogFromDb(pool);
  } else {
    const idx = activeCurrencies.findIndex((x) => x.id === c.id);
    if (idx >= 0) activeCurrencies[idx] = c;
    else activeCurrencies.push(c);
    itemCatalogVersion += 1;
  }
  return c;
}

export async function upsertItemInDb(pool, rawInput) {
  const existing = activeItems.find((i) => i.id === rawInput?.id) || null;
  const it = sanitizeItemInput(rawInput, existing);
  if (pool) {
    const cfg = {
      colorHex: it.colorHex,
      element: it.element,
      flavorQuote: it.flavorQuote,
      lore: it.lore,
      origin: it.origin,
      usageTip: it.usageTip,
      modelMeta: it.modelMeta,
      transform: it.transform,
      animation: it.animation,
      ambientVfx: it.ambientVfx,
      stats: it.stats,
      buyPrice: it.buyPrice,
      sellPrice: it.sellPrice,
      shopEnabled: it.shopEnabled,
      stackable: it.stackable,
      maxStack: it.maxStack,
      cooldownSec: it.cooldownSec,
    };
    await pool.query(
      `INSERT INTO item_definitions
        (id, slug, item_type, weapon_class, rarity, name_json, description_json, icon_blob_sha256, model_blob_sha256, default_model_path, config_json, is_builtin, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11::jsonb,$12,NOW())
       ON CONFLICT (id) DO UPDATE SET
        slug = EXCLUDED.slug,
        item_type = EXCLUDED.item_type,
        weapon_class = EXCLUDED.weapon_class,
        rarity = EXCLUDED.rarity,
        name_json = EXCLUDED.name_json,
        description_json = EXCLUDED.description_json,
        icon_blob_sha256 = EXCLUDED.icon_blob_sha256,
        model_blob_sha256 = EXCLUDED.model_blob_sha256,
        default_model_path = EXCLUDED.default_model_path,
        config_json = EXCLUDED.config_json,
        updated_at = NOW()`,
      [it.id, it.slug, it.itemType, it.weaponClass, it.rarity, JSON.stringify(it.name), JSON.stringify(it.description), it.iconBlobSha256, it.modelBlobSha256, it.defaultModelPath, JSON.stringify(cfg), it.isBuiltin]
    );
    await reloadItemCatalogFromDb(pool);
  } else {
    const idx = activeItems.findIndex((x) => x.id === it.id);
    if (idx >= 0) activeItems[idx] = it;
    else activeItems.push(it);
    itemCatalogVersion += 1;
  }
  return it;
}

export async function deleteItemInDb(pool, itemId) {
  const existing = activeItems.find((i) => i.id === itemId);
  if (!existing) throw new Error('Không tìm thấy vật phẩm.');
  if (existing.isBuiltin) throw new Error('Không thể xóa vật phẩm mặc định của hệ thống.');
  if (pool) {
    await pool.query('DELETE FROM item_definitions WHERE id = $1 AND is_builtin = FALSE', [itemId]);
    await reloadItemCatalogFromDb(pool);
  } else {
    activeItems = activeItems.filter((i) => i.id !== itemId);
    itemCatalogVersion += 1;
  }
  return getActiveItemCatalog();
}

export async function storeItemGlbBlob(pool, buffer, filename = 'item.glb') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 20) throw new Error('File .glb không hợp lệ.');
  if (buffer.length > MAX_ITEM_GLB_BYTES) throw new Error(`File .glb vượt quá giới hạn ${Math.round(MAX_ITEM_GLB_BYTES / (1024 * 1024))}MB.`);
  const inspected = inspectGlbBuffer(buffer);
  if (!inspected?.ok) {
    throw new Error(inspected?.error || 'File .glb không hợp lệ.');
  }
  const meta = inspected.meta || {};
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  if (pool) {
    await pool.query(
      `INSERT INTO asset_blobs (sha256, mime_type, byte_size, data, filename)
       VALUES ($1, 'model/gltf-binary', $2, $3, $4)
       ON CONFLICT (sha256) DO NOTHING`,
      [sha256, buffer.length, buffer, String(filename).slice(0, 120)]
    );
  }
  const blobUrl = `/api/blobs/${sha256}`;
  return {
    sha256,
    url: blobUrl,
    modelUrl: blobUrl,
    modelMeta: {
      meshCount: meta.meshCount ?? 0,
      triangleCount: meta.triangleCount ?? 0,
      nodeNames: meta.nodeNames ?? [],
      animations: meta.animations ?? [],
      detectedDamageZones: meta.detectedDamageZones ?? [],
      detectedSkills: meta.detectedCharacterSkills ?? [],
    },
  };
}

export async function storeItemIconBlob(pool, buffer, mimeType = 'image/png', filename = 'icon.png') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) throw new Error('File ảnh icon không hợp lệ.');
  if (buffer.length > MAX_ITEM_ICON_BYTES) throw new Error('Ảnh icon vượt quá giới hạn 512KB.');
  const allowedMimes = ['image/png', 'image/webp', 'image/jpeg', 'image/svg+xml'];
  const safeMime = allowedMimes.includes(mimeType) ? mimeType : 'image/png';
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  if (pool) {
    await pool.query(
      `INSERT INTO asset_blobs (sha256, mime_type, byte_size, data, filename)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (sha256) DO NOTHING`,
      [sha256, safeMime, buffer.length, buffer, String(filename).slice(0, 120)]
    );
  }
  const blobUrl = `/api/blobs/${sha256}`;
  return {
    sha256,
    url: blobUrl,
    iconUrl: blobUrl,
  };
}
