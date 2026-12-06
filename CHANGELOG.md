# Changelog

All notable changes to **Lumina — Meadow's Edge** are documented in this file.

## [1.8.0] - 2026-12-06

### Added
- **Unified `pvp_arena` Server-Authoritative Runtime (`server/roomSim.mjs`, `server/multiplayer.mjs`):**
  - Bound PvP rooms directly to the active `map_type = 'pvp_arena'` map from `manifest_json` (e.g., `map_sunlit_arena`), deriving arena bounds, spawns, Toxic Fog center, and scoping Special Interactive Assets & NPCs to `pvp_arena` zones.
  - Enforced server-authoritative **5-second Spawn Protection** (`spawnProtectionUntil`) on `PVP_HIT_PLAYER` and `SkillExecutor` hits (rejecting protected hits with `PVP_HIT_BLOCKED`), plus Stamina `dashIframeMs` immunity.
  - Moved **PvP Shared FFA Airdrops** to server-authoritative `roomSim.spawnPvpAirdrop` backed by `manifest_json` chests & loot tables, opening atomically via `openWorldChest` and claiming via `claimLootItemAtomic` (`SHARED_FFA`).
  - Added bilingual `killTextI18n` & `deathCauseI18n` payloads on `PVP_KILL_EVENT` for VI ↔ EN Kill Feed & Match Summary parity.
- **Single Source of Truth Keybind Registry (`src/data/keybinds.ts`):**
  - Centralized all keyboard codes and display labels (`KEYBINDS`) read identically by Gameplay Hotbar (`HUD.tsx`), bottom-right Controls Hints (`HUD.tsx`), Emote Wheel (`Phase3HudWidgets.tsx`), Inventory (`InventoryModal.tsx`), and Tutorial Coach (`src/i18n/translations.ts`).
  - Resolved the `KeyG` collision between Tactical Item (`G`) and Emote Wheel (reassigned cleanly to `V`).
- **Unified Fantasy-Amber Design Tokens & Strict Bilingual Death Causes (`src/index.css`, `src/i18n/translations.ts`, `src/components/ui/Overlays.tsx`):**
  - Added shared Fantasy-Amber CSS tokens & component classes (`.fantasy-panel`, `.fantasy-modal`, `.fantasy-card`, `.fantasy-btn-amber`, `.fantasy-btn-ghost`, `.touch-target-44`) and applied `touch-action: manipulation` + `>= 44×44px` mobile touch targets across Gameplay HUD, Stamina Bar, Inventory Drop/Repair Modal, World Map, Events/NPC/Store Modals, and Death Screen.
  - Added `formatDeathCause(rawCause, lang)` to eliminate 100% of English leaks in Vietnamese mode (Boss names, Boss skills, Mobs, Hazards, Toasts) and prevent single-word line-wrap breaks (`whitespace-nowrap`, `text-balance`).

### Changed
- Disabled the legacy client-side Host `PvpAirdropScheduler` when running under `serverAuthoritativeSim`, unifying airdrop scheduling and opening on `server/roomSim.mjs`.
- Updated `src/components/entities/Player.tsx`, `src/components/ui/HUD.tsx`, `src/components/ui/Phase3HudWidgets.tsx`, `src/components/ui/InventoryModal.tsx`, `src/components/ui/NpcStoreEventModals.tsx`, and `src/components/ui/Overlays.tsx` to use Fantasy-Amber tokens, `KEYBINDS`, and strict VI ↔ EN localization.

### Fixed
- Eliminated English leaks on Death Screen & Match Summary (`Boss (Ancient Forest Guardian)`, `Forest Wisp`, `Blight`, `DMG Gây/Nhận`) and hardcoded Vietnamese hold-action text in `Player.tsx`.
- Fixed mobile landscape (`844×390`) touch targets under `44px` on `Phase3HudWidgets` and `InventoryModal` action buttons.

### Database
- Added idempotent performance index migration `server/migrations/0007_perf_indexes.sql` covering hot queries on `world_releases`, `player_fog_of_war`, `player_event_progress`, `player_unlocks`, and `admin_audit_logs` (re-verified `2×` with zero errors; all 6 legacy tables intact).

## [1.7.5] - 2026-12-06

### Added
- **Asset `POLYGON_REGION` Painter, `scale_distribution` Sliders & Deterministic `mulberry32` Preview Dots (`src/components/admin/worldWizard/ScaleDistributionEditor.tsx`, `WorldCanvas2D.tsx`, `AdminWorldWizardTab.tsx`):**
  - Integrated Normal & Special Asset placement (`WHOLE_ZONE` & `POLYGON_REGION` vertex drawing/editing) directly onto the Phase 7A 2D Canvas sharing the same Undo/Redo stack.
  - Built `ScaleDistributionEditor` (Small / Medium / Large / Giant sliders with `minScale`, `maxScale`, `probability`), 1-click **Tự chuẩn hóa tổng = 1.0**, and live validation alert whenever total probability deviates from `1.0 ± 0.001`.
  - Added live deterministic preview dots layer calling `spawnZoneAssetsDeterministic` (`mulberry32`) directly from `shared/assetSpawner.mjs` so Admin sees exact in-game density and scaled dot sizes.
