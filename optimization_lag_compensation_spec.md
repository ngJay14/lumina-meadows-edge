# Lumina Meadow's Edge — Technical Specification: Lag Compensation, Input Stability, Skill Spam & Mobile Thermal Optimization

> **Mục tiêu tài liệu:** Cung cấp hướng dẫn triển khai chi tiết cho AI Agent (Google Antigravity IDE) nhằm nâng cấp kiến trúc mạng **WebSocket** (chống độ trễ, tương thích hoàn toàn với Render), xử lý dứt điểm lỗi dính nút di chuyển trên PC/Mobile, chống giật lag khi spam chiêu thức và tối ưu hiệu năng đồ họa 3D trên trình duyệt di động (giảm nóng máy, ổn định FPS) cho dự án `lumina-meadows-edge`.

---

## 1. Phạm vi tác động (Target Scope)
* **Client (`src/`):** Vòng lặp render 3D (Three.js / WebGL), bộ quản lý input PC/Mobile & UI nút kỹ năng, Object Pool cho VFX/đạn, nội suy thực thể (Entity Interpolation), dự đoán phía client (Client-Side Prediction), giải mã gói tin WebSocket tối ưu, và cấu hình đồ họa theo thiết bị.
* **Server (`server/`):** Vòng lặp game cố định (Fixed Tick Loop) trên nền **WebSocket**, xử lý trạng thái Authoritative, kiểm tra hợp lệ kỹ năng bằng timestamp, nén/tối ưu gói tin nhị phân & Delta Compression.
* **Deployment (`render.yaml`):** Cấu hình khu vực (Region) tối ưu độ trễ cho người dùng tại Việt Nam / Đông Nam Á.

---

## 2. Phần A: Hệ thống chống độ trễ trên nền WebSocket (Lag Compensation System)

Giữ nguyên giao thức **WebSocket** để đảm bảo triển khai ổn định trên Render, kết hợp kiến trúc **Authoritative Server** (tương tự LoL) và **Client-Side Prediction** nhằm triệt tiêu cảm giác trễ của TCP.

### A.1. Fixed Tick Loop trên Server (`server/`)
* **Yêu cầu:** Tách biệt vòng lặp cập nhật logic/vật lý khỏi sự kiện nhận gói tin từ WebSocket.
* **Thông số:** Chạy cố định ở **20Hz hoặc 30Hz** (`TICK_RATE = 30`, `TICK_INTERVAL = 1000 / 30` ms).
* **Luồng xử lý mỗi tick:**
  1. Đọc toàn bộ input trong hàng đợi của từng player.
  2. Tính toán vị trí, va chạm và trạng thái chiêu thức hợp lệ.
  3. Đóng gói snapshot trạng thái mới nhất (kèm `serverTick` và `lastProcessedInputSeq` của từng player) và broadcast qua WebSocket về Client.

### A.2. Client-Side Prediction & Server Reconciliation (`src/`)
* **Mục tiêu:** Loại bỏ cảm giác khựng khi di chuyển lúc ping cao (50–150ms).
* **Luồng triển khai:**
  1. Mỗi khi người chơi nhấn phím di chuyển, gán một `sequenceId` tăng dần cho gói input.
  2. **Predict:** Áp dụng ngay logic di chuyển cho nhân vật cục bộ (Local Player) trên Client và lưu input đó vào mảng `pendingInputs`.
  3. **Reconcile:** Khi nhận snapshot từ Server chứa vị trí thật và `lastProcessedInputSeq`:
     * Cập nhật vị trí nhân vật về vị trí chuẩn của Server.
     * Xóa tất cả các input trong `pendingInputs` có `sequenceId <= lastProcessedInputSeq`.
     * Chạy lại (replay) toàn bộ các input còn lại trong `pendingInputs` để đưa nhân vật về vị trí dự đoán hiện tại.
     * Nếu độ lệch nhỏ (< 0.1 đơn vị), làm mượt bằng `lerp` thay vì snap cứng để tránh giật màn hình.

### A.3. Entity Interpolation (`src/`)
* **Mục tiêu:** Làm mượt chuyển động của người chơi khác (Remote Players) và NPC/đạn, bù đắp cho hiện tượng gói tin WebSocket/TCP đến không đều (jitter).
* **Luồng triển khai:**
  * Lưu buffer chứa 3–5 snapshot gần nhất (kèm timestamp) cho mỗi thực thể không phải Local Player.
  * Render thực thể lùi lại trong quá khứ một khoảng `INTERPOLATION_DELAY = 100ms` (tương đương ~2–3 server ticks).
  * Tìm 2 snapshot bao quanh mốc `renderTime = now - INTERPOLATION_DELAY`, sau đó dùng `Vector3.lerp()` cho vị trí và `Quaternion.slerp()` cho góc xoay.

