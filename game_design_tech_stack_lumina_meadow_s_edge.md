# Lumina: Meadow's Edge — Technical Specification & AI Agent Blueprint

> **Mục đích tài liệu:** Bản đặc tả kỹ thuật đầy đủ (Game Design + Data Schema + Core Logic + Visual Specs) cho tựa game **Action RPG Stylized Low-poly 3D** chạy trên Web. Tài liệu được thiết kế để các AI Coding Agent (như **Google Antigravity**) có thể đọc hiểu, sinh cấu trúc dự án, tạo mesh Low-poly (procedural hoặc `.glb`) và code hoàn chỉnh hệ thống gameplay ngay lập tức.

---

## 1. Tổng quan Dự án & Tech Stack

### 1.1. Game Concept
* **Tên game:** *Lumina: Meadow's Edge*
* **Thể loại:** Isometric Action RPG (ARPG)
* **Phong cách:** Stylized Low-poly 3D, ánh sáng ấm, thảm cỏ tương tác, hiệu ứng đổ bóng mềm.
* **Vòng lặp cốt lõi:** Khám phá *Meadow Road* $\rightarrow$ Đánh quái nhận EXP & nhặt Vũ khí/Vật phẩm $\rightarrow$ Lên cấp & Trang bị đồ mạnh hơn $\rightarrow$ Đánh Boss *Ancient Forest Guardian* tại Đền Thờ để mở khóa chiến thắng.

### 1.2. Tech Stack (Bắt buộc)
* **Framework:** React 18+ & TypeScript (Strict mode), Build tool: **Vite**.
* **3D Engine:** `three`, `@react-three/fiber` (R3F), `@react-three/drei`.
* **Physics:** `@react-three/rapier` (xử lý va chạm, tường, hitbox/hurtbox, đẩy lùi).
* **State Management:** `zustand` (dùng `useStore.getState()` trong `useFrame` để không gây React re-render).
* **UI / HUD:** Tailwind CSS + `lucide-react` (icons).
* **Audio:** `howler` (hoặc Web Audio API procedural synth cho prototype không cần file ngoài).

---

## 2. Cấu trúc Dữ liệu Cốt lõi (TypeScript Interfaces)

Agent hãy tạo file `src/types/game.ts` với các interface chuẩn sau làm nền tảng cho toàn bộ game:

```typescript
export type Rarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
export type WeaponType = 'SWORD' | 'GREATSWORD' | 'BOW';
export type ItemType = 'WEAPON' | 'POTION' | 'EMBER';
export type PlayerState = 'IDLE' | 'MOVE' | 'ATTACK_MELEE' | 'ATTACK_BOW' | 'DODGE' | 'HURT' | 'DEAD';
export type EnemyState = 'IDLE' | 'PATROL' | 'CHASE' | 'TELEGRAPH' | 'ATTACK' | 'COOLDOWN' | 'HURT' | 'DEAD';

export interface WeaponData {
  id: string;
  name: string;
  type: WeaponType;
  rarity: Rarity;
  damageBonus: number;
  attackSpeedMultiplier: number; // 1.0 = bình thường, 1.2 = nhanh hơn 20%
  critChanceBonus: number;       // 0.05 = +5% chí mạng
  range: number;                 // Tầm đánh (m)
  colorHex: string;              // Màu sắc hiển thị trên mesh vũ khí & beam rơi đồ
}

export interface DroppedItem {
  id: string;
  position: [number, number, number];
  type: ItemType;
  weapon?: WeaponData;           // Nếu type === 'WEAPON'
  amount?: number;               // Số lượng (nếu là POTION hoặc EMBER)
  createdAt: number;
}

export interface PlayerStats {
  level: number;
  exp: number;
  expToNextLevel: number;
  maxHp: number;
  currentHp: number;
  baseAttack: number;
  defense: number;
  moveSpeed: number;
  critChance: number;            // Mặc định 0.1 (10%)
  critMultiplier: number;        // Mặc định 1.5 (150% sát thương)
  embers: number;                // Tiền tệ / điểm tích lũy
  potions: number;
  arrows: number;
  maxArrows: number;
  equippedMelee: WeaponData;
  equippedBow: WeaponData;
  inventory: WeaponData[];       // Túi đồ chứa vũ khí nhặt được
}
```