- **NPC (`STATIC` + `facing_y` / `ROAM_POLYGON`) & `WORLD_STRUCTURE` Store Canvas Tools (`WorldCanvas2D.tsx`, `AdminWorldWizardTab.tsx`):**
  - Added Click-to-Place `STATIC` NPC with draggable `facing_y` direction handle and `safe_aura_radius_m` visual ring.
  - Added `ROAM_POLYGON` polygon drawer/vertex editor for roaming NPCs (`roam_speed`, `safe_aura_radius_m` ring, shared self-intersection & parent-Zone containment check) and Click-to-Place `WORLD_STRUCTURE` Store tool.
- **Persistent Admin Release Bar & Transactional Export / Import JSON (`src/components/admin/AdminReleaseBar.tsx`, `server/releaseEngine.mjs`, `server/multiplayer.mjs`):**
  - Added sticky top **Release Bar** across `/admin` featuring Active Release version, auto-detected **`Unpublished Changes`** badge, **Playtest Draft** (`/?preview=draft` in new tab), **Validate & Publish** modal (blocks on `worldValidator.mjs` errors with jump-to-highlight), **Release History / 1-click Rollback**, and **Export / Import JSON** (`GET /api/admin/draft/export`, `POST /api/admin/draft/import` running inside a PostgreSQL transaction with `IMPORT_JSON` audit logging).
- **Optimistic Locking Alert (`409 Conflict`) & Live Ops Tools (`src/components/admin/OptimisticLockAlert.tsx`, `AdminPage.tsx`, `server/db.mjs`):**
  - Added shared `OptimisticLockAlert` (`409 Conflict`) banner with 1-click reload across `/admin` editors (preventing silent multi-tab overwrites).
  - Upgraded Dashboard KPI cards with Active Release Version, added User Management **`Online`** & **`Guest`** filters, **Guest Cleanup** (`POST /api/admin/users/cleanup-guests`), sorting/pagination, and a dedicated filterable **`admin_audit_logs`** viewer tab.

### Changed
- Upgraded `shared/assetSpawner.mjs`, `server/worldMapStore.mjs`, `server/worldValidator.mjs`, and `src/data/worldManifest.ts` to support `minScale`/`maxScale` ranges in `scale_distribution` while preserving backward-compatible deterministic `mulberry32` parity.
- Extended `GET /api/admin/overview` (with `activeRelease`), `GET /api/admin/releases` (with `hasUnpublishedChanges` and `draftManifestHash`), and `GET /api/admin/users` (with `ONLINE`/`GUEST` filters, sorting, and pagination).

### Fixed
- Prevented silent data overwrites when multiple Admin tabs edit the same Map/Zone/Asset/NPC/Store/Portal record concurrently by enforcing `expectedUpdatedAt` and surfacing `409 Optimistic Locking` alerts with reload recovery.

### Database
- No new SQL migrations or tables added (Phase 7B operates purely on existing `0001`–`0006` schema; re-verified idempotency `2×` and all 6 legacy tables intact).

## [1.7.0] - 2026-12-06

### Added
- **Interactive 2D Global Map Canvas Wizard & Undo/Redo (`src/components/admin/AdminWorldWizardTab.tsx`, `src/components/admin/worldWizard/WorldCanvas2D.tsx`, `src/components/admin/worldWizard/useUndoRedo.ts`, `src/components/admin/worldWizard/wizardGeometry.ts`):**
  - Built a responsive Desktop & Tablet interactive 2D SVG World Canvas (`React.lazy` isolated from the gameplay bundle) with Pan, Zoom, `64×64m` Chunk grid, configurable Snap-to-Grid (`Off / 4m / 8m / 16m / 64m`), and Layer toggles.
  - Added full interactive Map authoring (`CIRCLE`, `ROUNDED_RECT`, `POLYGON`) with drag/resize/vertex editing, midpoint vertex insertion, double-click vertex deletion, visual `blend_width` outer halo, `sort_order` z-layering, `map_type` (`open_world | pvp_arena`), theme colors/fog/BGM, and bilingual `{ vi, en }` metadata.
  - Implemented 60-step immutable **Undo / Redo** stack (`Ctrl+Z` / `Ctrl+Y` and toolbar buttons) accurately restoring polygon vertices and Map/Zone/Boss/Portal coordinates.
- **Zone Drawer & Visual Mob Override Modal (`src/components/admin/worldWizard/MobOverrideModal.tsx`):**
  - Added inner Zone drawing (`CIRCLE`, `RECT`, `POLYGON`) with bilingual metadata, recommended level range, `fog_reveal_radius` ring, and `is_safe_zone`.
  - Built **Mob Override Modal** attached to the selected Zone: Base Mob picker, 3D Skin override, bilingual name/description/lore overrides, HP/damage/level/count/`respawn_sec`, per-skill weight/damage/cooldown table, `DIRECT_DROP` vs `CHEST_SPAWN` + `loot_table_id`/`chest_id`, and direct-on-canvas `spawn_area_polygon` drawing.