### A.4. Khóa nút bấm chiêu thức (Skill Lockout & Cooldown Guard) (`src/` & `server/`)
* **Mục tiêu:** Khi nhân vật đang thực hiện animation chiêu thức hoặc chiêu đang trong thời gian hồi (cooldown), **khóa hoàn toàn nút bấm chiêu** (không dùng Input Buffering/hàng đợi chiêu) để tránh spam gói tin qua WebSocket và đảm bảo trải nghiệm rõ ràng.
* **Luồng triển khai phía Client (`src/`):**
  * Sử dụng cơ chế so sánh **Timestamp** (`castLockUntil`, `cooldownUntil[skillId]`) thay vì cờ boolean reset bằng `setTimeout` (xem chi tiết tại mục **D.3**).
  * **Chặn input ngay tại nguồn:** Trong trình xử lý sự kiện bàn phím và nút cảm ứng (mobile touch), nếu `now < castLockUntil` hoặc `now < cooldownUntil[skillId]`, bỏ qua hoàn toàn thao tác bấm (`return` sớm) và **không gửi gói tin** lên Server.
  * **Phản hồi UI tức thì:** Khóa tương tác (`disabled` / `pointer-events: none`), làm tối màu nút kỹ năng và hiển thị bộ đếm ngược cooldown (hoặc thanh tiến trình) ngay khi người chơi kích hoạt chiêu cho đến khi animation kết thúc và hồi chiêu về `0`.
* **Xác thực Authoritative phía Server (`server/`):**
  * Server giữ đồng hồ `animationLockUntil` và `skillCooldowns[skillId]` riêng cho từng người chơi.
  * Mọi yêu cầu dùng chiêu gửi lên trong lúc còn khóa animation hoặc chưa hết cooldown đều bị Server từ chối (drop), chống gian lận/bypass từ phía Client.

### A.5. Tối ưu hóa chuyên sâu cho WebSocket & Hạ tầng Render (`server/`, `src/`, `render.yaml`)
* **Chuyển đổi gói tin sang dạng nhị phân (Binary Serialization):** Thay thế `JSON.stringify` / `JSON.parse` cho các gói tin cập nhật vị trí tần suất cao bằng **MessagePack** (`@msgpack/msgpack`) hoặc **`ArrayBuffer` / `DataView`** (`Float32Array`/`Int16Array`) nhằm giảm 50–70% dung lượng băng thông và giảm tải CPU parse JSON.
* **Làm tròn & Nén dữ liệu (Quantization):** Nếu còn dùng JSON cho một số sự kiện phụ, làm tròn tọa độ và góc xoay về tối đa 2 chữ số thập phân.
* **Delta Compression & Area of Interest (AOI):** Server chỉ gửi các thuộc tính thực sự thay đổi của những thực thể nằm trong bán kính tầm nhìn của từng người chơi thay vì broadcast toàn bộ bản đồ mỗi tick.
* **Tắt Nagle's Algorithm (`TCP_NODELAY`):** Trên Node.js WebSocket server (`ws` hoặc `socket.io`), đảm bảo gọi `socket._socket.setNoDelay(true)` khi có kết nối mới để đẩy gói tin nhỏ đi ngay lập tức thay vì bị TCP gom gói gây trễ.
* **Render Region:** Kiểm tra `render.yaml` và đặt `region: singapore` để tối ưu ping cho khu vực Việt Nam (~30–50ms).

---

## 3. Phần B: Tối ưu hiệu năng & Chống nóng máy trên Mobile (`src/`)

Tập trung giảm tải GPU (Tile-based GPU trên điện thoại) và hạn chế kích hoạt Garbage Collector (GC) trên CPU.

### B.1. Tự động nhận diện thiết bị & Graphics Presets
Tạo một module cấu hình (ví dụ: `src/config/graphicsConfig.ts`) phân loại 3 mức đồ họa: `LOW`, `MEDIUM`, `HIGH`, kèm tùy chọn cho người dùng tự chỉnh trong Settings UI.
* **Logic nhận diện mặc định:**
  * Phát hiện mobile qua User-Agent hoặc `window.matchMedia('(pointer: coarse)')`.
  * Kiểm tra thêm `navigator.hardwareConcurrency <= 4` hoặc `navigator.deviceMemory <= 4` để tự động gán preset `LOW`.

