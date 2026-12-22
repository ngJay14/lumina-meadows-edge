import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_SNAPSHOT_DIR = path.resolve(__dirname, '..', 'content-snapshot');
export const SNAPSHOT_FILENAME = 'snapshot.json';
export const SNAPSHOT_SCHEMA_VERSION = 1;
const SIZE_WARN_BYTES = 50 * 1024 * 1024; // 50 MB soft warning for Git repo hygiene
const SHA256_REGEX = /[a-f0-9]{64}/gi;

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256String(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .filter((k) => value[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`)
    .join(',')}}`;
}

function inferBlobExtension(mimeType, filename) {
  const cleanName = String(filename || '').trim().toLowerCase();
  const extMatch = cleanName.match(/(\.[a-z0-9]{2,6})$/);
  if (
    extMatch &&
    ['.glb', '.gltf', '.png', '.webp', '.jpg', '.jpeg', '.ktx2', '.bin', '.mp3', '.ogg', '.wav'].includes(
      extMatch[1]
    )
  ) {
    return extMatch[1] === '.jpeg' ? '.jpg' : extMatch[1];
  }
  const mime = String(mimeType || '').toLowerCase();
  if (mime.includes('gltf-binary')) return '.glb';
  if (mime.includes('gltf+json')) return '.gltf';
  if (mime.includes('png')) return '.png';
  if (mime.includes('webp')) return '.webp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return '.jpg';
  if (mime.includes('mpeg') || mime.includes('mp3')) return '.mp3';
  if (mime.includes('ogg')) return '.ogg';
  if (mime.includes('wav')) return '.wav';
  return '.bin';
}

function collectSha256StringsDeep(value, targetSet) {
  if (!value) return;
  if (typeof value === 'string') {
    const matches = value.match(SHA256_REGEX);
    if (matches) {
      for (const m of matches) {
        targetSet.add(m.toLowerCase());
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectSha256StringsDeep(item, targetSet);
    }
    return;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) {
      collectSha256StringsDeep(v, targetSet);
    }
  }
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function computeSnapshotHash(payload) {
  return sha256String(canonicalStringify(payload));
}

async function cleanStaleFiles(dirPath, keepFileNames) {
  if (!fs.existsSync(dirPath)) return 0;
  const entries = await fsp.readdir(dirPath, { withFileTypes: true });
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!keepFileNames.has(entry.name)) {
      await fsp.unlink(path.join(dirPath, entry.name));
      removed += 1;
    }
  }
  return removed;
}

/**
 * Export all 7 authoring/configuration tables from PostgreSQL into a deterministic,
 * Git-friendly snapshot directory (`content-snapshot/snapshot.json` + binary blobs).
 * Never exports player/runtime tables (`players`, `player_open_world_saves`, `matches`, etc.).
 */
export async function exportContentSnapshot(
  pool,
  {
    outDir = DEFAULT_SNAPSHOT_DIR,
    includeInactiveSkins = false,
    includeOrphanBlobs = false,
  } = {}
) {
  const [
    gameConfigRes,
    worldMapRes,
    mapAssetsRes,
    creatureAssetsRes,
    skillDefsRes,
    skinsRes,
    allBlobsMetaRes,
    currenciesRes,
    itemsRes,
    charactersRes,
    characterSkinsRes,
    weatherPresetsRes,
    npcsRes,
  ] = await Promise.all([
    pool.query(`SELECT id, config, updated_by FROM game_config WHERE id = 'default' LIMIT 1`),
    pool.query(`SELECT id, config_json, version, updated_by FROM world_map_configs WHERE id = 'default' LIMIT 1`),
    pool.query(
      `SELECT id, slug, name_i18n, description_i18n, lore_i18n, behavior_type, tags,
              default_model_path, blob_sha256, model_meta_json, transform_json,
              animation_json, collider_json, placement_json, behavior_config_json,
              is_builtin, updated_by
       FROM map_assets
       ORDER BY id ASC`
    ),
    pool.query(
      `SELECT id, slug, category, tier, archetype, element, name_i18n, title_i18n,
              description_i18n, lore_i18n, tags, default_model_path, blob_sha256,
              model_meta_json, transform_json, animation_json, combat_stats_json,
              ai_behavior_json, skills_json, rewards_json, vfx_json,
              is_builtin, updated_by
       FROM creature_assets
       ORDER BY id ASC`
    ),
    pool.query(
      `SELECT id, slug, owner_scope, delivery_type, element, name_i18n, description_i18n,
              targeting_json, timing_json, telegraph_json, payload_json,
              presentation_json, phase2_override_json, is_builtin, updated_by
       FROM skill_definitions
       ORDER BY id ASC`
    ),
    pool.query(
      includeInactiveSkins
        ? `SELECT asset_key, version_num, label, filename, size_bytes, sha256,
                  scale, offset_y, rotation_y, is_active, uploaded_by
           FROM asset_skin_versions
           ORDER BY asset_key ASC, version_num ASC`
        : `SELECT asset_key, version_num, label, filename, size_bytes, sha256,
                  scale, offset_y, rotation_y, is_active, uploaded_by
           FROM asset_skin_versions
           WHERE is_active = TRUE
           ORDER BY asset_key ASC, version_num ASC`
    ),
    pool.query(
      `SELECT sha256, mime_type, byte_size, filename
       FROM asset_blobs
       ORDER BY sha256 ASC`
    ),
    pool.query(
      `SELECT id, slug, is_primary, name_json, description_json,
              icon_blob_sha256, model_blob_sha256, default_model_path, config_json, is_builtin
       FROM currency_definitions
       ORDER BY id ASC`
    ).catch(() => ({ rows: [] })),
    pool.query(
      `SELECT id, slug, item_type, weapon_class, rarity, name_json, description_json,
              icon_blob_sha256, model_blob_sha256, default_model_path, config_json, is_builtin
       FROM item_definitions
       ORDER BY id ASC`
    ).catch(() => ({ rows: [] })),
    pool.query(
      `SELECT id, slug, archetype, is_enabled, sort_order, name_json, title_json,
              description_json, lore_json, icon_blob_sha256, default_skin_id, default_gender,
              weapon_config_json, base_stats_json, skills_json, unlock_config_json, is_builtin
       FROM character_definitions
       ORDER BY sort_order ASC, id ASC`
    ).catch(() => ({ rows: [] })),
    pool.query(
      `SELECT id, slug, character_id, rarity, is_default, is_enabled, name_json,
              description_json, lore_json, flavor_quote_json, origin_json,
              icon_blob_sha256, model_blob_sha256, default_model_path,
              female_model_blob_sha256, female_default_model_path, model_meta_json,
              transform_json, animation_bindings_json, ambient_vfx_json, skin_vfx_json, acquisition_json, is_builtin
       FROM character_skins
       ORDER BY character_id ASC, id ASC`
    ).catch(() => ({ rows: [] })),
    pool.query(
      `SELECT id, slug, name_i18n, description_i18n, category, icon_key,
              default_particle_model_path, particle_blob_sha256, particle_model_meta_json,
              particles_json, footprints_json, atmosphere_json, player_effects_json,
              is_builtin, updated_by
       FROM weather_presets
       ORDER BY id ASC`
    ).catch(() => ({ rows: [] })),
    pool.query(
      `SELECT id, slug, role, is_enabled, sort_order,
              name_i18n, title_i18n, description_i18n, lore_i18n, tags,
              default_model_path, blob_sha256, icon_blob_sha256, model_meta_json,
              transform_json, animation_json, interaction_json, services_json,
              shop_offers_json, dialogue_json, quests_json, is_builtin, updated_by
       FROM npc_definitions
       ORDER BY sort_order ASC, id ASC`
    ).catch(() => ({ rows: [] })),
  ]);

  const gameConfigRow = gameConfigRes.rows[0] || null;
  const worldMapRow = worldMapRes.rows[0] || null;

  // Determine referenced blob SHA-256 hashes (map_assets, creature_assets, world_map_configs, game_config)
  const referencedShas = new Set();
  for (const row of mapAssetsRes.rows) {
    if (row.blob_sha256) referencedShas.add(String(row.blob_sha256).toLowerCase());
  }
  for (const row of creatureAssetsRes.rows) {
    if (row.blob_sha256) referencedShas.add(String(row.blob_sha256).toLowerCase());
  }
  for (const row of currenciesRes.rows) {
    if (row.icon_blob_sha256) referencedShas.add(String(row.icon_blob_sha256).toLowerCase());
    if (row.model_blob_sha256) referencedShas.add(String(row.model_blob_sha256).toLowerCase());
  }
  for (const row of itemsRes.rows) {
    if (row.icon_blob_sha256) referencedShas.add(String(row.icon_blob_sha256).toLowerCase());
    if (row.model_blob_sha256) referencedShas.add(String(row.model_blob_sha256).toLowerCase());
  }
  for (const row of charactersRes.rows) {
    if (row.icon_blob_sha256) referencedShas.add(String(row.icon_blob_sha256).toLowerCase());
  }
  for (const row of weatherPresetsRes.rows) {
    if (row.particle_blob_sha256) referencedShas.add(String(row.particle_blob_sha256).toLowerCase());
    if (row.footprints_json?.blobSha256) referencedShas.add(String(row.footprints_json.blobSha256).toLowerCase());
  }
  for (const row of npcsRes.rows) {
    if (row.blob_sha256) referencedShas.add(String(row.blob_sha256).toLowerCase());
    if (row.icon_blob_sha256) referencedShas.add(String(row.icon_blob_sha256).toLowerCase());
  }
  for (const row of characterSkinsRes.rows) {
    if (row.icon_blob_sha256) referencedShas.add(String(row.icon_blob_sha256).toLowerCase());
    if (row.model_blob_sha256) referencedShas.add(String(row.model_blob_sha256).toLowerCase());
  }
  if (worldMapRow?.config_json) {
    collectSha256StringsDeep(worldMapRow.config_json, referencedShas);
  }
  if (gameConfigRow?.config) {
    collectSha256StringsDeep(gameConfigRow.config, referencedShas);
  }

  const selectedBlobsMeta = includeOrphanBlobs
    ? allBlobsMetaRes.rows
    : allBlobsMetaRes.rows.filter((b) => referencedShas.has(String(b.sha256).toLowerCase()));
  const skippedOrphanBlobs = allBlobsMetaRes.rows.length - selectedBlobsMeta.length;

  const blobsDir = path.join(outDir, 'blobs');
  const skinsDir = path.join(outDir, 'skins');
  await fsp.mkdir(blobsDir, { recursive: true });
  await fsp.mkdir(skinsDir, { recursive: true });

  // Stream blobs one-by-one to keep memory low
  const keepBlobFiles = new Set();
  const blobsManifest = [];
  let totalBlobBytes = 0;

  for (const meta of selectedBlobsMeta) {
    const sha = String(meta.sha256).toLowerCase();
    const ext = inferBlobExtension(meta.mime_type, meta.filename);
    const fileName = `${sha}${ext}`;
    const relPath = `blobs/${fileName}`;
    const absPath = path.join(blobsDir, fileName);

    const dataRes = await pool.query(`SELECT data FROM asset_blobs WHERE sha256 = $1 LIMIT 1`, [meta.sha256]);
    const buf = dataRes.rows[0]?.data;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      throw new Error(`Missing binary data for asset_blobs.sha256=${sha}`);
    }
    const actualSha = sha256Buffer(buf);
    if (actualSha !== sha) {
      throw new Error(`Integrity mismatch in asset_blobs: expected ${sha}, got ${actualSha}`);
    }

    await fsp.writeFile(absPath, buf);
    keepBlobFiles.add(fileName);
    totalBlobBytes += buf.length;

    blobsManifest.push({
      sha256: sha,
      mimeType: meta.mime_type || 'model/gltf-binary',
      byteSize: buf.length,
      filename: meta.filename || `model${ext}`,
      file: relPath,
    });
  }

  // Stream skin binaries one-by-one (deduplicated on disk by sha256)
  const keepSkinFiles = new Set();
  const writtenSkinShas = new Set();
  const skinsManifest = [];
  let totalSkinBytes = 0;

  for (const skin of skinsRes.rows) {
    const dataRes = await pool.query(
      `SELECT data FROM asset_skin_versions WHERE asset_key = $1 AND version_num = $2 LIMIT 1`,
      [skin.asset_key, skin.version_num]
    );
    const buf = dataRes.rows[0]?.data;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      throw new Error(`Missing binary data for asset_skin_versions (${skin.asset_key} v${skin.version_num})`);
    }
    const actualSha = sha256Buffer(buf);
    const fileName = `${actualSha}.glb`;
    const relPath = `skins/${fileName}`;
    const absPath = path.join(skinsDir, fileName);

    if (!writtenSkinShas.has(actualSha)) {
      await fsp.writeFile(absPath, buf);
      writtenSkinShas.add(actualSha);
      totalSkinBytes += buf.length;
    }
    keepSkinFiles.add(fileName);

    skinsManifest.push({
      assetKey: skin.asset_key,
      versionNum: Number(skin.version_num),
      label: skin.label || '',
      filename: skin.filename || `${skin.asset_key}.glb`,
      sizeBytes: buf.length,
      sha256: actualSha,
      scale: Number(skin.scale ?? 1.0),
      offsetY: Number(skin.offset_y ?? 0.0),
      rotationY: Number(skin.rotation_y ?? 0.0),
      isActive: Boolean(skin.is_active),
      uploadedBy: skin.uploaded_by || 'admin',
      file: relPath,
    });
  }

  await cleanStaleFiles(blobsDir, keepBlobFiles);
  await cleanStaleFiles(skinsDir, keepSkinFiles);

  const payload = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    includeInactiveSkins: Boolean(includeInactiveSkins),
    gameConfig: gameConfigRow
      ? {
          id: 'default',
          config: gameConfigRow.config || {},
          updatedBy: gameConfigRow.updated_by || 'snapshot',
        }
      : null,
    worldMapConfig: worldMapRow
      ? {
          id: 'default',
          version: Number(worldMapRow.version || 1),
          configJson: worldMapRow.config_json || {},
          updatedBy: worldMapRow.updated_by || 'snapshot',
        }
      : null,
    blobs: blobsManifest,
    assetSkins: skinsManifest,
    currencyDefinitions: currenciesRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      isPrimary: Boolean(r.is_primary),
      nameJson: r.name_json || { vi: '', en: '' },
      descriptionJson: r.description_json || { vi: '', en: '' },
      iconBlobSha256: r.icon_blob_sha256 ? String(r.icon_blob_sha256).toLowerCase() : null,
      modelBlobSha256: r.model_blob_sha256 ? String(r.model_blob_sha256).toLowerCase() : null,
      defaultModelPath: r.default_model_path || '',
      configJson: r.config_json || {},
      isBuiltin: Boolean(r.is_builtin),
    })),
    itemDefinitions: itemsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      itemType: r.item_type || 'CONSUMABLE_HP',
      weaponClass: r.weapon_class || null,
      rarity: r.rarity || 'COMMON',
      nameJson: r.name_json || { vi: '', en: '' },
      descriptionJson: r.description_json || { vi: '', en: '' },
      iconBlobSha256: r.icon_blob_sha256 ? String(r.icon_blob_sha256).toLowerCase() : null,
      modelBlobSha256: r.model_blob_sha256 ? String(r.model_blob_sha256).toLowerCase() : null,
      defaultModelPath: r.default_model_path || '',
      configJson: r.config_json || {},
      isBuiltin: Boolean(r.is_builtin),
    })),
    characterDefinitions: charactersRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      archetype: r.archetype || 'CUSTOM',
      isEnabled: Boolean(r.is_enabled),
      sortOrder: Number(r.sort_order) || 0,
      nameJson: r.name_json || { vi: '', en: '' },
      titleJson: r.title_json || { vi: '', en: '' },
      descriptionJson: r.description_json || { vi: '', en: '' },
      loreJson: r.lore_json || { vi: '', en: '' },
      iconBlobSha256: r.icon_blob_sha256 ? String(r.icon_blob_sha256).toLowerCase() : null,
      defaultSkinId: r.default_skin_id || '',
      weaponConfigJson: r.weapon_config_json || {},
      baseStatsJson: r.base_stats_json || {},
      skillsJson: r.skills_json || [],
      unlockConfigJson: r.unlock_config_json || { mode: 'FREE' },
      isBuiltin: Boolean(r.is_builtin),
    })),
    characterSkins: characterSkinsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      characterId: r.character_id,
      rarity: r.rarity || 'COMMON',
      isDefault: Boolean(r.is_default),
      isEnabled: Boolean(r.is_enabled),
      nameJson: r.name_json || { vi: '', en: '' },
      descriptionJson: r.description_json || { vi: '', en: '' },
      loreJson: r.lore_json || { vi: '', en: '' },
      flavorQuoteJson: r.flavor_quote_json || { vi: '', en: '' },
      originJson: r.origin_json || { vi: '', en: '' },
      iconBlobSha256: r.icon_blob_sha256 ? String(r.icon_blob_sha256).toLowerCase() : null,
      modelBlobSha256: r.model_blob_sha256 ? String(r.model_blob_sha256).toLowerCase() : null,
      defaultModelPath: r.default_model_path || '',
      modelMetaJson: r.model_meta_json || {},
      transformJson: r.transform_json || {},
      animationBindingsJson: r.animation_bindings_json || {},
      ambientVfxJson: r.ambient_vfx_json || {},
      skinVfxJson: r.skin_vfx_json || {},
      acquisitionJson: r.acquisition_json || { mode: 'FREE' },
      isBuiltin: Boolean(r.is_builtin),
    })),
    weatherPresets: weatherPresetsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      nameI18n: r.name_i18n || { vi: '', en: '' },
      descriptionI18n: r.description_i18n || { vi: '', en: '' },
      category: r.category || 'PRECIPITATION',
      iconKey: r.icon_key || 'clear',
      defaultParticleModelPath: r.default_particle_model_path || null,
      particleBlobSha256: r.particle_blob_sha256 ? String(r.particle_blob_sha256).toLowerCase() : null,
      particleModelMetaJson: r.particle_model_meta_json || {},
      particlesJson: r.particles_json || {},
      footprintsJson: r.footprints_json || {},
      atmosphereJson: r.atmosphere_json || {},
      playerEffectsJson: r.player_effects_json || {},
      isBuiltin: Boolean(r.is_builtin),
      updatedBy: r.updated_by || 'admin',
    })),
    npcs: npcsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      role: r.role || 'CUSTOM',
      isEnabled: r.is_enabled !== false,
      sortOrder: Number(r.sort_order || 0),
      nameI18n: r.name_i18n || { vi: '', en: '' },
      titleI18n: r.title_i18n || { vi: '', en: '' },
      descriptionI18n: r.description_i18n || { vi: '', en: '' },
      loreI18n: r.lore_i18n || { vi: '', en: '' },
      tags: Array.isArray(r.tags) ? r.tags : [],
      defaultModelPath: r.default_model_path || '/models/npcs/npc_merchant.glb',
      blobSha256: r.blob_sha256 ? String(r.blob_sha256).toLowerCase() : null,
      iconBlobSha256: r.icon_blob_sha256 ? String(r.icon_blob_sha256).toLowerCase() : null,
      modelMetaJson: r.model_meta_json || {},
      transformJson: r.transform_json || {},
      animationJson: r.animation_json || {},
      interactionJson: r.interaction_json || {},
      servicesJson: r.services_json || {},
      shopOffersJson: Array.isArray(r.shop_offers_json) ? r.shop_offers_json : [],
      dialogueJson: r.dialogue_json || {},
      questsJson: Array.isArray(r.quests_json) ? r.quests_json : [],
      isBuiltin: Boolean(r.is_builtin),
      updatedBy: r.updated_by || 'snapshot',
    })),
    mapAssets: mapAssetsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      nameI18n: r.name_i18n || { vi: '', en: '' },
      descriptionI18n: r.description_i18n || { vi: '', en: '' },
      loreI18n: r.lore_i18n || { vi: '', en: '' },
      behaviorType: r.behavior_type || 'DECORATIVE_SOLID',
      tags: Array.isArray(r.tags) ? r.tags : [],
      defaultModelPath: r.default_model_path || '/models/prop_rock.glb',
      blobSha256: r.blob_sha256 ? String(r.blob_sha256).toLowerCase() : null,
      modelMetaJson: r.model_meta_json || {},
      transformJson: r.transform_json || {},
      animationJson: r.animation_json || {},
      colliderJson: r.collider_json || {},
      placementJson: r.placement_json || {},
      behaviorConfigJson: r.behavior_config_json || {},
      isBuiltin: Boolean(r.is_builtin),
      updatedBy: r.updated_by || 'snapshot',
    })),
    creatureAssets: creatureAssetsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      category: r.category || 'MOB',
      tier: r.tier || 'NORMAL',
      archetype: r.archetype || 'MELEE_SWARM',
      element: r.element || 'NONE',
      nameI18n: r.name_i18n || { vi: '', en: '' },
      titleI18n: r.title_i18n || { vi: '', en: '' },
      descriptionI18n: r.description_i18n || { vi: '', en: '' },
      loreI18n: r.lore_i18n || { vi: '', en: '' },
      tags: Array.isArray(r.tags) ? r.tags : [],
      defaultModelPath: r.default_model_path || '/models/enemy_slime.glb',
      blobSha256: r.blob_sha256 ? String(r.blob_sha256).toLowerCase() : null,
      modelMetaJson: r.model_meta_json || {},
      transformJson: r.transform_json || {},
      animationJson: r.animation_json || {},
      combatStatsJson: r.combat_stats_json || {},
      aiBehaviorJson: r.ai_behavior_json || {},
      skillsJson: r.skills_json || {},
      rewardsJson: r.rewards_json || {},
      vfxJson: r.vfx_json || {},
      isBuiltin: Boolean(r.is_builtin),
      updatedBy: r.updated_by || 'snapshot',
    })),
    skillDefinitions: skillDefsRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      ownerScope: r.owner_scope || 'BOSS',
      deliveryType: r.delivery_type || 'AOE_CIRCLE',
      element: r.element || 'NONE',
      nameI18n: r.name_i18n || { vi: '', en: '' },
      descriptionI18n: r.description_i18n || { vi: '', en: '' },
      targetingJson: r.targeting_json || {},
      timingJson: r.timing_json || {},
      telegraphJson: r.telegraph_json || {},
      payloadJson: r.payload_json || {},
      presentationJson: r.presentation_json || {},
      phase2OverrideJson: r.phase2_override_json || {},
      isBuiltin: Boolean(r.is_builtin),
      updatedBy: r.updated_by || 'snapshot',
    })),
  };

  const snapshotHash = computeSnapshotHash(payload);
  const snapshotDoc = {
    snapshotHash,
    exportedAt: new Date().toISOString(),
    ...payload,
  };

  const snapshotPath = path.join(outDir, SNAPSHOT_FILENAME);
  const jsonText = `${JSON.stringify(snapshotDoc, null, 2)}\n`;
  await fsp.writeFile(snapshotPath, jsonText, 'utf8');

  const jsonBytes = Buffer.byteLength(jsonText, 'utf8');
  const totalBytes = jsonBytes + totalBlobBytes + totalSkinBytes;

  return {
    ok: true,
    outDir,
    snapshotPath,
    snapshotHash,
    counts: {
      gameConfig: payload.gameConfig ? 1 : 0,
      worldMapConfig: payload.worldMapConfig ? 1 : 0,
      blobs: payload.blobs.length,
      skippedOrphanBlobs,
      assetSkins: payload.assetSkins.length,
      mapAssets: payload.mapAssets.length,
      creatureAssets: payload.creatureAssets.length,
      skillDefinitions: payload.skillDefinitions.length,
    },
    sizes: {
      jsonBytes,
      blobBytes: totalBlobBytes,
      skinBytes: totalSkinBytes,
      totalBytes,
      totalFormatted: formatBytes(totalBytes),
      exceedsWarningThreshold: totalBytes > SIZE_WARN_BYTES,
    },
  };
}