- **Click-to-Place Boss Arenas & Hybrid Portals (`WorldCanvas2D.tsx`, `AdminWorldWizardTab.tsx`):**
  - Added Click-to-Place Boss Arena mode (`(arena_x, arena_z)` + draggable `arena_radius` handle) with Boss/Skin/stat/`boss_respawn_sec`/Chest/Loot/`spawn_portal_id` inspector.
  - Added Click-to-Place Portals (`FIXED_DESTINATION` with Click-on-Map destination picker + directional arrow overlay to `(dest_map_id, dest_x, dest_z)`, plus full `WAYPOINT_NETWORK` support).
- **Spatial Validator UI Integration (`server/worldValidator.mjs`, `src/net/adminClient.ts`, `AdminWorldWizardTab.tsx`):**
  - Wired live draft validation (`POST /api/admin/releases/validate`) rejecting self-intersecting polygons, Boss Arenas outside parent Zones, missing/invalid `FIXED_DESTINATION` Portal targets, and `scale_distribution` sums `!= 1.0 ± 0.001`.
  - Added clickable validation error panel that pans/zooms and highlights the exact offending entity in red on the 2D Canvas.

### Changed
- Enriched `server/worldValidator.mjs` validation error entries with additive `entityType`, `entityId`, `zoneId`, and `mapId` metadata and added finite destination coordinate checks for `FIXED_DESTINATION` portals.
- Increased `POST /api/admin/releases/validate` JSON payload limit in `server/multiplayer.mjs` to `512KB` to support full working-draft override validation.
- Added typed Phase 5B/7A admin client helpers (`fetchAdminMobs`, `fetchAdminZoneMobSpawns`, `saveAdminZoneMobSpawn`, `fetchAdminBosses`, `fetchAdminZoneBossPlacements`, `saveAdminZoneBossPlacement`, `fetchAdminChests`, `fetchAdminPortals`, `saveAdminPortal`, `validateAdminWorldDraft`) in `src/net/adminClient.ts`.
- Wired lazy-loaded `Bản đồ 2D Wizard (Canvas)` tab in `src/components/admin/AdminPage.tsx`.

### Fixed
- Rendered selected Map resize and polygon vertex handles in a dedicated top-most SVG overlay layer so handles remain draggable even when overlapping Zones, Bosses, or Portals.

### Database
- *(None — Phase 7A introduces zero new SQL tables and wraps existing Phase 4–5B schema and CRUD APIs.)*

## [1.6.0] - 2026-12-06

### Added
- **Invulnerable NPCs (`STATIC` & `ROAM_POLYGON`) & Lazy Dialogue Fetch (`shared/npcSim.mjs`, `server/roomSim.mjs`, `server/multiplayer.mjs`, `src/components/canvas/WorldNpcsAndStores.tsx`):**
  - Implemented zero-allocation `stepNpcRoam`, `isPointInNpcPolygon`, `startNpcInteraction`, `endNpcInteraction`, `isPlayerInNpcSafeAura`, and `applyDamageToNpc` (strictly `0` damage, `invulnerable = true`).
  - Integrated NPCs into `server/roomSim.mjs` Active-Chunk Hibernation (`npcGrid` + `activeChunks`), pausing & rotating roaming NPCs to face players on `F`, and emitting `NPC_DIALOGUE_FORCE_CLOSE` (plus client HP-drop guard) whenever the player takes damage.
  - Added lazy-fetch endpoint `GET /api/world/npc/:id/dialogue` and excluded `dialogue_tree_i18n` from compiled `world_releases.manifest_json` to keep initial manifest payloads lightweight.
  - Wired `BLACKSMITH_REPAIR` NPCs/Stores to `item_repair_rules` with `requires_store_or_npc = true` (e.g., *Bột Quang Thạch* restoring `100%` durability).
- **Transactional Multi-Currency & Barter Store Engine (`server/npcsStoresEventsStore.mjs`, `server/multiplayer.mjs`, `src/components/ui/NpcStoreEventModals.tsx`):**
  - Added `POST /api/stores/:id/buy` wrapped in PostgreSQL `SELECT ... FOR UPDATE` transactions (for both Solo and Co-op), supporting `WORLD_STRUCTURE` and `NPC_BOUND` stores, `ITEM ↔ ITEM`, `CURRENCY ↔ ITEM/WEAPON/SKIN/CHARACTER/CURRENCY`, multi-ingredient `costs[]`, `stockLimitPerPlayer`, `requiredEventId`, and strict full-bag checks (`canAcquireInventoryItem`).