| Thông số | `LOW` (Mobile yếu) | `MEDIUM` (Mobile khá) | `HIGH` (Desktop) |
| :--- | :--- | :--- | :--- |
| **Max DPR (`pixelRatio`)** | `1.0` | `1.5` | `Math.min(DPR, 2)` |
| **Target FPS** | `30` | `30` (hoặc `60` tùy chọn) | `60` / Native |
| **Antialiasing** | `false` | `false` | `true` |
| **Realtime Shadows** | `false` (Dùng Blob Shadow) | `true` (Map 512x512) | `true` (Map 2048x2048) |
| **Post-Processing** | Tắt hoàn toàn | Tắt hoàn toàn | Bật |

### B.2. Giới hạn độ phân giải render (`devicePixelRatio`)
* **Yêu cầu:** Không bao giờ truyền trực tiếp `window.devicePixelRatio` vào `renderer.setPixelRatio()` trên mobile.
* **Triển khai:** Áp dụng giá trị `Max DPR` theo bảng Preset ở mục B.1 và cập nhật lại khi sự kiện `resize` xảy ra.

### B.3. Khóa khung hình 30 FPS (Frame Rate Limiter)
* **Yêu cầu:** Ngăn `requestAnimationFrame` chạy ở 90Hz/120Hz trên màn hình điện thoại đời mới.
* **Triển khai:**
  ```ts
  const targetFps = graphicsConfig.targetFps; // 30 trên mobile
  const frameInterval = 1000 / targetFps;
  let lastFrameTime = 0;

  function animate(now: number) {
    requestAnimationFrame(animate);
    const elapsed = now - lastFrameTime;
    if (elapsed < frameInterval) return;

    lastFrameTime = now - (elapsed % frameInterval);
    const delta = Math.min(elapsed / 1000, 0.1); // Clamp delta tránh nhảy vật lý khi chuyển tab
    updateGame(delta);
    renderer.render(scene, camera);
  }
  ```

### B.4. Tối ưu Shadows, Antialiasing & Post-Processing
* Khởi tạo `WebGLRenderer` với `powerPreference: isMobile ? 'default' : 'high-performance'` và `antialias: graphicsConfig.antialias`.
* Ở chế độ `LOW`: tắt `renderer.shadowMap.enabled = false`. Thay bóng đổ động của nhân vật bằng một mesh hình tròn phẳng (PlaneGeometry với texture radial gradient mờ) gắn cố định sát mặt đất dưới chân nhân vật (**Blob Shadow**).
* Bỏ qua hoàn toàn `EffectComposer` (Bloom, SSAO, Outline) khi `postProcessing === false`, gọi trực tiếp `renderer.render(scene, camera)`.

### B.5. Giảm Draw Calls & Dùng Material nhẹ
* **Instancing:** Rà soát toàn bộ vật thể môi trường lặp lại (cỏ, cây, đá, hàng rào) và chuyển sang dùng `THREE.InstancedMesh` để gộp thành 1 Draw Call cho mỗi loại.
* **Material:** Chuyển các vật thể nền/tĩnh từ `MeshStandardMaterial` hoặc `MeshPhysicalMaterial` sang `MeshLambertMaterial` hoặc `MeshBasicMaterial` trên preset `LOW`/`MEDIUM` để giảm tải tính toán ánh sáng PBR cho fragment shader.
* **Mục tiêu:** Tổng số Draw Calls (`renderer.info.render.calls`) trên mobile phải **dưới 100**.

### B.6. Zero-Allocation trong vòng lặp `animate()` (Tránh GC Spike)
* **Yêu cầu:** Rà soát toàn bộ các hàm được gọi mỗi frame (`update`, `animate`, `interpolate`, `physics`).
* **Quy tắc:** Cấm dùng `new THREE.Vector3()`, `new THREE.Quaternion()`, `new THREE.Matrix4()`, hoặc tạo mảng/object mới bên trong vòng lặp. Khai báo các biến tái sử dụng (scratchpad variables như `const _v1 = new THREE.Vector3()`) ở module scope và dùng `.set()`, `.copy()` để thao tác.

---

## 4. Phần C: Xử lý chống dính nút di chuyển (Anti-Sticky Input System)

Khắc phục triệt để tình trạng nhân vật tự chạy tiếp khi người chơi đã thả phím/tay do mất sự kiện trình duyệt hoặc lệch trạng thái đồng bộ.

