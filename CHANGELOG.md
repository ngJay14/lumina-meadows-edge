# Changelog

All notable changes to **Lumina — Meadow's Edge** are documented in this file.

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