- **Dynamic Events & Achievements Engine (`server/npcsStoresEventsStore.mjs`, `server/multiplayer.mjs`, `src/store/usePhase6Store.ts`, `src/components/ui/NpcStoreEventModals.tsx`):**
  - Implemented progress tracking for all 6 objective types (`KILL_MOB`, `KILL_BOSS`, `EXPLORE_ZONE`, `COLLECT_ITEM`, `UNLOCK_PORTAL`, `WIN_PVP`) within `[start_at, end_at]` when `is_active = true`.
  - Added `GET/POST /api/events/progress` and transactional `POST /api/events/:id/claim` (`SELECT ... FOR UPDATE` on `player_event_progress` + `player_open_world_saves`) granting `SKIN`/`CHARACTER` (`player_unlocks`), `ITEM`/`WEAPON` (blocking on full bag without setting `claimed_at`), and `CURRENCY`, rejecting duplicate claims (`409 ALREADY_CLAIMED`).
  - Built responsive Desktop + Mobile Landscape bilingual `{ vi, en }` NPC Dialogue, Store Barter, Blacksmith Repair, and Events HUD/Modals.
- **Lazy-Loaded `/admin` CRUD (`src/components/admin/AdminNpcsStoresEventsTab.tsx`, `src/net/adminClient.ts`):**
  - Added responsive CRUD forms with Optimistic Locking (`409 Conflict`) for `npc_definitions`, `zone_npc_placements`, `store_definitions`, and `event_definitions`.

### Changed
- Extended `server/worldValidator.mjs` to validate static NPCs & `WORLD_STRUCTURE` stores inside parent Zones, non-self-intersecting `roam_polygon`, and all `store_id`/`skin_id`/`item_id`/`currency_id`/`character_id`/`event_id` references before Publish.
- Updated `server/releaseEngine.mjs`, `server/db.mjs`, and `src/data/worldManifest.ts` to compile and expose `stores`, `npcs` (without `dialogue_tree_i18n`), `zoneNpcPlacements`, and `events`.

### Fixed
- Prevented double-buy and double-claim concurrency exploits via row-level PostgreSQL `SELECT ... FOR UPDATE` locks across `player_open_world_saves` and `player_event_progress`.

### Database
- Added idempotent migration `server/migrations/0006_npcs_stores_events.sql` creating `store_definitions`, `npc_definitions`, `zone_npc_placements`, `event_definitions`, and `player_event_progress` with bilingual `{ vi, en }` seed data (*Thợ Rèn & Thương Nhân Orin*, *Học Giả Tuần Tra Lyra*, *Lò Rèn & Quầy Giao Dịch Thánh Đường*, *Đài Trao Đổi Quang Thạch*, *Kỵ Sĩ Dương Quang*, *Áo Choàng Bình Minh*, and 2 starter Events).

## [1.5.5] - 2026-12-06

### Added
- **Shared 100% Data-Driven Entity Spawner, Boss Phase Engine & Shared FFA Loot Resolver (`shared/worldEntities.mjs`, `shared/worldEntities.d.mts`):**
  - Added `resolveZoneMobSpawns` supporting full per-Zone overrides (`skin_id`, `override_name_i18n`, `override_description_i18n`, `override_lore_i18n`, `level_min/max`, `hp`, `base_damage`, `spawn_count`, `respawn_sec`, `spawn_area_polygon`, `skills_config`, `reward_mode`, `loot_table_id`, `chest_id`).
  - Added `resolveZoneBossPlacements` spawning Bosses at exact `(arena_x, arena_z)` with `arena_radius`, dynamic multi-phase transitions (`evaluateBossPhaseTransition` + `phase_shift` clip), `boss_respawn_sec` (`null` once per save vs `>0` farmable respawn keeping unlocked portals permanently active), `reward_mode` (`DIRECT_DROP | CHEST_SPAWN`), and `spawn_portal_id` unlock.
  - Added `rollLootTableDrops` enforcing Section 8 Mana Stone drops from small mobs (zero direct primary currency *Quang Thạch* drops from small mobs) and `selectWeightedEntitySkill` for weighted skill execution.
  - Added `isPlayerInsideBossArena` for Co-op Cross-Map Boss HP bar scoping.
- **Atomic Shared FFA (`SHARED_FFA`) Drops, World Chests & Hybrid Portals (`server/roomSim.mjs`, `server/multiplayer.mjs`, `src/components/ui/PortalTravelModal.tsx`):**
  - Implemented `claimLootItemAtomic` validating full-bag rules (`canAcquireInventoryItem`) BEFORE setting `claimed = true` so concurrent WS `PICKUP_DROP` events guarantee exactly 1 winner (zero duplication) and full-bag rejections emit bilingual `FULL_BAG_TOAST` without consuming/deleting the `WorldDrop`.
  - Added `openWorldChest` (`OPEN_CHEST`) with `idle_vfx_id`, `open_animation_clip`, `open_vfx_id`, public `WorldDrop` spawning, and automatic despawn after `despawn_after_open_sec`.
  - Added Hybrid Portals (`FIXED_DESTINATION` + `WAYPOINT_NETWORK`) via WS (`ACTIVATE_PORTAL`/`TELEPORT_PORTAL`) and REST (`/api/portals/unlocked`, `/api/portals/activate`), persisting `PORTAL` unlocks to `player_unlocks` and automatically revealing `zone.fog_reveal_radius` into `player_fog_of_war`.
  - Added per-player `mapId` tracking (`PLAYER_STATE` + `QUERY_PLAYER_CONTEXT`) and map-aware Boss HP bar scoping in `src/components/ui/HUD.tsx` for Co-op Cross-Map Isolation.