### C.1. Xử lý trên PC / Bàn phím (`src/`)
* **Dùng `event.code` thay vì `event.key`:** Toàn bộ phím di chuyển (`KeyW`, `KeyA`, `KeyS`, `KeyD`, `ArrowUp`, ...) phải đọc từ `event.code` để không bị kẹt phím khi người chơi giữ kèm `Shift`, bật `CapsLock` hoặc đang bật bộ gõ tiếng Việt (Unikey/EVKey).
* **Bắt sự kiện mất focus (Window Blur & Visibility):**
  * Đăng ký hàm `resetAllMovementInputs()` cho cả `window.addEventListener('blur', ...)` và `document.addEventListener('visibilitychange', ...)` (khi `document.hidden === true`).
  * Khi kích hoạt, xóa sạch toàn bộ trạng thái phím đang giữ (`pressedKeys.clear()`), đưa vector di chuyển về `(0, 0)` và gửi ngay trạng thái dừng lên Server.
* **Chặn Context Menu trên Canvas:** Gắn `canvas.addEventListener('contextmenu', e => e.preventDefault())` để tránh việc bấm chuột phải làm mất sự kiện `keyup`.

### C.2. Xử lý trên Mobile / Joystick ảo (`src/`)
* **Quản lý đa điểm bằng `touch.identifier` (Multi-touch Tracking):**
  * Khi bắt đầu chạm vào vùng joystick (`touchstart`), lưu lại `activeJoystickTouchId = touch.identifier`.
  * Trong `touchmove`, `touchend`, và `touchcancel`, chỉ xử lý đối tượng `Touch` khớp với `activeJoystickTouchId`. Tuyệt đối không dùng cứng `e.touches[0]` để tránh xung đột khi tay phải bấm nút chiêu thức cùng lúc.
* **Bắt buộc xử lý `touchcancel`:** Gắn chung logic reset joystick về tâm `(0, 0)` và đặt `activeJoystickTouchId = null` cho cả 2 sự kiện `touchend` và `touchcancel` (xảy ra khi có thông báo hệ thống, vuốt mép màn hình hoặc chạm nhầm thanh điều hướng).
* **CSS chống cử chỉ trình duyệt:** Áp dụng `touch-action: none; user-select: none; -webkit-user-select: none;` cho vùng canvas game và toàn bộ container của joystick/nút bấm.

### C.3. Đồng bộ trạng thái di chuyển an toàn qua WebSocket (`src/` & `server/`)
* **Gửi State Vector thay vì Event rời rạc:** Không dùng cơ chế gửi 1 gói `MOVE_START` rồi chờ 1 gói `MOVE_STOP`. Thay vào đó, gửi trực tiếp **vector hướng di chuyển hiện tại** `{ dx, dz }` theo từng tick.
* **Đảm bảo gói tin dừng (Stop Redundancy):** Khi vector di chuyển chuyển từ khác `(0, 0)` về `(0, 0)`, Client gửi gói `{ dx: 0, dz: 0 }` lặp lại trong **2–3 tick liên tiếp** (hoặc ngay lập tức khi `resetAllMovementInputs()` được gọi) để đảm bảo Server luôn nhận được trạng thái dừng.
* **Server Input Timeout (Deadman Switch):** Trên Server, nếu một player đang có vận tốc khác `0` nhưng không nhận được gói cập nhật input mới trong quá trình quá `500ms` (do rớt mạng tạm thời), Server tự động reset vận tốc của player đó về `0` để tránh nhân vật chạy mất kiểm soát.

---

## 5. Phần D: Chống giật lag & dính nút khi spam chiêu (Skill Spam & VFX Optimization)

Triệt tiêu hiện tượng đứng hình (stutter), biên dịch lại shader (shader recompilation) và kẹt trạng thái (race condition) khi người chơi bấm chiêu liên tục.

### D.1. Object Pooling cho Đạn & Hiệu ứng chiêu thức (VFX) (`src/`)
* **Yêu cầu:** Cấm khởi tạo `new THREE.Mesh()`, `new THREE.Geometry()`, `new THREE.Material()` hoặc hệ thống hạt (Particle System) mới mỗi lần tung chiêu.
* **Triển khai:**
  * Tạo một `VfxPool` / `ProjectilePool` khởi tạo sẵn số lượng object cố định (ví dụ 10–20 object cho mỗi loại chiêu) lúc tải màn chơi và đặt `visible = false`.
  * Khi tung chiêu: mượn object từ pool, reset vị trí/hướng/trạng thái và đặt `visible = true`.
  * Khi chiêu kết thúc hoặc va chạm: đặt `visible = false` và trả về pool (không gọi `scene.remove()` / `dispose()` liên tục trong trận).