---

## 3. Chi tiết Nhân vật Chính (Warden) & Hệ thống Lên cấp

### 3.1. Mô tả Hình ảnh (Procedural Low-Poly Fallback)
Nếu chưa có file `player.glb`, Agent tự dựng nhân vật bằng nhóm primitive Low-poly (`flatShading: true`):
* **Thân & Áo choàng:** Hình nón cụt (`CylinderGeometry`) màu đỏ thẫm (`#b83227`), viền vàng.
* **Đầu & Mũ:** Hình cầu ít mặt (`IcosahedronGeometry`) màu da sáng + mũ trùm/khăn quàng đỏ che nửa mặt, mắt phát sáng trắng nhẹ (`emissive`).
* **Vũ khí trên tay:** Thanh kiếm/cung gắn vào `handSocket` bên phải, đổi màu và kích thước theo `equippedMelee.colorHex` và `type`.

### 3.2. Thông số Khởi đầu (Level 1) & Công thức Lên cấp
* **Chỉ số Level 1:**
  * `maxHp = 100`, `baseAttack = 15`, `defense = 2`, `moveSpeed = 6.0`, `potions = 2`, `arrows = 15`.
* **Công thức EXP cần để lên cấp $L + 1$:**
  $$\text{expToNextLevel}(L) = \lfloor 100 \times L^{1.5} \rfloor$$
* **Khi Lên cấp (`level += 1`):**
  * `maxHp += 20` và hồi đầy máu (`currentHp = maxHp`).
  * `baseAttack += 4`, `defense += 1`.
  * Kích hoạt hiệu ứng **Level Up VFX:** Vòng sáng vàng mở rộng dưới chân nhân vật + chữ nổi `"LEVEL UP!"` + âm thanh chuông sáng.

### 3.3. Logic Điều khiển & Chiến đấu
* **Di chuyển (`WASD` / Phím mũi tên):** Di chuyển theo hướng camera Isometric (xoay vector input $45^\circ$ cho khớp góc nhìn). Nhân vật xoay mượt (`lerp`) theo hướng di chuyển hoặc hướng chuột khi tấn công.
* **Đánh cận chiến (`Click trái`):**
  * Combo 3 nhịp (`Combo 1` $\rightarrow$ `Combo 2` $\rightarrow$ `Combo 3` sát thương $\times 1.4$).
  * Kích hoạt Hitbox phía trước nhân vật trong khoảng `0.1s` $\rightarrow$ `0.25s`.
* **Bắn cung (`Click phải` hoặc phím `E`):**
  * Tiêu tốn 1 mũi tên (mũi tên tự hồi 1 cái mỗi 4 giây nếu `< maxArrows`).
  * Bắn mũi tên bay theo hướng con trỏ chuột (Raycast xuống mặt phẳng $y = 0$).
* **Lộn né (`Space`):**
  * Lướt nhanh theo hướng di chuyển trong `0.25s` với tốc độ `moveSpeed * 2.2`.
  * Bật `isInvincible = true` (i-frames) trong suốt `0.25s`. Cooldown: `0.8s`.
* **Dùng bình máu (`Phím Q` hoặc `1`):** Hồi `40% maxHp`, trừ 1 `potions`.

### 3.4. Công thức Tính Sát thương
Khi tấn công trúng mục tiêu:
$$\text{RawDamage} = (\text{baseAttack} + \text{weapon.damageBonus}) \times \text{comboMultiplier}$$
$$\text{IsCrit} = \text{Math.random()} < (\text{critChance} + \text{weapon.critChanceBonus})$$
$$\text{FinalDamage} = \max\left(1, \lfloor (\text{RawDamage} \times (\text{IsCrit} ? 1.5 : 1.0)) - \text{target.defense} \rfloor\right)$$
* Hiển thị **Floating Damage Number** (số trắng cho đánh thường, số vàng to cho Chí mạng).
* Áp dụng **Hit-stop** ($45ms$) và **Knockback** nhẹ.

---

## 4. Chi tiết Các Loại Quái vật & Boss