- **Admin CRUD APIs & Lazy-Loaded `/admin` UI (`server/skillsStore.mjs`, `server/multiplayer.mjs`, `src/components/admin/AdminEntitiesLootPortalsTab.tsx`):**
  - Added full CRUD with Optimistic Locking (`409 Conflict`) for `mob_definitions`, `zone_mob_spawns`, `boss_definitions`, `zone_boss_placements`, `chest_definitions`, `loot_tables`, and `portal_definitions`.

### Changed
- Tightened `server/worldValidator.mjs` with `isPointInZone` (CIRCLE/RECT/POLYGON) and full referential/spatial validation across all 7 Phase 5B tables before compiling `world_releases.manifest_json`.
- Expanded `src/data/worldManifest.ts` with typed definitions and getters for all Phase 5B manifest registries.

### Fixed
- Eliminated all remaining hardcoded mob/boss ID & kind checks (`boss-1`, `SLIME`, `WISP`, `WOLF`) across `server/roomSim.mjs`, `src/utils/enemyAi.ts`, `src/store/useGameStore.ts`, and `src/components/entities/Boss.tsx`.
- Fixed starter loot table item/currency references in `0005_skills_mobs_bosses_portals.sql` to match seeded `lumina_shard` and Mana Stone IDs.

### Database
- No new SQL tables added; appended idempotent Phase 5B starter seed data (Mana Stone mob loot tables, Boss loot table, Chests, Hybrid Portals, Mobs, dual-Zone Mob Spawns with overrides, multi-phase Boss & Placements) to `server/migrations/0005_skills_mobs_bosses_portals.sql`.

## [1.5.0] - 2026-12-06

### Added
- **Server Active-Chunk Hibernation & `O(1)` Spatial Grid Hash (`shared/spatialGrid.mjs`, `server/roomSim.mjs`):**
  - Extended `SpatialGridHash` with `getEntry` and zero-allocation `queryInChunks(chunkKeySet, outIds)` for exact `O(1)` chunk and cross-boundary radius lookups.
  - Partitioned server enemies, bosses, and living players into `64×64m` chunks in `server/roomSim.mjs`. Each 20Hz tick computes `activeChunks = union(AOI(alivePlayers))` using pre-allocated scratch buffers (zero per-tick allocations). Dormant chunks outside AOI receive `0` AI ticks and emit `0 bytes` over WebSocket, while active-chunk stationary entities retain delta-sync (`0 bytes`).
- **100% Data-Driven `SkillExecutor` & Client Telegraphs (`shared/skillExecutor.mjs`, `shared/skillExecutor.d.mts`, `src/components/canvas/SkillTelegraphLayer.tsx`):**
  - Implemented all 9 canonical `delivery_type`s (`MELEE_ARC`, `PROJECTILE`, `AOE_RING`, `AOE_ZONE`, `DASH_STRIKE`, `BEAM`, `SUMMON`, `BUFF_SELF`, `DEBUFF_TARGET`) with zero hardcoded skill ID/name checks.
  - Full support for `cooldown_ms`, `cast_time_ms` + `telegraph_config`, `status_effects`, `stamina_cost_flat`/`stamina_cost_per_sec`, `animation_slot_key`, 3 VFX slots (`cast_vfx_id`, `projectile_vfx_id`, `impact_vfx_id`), and `scale_with_entity` (e.g., `2.0×` entity scale doubles effective hitbox/AOE radius).
  - Added zero-allocation pooled 3D `SkillTelegraphLayer` mounted in `GameScene.tsx`.
- **Special Interactive Assets Runtime (`shared/specialAssets.mjs`, `shared/specialAssets.d.mts`, `server/roomSim.mjs`, `src/components/canvas/ManifestChunkStreamer.tsx`):**
  - Connected Deterministic Spawner & `POOLED_TRIGGER` to all 9 `effectType`s (`STEALTH` with `revealOnAttackSec` while mobs keep patrolling, `SLOW`, `DAMAGE_HAZARD`, `SPEED_BOOST`, `HEAL_REST`, `BOUNCE_PAD`, `RESOURCE_NODE` with `F` harvest via `harvest_loot_table_id` -> Shared FFA drops, `PUZZLE_TRIGGER`, `PERIODIC_HAZARD`).
  - Automatically scales sensor radius by each instance's rolled `scale` on both Server and Client Rapier sensors, emitting `idle_vfx_id` / `trigger_vfx_id`.
- **Skills Store & Minimal `/admin` CRUD (`server/skillsStore.mjs`, `src/components/admin/AdminSkillsTab.tsx`, `src/components/admin/AdminWorldAssetsTab.tsx`):**
  - Added lazy-loaded responsive `/admin` Skills CRUD tab (`AdminSkillsTab.tsx`) with Optimistic Locking (`updated_at`), all 9 `delivery_type`s, 3 VFX pickers, `scale_with_entity`, `telegraph_config`, `status_effects`, and bilingual `{ vi, en }`.
  - Upgraded `asset_definitions` form in `AdminWorldAssetsTab.tsx` to configure `special_effects` (with 9 quick presets), `idle_vfx_id`, `trigger_vfx_id`, and `harvest_loot_table_id`.

