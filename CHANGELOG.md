# Changelog

All notable changes to **Lumina — Meadow's Edge** are documented in this file.

## [1.1.0] - 2026-12-07

### Added
- **Multi-Region Open World Core (`shared/worldRegions.mjs`)**: Data-driven 10-biome default world (*Snowfell Hills*, *Cherry Grove*, *Mushroom Hollow*, *Autumn Wood*, *The Greenwood*, *Bamboo Hush*, *Misty Fen*, *Red Dunes*, *Flower Meadow*, *The Quiet Shore*) with organic noise-blended borders, deterministic PRNG, and expanded default `720×720m` open-world map (`halfSize = 360m`, admin-configurable `100–600m` up to `1200×1200m`).
- **PostgreSQL Persistence & Live Sync (`server/migrations/0001_world_regions.sql`, `server/db.mjs`, `server/multiplayer.mjs`)**: Added `world_map_configs` table, `GET /api/world-regions`, `GET/PUT /api/admin/world-regions`, `POST /api/admin/world-regions/reset`, and real-time WebSocket `WORLD_REGIONS_UPDATED` broadcasting.
- **3D Pre-Baked Multi-Biome Terrain, Animated Waterways & Bridges (`src/utils/biomeTextureBaker.ts`, `src/components/canvas/WorldBiomeTerrainAndWater.tsx`)**: Single-lookup `Index + Weight` biome terrain shader, zero-allocation GPU water shaders for flowing rivers & lapping lakes/bays (configurable live in `/admin`), biome-weighted procedural props with zero-draw-call `InstancedMesh` foliage tinting, smooth atmosphere lerping (`LightingAndSky.tsx`), and auto-generated timber/stone bridges at road × deep-river intersections.
- **Centralized World Physical & Ecological Rules (`shared/worldPhysicalRules.mjs`)**: Single Source of Truth enforcing no grass/flowers/props on rivers, lakes, shorelines, bridges, or bridge approaches, shallow-water movement slow, and deep-water smooth bank blocking.
- **Painted Multi-Biome World Map (`src/components/ui/HUD.tsx`)**: Upgraded Minimap & Expanded World Map to render the pre-baked painted biome canvas, rivers, lakes, trails, bridges, glowing waypoint rings, zoom-tiered bilingual region names, and live current-region HUD badge.
- **Admin 2D Interactive World Map & Region Editor (`src/components/admin/AdminWorldMapTab.tsx`, `AdminNumericInput.tsx`)**: Lazy-loaded `/admin` tab with live drag-and-drop region positioning, width/height resize handles, waypoint dragging, river/lake control-point editing, water animation controls, ergonomic clearable numeric inputs, Undo/Redo, JSON Export/Import, and live broadcast.
