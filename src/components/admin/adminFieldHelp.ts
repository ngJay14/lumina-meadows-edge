/**
 * Centralized Admin Console Field Documentation Dictionary (Lazy-loaded inside /admin bundle only).
 * Every entry provides:
 *  - shortHint: 1-line summary
 *  - usage: Cách sử dụng (Hướng dẫn thiết lập)
 *  - logicDetail: Mô tả chi tiết logic xử lý trong game
 *  - example: Ví dụ cấu hình cụ thể
 */

export interface AdminFieldHelpEntry {
  shortHint: string;
  usage: string;
  logicDetail: string;
  example: string;
}

export const ADMIN_FIELD_HELP: Record<string, AdminFieldHelpEntry> = {
  // =========================================================================
  // 1. ADMIN PAGE — GAME CONFIG STANDALONE FIELDS
  // =========================================================================
  configForgeDowngradeOnFail: {
    shortHint: 'Bật để vũ khí tụt 1 cấp cường hóa khi rèn thất bại trên mốc an toàn.',
    usage: 'Tick chọn nếu muốn tăng độ thử thách khi cường hóa vượt mốc an toàn; bỏ chọn nếu chỉ muốn mất nguyên liệu khi thất bại.',
    logicDetail:
      'Khi cường hóa vũ khí ở cấp vượt quá safeLevel và roll thất bại: Quang Thạch & Đá Cường Hóa luôn bị tiêu tốn. Nếu bật cờ này, cấp vũ khí giảm 1 (trừ khi dùng Đá Cường Hóa có cờ Bảo vệ cấp — enhanceProtectLevel).',
    example: 'Tắt (mặc định): +4 lên +5 xịt vẫn giữ +4. Bật: +4 lên +5 xịt sẽ tụt về +3 (nếu không dùng Đá Bảo Vệ).',
  },

  // =========================================================================
  // 2. ADMIN ITEMS TAB (Vũ Khí & Vật Phẩm 3D)
  // =========================================================================
  itemNameVi: {
    shortHint: 'Tên hiển thị Tiếng Việt của vật phẩm trong Túi đồ, Cửa hàng và khi nhặt.',
    usage: 'Nhập tên ngắn gọn, dễ phân biệt độ hiếm/công dụng khi người chơi chọn ngôn ngữ Tiếng Việt.',
    logicDetail:
      'Được hiển thị trực tiếp trên Tooltip nhặt đồ, ô Túi đồ [I], Cửa hàng, Bàn Rèn và Thông báo nổi (Floating Text).',
    example: 'Kiếm Ánh Dương, Bình Máu Lớn, Đá Mài Vũ Khí.',
  },
  itemNameEn: {
    shortHint: 'Tên hiển thị Tiếng Anh (English) đồng bộ cho chế độ đa ngôn ngữ.',
    usage: 'Nhập bản dịch Tiếng Anh tương ứng với tên Tiếng Việt để giữ giao diện song ngữ nhất quán.',
    logicDetail: 'Tự động dùng thay cho tên Tiếng Việt khi người chơi chuyển ngôn ngữ sang English.',
    example: 'Sunfire Claymore, Greater Health Potion, Whetstone.',
  },
  itemType: {
    shortHint: 'Phân loại quyết định cơ chế sử dụng và bộ thông số động của vật phẩm.',
    usage: 'Chọn đúng nhóm vật phẩm (Vũ Khí, Bình Máu, Hồi Thể Lực, Sửa Độ Bền, Đá Cường Hóa, Đuốc, Chiến Thuật, Đạn).',
    logicDetail:
      'Engine định tuyến hành vi khi dùng vật phẩm dựa trên itemType: WEAPON trang bị vào tay, CONSUMABLE_HP hồi máu, CONSUMABLE_STAMINA hồi thể lực, REPAIR_ITEM sửa độ bền, ENHANCE_STONE dùng tại Bàn Rèn, TORCH/TACTICAL/AMMO nạp vào thanh công cụ.',
    example: 'Chọn REPAIR_ITEM để tạo Đá Mài; chọn ENHANCE_STONE để tạo Đá Cường Hóa Huyền Thoại.',
  },
  itemRarity: {
    shortHint: 'Bậc độ hiếm quyết định màu viền UI, màu cột sáng rớt đất và hệ số cường hóa.',
    usage: 'Chọn COMMON (Thường), RARE (Hiếm), EPIC (Sử Thi) hoặc LEGENDARY (Huyền Thoại).',
    logicDetail:
      'Ảnh hưởng trực tiếp đến màu cột sáng 3D khi rớt trên map, viền thẻ trong Túi/Shop, và hệ số chi phí cường hóa tại Bàn Rèn (1.0× / 1.25× / 1.5× / 2.0×).',
    example: 'Vũ khí rớt từ Boss nên đặt EPIC hoặc LEGENDARY để nổi bật cột sáng vàng/tím.',
  },
  itemColorHex: {
    shortHint: 'Màu chủ đạo cho cột sáng rớt đất, viền icon và chữ nổi khi nhặt.',
    usage: 'Chọn mã màu HEX hài hòa với nguyên tố và độ hiếm của vật phẩm.',
    logicDetail:
      'LootManager dùng colorHex để tô màu cột sáng 3D, vòng sáng chân vật phẩm, tinh thể mặc định (khi chưa có .glb) và chữ nổi +1 khi nhặt.',
    example: '#f59e0b (vàng rực cho vũ khí Hỏa), #4ade80 (xanh lá cho Bình Máu), #38bdf8 (xanh băng cho Hồi Thể Lực).',
  },
  itemMediaUpload: {
    shortHint: 'Tải model 3D (.glb <= 5MB) và ảnh icon 2D (.png/.webp <= 512KB).',
    usage: 'Tải lên file .glb để thay hình dáng 3D cầm tay / rớt trên đất và ảnh icon 2D hiển thị trong Túi đồ & Cửa hàng.',
    logicDetail:
      'File được lưu dưới dạng content-addressed SHA-256 trong Blob Storage, cache bất biến ở trình duyệt và đồng bộ tự động qua Content Snapshot.',
    example: 'Tải sword_sunfire.glb (1.2MB) + sword_sunfire.png (128×128px nền trong suốt).',
  },
  itemBuyPrice: {
    shortHint: 'Giá mua tại Cửa Hàng bằng đơn vị tiền tệ chính (Quang Thạch).',
    usage: 'Đặt giá phù hợp với tiến độ farm; đặt 0 nếu chỉ muốn nhận qua rớt quái/rương.',
    logicDetail:
      'Khi người chơi mua ở Trạm Cửa Hàng, server kiểm tra số dư và trừ đúng buyPrice trong giao dịch PostgreSQL nguyên tử.',
    example: 'Bình Máu: 25, Đá Mài: 40, Kiếm Sử Thi: 280.',
  },
  itemSellPrice: {
    shortHint: 'Số tiền tệ chính nhận lại khi người chơi bán vật phẩm tại Cửa Hàng.',
    usage: 'Thường đặt bằng 40%–60% giá mua để tránh người chơi mua đi bán lại kiếm lời vô hạn.',
    logicDetail:
      'Khi bấm Bán trong Túi đồ hoặc Cửa Hàng, vật phẩm bị xóa khỏi túi và cộng sellPrice vào tài khoản người chơi.',
    example: 'Mua 100 → Bán lại 45. Đặt 0 nếu không cho phép bán.',
  },
  itemShopEnabled: {
    shortHint: 'Bật để vật phẩm xuất hiện trong danh mục bán của Trạm Cửa Hàng.',
    usage: 'Tick chọn với các vật phẩm tiêu hao, sửa chữa hoặc trang bị cơ bản; bỏ tick với đồ độc quyền chỉ rớt từ Boss.',
    logicDetail:
      'Store client lọc danh sách shopItems theo điều kiện shopEnabled === true (và không phải Ma Thạch).',
    example: 'Bình Máu & Đá Mài: Bật. Vũ khí Huyền Thoại rớt Boss: Tắt.',
  },
  itemWeaponClass: {
    shortHint: 'Hệ vũ khí quyết định kiểu đánh (Cận chiến / Cung tên) và hoạt ảnh vung.',
    usage: 'Chọn SWORD, GREATSWORD, BOW, STAFF, SPEAR hoặc DAGGER phù hợp với model 3D.',
    logicDetail:
      'BOW sử dụng slot Cung tên (chuột phải / ngắm bắn tốn tên), các hệ cận chiến khác lắp vào slot Cận chiến và dùng hệ thống combo/skill tương ứng.',
    example: 'Cung Tinh Tú → BOW; Đại Kiếm Mặt Trời → GREATSWORD.',
  },
  itemDamageBonus: {
    shortHint: 'Sát thương cộng thêm (+ATK) vào sát thương gốc của nhân vật.',
    usage: 'Nhập giá trị ATK tăng dần theo độ hiếm (Thường < Hiếm < Sử Thi < Huyền Thoại).',
    logicDetail:
      'Sát thương thực tế = baseAttack + damageBonus (+ bonus từ cấp cường hóa Forge). Cũng là cơ sở nhân cho hệ số kỹ năng [R].',
    example: 'Kiếm Thường: +8 ATK, Kiếm Hiếm: +16 ATK, Kiếm Huyền Thoại: +38 ATK.',
  },
  itemAttackSpeed: {
    shortHint: 'Hệ số tốc độ đánh (1.0 = chuẩn, >1 nhanh hơn, <1 chậm nhưng nặng).',
    usage: 'Đặt 1.15–1.4 cho Dao găm/Kiếm nhẹ; 0.75–0.9 cho Đại kiếm sát thương cao.',
    logicDetail:
      'Chia khoảng thời gian hồi giữa 2 đòn đánh thường cho attackSpeedMultiplier và tăng tốc hoạt ảnh vung tương ứng.',
    example: 'Dao Găm: 1.3× (chém cực nhanh); Đại Kiếm: 0.8× (chém chậm, uy lực).',
  },
  itemRange: {
    shortHint: 'Tầm đánh hiệu dụng của vũ khí tính bằng mét (m).',
    usage: 'Cận chiến thường từ 1.8m–3.2m; Cung/Trượng tầm xa từ 12m–24m.',
    logicDetail:
      'Xác định bán kính quét hitbox cận chiến hoặc cự ly tối đa mà mũi tên/đạn phép có thể bay trúng mục tiêu.',
    example: 'Kiếm Đơn: 2.2m, Thương: 3.1m, Cung Tên: 18m.',
  },
  itemMaxDurability: {
    shortHint: 'Tổng điểm độ bền tối đa của vũ khí trước khi bị vỡ.',
    usage: 'Đặt cao hơn cho vũ khí cấp cao để người chơi đánh được nhiều trận hơn trước khi phải sửa.',
    logicDetail:
      'Mỗi khi vũ khí gây sát thương, độ bền hiện tại giảm đi durabilityLossPerHit. Khi về 0, vũ khí bị hỏng và nhân vật tự chuyển sang Đánh Tay Không (không bị kẹt).',
    example: 'Kiếm Rỉ: 50 DUR, Kiếm Hiếm: 100 DUR, Kiếm Huyền Thoại: 180 DUR.',
  },
  itemDurabilityLossPerHit: {
    shortHint: 'Số điểm độ bền bị trừ mỗi khi đánh trúng mục tiêu.',
    usage: 'Đặt 1 cho vũ khí tiêu chuẩn; đặt 2 cho vũ khí uy lực nhưng nhanh mòn; đặt 0 nếu muốn bất tử độ bền.',
    logicDetail:
      'Ghi đè mức mặc định defaultLossPerHit của GameConfig riêng cho từng cây vũ khí khi gây sát thương.',
    example: '1 điểm/đòn → vũ khí 100 DUR đánh được 100 đòn trúng trước khi vỡ.',
  },
  itemStaminaCostSkill: {
    shortHint: 'Lượng Thể Lực (Stamina) tiêu hao khi tung kỹ năng [R] của vũ khí này.',
    usage: 'Đặt 20–40 STA tùy sức mạnh kỹ năng để cân bằng giữa spam chiêu và né đòn.',
    logicDetail:
      'Ghi đè skillCostDefault của GameConfig. Nếu thể lực hiện tại thấp hơn mức này, người chơi không thể kích hoạt Skill [R].',
    example: 'Skill lướt nhanh: 22 STA; Skill xoay lốc diện rộng: 35 STA.',
  },
  itemCritChanceBonus: {
    shortHint: 'Tỉ lệ Chí Mạng cộng thêm (0 đến 1, ví dụ 0.15 = +15% Crit).',
    usage: 'Nhập số thập phân từ 0.00 đến 1.00 để cộng dồn vào tỉ lệ chí mạng gốc của nhân vật.',
    logicDetail:
      'Cộng trực tiếp vào baseCritChance (và bonus từ cấp Forge) khi tính xác suất nhảy đòn chí mạng (nhân baseCritMultiplier).',
    example: 'Đặt 0.12 → tăng thêm +12% tỉ lệ chí mạng khi cầm vũ khí này.',
  },
  itemHealPct: {
    shortHint: 'Tỉ lệ % máu tối đa được hồi ngay khi uống (0 đến 1).',
    usage: 'Nhập 0.4 cho 40% Max HP; có thể kết hợp thêm với Hồi Máu Cố Định (+HP).',
    logicDetail:
      'Tổng lượng máu hồi = Math.round(maxHp * healPct + healFlat), không vượt quá maxHp của nhân vật.',
    example: 'Bình Máu Nhỏ: 0.35 (35% HP); Bình Máu Đại: 0.75 (75% HP).',
  },
  itemHealFlat: {
    shortHint: 'Lượng máu cố định (+HP) cộng thêm khi sử dụng bình máu.',
    usage: 'Dùng cho bình hồi máu đầu game hoặc cộng thêm vào phần trăm hồi máu.',
    logicDetail: 'Cộng thẳng vào lượng hồi máu cùng với healPct khi người chơi bấm dùng bình [Q] hoặc trong Túi.',
    example: 'Đặt 50 → luôn hồi tối thiểu +50 HP kể cả khi Max HP nhân vật còn thấp.',
  },
  itemStaminaRestoreFlat: {
    shortHint: 'Lượng Thể Lực hồi tức thì (+STA) khi sử dụng vật phẩm.',
    usage: 'Đặt 30–80 STA tùy kích cỡ bình nước tăng lực/thảo dược.',
    logicDetail: 'Cộng trực tiếp vào thanh Stamina hiện tại ngay lập tức (chặn tối đa tại maxStamina).',
    example: 'Nước Thảo Mộc: +45 STA ngay khi uống.',
  },
  itemStaminaRestorePct: {
    shortHint: 'Tỉ lệ % Thể Lực tối đa hồi tức thì (0 đến 1).',
    usage: 'Đặt 0.5 để hồi 50% tổng Stamina, hữu ích cho nhân vật cấp cao có thanh Stamina dài.',
    logicDetail: 'Cộng thêm Math.round(maxStamina * staminaRestorePct) cùng với staminaRestoreFlat.',
    example: 'Đặt 1.0 → hồi đầy 100% thanh Thể Lực ngay lập tức.',
  },
  itemStaminaRegenBuffMult: {
    shortHint: 'Hệ số nhân tốc độ hồi Thể Lực trong thời gian hiệu lực buff.',
    usage: 'Đặt 1.0 nếu không có buff; đặt 1.3–2.0 để tăng tốc hồi thể lực tạm thời.',
    logicDetail: 'Nhân trực tiếp vào regenPerSec của Stamina trong suốt staminaRegenBuffSec giây sau khi dùng.',
    example: 'Đặt 1.5× → tốc độ hồi thể lực tăng thêm 50% (từ 22/s lên 33/s).',
  },
  itemStaminaRegenBuffSec: {
    shortHint: 'Thời lượng duy trì buff tăng hồi Thể Lực tính bằng giây.',
    usage: 'Đặt 0 để tắt buff; đặt 8–20 giây cho các trận đánh Boss cần né liên tục.',
    logicDetail: 'Đếm ngược theo thời gian thực sau khi uống; hết giờ tốc độ hồi trở về bình thường.',
    example: 'Đặt 12 → duy trì buff hồi thể lực nhanh trong 12 giây.',
  },
  itemClearsExhausted: {
    shortHint: 'Xóa lập tức trạng thái khóa Kiệt Sức (Exhausted) khi sử dụng.',
    usage: 'Tick chọn cho các vật phẩm hồi thể lực cấp cao để cứu nguy khi lỡ chạy cạn stamina.',
    logicDetail:
      'Đặt bộ đếm exhaustedLockMs về 0 ngay khi uống, cho phép nhân vật chạy nhanh và lộn né trở lại tức thì.',
    example: 'Bật cho "Thuốc Hồi Sinh Thể Lực" để thoát hiểm trong giao tranh Boss.',
  },
  itemRepairFlat: {
    shortHint: 'Số điểm Độ Bền (+DUR) phục hồi cố định cho vũ khí.',
    usage: 'Đặt 30–100 DUR cho Đá Mài thông thường; đặt 0 nếu chỉ muốn sửa theo %.',
    logicDetail: 'Cộng repairFlat vào độ bền hiện tại của các vũ khí thuộc targetScope (tối đa bằng maxDurability).',
    example: 'Đá Mài Nhỏ: +40 DUR cho vũ khí đang cầm.',
  },
  itemRepairPct: {
    shortHint: 'Tỉ lệ % Độ Bền tối đa phục hồi (0 đến 1, ví dụ 1.0 = sửa đầy 100%).',
    usage: 'Đặt 0.5 để sửa 50% độ bền, hoặc 1.0 cho Bộ Dụng Cụ Thợ Rèn sửa đầy hoàn toàn.',
    logicDetail: 'Cộng thêm Math.round(maxDurability * repairPct) cùng với repairFlat.',
    example: 'Bộ Sửa Cao Cấp: repairFlat = 0, repairPct = 1.0 → sửa đầy 100% bất kể maxDurability.',
  },
  itemRepairScope: {
    shortHint: 'Phạm vi vũ khí được sửa khi sử dụng vật phẩm này.',
    usage: 'Chọn ALL_WEAPONS (mọi vũ khí đang trang bị), MELEE_ONLY (chỉ cận chiến), BOW_ONLY (chỉ cung) hoặc SPECIFIC_ITEM.',
    logicDetail: 'Hệ thống kiểm tra targetScope trước khi tiêu hao vật phẩm; nếu không có vũ khí phù hợp bị mòn sẽ báo không cần sửa.',
    example: 'Dây Cung Dự Phòng → BOW_ONLY; Đá Mài Đa Năng → ALL_WEAPONS.',
  },
  itemEnhanceSuccessBonus: {
    shortHint: 'Cộng thêm tỉ lệ thành công khi dùng Đá này cường hóa tại Bàn Rèn (0 đến 1).',
    usage: 'Đặt 0 cho đá thường, 0.1–0.25 cho đá hiếm/huyền thoại để tăng cơ hội lên cấp cao (+4, +5).',
    logicDetail:
      'Cộng trực tiếp vào công thức successRate = clamp(1 - decay * (targetLv - safeLevel) + enhanceSuccessBonus, 0.05, 1.0).',
    example: 'Đặt 0.15 → cộng thêm +15% tỉ lệ thành công (từ 70% lên 85%).',
  },
  itemEnhancePowerMult: {
    shortHint: 'Hệ số nhân chỉ số ATK thưởng thêm khi cường hóa bằng viên Đá này.',
    usage: 'Đặt 1.0 cho đá tiêu chuẩn; 1.2–1.5 cho Đá Huyền Thoại giúp vũ khí mạnh vượt trội.',
    logicDetail:
      'Nhân vào phần sát thương cộng thêm (damagePctPerLevel & flatDamagePerLevel) của cấp cường hóa đó.',
    example: 'Đặt 1.25× → cấp cường hóa dùng đá này tăng sức mạnh nhiều hơn 25% so với đá thường.',
  },
  itemEnhanceMaxTargetLevel: {
    shortHint: 'Giới hạn cấp cường hóa tối đa mà loại Đá này dùng được (0 = không giới hạn).',
    usage: 'Đặt 3 cho Đá Sơ Cấp (chỉ rèn đến +3), đặt 0 cho Đá Cao Cấp dùng được cho mọi cấp.',
    logicDetail: 'Bàn Rèn sẽ ẩn/khóa viên đá này nếu targetLevel > enhanceMaxTargetLevel (> 0).',
    example: 'Đá Thô: 3 (chỉ dùng +1 đến +3); Đá Mặt Trời: 0 (dùng được tới cấp tối đa).',
  },
  itemEnhanceProtectLevel: {
    shortHint: 'Bảo vệ vũ khí không bị tụt cấp khi cường hóa thất bại.',
    usage: 'Tick chọn cho Đá Bảo Hộ hiếm (có ý nghĩa khi bật "Rớt 1 cấp khi thất bại" trong Cân bằng Game).',
    logicDetail:
      'Khi roll cường hóa thất bại, vẫn trừ Quang Thạch & Đá nhưng bỏ qua bước giảm upgradeLevel của vũ khí.',
    example: 'Bật cho "Ngọc Bảo Hộ Cổ Đại" để người chơi yên tâm đập +5 lên +6.',
  },
  itemDurationSec: {
    shortHint: 'Thời gian tồn tại/hiệu lực của Đuốc hoặc vật phẩm Chiến Thuật (giây).',
    usage: 'Đặt 30–90 giây cho Đuốc soi đêm, 8–20 giây cho Bom Khói hoặc Bẫy.',
    logicDetail: 'Sau hết durationSec giây kể từ khi kích hoạt, hiệu ứng ánh sáng/khói/bẫy tự động tắt.',
    example: 'Đuốc Sáng: 60 giây; Bom Khói Ẩn Thân: 10 giây.',
  },
  itemEffectRadius: {
    shortHint: 'Bán kính chiếu sáng (Đuốc) hoặc bán kính tác dụng (Bom Khói / Bẫy) tính bằng mét.',
    usage: 'Đặt 6–12m cho Đuốc, 4–7m cho Bom Khói hoặc vùng nổ.',
    logicDetail: 'Quyết định bán kính PointLight ban đêm hoặc vùng kiểm tra va chạm/ẩn thân trên mặt phẳng XZ.',
    example: 'Đuốc Lớn: 10m bán kính sáng; Bom Khói: 5.5m vùng tàng hình.',
  },
  itemTacticalDamage: {
    shortHint: 'Sát thương gây ra khi vật phẩm chiến thuật kích nổ hoặc bẫy sập.',
    usage: 'Đặt 0 cho Đuốc / Bom Khói thuần hỗ trợ; đặt 20–80 cho Bẫy Gấu / Quả Nổ.',
    logicDetail: 'Áp dụng sát thương trực tiếp lên quái/địch bước vào vùng effectRadius khi vật phẩm kích hoạt.',
    example: 'Bẫy Gấu: 30 DMG; Bom Khói: 0 DMG.',
  },
  itemAmbientVfx: {
    shortHint: 'Hiệu ứng hạt 3D tỏa sáng quanh vật phẩm khi rớt trên đất và trong khung xem trước.',
    usage: 'Chọn NONE cho đồ thường; chọn hiệu ứng ánh sáng/lửa/hư không cho đồ Hiếm trở lên.',
    logicDetail: 'Render qua AmbientVfxRig gắn trực tiếp trên LootItemMesh và AssetMediaViewer (dùng InstancedMesh nhẹ GPU).',
    example: 'Kiếm Hỏa Diệm → FIRE_EMBERS; Ma Thạch Hư Không → VOID_WISPS.',
  },
  itemDefaultScale: {
    shortHint: 'Tỉ lệ phóng to/thu nhỏ model 3D (.glb) khi rớt trên đất và xem trước.',
    usage: 'Giữ 0.85–1.0 nếu model chuẩn 1 unit = 1m; chỉnh nhỏ/lớn nếu model Blender xuất ra bị lệch cỡ.',
    logicDetail: 'Nhân trực tiếp vào scale của group chứa model 3D trong LootManager và AssetMediaViewer.',
    example: 'Model kiếm xuất ra hơi nhỏ → đặt 1.35 để nhìn rõ khi rớt trên cỏ.',
  },
  itemIdleDropClip: {
    shortHint: 'Tên AnimationClip phát khi vật phẩm nằm trên mặt đất (nếu .glb có animation).',
    usage: 'Nhập chính xác tên clip trong file .glb (ví dụ idle_drop), hoặc để trống để dùng xoay mặc định.',
    logicDetail: 'Nếu clip tồn tại sẽ phát lặp lại; nếu không có clip, game tự fallback sang xoay tròn + bồng bềnh nhẹ (không bao giờ lỗi).',
    example: 'idle_drop hoặc float_spin.',
  },

  // =========================================================================
  // 3. ADMIN ECONOMY TAB (Tiền Tệ Chính & Kho Ma Thạch)
  // =========================================================================
  currencyNameVi: {
    shortHint: 'Tên Tiếng Việt của đơn vị tiền tệ chính toàn game.',
    usage: 'Đổi tên đơn vị tiền hiển thị trên HUD, Cửa Hàng, Bàn Rèn và thông báo nhặt tiền.',
    logicDetail: 'Đồng bộ Live qua WebSocket tới toàn bộ client ngay sau khi bấm Lưu (100% data-driven).',
    example: 'Quang Thạch, Vàng Cổ Đại, Tinh Thể Ánh Sáng.',
  },
  currencyNameEn: {
    shortHint: 'Tên Tiếng Anh của đơn vị tiền tệ chính.',
    usage: 'Nhập tên English tương ứng để hiển thị chuẩn khi người chơi bật ngôn ngữ Tiếng Anh.',
    logicDetail: 'Dùng trên HUD, Shop, Forge và Floating Damage khi language === "en".',
    example: 'Lumina Shards, Ancient Gold.',
  },
  currencySymbol: {
    shortHint: 'Ký hiệu ngắn hiển thị cạnh số tiền trên HUD và bảng giá.',
    usage: 'Nên dùng 1 ký tự biểu tượng ngắn gọn (✦, ◈, ⬡, G) để không làm vỡ layout mobile.',
    logicDetail: 'Ghép trực tiếp trước/sau giá trị tiền tệ ở HUD, Shop, Bàn Rèn và danh sách Admin.',
    example: '✦ (mặc định), ◈, 🪙.',
  },
  currencyColorHex: {
    shortHint: 'Màu chủ đạo của tiền tệ trên HUD, cột sáng rớt đất và tinh thể 3D.',
    usage: 'Chọn màu nổi bật trên nền tối (vàng, hổ phách, xanh ngọc).',
    logicDetail: 'Áp dụng cho chữ số tiền tệ, cột sáng LootManager và màu emissive của tinh thể mặc định.',
    example: '#facc15 (vàng rực Quang Thạch).',
  },
  currencyAmbientVfx: {
    shortHint: 'Hiệu ứng hào quang 3D phát ra quanh đồng tiền/tinh thể khi rớt trên đất.',
    usage: 'Chọn preset hạt nhẹ mắt để người chơi dễ thấy tiền rớt trong bụi cỏ.',
    logicDetail: 'Render qua AmbientVfxRig khi tiền tệ rớt trên map và trong preview Admin.',
    example: 'LIGHT_SPARKLES hoặc NONE.',
  },
  manaStoneNameVi: {
    shortHint: 'Tên Tiếng Việt của loại Ma Thạch rớt từ quái/Boss.',
    usage: 'Đặt tên gợi ý vùng đất hoặc loại quái rớt ra viên Ma Thạch đó.',
    logicDetail: 'Hiển thị khi nhặt từ quái, trong Túi đồ [I] và khi quy đổi sang Tiền Tệ tại Trạm Quy Đổi.',
    example: 'Mảnh Ma Thạch Rừng Sâu, Ma Thạch Hư Không Cổ Đại.',
  },
  manaStoneNameEn: {
    shortHint: 'Tên Tiếng Anh của loại Ma Thạch.',
    usage: 'Nhập bản dịch English tương ứng cho giao diện song ngữ.',
    logicDetail: 'Hiển thị thay cho tên VI khi người chơi chọn ngôn ngữ English.',
    example: 'Forest Mana Stone, Ancient Void Mana Stone.',
  },
  manaStoneExchangeValue: {
    shortHint: 'Số Tiền Tệ Chính nhận được khi quy đổi 1 viên Ma Thạch này.',
    usage: 'Đặt tỷ giá tăng dần theo cấp quái/Boss (ví dụ quái thường 8–20, Boss 80–250).',
    logicDetail:
      'Khi người chơi bấm Quy Đổi Ma Thạch tại Trạm/Túi, server tính tổng = số lượng × exchangeValue và cộng trực tiếp vào số dư tiền tệ chính.',
    example: 'Ma Thạch Mảnh: 10 ✦; Ma Thạch Cổ Đại (Boss): 120 ✦.',
  },
  manaStoneRarity: {
    shortHint: 'Độ hiếm của Ma Thạch (quyết định màu nhãn & thứ tự sắp xếp).',
    usage: 'Gán COMMON cho quái nhỏ, RARE cho tinh anh, EPIC/LEGENDARY cho Boss.',
    logicDetail: 'Hiển thị màu chữ & viền thẻ trong Túi đồ, Codex và danh sách Quy Đổi.',
    example: 'Ma Thạch Rừng: RARE; Ma Thạch Hư Không: LEGENDARY.',
  },
  manaStoneColorHex: {
    shortHint: 'Màu tinh thể 3D, cột sáng rớt đất và hào quang của Ma Thạch.',
    usage: 'Chọn màu đặc trưng riêng cho từng loại Ma Thạch để dễ phân biệt ngay trên chiến trường.',
    logicDetail: 'Đồng thời cập nhật màu cột sáng LootManager và màu hạt ambientVfx.color.',
    example: '#a855f7 (tím Hư Không), #22c55e (xanh Thảo Mộc), #f97316 (cam Hỏa Diệm).',
  },
  manaStoneAmbientVfx: {
    shortHint: 'Hiệu ứng hạt 3D xoay quanh Ma Thạch khi rớt trên mặt đất.',
    usage: 'Chọn hiệu ứng hợp nguyên tố (lửa, băng, độc, hư không) để tăng cảm giác phần thưởng.',
    logicDetail: 'Render qua AmbientVfxRig gắn trên LootItemMesh khi Ma Thạch rớt từ quái.',
    example: 'VOID_WISPS cho Ma Thạch Hư Không; FIRE_EMBERS cho Ma Thạch Lửa.',
  },
  manaStoneTier: {
    shortHint: 'Cấp bậc hiển thị (Tier 1–20) của Ma Thạch trong Codex và khung chi tiết.',
    usage: 'Đặt Tier tương ứng với độ khó vùng đất (1 = Đồng Cỏ, 5 = Rừng Sâu, 10+ = Hầm Boss).',
    logicDetail: 'Hiển thị nhãn "Cấp X / Tier X" trong ItemInspectModal và giúp Admin phân nhóm dễ dàng.',
    example: 'Tier 1 (Mảnh Ma Thạch), Tier 5 (Ma Thạch Huyết Nguyệt), Tier 10 (Ma Thạch Cổ Đại).',
  },

  // =========================================================================
  // 4. ADMIN LORE & META SECTION (Dùng chung trong Items & Economy)
  // =========================================================================
  loreElement: {
    shortHint: 'Hệ nguyên tố gắn trên thẻ chi tiết vật phẩm/Ma Thạch.',
    usage: 'Chọn 1 trong 8 nguyên tố (Vô Hệ, Quang Minh, Hỏa, Băng, Thảo Mộc, Phong, Hư Không, Huyết Nguyệt).',
    logicDetail: 'Hiển thị huy hiệu màu nguyên tố trong ItemInspectModal và Codex vật phẩm.',
    example: 'Kiếm Mặt Trời → LIGHT hoặc FIRE; Ma Thạch Băng → FROST.',
  },
  loreDescription: {
    shortHint: 'Mô tả công dụng thực tế ngắn gọn hiển thị ngay đầu khung xem chi tiết.',
    usage: 'Viết 1–2 câu rõ ràng về tác dụng chính của vật phẩm (song ngữ VI & EN).',
    logicDetail: 'Hiển thị nổi bật trong ItemInspectModal, Cửa Hàng và Codex khi người chơi bấm xem vật phẩm.',
    example: 'VI: "Hồi ngay 40% máu tối đa khi uống." | EN: "Instantly restores 40% of max HP."',
  },
  loreFlavorQuote: {
    shortHint: 'Câu trích dẫn ngắn / chữ khắc mang chất nhập vai (in nghiêng).',
    usage: 'Tùy chọn — thêm 1 câu nói truyền thuyết ngắn để tăng chiều sâu thế giới game.',
    logicDetail: 'Hiển thị dạng trích dẫn in nghiêng đẹp mắt trong hộp chi tiết vật phẩm (ItemInspectModal).',
    example: '"Rèn từ tro tàn của ngọn đèn đầu tiên."',
  },
  loreOrigin: {
    shortHint: 'Gợi ý nơi thu thập hoặc nguồn gốc rớt ra vật phẩm này.',
    usage: 'Ghi rõ quái/Boss/vùng đất hoặc Trạm Cửa Hàng nào cung cấp vật phẩm để người chơi dễ tra cứu trong Codex.',
    logicDetail: 'Hiển thị ở mục "Nguồn gốc" trong Codex và khung chi tiết vật phẩm.',
    example: 'Rớt từ Boss Hộ Vệ Cổ Đại hoặc mua tại Trạm Cửa Hàng Làng Khởi Nguyên.',
  },
  loreUsageTip: {
    shortHint: 'Mẹo chiến thuật gợi ý cách dùng vật phẩm hiệu quả nhất.',
    usage: 'Chia sẻ 1 mẹo nhỏ thực chiến giúp người chơi mới tận dụng tối đa vật phẩm.',
    logicDetail: 'Hiển thị trong khung "Mẹo chiến thuật" màu xanh ngọc ở ItemInspectModal.',
    example: 'Giữ lại dùng ngay trước khi Boss vào Phase 2 để không bị hụt thể lực khi né.',
  },
  loreChronicle: {
    shortHint: 'Cốt truyện dài / biên niên sử cho người chơi thích khám phá thế giới.',
    usage: 'Tùy chọn — viết 1 đoạn ngắn kể lịch sử hình thành món đồ hoặc viên Ma Thạch.',
    logicDetail: 'Hiển thị trong phần Cốt truyện mở rộng của Codex / ItemInspectModal (lazy-read, không ảnh hưởng FPS).',
    example: 'Tương truyền các Hộ Vệ thuở sơ khai đã kết tinh ánh sáng bình minh thành viên thạch này...',
  },

  // =========================================================================
  // 5. ADMIN TERRAIN MATERIALS TAB (Vật Liệu Địa Hình & Thảm Cỏ)
  // =========================================================================
  terrainDefaultTrail: {
    shortHint: 'Vật liệu nền mặc định cho tất cả Đường Mòn nối các vùng trên bản đồ.',
    usage: 'Chọn một vật liệu loại TRAIL (Đường đất, Đá cuội, Cát...) áp dụng chung toàn thế giới.',
    logicDetail: 'BiomeTextureBaker và terrain shader dùng vật liệu này để vẽ toàn bộ mạng lưới đường mòn nối Waypoint.',
    example: 'trail_dirt_default (Đường đất nện) hoặc trail_cobble (Đường lát đá).',
  },
  terrainDefaultBank: {
    shortHint: 'Vật liệu bờ sông / bờ hồ mặc định nếu sông/hồ không chọn bờ riêng.',
    usage: 'Chọn vật liệu loại BANK (Bờ cát, Bờ đá rêu, Bờ bùn...) làm viền chuyển tiếp giữa nước và đất.',
    logicDetail: 'Áp dụng tự động cho mọi sông và hồ để trống trường bankMaterialId.',
    example: 'bank_sand_pebble (Bờ cát sỏi tự nhiên).',
  },
  terrainDefaultBridge: {
    shortHint: 'Kiểu cầu 3D mặc định tự động bắc qua nơi đường mòn cắt ngang sông sâu.',
    usage: 'Chọn vật liệu loại BRIDGE (Cầu gỗ, Cầu đá cổ, Cầu dây...) có thể gắn model .glb riêng.',
    logicDetail: 'computeWorldBridges() tự tính vị trí giao cắt đường mòn–sông và dựng cầu 3D theo vật liệu này.',
    example: 'bridge_timber_default (Cầu gỗ ván có lan can).',
  },
  terrainGlbUpload: {
    shortHint: 'Tải model/vật liệu 3D từ Blender (.glb <= 5MB) để thay thế texture/mesh procedural.',
    usage: 'Xuất file .glb theo mẫu chuẩn (Ground/Water/Bank/Bridge/GroundCover) rồi tải lên để áp dụng trực tiếp.',
    logicDetail:
      'Client trích xuất PBR texture (albedo/normal/roughness) từ .glb để bake vào texture array, hoặc dùng trực tiếp geometry cho Bridge & GroundCover (InstancedMesh).',
    example: 'meadow_grass_pbr.glb (1.8MB) cho nền cỏ xanh chân thực 60 FPS.',
  },
  terrainMatName: {
    shortHint: 'Tên hiển thị song ngữ (VI / EN) của vật liệu trong danh sách chọn.',
    usage: 'Đặt tên mô tả rõ bề mặt (ví dụ: Đất Cỏ Rêu, Nước Suối Trong, Cầu Gỗ Cổ).',
    logicDetail: 'Hiển thị trong các dropdown chọn vật liệu ở tab Bản Đồ Đa Vùng và tab Vật Liệu Địa Hình.',
    example: 'VI: "Cỏ Đồng Nội" | EN: "Meadow Grass".',
  },
  terrainColor: {
    shortHint: 'Màu nền chính (Albedo / Tint) của vật liệu địa hình hoặc mặt nước.',
    usage: 'Chọn màu chủ đạo; nếu có file .glb PBR, màu này hoạt động như lớp nhuộm (Tint) nhẹ.',
    logicDetail: 'Truyền vào Terrain Shader / Water Shader và dùng làm màu gốc khi bake bản đồ nền.',
    example: '#4d7c3f (xanh cỏ ấm) cho GROUND; #2563eb (xanh lam) cho WATER.',
  },
  terrainAccentColor: {
    shortHint: 'Màu phụ dùng cho vân đất, đá cuội, lan can cầu hoặc sóng nhấn.',
    usage: 'Chọn màu đậm hoặc sáng hơn màu chính 15%–25% để tạo độ tương phản tự nhiên.',
    logicDetail: 'Tùy loại vật liệu: dùng cho màu đá cuội (GROUND_COVER), lan can (BRIDGE), vân loang (GROUND/TRAIL) hoặc viền bọt (WATER).',
    example: 'Nền cỏ #4d7c3f kết hợp accent #365314 tạo mảng cỏ đậm nhạt tự nhiên.',
  },
  terrainStyle: {
    shortHint: 'Hoa văn procedural mặc định khi vật liệu chưa gắn file .glb tùy chỉnh.',
    usage: 'Chọn kiểu bề mặt gần nhất (GRASS, SNOW, SAND, MUD, LEAF, MOSS, DIRT, COBBLE, TIMBER, STONE...).',
    logicDetail: 'Quyết định thuật toán sinh texture procedural trên OffscreenCanvas để địa hình luôn đẹp ngay cả khi không tải .glb.',
    example: 'Vùng băng tuyết → SNOW; Đường làng → COBBLE; Rừng già → LEAF hoặc MOSS.',
  },
  terrainTileSizeM: {
    shortHint: 'Kích thước 1 ô lặp họa tiết trên mặt đất tính bằng mét (m).',
    usage: 'Đặt nhỏ (2–4m) cho gạch/sỏi chi tiết; đặt lớn (6–12m) cho mảng cỏ/tuyết rộng đỡ bị lặp vân.',
    logicDetail: 'Điều khiển hệ số UV tiling trong terrain fragment shader (UV = worldXZ / tileSizeM).',
    example: 'Đặt 4m → mỗi 4×4m mặt đất lặp lại 1 ô texture.',
  },
  terrainBankWidthExtra: {
    shortHint: 'Độ rộng viền bờ sông/hồ mở rộng thêm về mỗi phía (1.0 – 8.0m).',
    usage: 'Tăng lên 4–6m để tạo bãi cát/sỏi rộng ven sông; giảm xuống 1.5–2m cho bờ kênh sắc nét.',
    logicDetail: 'Cộng thêm vào bán kính SDF của sông/hồ khi trộn màu bờ (BANK) lên mặt đất.',
    example: 'Đặt 3.5m → hai bên mép sông có dải bờ cát rộng 3.5m chuyển tiếp mượt vào cỏ.',
  },
  terrainGrassTipColor: {
    shortHint: 'Màu ngọn lá cỏ (tạo hiệu ứng chuyển sắc từ gốc tối lên ngọn sáng nắng).',
    usage: 'Chọn màu sáng và ấm hơn màu gốc cỏ (ví dụ vàng lục hoặc xanh non) để thảm cỏ có chiều sâu 3D.',
    logicDetail: 'Vertex/Fragment shader của InteractiveGrass trộn từ color (gốc) lên grassTipColor (ngọn) theo chiều cao đỉnh lá.',
    example: 'Gốc #3f6212 + Ngọn #a3e635 tạo đồng cỏ rực nắng.',
  },
  terrainGrassDensity: {
    shortHint: 'Mật độ cụm cỏ sinh ra trên mỗi chunk 64×64m (0 = tắt cỏ, tối đa 2.0).',
    usage: 'Đặt 0.8–1.2 cho đồng cỏ chuẩn; đặt 0 cho vùng sa mạc/tuyết trơn; giảm nếu muốn tối ưu mobile.',
    logicDetail: 'Nhân vào số lượng instance của InstancedMesh cỏ trên mỗi chunk (tự động nhân thêm hệ số Graphics Quality ECO/BALANCED/HIGH).',
    example: '1.0 = mật độ tiêu chuẩn; 1.5 = đồng cỏ rậm rạp; 0 = không có cỏ.',
  },
  terrainGrassHeightMult: {
    shortHint: 'Hệ số chiều cao thân lá cỏ (0.4 – 2.5×).',
    usage: 'Đặt 0.6–0.9 cho cỏ sân vườn thấp; 1.3–2.0 cho đồng cỏ hoang cao ngang đầu gối.',
    logicDetail: 'Nhân trực tiếp vào trục Y của geometry cỏ khi dựng InstancedMesh (không ảnh hưởng collider).',
    example: 'Đặt 1.4 → cỏ cao hơn 40% so với mặc định.',
  },
  terrainGrassScaleRange: {
    shortHint: 'Khoảng kích thước ngẫu nhiên (Min – Max) giữa các khóm cỏ.',
    usage: 'Đặt Min < Max (ví dụ 0.75 – 1.35) để thảm cỏ trông tự nhiên, không đều tăm tắp.',
    logicDetail: 'Dùng PRNG tất định mulberry32 để roll scale từng khóm cỏ trong đoạn [Min, Max], đảm bảo mọi máy nhìn giống hệt nhau.',
    example: 'Min 0.7, Max 1.4 → khóm thấp xen kẽ khóm cao tự nhiên.',
  },
  terrainSwayPreset: {
    shortHint: 'Kiểu chuyển động đung đưa của cỏ trong Vertex Shader (0% tốn CPU).',
    usage: 'Chọn BREEZE (gió nhẹ), WINDY (gió mạnh), WAVE_FIELD (sóng lúa), PULSE (nhịp ma thuật) hoặc NONE.',
    logicDetail: 'Chọn công thức sóng sin/cos chạy hoàn toàn trên GPU Vertex Shader để đạt 60 FPS kể cả hàng chục nghìn khóm cỏ.',
    example: 'Đồng cỏ bình yên → BREEZE; Thảo nguyên gió lớn → WAVE_FIELD.',
  },
  terrainWindSpeed: {
    shortHint: 'Tốc độ dao động của gió thổi qua thảm cỏ (0 – 6).',
    usage: 'Đặt 1.0–2.0 cho gió dịu; 3.5–5.0 cho vùng bão tố.',
    logicDetail: 'Nhân vào biến thời gian uTime trong Vertex Shader của thảm cỏ.',
    example: '1.8 = gió chiều nhẹ nhàng; 4.2 = gió bão thổi dồn dập.',
  },
  terrainWindStrength: {
    shortHint: 'Độ nghiêng tối đa của ngọn cỏ khi gió thổi (0 – 0.6).',
    usage: 'Đặt 0.12–0.25 để cỏ lay tự nhiên; >0.4 làm cỏ rạp mạnh như sắp bão.',
    logicDetail: 'Biên độ dịch chuyển ngang (X/Z) theo chiều cao đỉnh lá trong Vertex Shader.',
    example: '0.18 = đung đưa vừa mắt; 0.45 = cỏ nghiêng rạp rõ rệt.',
  },
  terrainGustStrength: {
    shortHint: 'Cường độ các cơn gió giật từng đợt quét ngang đồng cỏ (0 – 0.3).',
    usage: 'Đặt 0.05–0.15 để tạo các vệt sóng gió chạy lướt qua thảo nguyên.',
    logicDetail: 'Cộng thêm sóng tần số thấp phụ thuộc tọa độ thế giới vào độ nghiêng gió trên GPU.',
    example: 'Đặt 0.12 để thấy từng đợt gió lùa qua đồng cỏ.',
  },
  terrainWindDirectionDeg: {
    shortHint: 'Hướng gió thổi trên bản đồ tính theo độ (0° – 360°).',
    usage: 'Chỉnh góc để toàn bộ cỏ nghiêng đồng bộ theo một hướng gió chủ đạo.',
    logicDetail: 'Chuyển sang vector đơn vị (cos θ, sin θ) truyền vào uniform hướng gió của Grass Shader.',
    example: '45° = gió Đông Bắc; 180° = gió Nam.',
  },
  terrainPlayerBendRadius: {
    shortHint: 'Bán kính (m) xung quanh nhân vật khiến cỏ tự rẽ sang hai bên khi đi qua.',
    usage: 'Đặt 0.8–1.5m vừa bằng thân nhân vật; đặt 0 để tắt hiệu ứng rẽ cỏ.',
    logicDetail: 'Shader tính khoảng cách từ từng khóm cỏ tới vị trí người chơi và đẩy ngọn cỏ ra ngoài bán kính này.',
    example: 'Đặt 1.1m → đi qua bãi cỏ tạo lối rẽ mượt mà quanh chân nhân vật.',
  },
  terrainPlayerBendStrength: {
    shortHint: 'Độ mạnh lực ép cỏ rạp xuống khi nhân vật dẫm qua.',
    usage: 'Đặt 0.6–1.2 để cỏ rẽ rõ ràng mà không bị kéo méo quá đà.',
    logicDetail: 'Nhân vào vector đẩy ngang & hạ thấp Y của ngọn cỏ trong vùng playerBendRadius.',
    example: '0.85 = cỏ rạp tự nhiên; 1.5 = rẽ cỏ cực mạnh.',
  },
  terrainPebbleDensity: {
    shortHint: 'Mật độ đá cuội nhỏ trang trí rải rác trên mặt đất (0 – 2.0).',
    usage: 'Đặt 0.3–0.8 cho vùng đất sỏi; đặt 0 nếu không muốn sinh đá cuội.',
    logicDetail: 'Sinh InstancedMesh đá cuội không có collider (chỉ trang trí nhẹ GPU) theo PRNG tất định.',
    example: '0.5 = vài viên cuội rải rác tự nhiên; 0 = tắt hoàn toàn.',
  },
  terrainPebbleScaleRange: {
    shortHint: 'Kích thước nhỏ nhất – lớn nhất của từng viên đá cuội (m).',
    usage: 'Nên giữ nhỏ (0.08–0.35m) để làm chi tiết mặt đất mà không gây nhầm với tảng đá có va chạm.',
    logicDetail: 'Roll kích thước mỗi instance đá cuội ngẫu nhiên tất định trong [pebbleScaleMin, pebbleScaleMax].',
    example: 'Min 0.10m, Max 0.28m.',
  },
  terrainWaterFlowSpeed: {
    shortHint: 'Tốc độ trôi của dòng nước và vân gợn sóng.',
    usage: 'Đặt 0.2–0.6 cho hồ tĩnh lặng; 1.0–2.2 cho suối chảy xiết.',
    logicDetail: 'Nhân vào tốc độ trượt UV của Water Shader theo thời gian thực.',
    example: 'Hồ Làng: 0.35; Sông Lớn: 1.2.',
  },
  terrainWaterFoamWidth: {
    shortHint: 'Độ rộng dải bọt trắng gợn sóng dọc theo mép bờ nước.',
    usage: 'Đặt 0.08–0.22 để tạo viền sóng trắng tự nhiên nơi nước tiếp giáp bờ cát/đá.',
    logicDetail: 'So sánh khoảng cách SDF tới bờ với foamWidth trong Water Fragment Shader để pha màu bọt trắng.',
    example: '0.15 = viền bọt sóng nhẹ dọc bờ sông.',
  },
  terrainWaterOpacity: {
    shortHint: 'Độ đục / trong suốt của mặt nước (0.2 = trong veo thấy đáy, 1.0 = đục hoàn toàn).',
    usage: 'Đặt 0.65–0.85 cho nước suối trong; 0.9–1.0 cho đầm lầy hoặc vực nước sâu.',
    logicDetail: 'Truyền vào kênh alpha của Water Shader.',
    example: '0.78 = nhìn thấy mờ mờ nền cát dưới đáy nước nông.',
  },
  terrainWaterShimmer: {
    shortHint: 'Cường độ ánh nắng lấp lánh phản chiếu trên mặt nước.',
    usage: 'Đặt 0.4–0.9 cho hồ nắng đẹp; giảm về 0.1–0.2 cho đầm lầy u tối.',
    logicDetail: 'Điều khiển độ sáng specular highlight chạy theo sóng trên bề mặt nước.',
    example: '0.7 = mặt nước lấp lánh rực rỡ dưới nắng.',
  },

  // =========================================================================
  // 6. ADMIN SKINS TAB (Ngoại Hình 3D / Skins)
  // =========================================================================
  skinScale: {
    shortHint: 'Hệ số phóng to/thu nhỏ model 3D của Skin này khi xuất hiện trong game.',
    usage: 'Chỉnh khi model .glb xuất từ Blender bị quá to hoặc quá nhỏ so với tỉ lệ chuẩn 1 unit = 1m.',
    logicDetail: 'Lưu kèm phiên bản Skin và áp dụng trực tiếp lên Root group của model khi render trong game.',
    example: 'Model hơi nhỏ → đặt 1.25; model quá cao → đặt 0.8.',
  },
  skinOffsetY: {
    shortHint: 'Dịch chuyển độ cao theo trục Y (m) để chân model chạm khít mặt đất.',
    usage: 'Tăng số dương nếu chân model bị chìm xuống đất; giảm số âm nếu model bị bay lơ lửng.',
    logicDetail: 'Cộng trực tiếp vào position.y của mesh con bên trong entity (không làm lệch collider vật lý).',
    example: 'Chân chìm 10cm → đặt +0.10; bay cao 15cm → đặt -0.15.',
  },
  skinRotationY: {
    shortHint: 'Góc xoay quanh trục đứng Y (radian hoặc độ) để mặt model hướng về phía trước (+Z).',
    usage: 'Nếu nhân vật/vũ khí bị quay ngược lưng hoặc quay ngang, xoay 180° (π) hoặc ±90° để chỉnh thẳng.',
    logicDetail: 'Áp dụng rotation.y cố định lên model con để đồng bộ hướng mặt với hướng di chuyển (+Z) của game.',
    example: 'Model quay ngược → đặt 3.14 (180°).',
  },
  skinGlbFile: {
    shortHint: 'Chọn file 3D định dạng .glb (tối đa 5MB) để tạo phiên bản Skin mới.',
    usage: 'Xuất file .glb đã nhúng texture từ Blender (khuyến nghị nén Draco/Meshopt) rồi chọn tải lên.',
    logicDetail: 'Server phân tích header GLB (số tam giác, tên animation clips), lưu SHA-256 vào Blob Storage và tạo bản ghi version mới.',
    example: 'warden_knight_v2.glb (1.6MB, có các clip Idle, Run, Attack).',
  },
  skinVersionLabel: {
    shortHint: 'Tên gợi nhớ cho phiên bản Skin này để dễ phân biệt và khôi phục (rollback).',
    usage: 'Đặt tên có phiên bản hoặc phong cách để dễ chọn lại trong lịch sử Skin.',
    logicDetail: 'Lưu làm nhãn hiển thị trong danh sách lịch sử phiên bản của slot Skin này.',
    example: 'Giáp Ánh Sáng v2 (Đã sửa cánh tay).',
  },
  skinActivateOnUpload: {
    shortHint: 'Tự động kích hoạt phiên bản vừa tải lên làm Skin đang dùng ngay lập tức.',
    usage: 'Bật nếu muốn áp dụng luôn vào game; tắt nếu chỉ muốn tải lên lưu kho để xem trước rồi mới bật sau.',
    logicDetail: 'Nếu bật, server đặt active_version_id sang bản mới và phát sự kiện WebSocket cập nhật Live tới các client.',
    example: 'Bật khi đã kiểm tra kỹ model; tắt khi đang upload thử nghiệm nhiều phiên bản.',
  },

  // =========================================================================
  // 7. ADMIN WORLD MAP TAB (Bản Đồ Đa Vùng, Giới Hạn & Sông Hồ)
  // =========================================================================
  regionEnabled: {
    shortHint: 'Bật/tắt vùng đất này trên bản đồ thế giới.',
    usage: 'Bỏ tick để tạm ẩn một vùng đang thiết kế dở mà không cần xóa dữ liệu của nó.',
    logicDetail: 'Vùng bị tắt sẽ không được bake vào bản đồ biome, không sinh quái/asset và không hiện trên World Map.',
    example: 'Tắt vùng "Đầm Lầy Độc" khi chưa thiết kế xong Boss.',
  },
  regionName: {
    shortHint: 'Tên hiển thị song ngữ (VI / EN) của vùng đất trên Bản đồ & thông báo vào vùng.',
    usage: 'Đặt tên ngắn gọn, ấn tượng cho từng vùng địa lý.',
    logicDetail: 'Hiện trên World Map (tự ẩn/hiện theo mức zoom), Minimap và banner khi người chơi bước qua ranh giới vùng.',
    example: 'VI: "Đồng Cỏ Khởi Nguyên" | EN: "Meadow\'s Edge".',
  },
  regionSubtitle: {
    shortHint: 'Mô tả ngắn 1 dòng xuất hiện dưới tên vùng khi bước vào hoặc xem trên World Map.',
    usage: 'Gợi ý bầu không khí hoặc mức độ nguy hiểm của vùng đất.',
    logicDetail: 'Hiển thị kèm tên vùng trong banner khám phá vùng mới và tooltip World Map.',
    example: 'VI: "Thảo nguyên yên bình cho lữ khách mới" | EN: "Peaceful plains for new travelers".',
  },
  regionShape: {
    shortHint: 'Hình dáng hình học cơ bản của vùng đất (Hình tròn / Elip / Chữ nhật bo góc).',
    usage: 'Chọn CIRCLE cho vùng đối xứng, ELLIPSE cho thung lũng dài, ROUNDED_RECT cho cao nguyên/thành cổ.',
    logicDetail: 'Dùng trong hàm SDF đa vùng (BiomeSampler) để tính khoảng cách từ mọi tọa độ (X, Z) tới biên vùng.',
    example: 'Làng trung tâm → CIRCLE; Bờ biển dài phía Đông → ELLIPSE.',
  },
  regionCenter: {
    shortHint: 'Tọa độ tâm (X, Z) của vùng đất tính theo mét trên mặt phẳng thế giới.',
    usage: 'Có thể nhập số trực tiếp hoặc kéo thả trực tiếp trên bản đồ 2D bên trái.',
    logicDetail: 'Tâm thế giới là (0, 0). Mọi công thức SDF, đặt Boss và đường biên vùng đều xoay quanh (centerX, centerZ).',
    example: 'Vùng trung tâm: X = 0, Z = 0; Vùng phía Bắc: X = 0, Z = -180.',
  },
  regionSize: {
    shortHint: 'Kích thước phủ rộng theo trục X (width) và trục Z (height) tính bằng mét.',
    usage: 'Tăng width/height để mở rộng diện tích vùng; giữ cân đối với bán kính tổng thế giới (soloHalfSize).',
    logicDetail: 'Với hình tròn/elip, bán kính lần lượt là width/2 và height/2; kết hợp blendWidth để hòa trộn mượt với vùng lân cận.',
    example: 'Width 220m × Height 180m cho một vùng rừng lớn.',
  },
  regionBlendWidth: {
    shortHint: 'Độ rộng dải chuyển tiếp (m) hòa trộn nền đất, bầu trời và sương mù ở đường biên.',
    usage: 'Đặt 20–45m để bước từ cỏ sang tuyết/sa mạc chuyển màu cực mượt; đặt nhỏ (8–12m) nếu muốn ranh giới rõ.',
    logicDetail: 'BiomeTextureBaker dùng blendWidth để tính trọng số alpha chuyển mượt giữa 2 vùng lân cận trên CPU/GPU.',
    example: 'Đặt 30m → trong 30m giáp ranh, cỏ xanh nhạt dần rồi chuyển êm sang cát vàng.',
  },
  regionRotationDeg: {
    shortHint: 'Góc xoay của vùng đất quanh tâm (0° – 360°), hữu ích cho hình Elip / Chữ nhật.',
    usage: 'Xoay vùng elip nằm chéo theo hướng sông hoặc dãy núi cho bản đồ trông tự nhiên hơn.',
    logicDetail: 'Áp dụng ma trận xoay 2D ngược lên tọa độ (X, Z) trước khi tính SDF hình học.',
    example: 'Đặt 35° để dải sa mạc chạy chéo Đông Bắc – Tây Nam.',
  },
  regionWaypoint: {
    shortHint: 'Vị trí (X, Z) và màu sắc của Cổng Dịch Chuyển / Mốc Đường Mòn của vùng.',
    usage: 'Đặt trên nền đất khô ráo, không đè lên sông/hồ để hệ thống tự nối đường mòn và cho phép dịch chuyển an toàn.',
    logicDetail: 'Các vùng được nối với nhau bằng mạng lưới đường mòn tự động đi qua Waypoint, đồng thời làm điểm đáp khi dịch chuyển nhanh.',
    example: 'Waypoint X = 12, Z = -140, màu #38bdf8.',
  },
  regionGroundMaterial: {
    shortHint: 'Vật liệu nền đất 3D/PBR (.glb hoặc Preset) phủ lên vùng này.',
    usage: 'Chọn một vật liệu loại GROUND đã tạo ở tab "Vật Liệu Địa Hình".',
    logicDetail: 'Override màu/hoa văn đất mặc định bằng PBR texture đã bake từ vật liệu được chọn.',
    example: 'Chọn "Cỏ Đồng Nội" cho vùng đầu, "Tuyết Cổ Đại" cho vùng phía Bắc.',
  },
  regionGroundCover: {
    shortHint: 'Lớp phủ thảm cỏ đung đưa & đá cuội 3D (InstancedMesh) mọc trên vùng này.',
    usage: 'Chọn vật liệu loại GROUND_COVER hoặc để trống nếu vùng là cát/đá trơn không có cỏ.',
    logicDetail: 'InteractiveGrass chỉ sinh instanced cỏ/cuội tại những tọa độ có trọng số thuộc vùng gắn groundCoverId này.',
    example: 'Đồng Cỏ → cover_meadow_grass; Sa Mạc → Để trống (Không có cỏ).',
  },
  regionThemeColors: {
    shortHint: 'Bảng màu khí quyển & ánh sáng 3D (Đất, Tán cây, Sương mù, Bầu trời, Ánh nắng).',
    usage: 'Phối màu hài hòa để mỗi vùng mang bản sắc thị giác riêng khi người chơi đặt chân tới.',
    logicDetail:
      'LightingAndSky lerp mượt màu bầu trời, sương mù và ánh nắng theo trọng số biome hiện tại; FoliageTint nhuộm màu các cây có bật foliageTintable.',
    example: 'Vùng Rừng Chạng Vạng: Bầu trời #312e81, Sương mù #4c1d95, Tán cây #065f46.',
  },
  regionLevelRange: {
    shortHint: 'Khoảng cấp độ khuyến nghị (Lv Min – Lv Max) cho quái sinh trong vùng này.',
    usage: 'Đặt tăng dần từ vùng khởi đầu (Lv 1–3) tới vùng biên giới/Boss (Lv 8–15).',
    logicDetail: 'Quái spawn trong vùng sẽ nhận cấp độ trong đoạn [levelMin, levelMax] (trừ khi rule riêng ghi đè), hiển thị trên World Map để cảnh báo người chơi.',
    example: 'Đồng Cỏ: Lv 1–3; Rừng Sâu: Lv 4–7; Đỉnh Hư Không: Lv 10–15.',
  },
  regionIsSafeZone: {
    shortHint: 'Đánh dấu Vùng An Toàn (Làng / Trại) — chặn hoàn toàn quái spawn bên trong.',
    usage: 'Bật cho khu vực Làng Khởi Nguyên hoặc trạm hồi phục để người chơi đứng mua sắm/rèn đồ an toàn.',
    logicDetail: 'Hệ thống spawn quái (Solo & Server RoomSim) tự loại bỏ mọi tọa độ rơi vào vùng có isSafeZone === true.',
    example: 'Làng Ánh Sáng: Bật; Rừng Sói: Tắt.',
  },
  regionHasBossArena: {
    shortHint: 'Cho phép vùng này chứa Đấu Trường Boss và hiện biểu tượng Boss trên Bản đồ.',
    usage: 'Bật nếu vùng có cấu hình Boss Spawn trong danh sách bên dưới.',
    logicDetail: 'Hiển thị biểu tượng đầu lâu/Boss trên World Map và kích hoạt ranh giới đấu trường khi giao tranh Boss.',
    example: 'Bật cho các vùng có Đấu Trường Boss (Thánh Địa Cổ Đại).',
  },
  worldBoundsSolo: {
    shortHint: 'Bán kính bản đồ (half-size, mét) khi chơi Solo — tổng chiều ngang = 2 × giá trị này.',
    usage: 'Đặt 300–450m cho thế giới mở vừa đủ rộng; quá lớn sẽ làm đường đi giữa các vùng xa hơn.',
    logicDetail: 'Giới hạn tọa độ di chuyển [-soloHalfSize, +soloHalfSize] trên cả trục X và Z trong chế độ Solo.',
    example: '360m → bản đồ vuông 720m × 720m.',
  },
  worldBoundsCoopBase: {
    shortHint: 'Bán kính bản đồ cơ bản (m) cho phòng Co-op 1 người trước khi cộng mở rộng.',
    usage: 'Thường đặt bằng Bán kính Solo để trải nghiệm thế giới mở nhất quán.',
    logicDetail: 'Bán kính Co-op thực tế = coopBaseHalfSize + (số người - 1) × coopHalfSizePerPlayer.',
    example: '360m → phòng 1 người rộng 720×720m.',
  },
  worldBoundsCoopPerPlayer: {
    shortHint: 'Số mét bán kính mở rộng thêm cho mỗi đồng đội tham gia phòng Co-op.',
    usage: 'Đặt 0 nếu muốn giữ nguyên bố cục vùng cố định; đặt 15–30m nếu muốn map thoáng hơn khi đông người.',
    logicDetail: 'Tự động tính lại khi bắt đầu trận Co-op dựa trên số lượng người chơi trong phòng.',
    example: 'Đặt 20m → phòng 4 người rộng hơn +60m bán kính so với 1 người.',
  },
  worldBoundsBlendWidth: {
    shortHint: 'Độ mềm viền chuyển tiếp mặc định (m) dùng cho vùng mới tạo.',
    usage: 'Đặt 24–36m làm chuẩn chuyển cảnh mượt giữa các vùng.',
    logicDetail: 'Dùng làm giá trị fallback khi một vùng không khai báo blendWidth riêng.',
    example: 'Đặt 28m.',
  },
  worldBoundsBlendNoise: {
    shortHint: 'Độ gợn hữu cơ (Simplex Noise) làm cong tự nhiên ranh giới giữa các vùng.',
    usage: 'Đặt 0 nếu muốn đường biên hình học thẳng tắp; đặt 0.015–0.04 để viền vùng uốn lượn như địa hình thật.',
    logicDetail: 'BiomeTextureBaker cộng nhiễu Simplex Noise theo tỉ lệ này vào trường khoảng cách SDF trước khi bake texture.',
    example: '0.025 = đường biên uốn lượn tự nhiên như rừng gặp thảo nguyên.',
  },
  waterAnimEnabled: {
    shortHint: 'Bật/tắt toàn bộ hoạt ảnh dòng chảy và gợn sóng trên sông hồ.',
    usage: 'Giữ bật để mặt nước sống động; chỉ tắt nếu muốn phong cách tĩnh hoặc debug shader.',
    logicDetail: 'Điều khiển cờ cập nhật uniform uTime của Water Shader.',
    example: 'Bật (mặc định).',
  },
  waterAnimFlowSpeed: {
    shortHint: 'Hệ số tốc độ dòng chảy chung cho toàn bộ sông hồ (0 – 3).',
    usage: 'Đặt 0.8–1.2 cho nhịp chảy tự nhiên; tăng lên 2.0+ cho sông chảy mạnh.',
    logicDetail: 'Nhân vào tốc độ trượt sóng của Water Shader toàn bản đồ.',
    example: '1.0 = chuẩn; 0.4 = nước êm đềm.',
  },
  waterAnimWaveScale: {
    shortHint: 'Mật độ/tần số vân sóng trên mặt nước (0.3 – 3).',
    usage: 'Số nhỏ tạo sóng lớn thưa; số lớn tạo nhiều gợn sóng lăn tăn dày hơn.',
    logicDetail: 'Nhân vào tọa độ UV lấy mẫu nhiễu sóng trong Water Shader.',
    example: '1.2 = gợn sóng nhỏ tự nhiên trên sông suối.',
  },
  waterAnimShimmer: {
    shortHint: 'Độ lấp lánh phản chiếu ánh sáng mặt trời trên mặt nước (0 – 1.5).',
    usage: 'Đặt 0.5–1.0 cho mặt nước sáng đẹp; giảm thấp nếu thấy chói.',
    logicDetail: 'Hệ số cường độ phản xạ specular trên bề mặt nước.',
    example: '0.75 = lấp lánh vừa phải.',
  },
  waterAnimFoamWidth: {
    shortHint: 'Độ dày viền bọt sóng ven bờ chung cho toàn bộ sông hồ (0 – 0.35).',
    usage: 'Đặt 0.1–0.2 cho viền sóng rõ ràng ven bờ.',
    logicDetail: 'Kiểm soát ngưỡng SDF vẽ bọt trắng dọc bờ sông và hồ.',
    example: '0.14 = viền bọt trắng mỏng đẹp mắt.',
  },
  waterAnimDeepOpacity: {
    shortHint: 'Độ đục của nước ở khu vực sâu (0.4 – 1.0).',
    usage: 'Đặt 0.85–0.96 để vùng nước sâu có cảm giác thăm thẳm, khó thấy đáy.',
    logicDetail: 'Alpha pha màu tại tâm sông/hồ sâu (depth === DEEP).',
    example: '0.92 = nước sâu xanh thẫm gần như không thấy đáy.',
  },
  waterAnimShallowOpacity: {
    shortHint: 'Độ đục của nước ở vùng nước nông có thể lội qua (0.3 – 0.95).',
    usage: 'Đặt 0.55–0.75 để người chơi dễ phân biệt bằng mắt thường đoạn suối nông lội qua được.',
    logicDetail: 'Alpha pha màu cho nước nông (SHALLOW) và vùng sát mép bờ.',
    example: '0.68 = trong nhẹ, nhìn thấy đáy cát sỏi bên dưới.',
  },
  waterBodyName: {
    shortHint: 'Tên con sông hoặc hồ nước để dễ quản lý và hiển thị chú thích.',
    usage: 'Đặt tên gợi nhớ vị trí địa lý trên bản đồ.',
    logicDetail: 'Hiển thị trong danh sách quản lý sông/hồ ở Admin và dữ liệu bản đồ.',
    example: 'Sông Bạc, Hồ Trăng Khuyết.',
  },
  waterBodyDepth: {
    shortHint: 'Phân loại độ sâu: SHALLOW (Nông — lội qua được) hoặc DEEP (Sâu — chặn đi qua, cần cầu).',
    usage: 'Chọn SHALLOW cho suối nhỏ đi bộ qua được; chọn DEEP cho sông lớn/hồ sâu để tự động bắc cầu qua đường mòn.',
    logicDetail:
      'WorldPhysicalRules chặn nhân vật đi vào vùng DEEP (trừ khi đi trên cầu) và tự đẩy vật phẩm rớt từ nước sâu lên bờ khô gần nhất.',
    example: 'Sông lớn chia cắt 2 vùng → DEEP (tự có cầu gỗ bắc qua đường mòn).',
  },
  waterBodySize: {
    shortHint: 'Độ rộng dòng sông (width) hoặc bán kính X/Z của hồ nước tính bằng mét.',
    usage: 'Đặt 8–16m cho suối nhỏ, 18–32m cho sông lớn, 25–60m cho hồ nước.',
    logicDetail: 'Quyết định kích thước hình học SDF của mặt nước, collider chặn nước sâu và chiều dài nhịp cầu.',
    example: 'Sông rộng 18m; Hồ bầu dục bán kính X = 35m, Z = 24m.',
  },
  waterBodySlowFactor: {
    shortHint: 'Hệ số tốc độ di chuyển khi nhân vật lội trong nước nông (0.3 – 1.0×).',
    usage: 'Đặt 0.65–0.8 để tạo cảm giác lội nước bị cản chân; đặt 1.0 nếu không muốn làm chậm.',
    logicDetail: 'Nhân trực tiếp vào tốc độ di chuyển của nhân vật khi đứng trong vùng nước SHALLOW.',
    example: '0.72× → lội suối chậm hơn 28% so với chạy trên bờ.',
  },
  waterBodyWaterMat: {
    shortHint: 'Vật liệu mặt nước riêng cho con sông/hồ này (để trống = dùng mặc định).',
    usage: 'Chọn vật liệu loại WATER khác nhau cho từng vùng (ví dụ nước trong xanh ở đồng cỏ, nước độc tím ở đầm lầy).',
    logicDetail: 'Ghi đè màu sắc và thông số shader riêng cho sông/hồ này.',
    example: 'Hồ Độc → water_swamp_toxic.',
  },
  waterBodyBankMat: {
    shortHint: 'Vật liệu bờ sông/hồ riêng (để trống = dùng bờ mặc định toàn bản đồ).',
    usage: 'Chọn vật liệu loại BANK phù hợp với vùng xung quanh (bờ tuyết, bờ đá, bờ cát).',
    logicDetail: 'Ghi đè texture dải bờ chạy dọc theo riêng con sông/hồ này.',
    example: 'Hồ Băng → bank_snow_ice.',
  },

  // =========================================================================
  // 8. REMAINING SUB-FIELDS IN MAP ASSETS, CREATURES & SKILLS TABS
  // =========================================================================
  mapAssetModelSource: {
    shortHint: 'Chọn model 3D built-in hoặc tải file .glb tùy chỉnh (tối đa 5MB) cho công trình/vật thể.',
    usage: 'Tải lên file .glb từ Blender (1 unit = 1m, Y=0 chạm đất) hoặc chọn mẫu có sẵn trong dropdown.',
    logicDetail: 'Server tự trích xuất số tam giác, kích thước và danh sách AnimationClip trong file .glb; client tải qua Blob Storage có cache LRU.',
    example: 'Tải ancient_shrine.glb (2.1MB) hoặc chọn mẫu /models/tree_oak.glb.',
  },
  mapAssetStationServices: {
    shortHint: 'Chọn các dịch vụ người chơi có thể mở khi tương tác [E] với Trạm này.',
    usage: 'Tick 1 hoặc nhiều dịch vụ (Cửa Hàng, Quy Đổi Ma Thạch, Bàn Rèn Cường Hóa, Sửa Vũ Khí).',
    logicDetail: 'Khi người chơi bấm [E] gần Trạm, game mở giao diện với đúng các tab dịch vụ đã tick (100% data-driven).',
    example: 'Trạm Lò Rèn: tick FORGE + REPAIR; Trạm Thương Nhân: tick SHOP + EXCHANGE.',
  },
  mapAssetFoliageTintable: {
    shortHint: 'Cho phép nhuộm nhẹ màu tán lá/vật thể theo màu chủ đề (foliageTint) của từng vùng.',
    usage: 'Bật cho cây cối, bụi rậm để cùng 1 model cây tự đổi sắc xanh/thu/tuyết theo vùng; tắt cho nhà cửa, tượng đá.',
    logicDetail: 'DynamicMapAssetsRenderer nhân màu material lá với region.theme.foliageTint tại vị trí đặt vật thể.',
    example: 'Cây Sồi: Bật; Đền Thờ Đá & Trạm Cửa Hàng: Tắt.',
  },
  mapAssetRandomRotationY: {
    shortHint: 'Tự động xoay ngẫu nhiên 0°–360° quanh trục đứng khi sinh rải rác trên map.',
    usage: 'Bật cho cây, đá, bụi cỏ để cảnh quan tự nhiên; tắt cho cổng, tượng hoặc công trình cần quay đúng hướng.',
    logicDetail: 'Dùng PRNG tất định mulberry32 xoay góc Y theo từng điểm spawn (Server & mọi Client thấy góc giống nhau).',
    example: 'Tảng đá & Cây thông: Bật; Cổng Dịch Chuyển: Tắt.',
  },
  mapAssetCastShadow: {
    shortHint: 'Bật đổ bóng 3D xuống mặt đất dưới ánh nắng mặt trời.',
    usage: 'Bật cho cây lớn, nhà cửa, trụ đá; tắt cho cỏ nhỏ/hoa/sỏi để tiết kiệm hiệu năng GPU mobile.',
    logicDetail: 'Thiết lập thuộc tính castShadow trên InstancedMesh / Mesh của asset.',
    example: 'Cây cổ thụ: Bật; Bụi hoa nhỏ: Tắt.',
  },
  mapAssetVfxPreset: {
    shortHint: 'Kiểu hiệu ứng hạt 3D tỏa ra liên tục từ vật thể (lửa trại, đom đóm, ma thuật...).',
    usage: 'Chọn preset phù hợp hoặc NONE để tắt hiệu ứng tự thân.',
    logicDetail: 'Render bằng AmbientVfxRig gắn trên vật thể (không tốn CPU allocation mỗi frame).',
    example: 'Đuốc Cố Định → FIRE_EMBERS; Đền Thờ → LIGHT_SPARKLES.',
  },
  mapAssetVfxColor: {
    shortHint: 'Màu sắc chính của hạt hiệu ứng tự thân.',
    usage: 'Chọn màu nổi bật hợp với bầu không khí của công trình/cây.',
    logicDetail: 'Truyền trực tiếp vào màu vật liệu của AmbientVfxRig.',
    example: '#fb923c (cam lửa trại) hoặc #38bdf8 (xanh ma thuật).',
  },
  mapAssetVfxRadius: {
    shortHint: 'Bán kính (m) vùng hạt hiệu ứng bay tỏa quanh vật thể.',
    usage: 'Đặt 0.8–1.5m cho vật nhỏ; 2.5–4.5m cho Đền Thờ hoặc cây cổ thụ lớn.',
    logicDetail: 'Xác định khoảng phân bố vị trí hạt xung quanh tâm vật thể.',
    example: '2.2m cho vòng sáng quanh Đền Thờ.',
  },
  mapAssetVfxIntensitySpeed: {
    shortHint: 'Cường độ mật độ/độ sáng hạt và tốc độ chuyển động của hiệu ứng.',
    usage: 'Đặt 1.0 làm chuẩn; tăng lên 1.5–2.0 nếu muốn hiệu ứng rực rỡ, nhanh hơn.',
    logicDetail: 'Nhân vào số lượng/độ sáng hạt và tốc độ bay lên/xoay vòng trong AmbientVfxRig.',
    example: 'Cường độ 1.2, Tốc độ 1.0.',
  },
  mapAssetPlayerFxPreset: {
    shortHint: 'Hiệu ứng 3D xuất hiện trên người chơi khi chạm/tương tác với vật thể này.',
    usage: 'Chọn hiệu ứng hồi máu, tăng tốc, trúng độc hoặc ánh sáng phù hợp với hành vi vật thể.',
    logicDetail: 'Kích hoạt VFX bám theo nhân vật trong durationSec giây ngay khi tương tác thành công.',
    example: 'Suối Hồi Máu → HEAL_AURA; Nấm Độc → POISON_CLOUD.',
  },
  mapAssetPlayerFxColor: {
    shortHint: 'Màu sắc của hiệu ứng 3D hiện lên nhân vật.',
    usage: 'Chọn xanh lá cho hồi máu, đỏ/tím cho sát thương/độc, vàng cho buff.',
    logicDetail: 'Tô màu vòng sáng/hạt hiệu ứng sinh ra trên Player.',
    example: '#4ade80 (xanh hồi phục), #a855f7 (tím trúng độc).',
  },
  mapAssetPlayerFxBodyAnim: {
    shortHint: 'Phản ứng hoạt ảnh cơ thể của nhân vật khi bị tác động (ví dụ: giật lùi, giơ tay, choáng).',
    usage: 'Chọn phản ứng trực quan phù hợp để người chơi cảm nhận rõ tương tác.',
    logicDetail: 'Kích hoạt trạng thái animation ngắn trên WardenModel khi hiệu ứng áp dụng lên Player.',
    example: 'Bụi gai → HIT_RECOIL; Đền ban phước → CELEBRATE.',
  },
  mapAssetPlayerFxDurationIntensity: {
    shortHint: 'Thời lượng hiệu ứng bám trên nhân vật (giây) và mức cường độ hiển thị.',
    usage: 'Đặt 1.5–4 giây cho hiệu ứng tức thời; 5–10 giây cho buff/debuff kéo dài.',
    logicDetail: 'Hiệu ứng tự biến mất sau durationSec giây với độ sáng/kích thước nhân theo intensity.',
    example: 'Thời lượng 2.5s, Cường độ 1.0.',
  },
  mapAssetAllowOnRoad: {
    shortHint: 'Cho phép vật thể này được sinh ngay trên Đường Mòn nối các vùng.',
    usage: 'Tắt cho cây lớn/đá to để không chắn lối đi trên đường mòn; bật cho lá rụng, cột đèn ven đường.',
    logicDetail: 'Bộ sinh procedural kiểm tra khoảng cách tới đường mòn trước khi đặt; nếu tắt sẽ bỏ qua điểm nằm trên đường.',
    example: 'Cây cổ thụ: Tắt; Biển chỉ đường/Lá rơi: Bật.',
  },
  mapAssetAllowNearWater: {
    shortHint: 'Cho phép vật thể mọc sát mép nước / bãi bồi ven sông hồ.',
    usage: 'Bật cho lau sậy, đá bờ suối, cầu cảng; tắt cho nhà cửa, cây rừng khô.',
    logicDetail: 'Bỏ qua kiểm tra khoảng cách an toàn tối thiểu tới bờ nước khi sinh procedural.',
    example: 'Khóm lau sậy & Đá rêu: Bật; Lều trại: Tắt.',
  },
  mapAssetShowOnMinimap: {
    shortHint: 'Hiển thị chấm/biểu tượng mốc của vật thể này trên Minimap góc màn hình.',
    usage: 'Chỉ bật cho công trình quan trọng (Trạm Cửa Hàng, Lò Rèn, Đền Thờ, Rương); tắt cho cây/đá để tránh rối Minimap.',
    logicDetail: 'HUD Minimap lọc các thực thể động có placement.showOnMinimap === true để vẽ icon.',
    example: 'Trạm Thương Nhân & Rương Kho Báu: Bật; Cây thông: Tắt.',
  },
  creatureModelSource: {
    shortHint: 'Chọn model 3D built-in hoặc tải file .glb có xương/animation (<= 5MB) cho Quái/Boss.',
    usage: 'Xuất model đã rig (CreatureRig/HumanoidRig, mặt quay +Z, chân ở Y=0) rồi tải lên để tự quét toàn bộ AnimationClip.',
    logicDetail: 'Server đọc header GLB để liệt kê toàn bộ clip có sẵn; client dùng SkeletonUtils.clone() để nhiều con quái chạy hoạt ảnh độc lập.',
    example: 'shadow_wolf_v2.glb (có các clip Idle, Walk, Run, Bite, Death).',
  },
  creatureVfxSubfields: {
    shortHint: 'Kiểu hạt hào quang, màu sắc và bán kính tỏa quanh thân Quái/Boss.',
    usage: 'Gắn hào quang lửa/băng/hư không cho quái Tinh Anh hoặc Boss để dễ nhận diện từ xa.',
    logicDetail: 'Render qua AmbientVfxRig gắn lên entity Quái/Boss theo đúng bán kính (m) đã chọn.',
    example: 'Boss Hư Không: VOID_WISPS, màu #c084fc, bán kính 2.5m.',
  },
  creatureCombatColors: {
    shortHint: 'Màu chớp khi trúng đòn, màu vùng cảnh báo chiêu (Telegraph) và hào quang Cuồng Nộ (Phase 2).',
    usage: 'Chọn màu tương phản rõ trên nền đất để người chơi đọc chiêu kịp thời.',
    logicDetail: 'Áp dụng cho hiệu ứng nháy sáng khi bị đánh, màu mặc định của Telegraph 3D và vòng khí thế khi Boss nổi giận.',
    example: 'Trúng đòn #ffffff, Cảnh báo #ef4444, Cuồng nộ #f97316.',
  },
  creatureBossSkillToggle: {
    shortHint: 'Bật/tắt việc đưa kỹ năng nhúng từ model này vào bộ chiêu thức của Boss.',
    usage: 'Tick chọn các clip kỹ năng muốn Boss sử dụng trong chiến đấu.',
    logicDetail: 'Thêm hoặc gỡ skillId tương ứng khỏi danh sách skills.bossSkillSlots mà Boss AI xoay vòng tung chiêu.',
    example: 'Tick chọn "Slam_Heavy" và "Spin_Attack" để Boss dùng cả 2 chiêu.',
  },
  creatureBossPhaseThreshold: {
    shortHint: 'Ngưỡng % HP kích hoạt chuyển sang Giai Đoạn (Phase) này (0.05 – 0.99).',
    usage: 'Nhập theo thứ tự giảm dần (ví dụ Phase 2: 0.65 = 65% HP, Phase 3: 0.30 = 30% HP).',
    logicDetail: 'Ngay khi HP hiện tại / Max HP tụt xuống <= hpThreshold, Boss chuyển Phase, phát hiệu ứng và tung chiêu mở màn (nếu có).',
    example: '0.50 → Boss vào Phase 2 Cuồng Nộ khi còn dưới 50% máu.',
  },
  creatureBossPhaseAtkMult: {
    shortHint: 'Hệ số nhân sát thương của Boss khi đang ở Phase này (×).',
    usage: 'Đặt 1.0 ở Phase 1, tăng lên 1.25–1.5 ở Phase 2/3 để tăng độ kịch tính.',
    logicDetail: 'Nhân trực tiếp vào sát thương đòn đánh thường và mọi kỹ năng Boss tung ra trong Phase đó.',
    example: 'Phase 2 đặt 1.3× → mọi chiêu của Boss đau hơn 30%.',
  },
  creatureBossPhaseSpeedMult: {
    shortHint: 'Hệ số nhân tốc độ di chuyển & nhịp tung chiêu của Boss ở Phase này (×).',
    usage: 'Đặt 1.15–1.35 cho Phase Cuồng Nộ để buộc người chơi phải dùng né [Space] linh hoạt.',
    logicDetail: 'Nhân vào tốc độ chạy đuổi và giảm khoảng nghỉ giữa các chiêu của Boss.',
    example: 'Phase 2 đặt 1.25× → Boss áp sát nhanh hơn 25%.',
  },
  creatureLootDrops: {
    shortHint: 'Danh sách Ma Thạch, Vũ Khí và Vật Phẩm có xác suất rớt ra khi hạ gục Quái/Boss này.',
    usage: 'Chọn vật phẩm, đặt tỉ lệ rớt (0–1, ví dụ 0.8 = 80%) và khoảng số lượng Min – Max mỗi lần rớt.',
    logicDetail:
      'Khi quái/Boss chết (cả Solo & Server RoomSim), engine duyệt từng dòng: roll Math.random() <= dropChance rồi sinh ngẫu nhiên từ minQty đến maxQty trên mặt đất (Shared FFA). Nếu để trống sẽ dùng bảng rớt mặc định.',
    example: 'Ma Thạch Rừng: tỉ lệ 0.85 (85%), Min 1, Max 2; Bình Máu: tỉ lệ 0.25 (25%), Min 1, Max 1.',
  },
  skillPhase2TargetCount: {
    shortHint: 'Số tâm điểm nổ / vũng sát thương được nâng cấp khi Boss ở Phase 2+.',
    usage: 'Đặt cao hơn Phase 1 (ví dụ từ 3 lên 5 điểm nổ) để tăng áp lực né tránh.',
    logicDetail: 'Khi Boss ở Phase >= 2, SkillExecutor ghi đè targetCount bằng giá trị này (nếu > 0).',
    example: 'Phase 1 thả 3 vòng nổ → Phase 2 đặt 5 vòng nổ liên tiếp.',
  },
  skillPhase2ProjectileCount: {
    shortHint: 'Số viên đạn bắn ra trong một loạt khi Boss ở Phase 2+.',
    usage: 'Tăng số tia đạn (ví dụ từ 3 tia lên 5 hoặc 7 tia quạt) ở giai đoạn cuồng nộ.',
    logicDetail: 'Ghi đè projectileCount khi Boss vào Phase >= 2.',
    example: 'Phase 1 bắn 3 cầu lửa → Phase 2 đặt 5 cầu lửa.',
  },
  skillPhase2Radius: {
    shortHint: 'Bán kính vùng sát thương / cảnh báo (m) khi Boss ở Phase 2+.',
    usage: 'Mở rộng nhẹ bán kính (+15%–30%) để chiêu Phase 2 uy lực hơn.',
    logicDetail: 'Ghi đè telegraphRadius và vùng hitbox gây sát thương khi Boss ở Phase >= 2.',
    example: 'Phase 1 bán kính 3.5m → Phase 2 đặt 4.8m.',
  },
  skillPhase2DamageMult: {
    shortHint: 'Hệ số sát thương (× Boss ATK) thay thế khi tung chiêu ở Phase 2+.',
    usage: 'Tăng hệ số sát thương để phạt nặng nếu người chơi không né được đòn Phase 2.',
    logicDetail: 'Ghi đè damageMult của kỹ năng khi Boss ở Phase >= 2.',
    example: 'Phase 1: 1.5× → Phase 2: 2.0×.',
  },
  skillPhase2CooldownMult: {
    shortHint: 'Hệ số rút ngắn thời gian hồi chiêu ở Phase 2+ (< 1.0 = hồi nhanh hơn).',
    usage: 'Đặt 0.7–0.85 để Boss tung chiêu dồn dập hơn ở Phase 2; đặt 1.0 để giữ nguyên.',
    logicDetail: 'Nhân vào cooldownSec của kỹ năng khi Boss ở Phase >= 2.',
    example: 'Đặt 0.75 → chiêu hồi 12 giây ở Phase 1 chỉ còn 9 giây ở Phase 2.',
  },
};