### Changed
- Integrated `skills`, `lootTables`, `chests`, `portals`, `mobs`, `zoneMobSpawns`, `bosses`, and `zoneBossPlacements` into `server/worldValidator.mjs` and `server/releaseEngine.mjs` (`world_releases.manifest_json` compilation).
- Added `/api/admin/skills` (`GET`, `POST`, `PUT`, `DELETE`) and `/api/admin/loot-tables` (`GET`) endpoints in `server/multiplayer.mjs`.

### Fixed
- Eliminated per-tick array allocations inside `RoomSimulation.broadcastSimTick()` by reusing pre-allocated scratch buffers.

### Database
- Added strictly idempotent migration `server/migrations/0005_skills_mobs_bosses_portals.sql` creating all 8 Phase 5 tables (`skill_definitions`, `loot_tables`, `chest_definitions`, `portal_definitions`, `mob_definitions`, `zone_mob_spawns`, `boss_definitions`, `zone_boss_placements`), bilingual `{ vi, en }`, `updated_at` Optimistic Locking, foreign keys to `maps`, `zones`, `model_skins`, `vfx_definitions`, `asset_definitions.harvest_loot_table_id`, and starter seed data for all 9 skill delivery types and 9 special interactive asset types.

## [1.4.5] - 2026-12-06

### Added
- **Shared Biome Sampler & Pre-Baked `512×512` `Index + Weight` Lookup Baker (`shared/biomeSampler.mjs`, `shared/biomeSampler.d.mts`, `src/utils/biomeTextureBaker.ts`):**
  - Implemented deterministic 2D Simplex Noise and exact Signed Distance Functions (SDF) for `CIRCLE`, `ROUNDED_RECT`, and `POLYGON` maps with `sort_order` priority tie-breaking.
  - Added fast CPU pre-baker (`bakeBiomeLookupTexture`) encoding `R = mapA_idx`, `G = mapB_idx`, `B = blendWeight`, `A = accent` into a `512×512` `THREE.DataTexture` in `< 50ms` even with `>= 5` adjacent polygon maps, with automatic `.dispose()` on manifest updates.
  - Added single-sample Terrain Fragment Shader (`createBiomeTerrainMaterial`) using **1 `texture2D` lookup per pixel** (zero polygon loops in GLSL) and integrated it into `src/components/canvas/WorldEnvironment.tsx`.
- **Shared `8×8m` Fog of War Bitmask Core & Persistence (`shared/fogOfWar.mjs`, `shared/fogOfWar.d.mts`, `src/store/useFogOfWarStore.ts`):**
  - Added `1 bit / 8×8m cell` bitmask utilities (`revealFogRadius`, `isFogCellRevealed`, `mergeFogBitsets`, base64 codecs).
  - Added `GET /api/fog-of-war` and `PUT /api/fog-of-war` REST endpoints in `server/multiplayer.mjs` and `server/worldMapStore.mjs` persisting to the existing `player_fog_of_war` table separated by `(player_id, mode: 'solo' | 'coop', map_id)` with server-side bitwise OR merge.
  - Added debounced/batched client sync (`useFogOfWarStore.ts`) that reveals cells as the player moves and provides the standard `revealPortalZoneFog(x, z, fogRevealRadius?)` hook for Portal activation (wired into `teleportToPortal` and ready for Phase 5B).

### Changed
- **Smooth Atmosphere, Lighting & Web Audio BGM Crossfade (`src/components/canvas/LightingAndSky.tsx`, `src/utils/audio.ts`):**
  - Continuously samples `sampleBiomeAt(x, z)` and `interpolateBiomeAtmosphere` (zero allocations in `useFrame`, clamped `dt <= 0.05s`) to smoothly lerp fog color, sky color, directional/hemisphere/ambient lighting, and Web Audio BGM crossfade gain (`setBiomeBgmBlend`) across Map borders without overlapping duplicate tracks.
- **Deterministic Border Prop Mixing (`shared/assetSpawner.mjs`, `src/components/canvas/ManifestChunkStreamer.tsx`):**
  - Updated `spawnZoneAssetsDeterministic` / `spawnWorldAssetsDeterministic` to accept `biomeMaps` and probabilistically taper/mix border props across Map A ↔ Map B transition bands using `mulberry32`.
- **World Map UI Fog Overlay & Zoom-Tiered Anti-Overlap Labels (`src/components/ui/HUD.tsx`):**
  - Overlaid the `8×8m` Fog of War veil onto the Minimap and expanded World Map with an exploration percentage badge.
  - Enforced **Zoom-Tiered Labels**: at `1×` (`< 2×`), all minor labels (`Bàn Rèn`, `Đền Gió`, `NPC`, etc.) remain hidden so icons stay clean with zero label overlaps; full bilingual `{ vi, en }` info appears on hover/tap or when zoomed `>= 2×` (with 2D bounding-box anti-overlap checks).
  - Hardened World Map touch controls to `>= 44×44px` across Desktop, Tablet, and Mobile Landscape with `touch-action: none` on the map canvas.

