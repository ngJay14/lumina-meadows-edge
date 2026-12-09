-- 0003_asset_blobs_filename.sql
-- Idempotent migration: ensure legacy asset_blobs tables created prior to Map Asset Library
-- include the filename column required by storeMapAssetGlbBlob and getAssetBlobBySha256.

ALTER TABLE asset_blobs
  ADD COLUMN IF NOT EXISTS filename TEXT NOT NULL DEFAULT 'model.glb';
