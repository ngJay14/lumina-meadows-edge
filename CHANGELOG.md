# Changelog

All notable changes to **Lumina — Meadow's Edge** are documented in this file.

## [1.2.0] - 2026-12-06

### Added
- **Parameterized 3-Rig `.gltf` Template Generator (`server/gltfTemplateGenerator.mjs`):** Serves canonical glTF 2.0 JSON templates (`1 unit = 1m`, `+Z` forward, `Y = 0` ground) for all 13 categories (`character`, `npc`, `mob`, `boss`, `weapon`, `item`, `asset`, `special_asset`, `vfx`, `currency`, `chest`, `portal`, `store`) via `GET /api/admin/templates/:category.gltf`, built from 3 core rigs (`HumanoidRig`, `CreatureRig`, `PropRig`) with canonical sockets (`RightHand_Socket`, `LeftHand_Socket`, `Back_Socket`, `Head_VFX_Socket`, `Attack_Origin_1/2`, `Grip_Socket`, `VFX_Origin`) and sample animation tracks.
- **Pure Node.js `.glb` Binary Header Parser (`server/glbParser.mjs`):** Parses GLB binary JSON & BIN chunks directly on Node.js (zero DOM / headless browser) to extract exact `triangles`, `meshes`, `detected_nodes`, all `detected_animations` (name + duration), and mobile polygon/byte budget warnings.
- **Universal 3D Skins & VFX Store (`server/skinsVfxStore.mjs`):** Full CRUD for `model_skins` and `vfx_definitions` (`GET/POST/PATCH/DELETE /api/admin/skins*`, `/api/admin/vfx*`) integrated into `WorldReleaseEngine` manifest compilation.
- **Local Draco & Meshopt Decoders (`public/decoders/draco/`, `public/decoders/meshopt/`, `src/utils/gltfLoaders.ts`):** Bundled WASM/JS decoders locally with zero external CDN requests.
- **2-Layer Client Cache & WebGL Hygiene (`src/utils/modelCache.ts`):** Persistent **IndexedDB** binary cache keyed by `sha256` (zero repeat network fetch) + bounded **GPU LRU Cache** that traverses and calls `.dispose()` on evicted geometries/materials/textures, plus `webglcontextlost` / `webglcontextrestored` handling.
- **Unlimited `AnimationBinder` (`src/utils/animationBinder.ts`):** Maps unlimited logical slots/skills to embedded GLB clips with `speed`, `loop`, `hitTriggerMs` callbacks, and `vfxId`, with seamless procedural fallback when clips are missing.
- **Lazy-Loaded `/admin` 3D Library & VFX Studio (`src/components/admin/AdminLibraryVfxTab.tsx`):** Responsive Desktop/Tablet UI featuring 13-category tabs, `.gltf` template downloads, `.glb` upload with mobile budget warnings, live 3D preview (`GlbPreview3D`) with animation clip playback, `Scale / Offset Y / Rotation Y` controls, unlimited clip binding editor, `vfx_definitions` CRUD (`GLB_ANIMATED`, `BILLBOARD`, `PROCEDURAL_SHADER`), DB storage usage bar, and **Orphan Blob GC** trigger.

### Changed
- **Rigged Model Cloning (`src/components/entities/WardenModel.tsx`, `Enemy.tsx`, `Boss.tsx`, `src/store/useAssetStore.ts`):** Upgraded scene cloning to `SkeletonUtils.clone()` so multiple rigged instances animate independently without shared-skeleton corruption.
- **Orphan Blob GC (`server/blobStorage.mjs`):** Extended `pruneOrphans` to also preserve all `asset_blobs` referenced by `model_skins.blob_id`.
- **WebGL Context Guard (`src/components/canvas/GameScene.tsx`, `src/components/admin/GlbPreview3D.tsx`):** Registered `webglcontextlost` listeners on both gameplay and admin preview canvases.

### Fixed
- Expanded CORS allowed methods (`PUT`, `PATCH`) and custom `X-Skin-*` headers in `server/multiplayer.mjs` for Admin 3D Library uploads and updates.