### Fixed
- Clamped `LightingAndSky.tsx` frame delta to `dt <= 0.05s` for strict tab-switch safety.
- Fixed World Map modal button sizing at Mobile Landscape widths (`>= 640px`) so touch buttons remain `44×44px` instead of shrinking to `36px`.

### Database
- *(No new SQL migration)* Reused existing `player_fog_of_war` table from `server/migrations/0004_maps_zones_assets_fow.sql` and verified `2×` idempotent re-execution with all 9 legacy tables intact.

## [1.4.0] - 2026-12-06

### Added
- **Deterministic World Asset Spawner (`shared/assetSpawner.mjs`, `shared/assetSpawner.d.mts`):**
  - Implemented `mulberry32(hashSeed(worldSeed, zoneId, spawnId))` deterministic asset placement shared identically between Client and Server (`<= 1e-4` parity on `(x, z)` and `scale_distribution` buckets `small/medium/large/giant`).
  - Supported `WHOLE_ZONE` (`CIRCLE`, `RECT`, `POLYGON`) and `POLYGON_REGION` (ray-casting point-in-polygon + `min_spacing_m` + `random_rotation_y`) plus deterministic scaled collider dimension calculation (`computeScaledColliderDimensions`).
  - Added `CHUNK_TIER_RADIUS` (`ECO=1`, `BALANCED=2`, `HIGH=3`) and `collectChunksForTier` helpers in `shared/spatialGrid.mjs`.
- **64×64m Chunk Streamer & Two-Tier `InstancedMesh` (`src/components/canvas/ManifestChunkStreamer.tsx`):**
  - Streams `64×64m` chunks around player position by graphics tier (`ECO = 3×3`, `BALANCED = 5×5`, `HIGH = 7×7`) with zero object allocations inside `useFrame` and hard `dt <= 0.05s` clamping.
  - Batches repeated assets by `(chunkKey, skinId, animationMode)` into `InstancedMesh` with `SHADER_SWAY` Vertex Shader wind motion (`onBeforeCompile`) and `POOLED_TRIGGER` reusable rig swap/return lifecycle.
  - Mounts Rapier primitive/sensor colliders scaled proportionally to each rolled instance's `scale` and cleans up GPU resources (`.dispose()`) & rigid bodies on chunk unmount.
- **World Maps, Zones, Assets & Spawns Store (`server/worldMapStore.mjs`) & Admin REST APIs:**
  - Added full CRUD with **Optimistic Locking** (`expectedUpdatedAt` -> HTTP `409 Conflict` / `OPTIMISTIC_LOCK_CONFLICT`) and audit logging at `/api/admin/maps*`, `/api/admin/zones*`, `/api/admin/asset-definitions*`, and `/api/admin/zone-spawns*`.
- **Lazy-Loaded `/admin` Phase 4A CRUD Tab (`src/components/admin/AdminWorldAssetsTab.tsx`):**
  - Added responsive Admin CRUD forms for `maps`, `zones`, `asset_definitions`, and `zone_asset_spawns` (JSON polygon editor, `scale_distribution` sum validation, `animation_mode`, `collider_type`) with Optimistic Lock `409 Conflict` warning banner and reload action.

### Changed
- **Manifest Compiler & Validator (`server/releaseEngine.mjs`, `server/worldValidator.mjs`, `server/db.mjs`, `src/data/worldManifest.ts`):** Integrated `maps`, `zones`, `assetDefinitions`, and `zoneAssetSpawns` into `world_releases.manifest_json` compilation and strict validation (`scale_distribution` sum `1.0 ± 0.001`, non-self-intersecting polygons, bilingual `{ vi, en }`, and referential integrity).
- **Graphics Quality Presets (`src/utils/graphicsQuality.ts`, `src/components/canvas/GameScene.tsx`):** Exposed `chunkStreamRadius` (`1 | 2 | 3`) per tier and mounted `<ManifestChunkStreamer />` inside `<Physics>`.

### Fixed
- Upgraded pre-existing `asset_definitions` table non-destructively in `0004_maps_zones_assets_fow.sql` (`ADD COLUMN IF NOT EXISTS` + updated `animation_mode` check constraint) so idempotent re-runs never fail on existing databases.