/**
 * Validate `content-snapshot/snapshot.json` and verify every referenced binary file
 * exists on disk and matches its recorded SHA-256 hash.
 */
export async function validateContentSnapshot({ dir = DEFAULT_SNAPSHOT_DIR } = {}) {
  const snapshotPath = path.join(dir, SNAPSHOT_FILENAME);
  const errors = [];

  if (!fs.existsSync(snapshotPath)) {
    return {
      ok: false,
      exists: false,
      errors: [`Snapshot file not found: ${snapshotPath}`],
    };
  }

  let doc;
  try {
    const raw = await fsp.readFile(snapshotPath, 'utf8');
    doc = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      exists: true,
      errors: [`Invalid JSON in ${snapshotPath}: ${err.message}`],
    };
  }

  if (!doc || typeof doc !== 'object') {
    return { ok: false, exists: true, errors: ['Snapshot root must be a JSON object'] };
  }

  if (doc.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    errors.push(
      `Unsupported schemaVersion=${doc.schemaVersion} (expected ${SNAPSHOT_SCHEMA_VERSION})`
    );
  }

  const { snapshotHash, exportedAt: _exportedAt, ...payload } = doc;
  const computedHash = computeSnapshotHash(payload);
  if (!snapshotHash || snapshotHash !== computedHash) {
    errors.push(
      `snapshotHash mismatch: file has ${snapshotHash || '<missing>'}, computed ${computedHash}`
    );
  }

  const blobSet = new Set();
  const blobs = Array.isArray(doc.blobs) ? doc.blobs : [];
  let totalBinaryBytes = 0;

  for (const b of blobs) {
    if (!b || !b.sha256 || !b.file) {
      errors.push(`Invalid blob manifest entry: ${JSON.stringify(b)}`);
      continue;
    }
    const sha = String(b.sha256).toLowerCase();
    blobSet.add(sha);
    const absPath = path.resolve(dir, b.file);
    if (!absPath.startsWith(path.resolve(dir) + path.sep)) {
      errors.push(`Unsafe blob path outside snapshot dir: ${b.file}`);
      continue;
    }
    if (!fs.existsSync(absPath)) {
      errors.push(`Missing blob file: ${b.file} (sha256=${sha})`);
      continue;
    }
    const buf = await fsp.readFile(absPath);
    totalBinaryBytes += buf.length;
    if (buf.length <= 0 || buf.length > 5242880) {
      errors.push(`Blob ${b.file} size ${buf.length} out of bounds (1..5242880)`);
    }
    const actualSha = sha256Buffer(buf);
    if (actualSha !== sha) {
      errors.push(`Blob ${b.file} SHA-256 mismatch: expected ${sha}, got ${actualSha}`);
    }
  }

  const skins = Array.isArray(doc.assetSkins) ? doc.assetSkins : [];
  const checkedSkinFiles = new Set();
  for (const s of skins) {
    if (!s || !s.assetKey || !s.sha256 || !s.file) {
      errors.push(`Invalid assetSkin entry: ${JSON.stringify(s)}`);
      continue;
    }
    const absPath = path.resolve(dir, s.file);
    if (!absPath.startsWith(path.resolve(dir) + path.sep)) {
      errors.push(`Unsafe skin path outside snapshot dir: ${s.file}`);
      continue;
    }
    if (!fs.existsSync(absPath)) {
      errors.push(`Missing skin file: ${s.file} (assetKey=${s.assetKey})`);
      continue;
    }
    if (!checkedSkinFiles.has(absPath)) {
      const buf = await fsp.readFile(absPath);
      totalBinaryBytes += buf.length;
      const actualSha = sha256Buffer(buf);
      if (actualSha !== String(s.sha256).toLowerCase()) {
        errors.push(`Skin ${s.file} SHA-256 mismatch: expected ${s.sha256}, got ${actualSha}`);
      }
      checkedSkinFiles.add(absPath);
    }
  }

  for (const a of Array.isArray(doc.mapAssets) ? doc.mapAssets : []) {
    if (a.blobSha256 && !blobSet.has(String(a.blobSha256).toLowerCase())) {
      errors.push(`mapAsset "${a.id}" references missing blobSha256=${a.blobSha256}`);
    }
  }
  for (const c of Array.isArray(doc.creatureAssets) ? doc.creatureAssets : []) {
    if (c.blobSha256 && !blobSet.has(String(c.blobSha256).toLowerCase())) {
      errors.push(`creatureAsset "${c.id}" references missing blobSha256=${c.blobSha256}`);
    }
  }

  return {
    ok: errors.length === 0,
    exists: true,
    snapshotHash: doc.snapshotHash,
    exportedAt: doc.exportedAt || null,
    totalBinaryBytes,
    totalBinaryFormatted: formatBytes(totalBinaryBytes),
    counts: {
      gameConfig: doc.gameConfig ? 1 : 0,
      worldMapConfig: doc.worldMapConfig ? 1 : 0,
      blobs: blobs.length,
      assetSkins: skins.length,
      mapAssets: Array.isArray(doc.mapAssets) ? doc.mapAssets.length : 0,
      creatureAssets: Array.isArray(doc.creatureAssets) ? doc.creatureAssets.length : 0,
      skillDefinitions: Array.isArray(doc.skillDefinitions) ? doc.skillDefinitions.length : 0,
    },
    errors,
    doc,
  };
}