### 4.1. Quái thường (Mob Types)

| Loại Quái | Mô tả Low-poly (Visual) | Chỉ số (HP / ATK / DEF / SPD) | EXP | Hành vi (AI Logic) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Shadow Slime** | Khối cầu dẹt màu tím đậm (`#5b2c6f`), mắt vàng phát sáng, nhún nhảy liên tục. | `45 / 10 / 0 / 2.8` | `25` | **Patrol** quanh điểm gốc. Thấy người chơi ($< 8m$) $\rightarrow$ **Chase**. Vào tầm ($< 2.2m$) $\rightarrow$ **Telegraph** (co dẹt lại $0.45s$, nháy đỏ) $\rightarrow$ Nhảy bổ tới (**Attack**). |
| **2. Stone Wisp** | Khối bát diện (`Octahedron`) đá xám lơ lửng, lõi phát sáng xanh lơ (`#00d2d3`), xoay chậm. | `60 / 14 / 2 / 3.2` | `40` | Giữ khoảng cách $5m - 9m$ với người chơi. **Telegraph** ($0.6s$, lõi sáng rực) $\rightarrow$ Bắn 1 tia đạn năng lượng thẳng hướng người chơi. |
| **3. Blight Wolf** | Thân hộp vát cạnh màu đen xám, bờm tím, chạy nhanh. | `85 / 18 / 3 / 5.2` | `60` | Chạy vòng tiếp cận nhanh. Khi ở tầm $4m$ $\rightarrow$ **Telegraph** ($0.35s$) $\rightarrow$ Lướt cắn tốc độ cao theo đường thẳng. |

### 4.2. Boss: Ancient Forest Guardian (Hộ Vệ Rừng Cổ)
* **Vị trí:** Khu vực Đền Thờ cuối bản đồ (*Shrine Arena*, bán kính $16m$).
* **Mô tả Low-poly:** Khổng lồ cao gấp 2.5 lần người chơi. Thân bằng đá rêu phong & gỗ cổ thụ (`#4a5d23`, `#5d4037`), hai cánh tay đá to tách rời lơ lửng quanh vai, giữa ngực có lõi năng lượng màu cam/tím (`#ff6b6b`).
* **Chỉ số:** `HP = 600`, `ATK = 25`, `DEF = 5`, `EXP = 350`.
* **Cơ chế kích hoạt Arena:** Khi người chơi bước vào vòng tròn Đền Thờ, cửa ánh sáng đóng lại (tường vật lý vô hình bao quanh), thanh **Boss HP Bar** lớn hiện lên ở phía trên màn hình.

#### Các Giai đoạn Chiến đấu (Boss Phases)
* **Phase 1 ($100\% \rightarrow 50\%$ HP):**
  1. *Ground Slam (Đập đất):* Giơ tay lên ($0.8s$, hiện vòng tròn đỏ cảnh báo bán kính $3.5m$ trên mặt đất) $\rightarrow$ Đập mạnh gây sát thương AoE + Camera Shake.
  2. *Boulder Throw (Ném đá):* Ném 3 tảng đá theo hình quạt (góc $-20^\circ, 0^\circ, +20^\circ$) về phía người chơi.
* **Phase 2 ($< 50\%$ HP — Enraged):**
  * Lõi ngực Boss chuyển sang màu đỏ rực, tốc độ ra đòn nhanh hơn $25\%$.
  * Thêm kỹ năng *Ring of Blight:* Bắn 8 viên đạn tỏa tròn $360^\circ$ ra xung quanh.
  * Thêm kỹ năng *Summon Minions:* Triệu hồi 2 *Shadow Slime* hỗ trợ (chỉ dùng 1 lần khi vừa vào Phase 2).
* **Phần thưởng hạ Boss:**
  * Mở khóa cửa Đền Thờ, thắp sáng Ngọn Đèn Linh Hồn (ánh sáng cả map chuyển sang ấm áp rực rỡ).
  * Chắc chắn rơi **1 Vũ khí Legendary** + 100 Embers + hiện màn hình Chiến thắng (có nút chơi tiếp hoặc chơi lại).

---