### Database
- Added idempotent migration `server/migrations/0004_maps_zones_assets_fow.sql` creating/upgrading `maps`, `zones`, `asset_definitions`, `zone_asset_spawns`, and `player_fog_of_war`, seeded with starter `open_world` Map (*Đồng Cỏ Khởi Nguyên / Meadow's Edge*), `pvp_arena` Map (*Đấu Trường Ánh Sáng / Sunlit Arena*), 4 starter Zones, 5 starter Asset Definitions, and 5 starter Zone Asset Spawns. All 9 legacy tables remain intact.

## [1.3.0] - 2026-12-06

### Added
- **Shared Stamina & Dynamic Inventory Core (`shared/stamina.mjs`, `shared/inventory.mjs`):**
  - Client-Predicted + Server-Reconciled Stamina engine with hard `dt <= 0.05s` clamp (preventing tab-switch tunneling/drain), `INSTANT` (`dash_roll` + `dashIframeMs`) and `PER_SEC` (`run`, `bow_draw`) rules, immediate cancel on stun/knockback, `exhaustedLockMs` lock at `0`, and server reconciliation when client drift `> 5` or exhausted status mismatches.
  - Dynamic Inventory Slot calculation `min(cap, clamp(character.baseInventorySlots ?? global.defaultInventorySlots, 4, cap) + bonusInventorySlots)`, strict full-bag blocking with bilingual toast (`FULL_BAG_TOAST`) while permitting stack merges into partial stacks, safe overflow preservation when Admin lowers slot limits, and low-durability (`<= 20%`) / deduction helpers.
- **Characters, Currencies, Items, Durability & Repair Store (`server/characterItemsStore.mjs`):**
  - Full Admin CRUD REST APIs (`/api/admin/characters`, `/api/admin/currencies`, `/api/admin/items`, `/api/admin/repair-rules`) with Optimistic Locking (`expectedUpdatedAt`) and audit logging, plus `GET /api/player/unlocks`.
  - Anti-dupe transactional REST endpoints (`POST /api/inventory/repair`, `POST /api/inventory/use-bag-upgrade`) wrapped in PostgreSQL `SELECT ... FOR UPDATE` transactions.
- **Server RoomSim Authoritative Systems (`server/roomSim.mjs`, `server/multiplayer.mjs`):**
  - Authoritative stamina stepping & `STAMINA_RECONCILE` emission, `EMOTE` broadcast to Co-op peers, authoritative weapon durability deduction emitting `DURABILITY_DELTA { itemInstanceId, currentDurability, maxDurability, broken, breakVfxId }`, and `DROP_ITEM` / `PICKUP_DROP` spawning 3D `WorldDrop`s preserving exact `skinId`, `qty`, `currentDurability`, `maxDurability`, and automatic despawn after `world_drop_despawn_sec`.
- **Client Runtime, HUD, Emote Wheel, Character Select & Dynamic Bag UI (`src/store/usePhase3Store.ts`, `src/components/ui/Phase3HudWidgets.tsx`, `src/components/ui/InventoryModal.tsx`):**
  - Responsive Stamina HUD (Desktop + Mobile Landscape), low-durability `<= 20%` alert, Unarmed Fallback (`unarmed_base_damage`) when weapons break at `0` with break VFX + bilingual toast, Emote Wheel (`[G]` / button) syncing to `RemotePlayers.tsx`, Character Selection modal, and Inventory Drop (with quantity slider for stackables) / Repair / `BAG_UPGRADE` controls.
- **Lazy-Loaded `/admin` Phase 3 CRUD Tab (`src/components/admin/AdminCharactersItemsTab.tsx`):**
  - Responsive Admin tab for authoring Characters (with **Stamina by Animation** matrix & `baseInventorySlots`), Currencies, Items/Weapons (durability & `BAG_UPGRADE`), and Repair Rules.

### Changed
- **Manifest Compiler & Validator (`server/releaseEngine.mjs`, `server/worldValidator.mjs`, `src/data/worldManifest.ts`):** Compiled `characters`, `currencies`, `items`, and `repairRules` into `world_releases.manifest_json` with full bilingual and referential validation (enforcing `has_durability => stackable=false, max_stack=1`).
- **Orphan Blob GC (`server/blobStorage.mjs`):** Preserved blobs referenced by `currencies.logo_blob_id` and `item_definitions.icon_blob_id`.
- **3D Loot & Player Integration (`src/components/entities/Player.tsx`, `LootManager.tsx`, `RemotePlayers.tsx`, `src/net/multiplayerClient.ts`):** Integrated Stamina dash/drain, durability loss on attacks, 3D ground drops for stackable/durable items, and Co-op emote bubbles.

### Fixed
- Prevented softlock when all durable weapons break by automatically equipping an zero-slot Unarmed Strike fallback using `unarmed_base_damage`.

### Database
- Added idempotent migration `server/migrations/0003_characters_items_durability.sql` creating `character_definitions`, `currencies`, `item_definitions`, `item_repair_rules`, and `player_unlocks` with complete bilingual `{ vi, en }` seed data: *Quang Thạch / Lumina Shard*, 4 Mana Stones (*Ma Thạch Vụn*, *Ma Thạch Rừng Xanh*, *Ma Thạch Tàn Tro*, *Tinh Hoa Cổ Thần*), 2 Repair Items (*Đá Mài Cổ*, *Bột Quang Thạch*) + rules, 1 Bag Upgrade (*Túi Không Gian Nhỏ* `+4` slots), 2 durable starter weapons, and starter Character (*Hiệp Sĩ Rừng / Forest Warden*, `16` slots).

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