export async function getContentSyncState(pool) {
  const res = await pool.query(
    `SELECT id, applied_snapshot_hash, sync_mode, summary_json, applied_at
     FROM content_sync_state
     WHERE id = 'default'
     LIMIT 1`
  );
  return res.rows[0] || null;
}

async function resolveSlugConflict(client, tableName, id, slug, mode) {
  const conflictRes = await client.query(
    `SELECT id FROM ${tableName} WHERE slug = $1 AND id <> $2`,
    [slug, id]
  );
  for (const row of conflictRes.rows) {
    if (mode === 'mirror') {
      await client.query(`DELETE FROM ${tableName} WHERE id = $1`, [row.id]);
    } else {
      const renamed = `${slug}_legacy_${String(row.id).slice(0, 6)}`;
      await client.query(`UPDATE ${tableName} SET slug = $1 WHERE id = $2`, [renamed, row.id]);
    }
  }
}

/**
 * Apply `content-snapshot/` to PostgreSQL in a single atomic transaction.
 * Skips immediately if `content_sync_state.applied_snapshot_hash` already matches
 * (unless `force: true`). Never touches player/runtime tables.
 */
export async function applyContentSnapshot(
  pool,
  {
    dir = DEFAULT_SNAPSHOT_DIR,
    mode = 'upsert',
    force = false,
  } = {}
) {
  const normalizedMode = mode === 'mirror' ? 'mirror' : 'upsert';
  const validation = await validateContentSnapshot({ dir });

  if (!validation.exists) {
    return { ok: true, skipped: true, reason: 'no_snapshot_directory' };
  }
  if (!validation.ok) {
    throw new Error(`Snapshot validation failed:\n- ${validation.errors.join('\n- ')}`);
  }

  const doc = validation.doc;
  const currentState = await getContentSyncState(pool);

  if (
    !force &&
    currentState &&
    currentState.applied_snapshot_hash === doc.snapshotHash &&
    currentState.sync_mode === normalizedMode
  ) {
    return {
      ok: true,
      skipped: true,
      reason: 'already_applied',
      snapshotHash: doc.snapshotHash,
      appliedAt: currentState.applied_at,
    };
  }

  const client = await pool.connect();
  const stats = {
    blobsInserted: 0,
    blobsReused: 0,
    skinsUpserted: 0,
    mapAssetsUpserted: 0,
    creatureAssetsUpserted: 0,
    skillDefinitionsUpserted: 0,
    mirroredDeletes: { mapAssets: 0, creatureAssets: 0, skillDefinitions: 0, orphanBlobs: 0 },
  };

  try {
    await client.query('BEGIN');

    // 1. Upsert asset_blobs first (satisfies FK from map_assets & creature_assets)
    const existingBlobRes = await client.query(`SELECT sha256 FROM asset_blobs`);
    const existingBlobSet = new Set(existingBlobRes.rows.map((r) => String(r.sha256).toLowerCase()));

    for (const b of Array.isArray(doc.blobs) ? doc.blobs : []) {
      const sha = String(b.sha256).toLowerCase();
      if (existingBlobSet.has(sha)) {
        await client.query(
          `UPDATE asset_blobs SET mime_type = $2, filename = $3 WHERE sha256 = $1`,
          [sha, b.mimeType || 'model/gltf-binary', b.filename || 'model.glb']
        );
        stats.blobsReused += 1;
        continue;
      }
      const buf = await fsp.readFile(path.resolve(dir, b.file));
      await client.query(
        `INSERT INTO asset_blobs (sha256, mime_type, byte_size, filename, data, created_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (sha256) DO UPDATE SET
           mime_type = EXCLUDED.mime_type,
           filename = EXCLUDED.filename`,
        [sha, b.mimeType || 'model/gltf-binary', buf.length, b.filename || 'model.glb', buf]
      );
      stats.blobsInserted += 1;
    }

    // 2. Upsert game_config
    if (doc.gameConfig && doc.gameConfig.config) {
      await client.query(
        `INSERT INTO game_config (id, config, updated_by, updated_at)
         VALUES ('default', $1::jsonb, $2, NOW())
         ON CONFLICT (id) DO UPDATE SET
           config = EXCLUDED.config,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [JSON.stringify(doc.gameConfig.config), doc.gameConfig.updatedBy || 'snapshot-sync']
      );
    }

    // 3. Upsert world_map_configs (bump version monotonically so clients invalidate caches)
    if (doc.worldMapConfig && doc.worldMapConfig.configJson) {
      await client.query(
        `INSERT INTO world_map_configs (id, config_json, version, updated_by, updated_at)
         VALUES ('default', $1::jsonb, $2, $3, NOW())
         ON CONFLICT (id) DO UPDATE SET
           config_json = EXCLUDED.config_json,
           version = GREATEST(world_map_configs.version + 1, EXCLUDED.version),
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [
          JSON.stringify(doc.worldMapConfig.configJson),
          Math.max(1, Number(doc.worldMapConfig.version || 1)),
          doc.worldMapConfig.updatedBy || 'snapshot-sync',
        ]
      );
    }

    // 4. Upsert map_assets
    const mapAssets = Array.isArray(doc.mapAssets) ? doc.mapAssets : [];
    for (const a of mapAssets) {
      await resolveSlugConflict(client, 'map_assets', a.id, a.slug, normalizedMode);
      await client.query(
        `INSERT INTO map_assets (
           id, slug, name_i18n, description_i18n, lore_i18n, behavior_type, tags,
           default_model_path, blob_sha256, model_meta_json, transform_json,
           animation_json, collider_json, placement_json, behavior_config_json,
           is_builtin, updated_by, updated_at
         )
         VALUES (
           $1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6, $7::jsonb,
           $8, $9, $10::jsonb, $11::jsonb,
           $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb,
           $16, $17, NOW()
         )
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           name_i18n = EXCLUDED.name_i18n,
           description_i18n = EXCLUDED.description_i18n,
           lore_i18n = EXCLUDED.lore_i18n,
           behavior_type = EXCLUDED.behavior_type,
           tags = EXCLUDED.tags,
           default_model_path = EXCLUDED.default_model_path,
           blob_sha256 = EXCLUDED.blob_sha256,
           model_meta_json = EXCLUDED.model_meta_json,
           transform_json = EXCLUDED.transform_json,
           animation_json = EXCLUDED.animation_json,
           collider_json = EXCLUDED.collider_json,
           placement_json = EXCLUDED.placement_json,
           behavior_config_json = EXCLUDED.behavior_config_json,
           is_builtin = EXCLUDED.is_builtin,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [
          a.id,
          a.slug,
          JSON.stringify(a.nameI18n || { vi: '', en: '' }),
          JSON.stringify(a.descriptionI18n || { vi: '', en: '' }),
          JSON.stringify(a.loreI18n || { vi: '', en: '' }),
          a.behaviorType || 'DECORATIVE_SOLID',
          JSON.stringify(Array.isArray(a.tags) ? a.tags : []),
          a.defaultModelPath || '/models/prop_rock.glb',
          a.blobSha256 || null,
          JSON.stringify(a.modelMetaJson || {}),
          JSON.stringify(a.transformJson || {}),
          JSON.stringify(a.animationJson || {}),
          JSON.stringify(a.colliderJson || {}),
          JSON.stringify(a.placementJson || {}),
          JSON.stringify(a.behaviorConfigJson || {}),
          Boolean(a.isBuiltin),
          a.updatedBy || 'snapshot-sync',
        ]
      );
      stats.mapAssetsUpserted += 1;
    }

    // 5. Upsert creature_assets
    const creatureAssets = Array.isArray(doc.creatureAssets) ? doc.creatureAssets : [];
    for (const c of creatureAssets) {
      await resolveSlugConflict(client, 'creature_assets', c.id, c.slug, normalizedMode);
      await client.query(
        `INSERT INTO creature_assets (
           id, slug, category, tier, archetype, element, name_i18n, title_i18n,
           description_i18n, lore_i18n, tags, default_model_path, blob_sha256,
           model_meta_json, transform_json, animation_json, combat_stats_json,
           ai_behavior_json, skills_json, rewards_json, vfx_json,
           is_builtin, updated_by, updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb,
           $9::jsonb, $10::jsonb, $11::jsonb, $12, $13,
           $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb,
           $18::jsonb, $19::jsonb, $20::jsonb, $21::jsonb,
           $22, $23, NOW()
         )
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           category = EXCLUDED.category,
           tier = EXCLUDED.tier,
           archetype = EXCLUDED.archetype,
           element = EXCLUDED.element,
           name_i18n = EXCLUDED.name_i18n,
           title_i18n = EXCLUDED.title_i18n,
           description_i18n = EXCLUDED.description_i18n,
           lore_i18n = EXCLUDED.lore_i18n,
           tags = EXCLUDED.tags,
           default_model_path = EXCLUDED.default_model_path,
           blob_sha256 = EXCLUDED.blob_sha256,
           model_meta_json = EXCLUDED.model_meta_json,
           transform_json = EXCLUDED.transform_json,
           animation_json = EXCLUDED.animation_json,
           combat_stats_json = EXCLUDED.combat_stats_json,
           ai_behavior_json = EXCLUDED.ai_behavior_json,
           skills_json = EXCLUDED.skills_json,
           rewards_json = EXCLUDED.rewards_json,
           vfx_json = EXCLUDED.vfx_json,
           is_builtin = EXCLUDED.is_builtin,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [
          c.id,
          c.slug,
          c.category || 'MOB',
          c.tier || 'NORMAL',
          c.archetype || 'MELEE_SWARM',
          c.element || 'NONE',
          JSON.stringify(c.nameI18n || { vi: '', en: '' }),
          JSON.stringify(c.titleI18n || { vi: '', en: '' }),
          JSON.stringify(c.descriptionI18n || { vi: '', en: '' }),
          JSON.stringify(c.loreI18n || { vi: '', en: '' }),
          JSON.stringify(Array.isArray(c.tags) ? c.tags : []),
          c.defaultModelPath || '/models/enemy_slime.glb',
          c.blobSha256 || null,
          JSON.stringify(c.modelMetaJson || {}),
          JSON.stringify(c.transformJson || {}),
          JSON.stringify(c.animationJson || {}),
          JSON.stringify(c.combatStatsJson || {}),
          JSON.stringify(c.aiBehaviorJson || {}),
          JSON.stringify(c.skillsJson || {}),
          JSON.stringify(c.rewardsJson || {}),
          JSON.stringify(c.vfxJson || {}),
          Boolean(c.isBuiltin),
          c.updatedBy || 'snapshot-sync',
        ]
      );
      stats.creatureAssetsUpserted += 1;
    }

    // 6. Upsert skill_definitions
    const skillDefs = Array.isArray(doc.skillDefinitions) ? doc.skillDefinitions : [];
    for (const s of skillDefs) {
      await resolveSlugConflict(client, 'skill_definitions', s.id, s.slug, normalizedMode);
      await client.query(
        `INSERT INTO skill_definitions (
           id, slug, owner_scope, delivery_type, element, name_i18n, description_i18n,
           targeting_json, timing_json, telegraph_json, payload_json,
           presentation_json, phase2_override_json, is_builtin, updated_by, updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6::jsonb, $7::jsonb,
           $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb,
           $12::jsonb, $13::jsonb, $14, $15, NOW()
         )
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           owner_scope = EXCLUDED.owner_scope,
           delivery_type = EXCLUDED.delivery_type,
           element = EXCLUDED.element,
           name_i18n = EXCLUDED.name_i18n,
           description_i18n = EXCLUDED.description_i18n,
           targeting_json = EXCLUDED.targeting_json,
           timing_json = EXCLUDED.timing_json,
           telegraph_json = EXCLUDED.telegraph_json,
           payload_json = EXCLUDED.payload_json,
           presentation_json = EXCLUDED.presentation_json,
           phase2_override_json = EXCLUDED.phase2_override_json,
           is_builtin = EXCLUDED.is_builtin,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [
          s.id,
          s.slug,
          s.ownerScope || 'BOSS',
          s.deliveryType || 'AOE_CIRCLE',
          s.element || 'NONE',
          JSON.stringify(s.nameI18n || { vi: '', en: '' }),
          JSON.stringify(s.descriptionI18n || { vi: '', en: '' }),
          JSON.stringify(s.targetingJson || {}),
          JSON.stringify(s.timingJson || {}),
          JSON.stringify(s.telegraphJson || {}),
          JSON.stringify(s.payloadJson || {}),
          JSON.stringify(s.presentationJson || {}),
          JSON.stringify(s.phase2OverrideJson || {}),
          Boolean(s.isBuiltin),
          s.updatedBy || 'snapshot-sync',
        ]
      );
      stats.skillDefinitionsUpserted += 1;
    }

    // 6b. Upsert currency_definitions & item_definitions (if present in snapshot)
    const currencyDefs = Array.isArray(doc.currencyDefinitions) ? doc.currencyDefinitions : [];
    for (const c of currencyDefs) {
      await client.query(
        `INSERT INTO currency_definitions (
           id, slug, is_primary, name_json, description_json,
           icon_blob_sha256, model_blob_sha256, default_model_path, config_json, is_builtin, updated_at
         )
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
           is_builtin = EXCLUDED.is_builtin,
           updated_at = NOW()`,
        [
          c.id, c.slug, Boolean(c.isPrimary),
          JSON.stringify(c.nameJson || { vi: '', en: '' }),
          JSON.stringify(c.descriptionJson || { vi: '', en: '' }),
          c.iconBlobSha256 || null, c.modelBlobSha256 || null,
          c.defaultModelPath || '', JSON.stringify(c.configJson || {}),
          Boolean(c.isBuiltin),
        ]
      );
    }

    const itemDefs = Array.isArray(doc.itemDefinitions) ? doc.itemDefinitions : [];
    for (const it of itemDefs) {
      await client.query(
        `INSERT INTO item_definitions (
           id, slug, item_type, weapon_class, rarity, name_json, description_json,
           icon_blob_sha256, model_blob_sha256, default_model_path, config_json, is_builtin, updated_at
         )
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
           is_builtin = EXCLUDED.is_builtin,
           updated_at = NOW()`,
        [
          it.id, it.slug, it.itemType || 'CONSUMABLE_HP', it.weaponClass || null, it.rarity || 'COMMON',
          JSON.stringify(it.nameJson || { vi: '', en: '' }),
          JSON.stringify(it.descriptionJson || { vi: '', en: '' }),
          it.iconBlobSha256 || null, it.modelBlobSha256 || null,
          it.defaultModelPath || '', JSON.stringify(it.configJson || {}),
          Boolean(it.isBuiltin),
        ]
      );
    }

    // 6c. Upsert character_definitions & character_skins (if present in snapshot)
    const charDefs = Array.isArray(doc.characterDefinitions) ? doc.characterDefinitions : [];
    for (const ch of charDefs) {
      await client.query(
        `INSERT INTO character_definitions (
           id, slug, archetype, is_enabled, sort_order, name_json, title_json,
           description_json, lore_json, icon_blob_sha256, default_skin_id, default_gender,
           weapon_config_json, base_stats_json, skills_json, unlock_config_json, is_builtin, updated_at
         )
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb,$17,NOW())
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           archetype = EXCLUDED.archetype,
           is_enabled = EXCLUDED.is_enabled,
           sort_order = EXCLUDED.sort_order,
           name_json = EXCLUDED.name_json,
           title_json = EXCLUDED.title_json,
           description_json = EXCLUDED.description_json,
           lore_json = EXCLUDED.lore_json,
           icon_blob_sha256 = EXCLUDED.icon_blob_sha256,
           default_skin_id = EXCLUDED.default_skin_id,
           default_gender = EXCLUDED.default_gender,
           weapon_config_json = EXCLUDED.weapon_config_json,
           base_stats_json = EXCLUDED.base_stats_json,
           skills_json = EXCLUDED.skills_json,
           unlock_config_json = EXCLUDED.unlock_config_json,
           is_builtin = EXCLUDED.is_builtin,
           updated_at = NOW()`,
        [
          ch.id, ch.slug, ch.archetype || 'CUSTOM', Boolean(ch.isEnabled), Number(ch.sortOrder) || 0,
          JSON.stringify(ch.nameJson || { vi: '', en: '' }),
          JSON.stringify(ch.titleJson || { vi: '', en: '' }),
          JSON.stringify(ch.descriptionJson || { vi: '', en: '' }),
          JSON.stringify(ch.loreJson || { vi: '', en: '' }),
          ch.iconBlobSha256 || null, ch.defaultSkinId || '', ch.defaultGender === 'FEMALE' ? 'FEMALE' : 'MALE',
          JSON.stringify(ch.weaponConfigJson || {}),
          JSON.stringify(ch.baseStatsJson || {}),
          JSON.stringify(ch.skillsJson || []),
          JSON.stringify(ch.unlockConfigJson || { mode: 'FREE' }),
          Boolean(ch.isBuiltin),
        ]
      );
    }

    const charSkins = Array.isArray(doc.characterSkins) ? doc.characterSkins : [];
    for (const sk of charSkins) {
      await client.query(
        `INSERT INTO character_skins (
           id, slug, character_id, rarity, is_default, is_enabled, name_json,
           description_json, lore_json, flavor_quote_json, origin_json,
           icon_blob_sha256, model_blob_sha256, default_model_path,
           female_model_blob_sha256, female_default_model_path, model_meta_json,
           transform_json, animation_bindings_json, ambient_vfx_json, skin_vfx_json, acquisition_json, is_builtin, updated_at
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb,$21::jsonb,$22::jsonb,$23,NOW())
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug,
           character_id = EXCLUDED.character_id,
           rarity = EXCLUDED.rarity,
           is_default = EXCLUDED.is_default,
           is_enabled = EXCLUDED.is_enabled,
           name_json = EXCLUDED.name_json,
           description_json = EXCLUDED.description_json,
           lore_json = EXCLUDED.lore_json,
           flavor_quote_json = EXCLUDED.flavor_quote_json,
           origin_json = EXCLUDED.origin_json,
           icon_blob_sha256 = EXCLUDED.icon_blob_sha256,
           model_blob_sha256 = EXCLUDED.model_blob_sha256,
           default_model_path = EXCLUDED.default_model_path,
           female_model_blob_sha256 = EXCLUDED.female_model_blob_sha256,
           female_default_model_path = EXCLUDED.female_default_model_path,
           model_meta_json = EXCLUDED.model_meta_json,
           transform_json = EXCLUDED.transform_json,
           animation_bindings_json = EXCLUDED.animation_bindings_json,
           ambient_vfx_json = EXCLUDED.ambient_vfx_json,
           skin_vfx_json = EXCLUDED.skin_vfx_json,
           acquisition_json = EXCLUDED.acquisition_json,
           is_builtin = EXCLUDED.is_builtin,
           updated_at = NOW()`,
        [
          sk.id, sk.slug, sk.characterId, sk.rarity || 'COMMON', Boolean(sk.isDefault), Boolean(sk.isEnabled),
          JSON.stringify(sk.nameJson || { vi: '', en: '' }),
          JSON.stringify(sk.descriptionJson || { vi: '', en: '' }),
          JSON.stringify(sk.loreJson || { vi: '', en: '' }),
          JSON.stringify(sk.flavorQuoteJson || { vi: '', en: '' }),
          JSON.stringify(sk.originJson || { vi: '', en: '' }),
          sk.iconBlobSha256 || null, sk.modelBlobSha256 || null, sk.defaultModelPath || '',
          sk.femaleModelBlobSha256 || null, sk.femaleDefaultModelPath || '',
          JSON.stringify(sk.modelMetaJson || {}),
          JSON.stringify(sk.transformJson || {}),
          JSON.stringify(sk.animationBindingsJson || {}),
          JSON.stringify(sk.ambientVfxJson || {}),
          JSON.stringify(sk.skinVfxJson || {}),
          JSON.stringify(sk.acquisitionJson || { mode: 'FREE' }),
          Boolean(sk.isBuiltin),
        ]
      );
    }

    // 6d. Upsert weather_presets (if present in snapshot)
    const snapWeatherPresets = Array.isArray(doc.weatherPresets) ? doc.weatherPresets : [];
    for (const w of snapWeatherPresets) {
      await client.query(
        `INSERT INTO weather_presets (
          id, slug, name_i18n, description_i18n, category, icon_key,
          default_particle_model_path, particle_blob_sha256, particle_model_meta_json,
          particles_json, footprints_json, atmosphere_json, player_effects_json,
          is_builtin, updated_by, updated_at
        ) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,NOW())
        ON CONFLICT (id) DO UPDATE SET
          slug = EXCLUDED.slug,
          name_i18n = EXCLUDED.name_i18n,
          description_i18n = EXCLUDED.description_i18n,
          category = EXCLUDED.category,
          icon_key = EXCLUDED.icon_key,
          default_particle_model_path = EXCLUDED.default_particle_model_path,
          particle_blob_sha256 = EXCLUDED.particle_blob_sha256,
          particle_model_meta_json = EXCLUDED.particle_model_meta_json,
          particles_json = EXCLUDED.particles_json,
          footprints_json = EXCLUDED.footprints_json,
          atmosphere_json = EXCLUDED.atmosphere_json,
          player_effects_json = EXCLUDED.player_effects_json,
          is_builtin = EXCLUDED.is_builtin,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()`,
        [
          w.id,
          w.slug || w.id,
          JSON.stringify(w.nameI18n || { vi: '', en: '' }),
          JSON.stringify(w.descriptionI18n || { vi: '', en: '' }),
          w.category || 'PRECIPITATION',
          w.iconKey || 'clear',
          w.defaultParticleModelPath || null,
          w.particleBlobSha256 || null,
          JSON.stringify(w.particleModelMetaJson || {}),
          JSON.stringify(w.particlesJson || {}),
          JSON.stringify(w.footprintsJson || {}),
          JSON.stringify(w.atmosphereJson || {}),
          JSON.stringify(w.playerEffectsJson || {}),
          Boolean(w.isBuiltin),
          w.updatedBy || 'snapshot',
        ]
      );
    }

    // 6e. Upsert npc_definitions (if present in snapshot)
    const snapNpcs = Array.isArray(doc.npcs) ? doc.npcs : [];
    for (const n of snapNpcs) {
      await client.query(
        `INSERT INTO npc_definitions (
          id, slug, role, is_enabled, sort_order,
          name_i18n, title_i18n, description_i18n, lore_i18n, tags,
          default_model_path, blob_sha256, icon_blob_sha256, model_meta_json,
          transform_json, animation_json, interaction_json, services_json,
          shop_offers_json, dialogue_json, quests_json, is_builtin, updated_by, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,
          $11,$12,$13,$14::jsonb,$15::jsonb,$16::jsonb,$17::jsonb,$18::jsonb,
          $19::jsonb,$20::jsonb,$21::jsonb,$22,$23,NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          slug = EXCLUDED.slug,
          role = EXCLUDED.role,
          is_enabled = EXCLUDED.is_enabled,
          sort_order = EXCLUDED.sort_order,
          name_i18n = EXCLUDED.name_i18n,
          title_i18n = EXCLUDED.title_i18n,
          description_i18n = EXCLUDED.description_i18n,
          lore_i18n = EXCLUDED.lore_i18n,
          tags = EXCLUDED.tags,
          default_model_path = EXCLUDED.default_model_path,
          blob_sha256 = EXCLUDED.blob_sha256,
          icon_blob_sha256 = EXCLUDED.icon_blob_sha256,
          model_meta_json = EXCLUDED.model_meta_json,
          transform_json = EXCLUDED.transform_json,
          animation_json = EXCLUDED.animation_json,
          interaction_json = EXCLUDED.interaction_json,
          services_json = EXCLUDED.services_json,
          shop_offers_json = EXCLUDED.shop_offers_json,
          dialogue_json = EXCLUDED.dialogue_json,
          quests_json = EXCLUDED.quests_json,
          is_builtin = EXCLUDED.is_builtin,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()`,
        [
          n.id,
          n.slug || n.id,
          n.role || 'CUSTOM',
          n.isEnabled !== false,
          Number(n.sortOrder || 0),
          JSON.stringify(n.nameI18n || { vi: '', en: '' }),
          JSON.stringify(n.titleI18n || { vi: '', en: '' }),
          JSON.stringify(n.descriptionI18n || { vi: '', en: '' }),
          JSON.stringify(n.loreI18n || { vi: '', en: '' }),
          JSON.stringify(Array.isArray(n.tags) ? n.tags : []),
          n.defaultModelPath || '/models/npcs/npc_merchant.glb',
          n.blobSha256 || null,
          n.iconBlobSha256 || null,
          JSON.stringify(n.modelMetaJson || {}),
          JSON.stringify(n.transformJson || {}),
          JSON.stringify(n.animationJson || {}),
          JSON.stringify(n.interactionJson || {}),
          JSON.stringify(n.servicesJson || {}),
          JSON.stringify(Array.isArray(n.shopOffersJson) ? n.shopOffersJson : []),
          JSON.stringify(n.dialogueJson || {}),
          JSON.stringify(Array.isArray(n.questsJson) ? n.questsJson : []),
          Boolean(n.isBuiltin),
          n.updatedBy || 'snapshot',
        ]
      );
    }

    // 7. Upsert asset_skin_versions
    const skins = Array.isArray(doc.assetSkins) ? doc.assetSkins : [];
    const activeSkinKeys = new Set(skins.filter((s) => s.isActive).map((s) => s.assetKey));
    for (const assetKey of activeSkinKeys) {
      await client.query(
        `UPDATE asset_skin_versions SET is_active = FALSE WHERE asset_key = $1 AND is_active = TRUE`,
        [assetKey]
      );
    }

    for (const s of skins) {
      const existingSkin = await client.query(
        `SELECT sha256 FROM asset_skin_versions WHERE asset_key = $1 AND version_num = $2 LIMIT 1`,
        [s.assetKey, s.versionNum]
      );
      if (existingSkin.rows[0] && existingSkin.rows[0].sha256 === s.sha256) {
        await client.query(
          `UPDATE asset_skin_versions
           SET label = $3, filename = $4, scale = $5, offset_y = $6, rotation_y = $7,
               is_active = $8, uploaded_by = $9
           WHERE asset_key = $1 AND version_num = $2`,
          [
            s.assetKey,
            s.versionNum,
            s.label || '',
            s.filename || `${s.assetKey}.glb`,
            Number(s.scale ?? 1.0),
            Number(s.offsetY ?? 0.0),
            Number(s.rotationY ?? 0.0),
            Boolean(s.isActive),
            s.uploadedBy || 'snapshot-sync',
          ]
        );
      } else {
        const buf = await fsp.readFile(path.resolve(dir, s.file));
        await client.query(
          `INSERT INTO asset_skin_versions (
             asset_key, version_num, label, filename, size_bytes, sha256,
             scale, offset_y, rotation_y, is_active, data, uploaded_by, created_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
           ON CONFLICT (asset_key, version_num) DO UPDATE SET
             label = EXCLUDED.label,
             filename = EXCLUDED.filename,
             size_bytes = EXCLUDED.size_bytes,
             sha256 = EXCLUDED.sha256,
             scale = EXCLUDED.scale,
             offset_y = EXCLUDED.offset_y,
             rotation_y = EXCLUDED.rotation_y,
             is_active = EXCLUDED.is_active,
             data = EXCLUDED.data,
             uploaded_by = EXCLUDED.uploaded_by`,
          [
            s.assetKey,
            s.versionNum,
            s.label || '',
            s.filename || `${s.assetKey}.glb`,
            buf.length,
            s.sha256,
            Number(s.scale ?? 1.0),
            Number(s.offsetY ?? 0.0),
            Number(s.rotationY ?? 0.0),
            Boolean(s.isActive),
            buf,
            s.uploadedBy || 'snapshot-sync',
          ]
        );
      }
      stats.skinsUpserted += 1;
    }

    // 8. Optional mirror-mode pruning (only authoring tables, NEVER player/runtime tables)
    if (normalizedMode === 'mirror') {
      const keepMapIds = mapAssets.map((a) => a.id);
      const delMap = await client.query(
        keepMapIds.length > 0
          ? `DELETE FROM map_assets WHERE NOT (id = ANY($1::text[]))`
          : `DELETE FROM map_assets`,
        keepMapIds.length > 0 ? [keepMapIds] : []
      );
      stats.mirroredDeletes.mapAssets = delMap.rowCount || 0;

      const keepCreatureIds = creatureAssets.map((c) => c.id);
      const delCreature = await client.query(
        keepCreatureIds.length > 0
          ? `DELETE FROM creature_assets WHERE NOT (id = ANY($1::text[]))`
          : `DELETE FROM creature_assets`,
        keepCreatureIds.length > 0 ? [keepCreatureIds] : []
      );
      stats.mirroredDeletes.creatureAssets = delCreature.rowCount || 0;

      const keepSkillIds = skillDefs.map((s) => s.id);
      const delSkill = await client.query(
        keepSkillIds.length > 0
          ? `DELETE FROM skill_definitions WHERE NOT (id = ANY($1::text[]))`
          : `DELETE FROM skill_definitions`,
        keepSkillIds.length > 0 ? [keepSkillIds] : []
      );
      stats.mirroredDeletes.skillDefinitions = delSkill.rowCount || 0;

      if (activeSkinKeys.size > 0) {
        await client.query(
          `UPDATE asset_skin_versions SET is_active = FALSE WHERE is_active = TRUE AND NOT (asset_key = ANY($1::text[]))`,
          [[...activeSkinKeys]]
        );
      } else {
        await client.query(`UPDATE asset_skin_versions SET is_active = FALSE WHERE is_active = TRUE`);
      }

      const keepBlobShas = (Array.isArray(doc.blobs) ? doc.blobs : []).map((b) =>
        String(b.sha256).toLowerCase()
      );
      const delBlobs = await client.query(
        keepBlobShas.length > 0
          ? `DELETE FROM asset_blobs WHERE NOT (sha256 = ANY($1::text[]))`
          : `DELETE FROM asset_blobs`,
        keepBlobShas.length > 0 ? [keepBlobShas] : []
      );
      stats.mirroredDeletes.orphanBlobs = delBlobs.rowCount || 0;
    }

    // 9. Record applied snapshot hash
    await client.query(
      `INSERT INTO content_sync_state (id, applied_snapshot_hash, sync_mode, summary_json, applied_at)
       VALUES ('default', $1, $2, $3::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         applied_snapshot_hash = EXCLUDED.applied_snapshot_hash,
         sync_mode = EXCLUDED.sync_mode,
         summary_json = EXCLUDED.summary_json,
         applied_at = NOW()`,
      [doc.snapshotHash, normalizedMode, JSON.stringify(stats)]
    );

    await client.query('COMMIT');
    return {
      ok: true,
      skipped: false,
      snapshotHash: doc.snapshotHash,
      mode: normalizedMode,
      stats,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