## 5. Hệ thống Rơi đồ & Trang bị (Loot & Equipment System)

### 5.1. Cơ chế Rơi đồ (Drop Table)
Khi quái chết, hệ thống tung xúc xắc (`Math.random()`) để sinh ra `DroppedItem` văng lên trời theo đường parabol rồi rơi xuống đất:

* **Quái thường:**
  * `100%`: Rơi `5 - 15 Embers`.
  * `30%`: Rơi `1 Health Potion`.
  * `25%`: Rơi **1 Vũ khí ngẫu nhiên** (Tỉ lệ độ hiếm: `Common 65%`, `Rare 25%`, `Epic 10%`).
* **Boss:**
  * `100%`: Rơi **1 Vũ khí Legendary** + `2 Health Potions` + `100 Embers`.

### 5.2. Danh sách Vũ khí Mẫu (Weapon Pool)
Agent tạo sẵn mảng hằng số `WEAPON_POOL` trong `src/data/weapons.ts`:
1. **Rusty Short Sword** (`SWORD`, `COMMON`): `+5 ATK`, Speed `1.0`, Range `2.0`, Màu `#bdc3c7`.
2. **Meadow Blade** (`SWORD`, `RARE`): `+12 ATK`, Speed `1.1`, Crit `+5%`, Range `2.2`, Màu `#2ecc71`.
3. **Sunfire Claymore** (`GREATSWORD`, `EPIC`): `+24 ATK`, Speed `0.85`, Crit `+10%`, Range `2.8`, Màu `#e67e22`.
4. **Lumina's Lightbringer** (`SWORD`, `LEGENDARY`): `+38 ATK`, Speed `1.2`, Crit `+20%`, Range `2.6`, Màu `#f1c40f` (phát sáng).
5. **Hunter's Shortbow** (`BOW`, `COMMON`): `+6 ATK`, Speed `1.0`, Range `14`, Màu `#a0522d`.
6. **Starlight Longbow** (`BOW`, `EPIC`): `+20 ATK`, Speed `1.15`, Crit `+15%`, Range `18`, Màu `#9b59b6`.

### 5.3. Hiển thị & Nhặt đồ (Loot Beam & Pickup)
* **Hiển thị:** Vật phẩm rơi trên đất xoay tròn nhẹ, nhấp nhô theo hình sin, có một **cột sáng (Loot Beam)** thẳng đứng theo màu độ hiếm (`Common: Trắng`, `Rare: Xanh dương`, `Epic: Tím`, `Legendary: Vàng cam`).
* **Nhặt đồ:**
  * `Embers` & `Potion`: Tự động hút vào người chơi khi lại gần trong bán kính $2.5m$.
  * `Weapon`: Khi lại gần ($< 2.0m$), hiện tooltip nhỏ trên đầu vật phẩm (`[F] Nhặt: Sunfire Claymore (+24 ATK)`). Nhấn `F` để nhặt vào `inventory` (nếu mạnh hơn vũ khí đang cầm, tự động trang bị hoặc cho phép mở túi đồ bằng phím `I` / `Tab` để đổi).

---

## 6. Thiết kế Bản đồ & Đồ họa (World & Visuals)

### 6.1. Bố cục Bản đồ (*Meadow Road*)
Dựng 1 bản đồ liền mạch kích thước $80m \times 80m$ gồm 3 vùng nối tiếp theo trục $-Z$:
1. **Start Clearing ($z: 20 \rightarrow 35$):** Khu vực an toàn, có bảng hướng dẫn phím bấm, vài bụi cỏ và 1 rương chứa bình máu.
2. **Meadow Road ($z: -15 \rightarrow 20$):** Con đường đất màu nâu ấm (`#c89d66`) uốn lượn giữa thảm cỏ xanh mướt (`#6ab04c`), hai bên là cây thông Low-poly, tảng đá, rào gỗ. Nơi phân bố *Shadow Slime*, *Stone Wisp* và *Blight Wolf* (có cơ chế respawn sau 30s nếu người chơi đi xa).
3. **Spirit Shrine Arena ($z: -40 \rightarrow -15$):** Sân đá cổ hình tròn với các cột đá vỡ và Ngọn Đèn Linh Hồn ở chính giữa. Nơi chiến đấu với Boss.