### D.2. Cấm thêm/xóa `PointLight` động & Pre-warm Shaders (`src/`)
* **Cấm dynamic lights:** Tuyệt đối không thêm (`scene.add`) hoặc xóa (`scene.remove`) `PointLight` / `SpotLight` khi tung chiêu vì sẽ ép WebGL biên dịch lại toàn bộ shader (gây khựng 100–300ms).
  * *Giải pháp thay thế:* Dùng sprite phát sáng với `AdditiveBlending` (ưu tiên cho Mobile), hoặc tạo sẵn 1–2 `PointLight` cố định trong scene với `intensity = 0` và chỉ thay đổi vị trí + tăng `intensity` khi cần.
* **Pre-warm Shaders:** Sau khi khởi tạo toàn bộ scene và các Object Pool của chiêu thức (lúc màn hình loading), tạm thời cho các mesh hiệu ứng hiển thị hoặc gọi `renderer.compile(scene, camera)` để WebGL biên dịch sẵn toàn bộ shader trước khi người chơi vào trận.

### D.3. Khóa chiêu bằng Timestamp & Chặn `event.repeat` (`src/`)
* **Chặn phím lặp tự động:** Trong mọi sự kiện `keydown` của phím chiêu thức, bắt buộc kiểm tra `if (e.repeat) return;` ngay đầu hàm.
* **Timestamp Lockout (Thay thế `setTimeout`):** Không dùng cờ boolean đơn thuần kết hợp `setTimeout` hay callback `animationFinished` (dễ bị race condition gây kẹt cứng trạng thái khi spam). Quản lý hoàn toàn bằng `performance.now()`:
  ```ts
  const now = performance.now();
  if (now < player.castLockUntil || now < skill.cooldownUntil) return;

  player.castLockUntil = now + skill.animationDuration;
  skill.cooldownUntil = now + skill.cooldown;
  // Gửi 1 gói tin CAST_SKILL duy nhất lên Server và chạy animation
  ```
* **Chống Double-Tap & Xung đột cảm ứng trên Mobile:** Gắn CSS `touch-action: none; -webkit-tap-highlight-color: transparent; user-select: none;` cho toàn bộ nút bấm chiêu thức để spam nhanh trên điện thoại không kích hoạt zoom trình duyệt và không làm rớt `touchId` của joystick bên trái.

---

## 6. Tiêu chí kiểm thử (Acceptance Criteria cho Agent)
Sau khi hoàn tất chỉnh sửa, Agent cần kiểm tra và xác nhận các tiêu chí sau:
1. **Build thành công:** Chạy `npm run build` (Client) và kiểm tra TypeScript (`tsc --noEmit`) không có lỗi biên dịch.
2. **Kiểm tra mạng (WebSocket):**
   * Mô phỏng độ trễ 100ms: nhân vật cục bộ vẫn di chuyển phản hồi ngay lập tức, nhân vật khác di chuyển mượt không bị giật cục.
   * Kiểm tra tab Network (WS) trong DevTools: gói tin cập nhật vị trí đã được nén gọn (Binary/MessagePack hoặc Delta), không gửi thừa dữ liệu tĩnh.
3. **Kiểm tra khóa chiêu & chống spam:**
   * Bấm giữ hoặc spam liên tục phím chiêu (PC) / nút chiêu (Mobile): không bị tụt FPS đột ngột, không có shader recompilation lag, nút chiêu bị khóa đúng thời gian animation + cooldown và không phát sinh gói tin WebSocket thừa.
   * Không xảy ra tình trạng kẹt cứng trạng thái `isCasting` sau khi spam liên tục 20 lần.
4. **Kiểm tra chống dính nút di chuyển:**
   * **PC:** Giữ phím `W` đồng thời bấm `Alt + Tab` (hoặc giữ `W` + `Shift` rồi thả `W`), khi quay lại game nhân vật phải đứng yên hoàn toàn.
   * **Mobile:** Giữ joystick bằng ngón trái, bấm spam nút chiêu bằng ngón phải rồi thả lần lượt từng ngón (hoặc kích hoạt `touchcancel`), joystick phải tự trả về tâm và nhân vật dừng ngay lập tức.
5. **Kiểm tra hiệu năng Mobile:**
   * Khi chạy ở chế độ `LOW` (hoặc giả lập thiết bị di động trên DevTools): `renderer.getPixelRatio()` bằng `1`.
   * FPS được khóa ổn định ở mức ~30 FPS.
   * `renderer.info.render.calls < 100`.
   * Không có hiện tượng tăng bộ nhớ liên tục (sawtooth memory pattern) do cấp phát object hoặc tạo mới VFX trong vòng lặp render.