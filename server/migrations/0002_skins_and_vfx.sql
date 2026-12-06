-- ============================================================================
-- Migration 0002: Universal 3D Skins Library (`model_skins`) & VFX Studio (`vfx_definitions`)
-- Phase 2 (v1.2.0) — Strictly Idempotent, Auto-Migrates Legacy `asset_skin_versions`
-- ============================================================================

-- 1. model_skins: Universal 3D model registry covering all 13 canonical categories
CREATE TABLE IF NOT EXISTS model_skins (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (
    category IN (
      'character',
      'npc',
      'mob',
      'boss',
      'weapon',
      'item',
      'asset',
      'special_asset',
      'vfx',
      'currency',
      'chest',
      'portal',
      'store'
    )
  ),
  owner_entity_id TEXT,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  blob_id BIGINT REFERENCES asset_blobs(id) ON DELETE RESTRICT,
  scale REAL NOT NULL DEFAULT 1.0 CHECK (scale > 0 AND scale <= 20.0),
  offset_y REAL NOT NULL DEFAULT 0.0 CHECK (offset_y >= -20.0 AND offset_y <= 20.0),
  rotation_y REAL NOT NULL DEFAULT 0.0 CHECK (rotation_y >= -360.0 AND rotation_y <= 360.0),
  triangles INT NOT NULL DEFAULT 0 CHECK (triangles >= 0),
  meshes INT NOT NULL DEFAULT 0 CHECK (meshes >= 0),
  detected_nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  detected_animations JSONB NOT NULL DEFAULT '[]'::jsonb,
  animation_bindings JSONB NOT NULL DEFAULT '{}'::jsonb,
  unlock_type TEXT NOT NULL DEFAULT 'FREE' CHECK (unlock_type IN ('FREE', 'STORE', 'EVENT')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_model_skins_category
  ON model_skins (category, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_model_skins_owner
  ON model_skins (owner_entity_id)
  WHERE owner_entity_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_model_skins_blob_id
  ON model_skins (blob_id)
  WHERE blob_id IS NOT NULL;

-- 2. vfx_definitions: Data-driven VFX Studio library
CREATE TABLE IF NOT EXISTS vfx_definitions (
  id TEXT PRIMARY KEY,
  name_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  description_i18n JSONB NOT NULL DEFAULT '{"vi":"","en":""}'::jsonb,
  vfx_type TEXT NOT NULL DEFAULT 'PROCEDURAL_SHADER' CHECK (
    vfx_type IN ('GLB_ANIMATED', 'BILLBOARD', 'PROCEDURAL_SHADER')
  ),
  skin_id TEXT REFERENCES model_skins(id) ON DELETE SET NULL,
  shader_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  duration_ms INT NOT NULL DEFAULT 600 CHECK (duration_ms > 0 AND duration_ms <= 60000),
  attach_socket TEXT NOT NULL DEFAULT 'VFX_ORIGIN' CHECK (
    attach_socket IN ('GROUND', 'CENTER', 'VFX_ORIGIN', 'RIGHT_HAND', 'TARGET')
  ),
  scale REAL NOT NULL DEFAULT 1.0 CHECK (scale > 0 AND scale <= 20.0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vfx_definitions_type
  ON vfx_definitions (vfx_type, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_vfx_definitions_skin_id
  ON vfx_definitions (skin_id)
  WHERE skin_id IS NOT NULL;

-- 3. Auto-migrate legacy `asset_skin_versions` -> `asset_blobs` + `model_skins` (non-destructive, idempotent)
DO $$
BEGIN
  IF to_regclass('public.asset_skin_versions') IS NOT NULL THEN
    -- 3a. Deduplicate binary payloads into content-addressed `asset_blobs`
    INSERT INTO asset_blobs (sha256, mime_type, byte_size, data, created_at)
    SELECT DISTINCT ON (LOWER(asv.sha256))
      LOWER(asv.sha256),
      'model/gltf-binary',
      asv.size_bytes,
      asv.data,
      asv.created_at
    FROM asset_skin_versions asv
    WHERE asv.sha256 IS NOT NULL
      AND LENGTH(asv.sha256) = 64
      AND asv.data IS NOT NULL
      AND asv.size_bytes > 0
      AND asv.size_bytes <= 5242880
    ORDER BY LOWER(asv.sha256), asv.created_at ASC
    ON CONFLICT (sha256) DO NOTHING;

    -- 3b. Migrate version metadata into `model_skins` with deterministic IDs
    INSERT INTO model_skins (
      id,
      category,
      owner_entity_id,
      name_i18n,
      blob_id,
      scale,
      offset_y,
      rotation_y,
      unlock_type,
      is_default,
      updated_at,
      created_at
    )
    SELECT
      'legacy_skin_' || asv.id::text AS id,
      CASE
        WHEN asv.asset_key = 'player' THEN 'character'
        WHEN asv.asset_key LIKE 'weapon_%' OR asv.asset_key = 'torch' THEN 'weapon'
        WHEN asv.asset_key LIKE 'enemy_%' THEN 'mob'
        WHEN asv.asset_key LIKE 'boss_%' THEN 'boss'
        WHEN asv.asset_key IN ('prop_chest', 'airdrop_chest') THEN 'chest'
        WHEN asv.asset_key = 'teleport_portal' THEN 'portal'
        WHEN asv.asset_key LIKE 'vfx_%' THEN 'vfx'
        WHEN asv.asset_key IN ('forge_altar', 'wind_shrine', 'prop_shrine', 'explosive_pod', 'bear_trap') THEN 'special_asset'
        ELSE 'asset'
      END AS category,
      asv.asset_key AS owner_entity_id,
      jsonb_build_object(
        'vi', COALESCE(NULLIF(TRIM(asv.label), ''), asv.asset_key || ' v' || asv.version_num::text),
        'en', COALESCE(NULLIF(TRIM(asv.label), ''), asv.asset_key || ' v' || asv.version_num::text)
      ) AS name_i18n,
      ab.id AS blob_id,
      GREATEST(0.1, LEAST(20.0, asv.scale)) AS scale,
      GREATEST(-20.0, LEAST(20.0, asv.offset_y)) AS offset_y,
      GREATEST(-360.0, LEAST(360.0, asv.rotation_y)) AS rotation_y,
      'FREE' AS unlock_type,
      asv.is_active AS is_default,
      asv.created_at AS updated_at,
      asv.created_at AS created_at
    FROM asset_skin_versions asv
    JOIN asset_blobs ab ON ab.sha256 = LOWER(asv.sha256)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