### 6.2. Shader Thảm cỏ Tương tác (Interactive Grass)
* Dùng `THREE.InstancedMesh` với khoảng $4,000 - 8,000$ bụi cỏ đặt ngẫu nhiên trên vùng cỏ (tránh vùng đường đất).
* Truyền uniform `uTime` và `uPlayerPos` vào custom vertex shader:
  * Ngọn cỏ đung đưa theo hàm $\sin(uTime \times 2.0 + \text{worldPos}.x \times 0.5)$.
  * Khi khoảng cách từ gốc cỏ tới `uPlayerPos` nhỏ hơn $1.5m$, đẩy đỉnh cỏ nghiêng ra xa hướng người chơi.

---

## 7. Giao diện Người dùng (UI / HUD Layout)

Dựng bằng **Tailwind CSS** phủ lên Canvas (`pointer-events-none` cho container, `pointer-events-auto` cho các nút bấm):
* **Góc trên trái:** Thanh HP (số + thanh đỏ), Thanh EXP (thanh tím mỏng bên dưới), Huy hiệu `LV. X`, và số lượng `Embers`.
* **Góc trên phải:** Tên khu vực hiện tại (*MEADOW ROAD*, *SPIRIT SHRINE*) + Minimap nhỏ (tùy chọn).
* **Chính giữa trên cùng:** Thanh máu Boss (chỉ hiện khi đang đánh Boss).
* **Góc dưới trái (Hotbar):** 4 ô vuông có viền gỗ/vàng:
  1. Vũ khí cận chiến đang cầm (hiển thị icon + màu độ hiếm).
  2. Cung đang cầm + số lượng mũi tên (`15/15`).
  3. Bình máu (`[Q]` + số lượng).
  4. Nút mở Túi đồ (`[I]`) để xem và đổi vũ khí đã nhặt.
* **Modal Túi đồ (`[I]` hoặc `[Tab]`):** Hiển thị danh sách vũ khí đã nhặt, so sánh chỉ số với vũ khí đang trang bị, click để trang bị ngay.

---

## 8. Hướng dẫn Triển khai cho AI Agent (Execution Plan)

Agent thực hiện tuần tự theo 4 bước sau để đảm bảo code chạy được ngay và không lỗi:

1. **Bước 1 — Khởi tạo & Core Store:**
   * Tạo cấu trúc thư mục (`src/types`, `src/data`, `src/store`, `src/components/canvas`, `src/components/entities`, `src/components/ui`).
   * Implement `src/types/game.ts`, `src/data/weapons.ts`, và `src/store/useGameStore.ts` (chứa toàn bộ logic HP, EXP, Level Up, Inventory, Loot, Boss State).
2. **Bước 2 — World, Camera & Player:**
   * Dựng `Scene` với ánh sáng ấm (`DirectionalLight` + `HemisphereLight`), `CameraRig` bám theo nhân vật.
   * Dựng địa hình *Meadow Road*, `InteractiveGrass` (InstancedMesh), cây/đá làm vật cản vật lý (`RigidBody type="fixed"`).
   * Dựng `Player` với điều khiển WASD, xoay theo chuột, Combo đánh kiếm, Bắn cung, Lộn né (`Space`).
3. **Bước 3 — Enemies, Boss & Loot:**
   * Dựng component `Enemy` hỗ trợ 3 loại quái (*Slime*, *Wisp*, *Wolf*) với AI FSM và thanh máu nhỏ trên đầu.
   * Dựng `Boss` tại *Spirit Shrine* với 2 Phase và các đòn đánh AoE/Projectile có vòng tròn cảnh báo.
   * Dựng `LootManager` để rơi vật phẩm, hiển thị cột sáng (Loot Beam) và cho phép nhặt đồ.
4. **Bước 4 — HUD, VFX & Polish:**
   * Dựng đầy đủ HUD (HP/EXP, Hotbar, Boss Bar, Inventory Modal, Màn hình Game Over & Victory).
   * Thêm Floating Damage Numbers, hiệu ứng nháy trắng khi trúng đòn, Hit-stop và âm thanh cơ bản.