### Database
- Added idempotent migration `server/migrations/0002_skins_and_vfx.sql` creating `model_skins` (all 13 categories) and `vfx_definitions` (with `updated_at`), and non-destructively auto-migrating existing `asset_skin_versions` rows into `asset_blobs` + `model_skins`. All 9 legacy tables remain intact.

## [1.1.0] - 2026-12-05

### Added
- **Shared Core (`shared/`):** Isomorphic ESM + TypeScript declarations (`shared/prng.mjs`, `shared/i18n.mjs`, `shared/spatialGrid.mjs`, `shared/index.mjs`) providing deterministic `mulberry32` PRNG + FNV-1a seed hashing, strict bilingual `LocalizedText` (`{ vi, en }`) helpers, and `64×64m` chunk / `O(1)` `SpatialGridHash` utilities shared between Client and Server.
- **Hardened Blob Storage (`server/blobStorage.mjs`):** `BlobStorageAdapter` + `PostgresBlobAdapter` with SHA-256 deduplication, upload caps (`<= 5MB` `.glb`, `<= 512KB` icons), bounded 32MB server-side LRU cache, zero `SELECT data` metadata/stats queries, Admin Orphan Blob GC (`POST /api/admin/blobs/prune-orphans`), and immutable HTTP delivery (`GET /api/blobs/:sha256` with `Cache-Control: public, max-age=31536000, immutable` & `ETag`).
- **World Release Engine & Validator (`server/worldValidator.mjs`, `server/releaseEngine.mjs`):** Spatial/referential draft validator, Working Draft (`global_balance_draft` with optimistic locking), immutable `manifest_json` compilation (`GET /api/world/manifest` with gzip + ETag), atomic Publish/Rollback (`POST /api/admin/releases/publish`, `POST /api/admin/releases/:id/rollback`), Room Pinning, and Admin-only Draft Playtest (`/?preview=draft` via `GET /api/world/manifest/draft` + isolated Solo sandbox in `src/data/worldManifest.ts`).
- **Admin Audit Logs (`server/auditLogs.mjs`):** Immutable `admin_audit_logs` recording (`UPDATE_DRAFT`, `PUBLISH`, `ROLLBACK`, `PRUNE_BLOBS`, `IMPORT_JSON`) and `GET /api/admin/audit-logs`.
- **Safe v2 Save Upgrader (`server/saveUpgrader.mjs`):** Lazy v1 → v2 (`schema_version: 2`) upgrade preserving separate `solo`/`coop` slots and Orphan-Safe Load Fallback (stripping removed `itemId`s and relocating removed `mapId`s to default safe spawn).

### Changed
- **Runtime Config & Room Lifecycle (`server/multiplayer.mjs`, `server/db.mjs`, `src/App.tsx`, `src/net/dbClient.ts`):** Client runtime now fetches compiled `/api/world/manifest` (or `/api/world/manifest/draft` in `/?preview=draft` sandbox with save-writes disabled); active rooms pin their starting `release_id` at creation time.

### Fixed
- Preserved raw `global_balance_draft` values during Publish validation so `worldValidator.mjs` accurately rejects cross-column invalid DB states (`HTTP 422`) instead of silently clamping on read.
- Archived previously active `world_releases` rows (`status = 'ARCHIVED'`, `is_active = FALSE`) on Publish and Rollback.
- Handled oversized blob uploads (`> 5MB`) with clean `HTTP 413 Payload Too Large` JSON responses instead of abruptly destroying the TCP socket.

### Database
- Added idempotent migration runner (`server/migrations/runner.mjs`) and `server/migrations/0001_releases_blobs_audit.sql` creating `schema_migrations`, `world_releases` (partial unique index `WHERE is_active = TRUE`), `global_balance_draft` (singleton absorbing legacy `game_config`), `asset_blobs`, `admin_audit_logs`, and `active_rooms.pinned_release_id`. All 9 legacy tables remain intact.
