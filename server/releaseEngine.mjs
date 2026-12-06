import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {
  cloneDefaultGameConfig,
  getActiveGameConfig,
  sanitizeGameConfig,
  setActiveGameConfig,
} from './gameConfig.mjs';
import { validateWorldDraft } from './worldValidator.mjs';
import { recordAdminAuditLog } from './auditLogs.mjs';

export const MANIFEST_SCHEMA_VERSION = 1;

export const DEFAULT_GLOBAL_BALANCE_RULES = Object.freeze({
  defaultInventorySlots: 16,
  maxInventorySlotsCap: 64,
  worldDropDespawnSec: 180,
  unarmedBaseDamage: 6,
});

function sanitizeGlobalBalanceDraft(raw, fallbackBalanceConfig = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const defaultInventorySlots = Math.max(
    4,
    Math.min(64, Math.round(Number(src.defaultInventorySlots ?? src.default_inventory_slots ?? DEFAULT_GLOBAL_BALANCE_RULES.defaultInventorySlots)))
  );
  const maxInventorySlotsCap = Math.max(
    defaultInventorySlots,
    Math.min(128, Math.round(Number(src.maxInventorySlotsCap ?? src.max_inventory_slots_cap ?? DEFAULT_GLOBAL_BALANCE_RULES.maxInventorySlotsCap)))
  );
  const worldDropDespawnSec = Math.max(
    15,
    Math.min(3600, Math.round(Number(src.worldDropDespawnSec ?? src.world_drop_despawn_sec ?? DEFAULT_GLOBAL_BALANCE_RULES.worldDropDespawnSec)))
  );
  const unarmedBaseDamage = Math.max(
    1,
    Math.min(999, Number(src.unarmedBaseDamage ?? src.unarmed_base_damage ?? DEFAULT_GLOBAL_BALANCE_RULES.unarmedBaseDamage))
  );
  const balanceConfig = sanitizeGameConfig(
    src.balanceConfig ?? src.balance_config ?? fallbackBalanceConfig ?? cloneDefaultGameConfig()
  );

  return {
    balanceConfig,
    defaultInventorySlots,
    maxInventorySlotsCap,
    worldDropDespawnSec,
    unarmedBaseDamage,
  };
}

/**
 * Computes a deterministic SHA-256 hash of a compiled manifest payload.
 */
export function computeManifestHash(manifestObj) {
  return crypto.createHash('sha256').update(JSON.stringify(manifestObj)).digest('hex');
}

/**
 * Compiles a Working Draft into an immutable runtime `manifest_json` + pre-compressed gzip payload & ETag.
 */
export function compileManifestArtifact(draft, { versionNumber = 0, releaseId = null, preview = false } = {}) {
  const manifest = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    releaseId,
    versionNumber,
    preview,
    compiledAt: new Date().toISOString(),
    globalBalance: draft.globalBalance,
    assetOverrides: draft.assetOverrides || {},
    // Extensible runtime registries populated progressively in Phases 2-6
    maps: Array.isArray(draft.maps) ? draft.maps : [],
    zones: Array.isArray(draft.zones) ? draft.zones : [],
    assetDefinitions: Array.isArray(draft.assetDefinitions) ? draft.assetDefinitions : [],
    zoneAssetSpawns: Array.isArray(draft.zoneAssetSpawns)
      ? draft.zoneAssetSpawns
      : Array.isArray(draft.propSpawns)
        ? draft.propSpawns
        : [],
    skins: Array.isArray(draft.skins) ? draft.skins : [],
    vfx: Array.isArray(draft.vfx) ? draft.vfx : [],
    characters: Array.isArray(draft.characters) ? draft.characters : [],
    items: Array.isArray(draft.items) ? draft.items : [],
    repairRules: Array.isArray(draft.repairRules) ? draft.repairRules : [],
    skills: Array.isArray(draft.skills) ? draft.skills : [],
    lootTables: Array.isArray(draft.lootTables) ? draft.lootTables : [],
    chests: Array.isArray(draft.chests) ? draft.chests : [],
    currencies: Array.isArray(draft.currencies) ? draft.currencies : [],
    mobs: Array.isArray(draft.mobs) ? draft.mobs : [],
    zoneMobSpawns: Array.isArray(draft.zoneMobSpawns) ? draft.zoneMobSpawns : [],
    bosses: Array.isArray(draft.bosses) ? draft.bosses : [],
    zoneBossPlacements: Array.isArray(draft.zoneBossPlacements) ? draft.zoneBossPlacements : [],
    stores: Array.isArray(draft.stores) ? draft.stores : [],
    // Strictly exclude heavy dialogue trees from compiled manifest_json (lazy-fetched via /api/world/npc/:id/dialogue)
    npcs: Array.isArray(draft.npcs)
      ? draft.npcs.map((n) => {
          if (!n || typeof n !== 'object') return n;
          const { dialogueTree: _d1, dialogue_tree_i18n: _d2, ...lightNpc } = n;
          return lightNpc;
        })
      : [],
    zoneNpcPlacements: Array.isArray(draft.zoneNpcPlacements) ? draft.zoneNpcPlacements : [],
    events: Array.isArray(draft.events) ? draft.events : [],
    portals: Array.isArray(draft.portals) ? draft.portals : [],
    propSpawns: Array.isArray(draft.zoneAssetSpawns)
      ? draft.zoneAssetSpawns
      : Array.isArray(draft.propSpawns)
        ? draft.propSpawns
        : [],
  };

  // Compute deterministic content hash excluding volatile compiledAt/releaseId/versionNumber
  const hashable = {
    schemaVersion: manifest.schemaVersion,
    globalBalance: manifest.globalBalance,
    assetOverrides: manifest.assetOverrides,
    maps: manifest.maps,
    zones: manifest.zones,
    assetDefinitions: manifest.assetDefinitions,
    zoneAssetSpawns: manifest.zoneAssetSpawns,
    skins: manifest.skins,
    vfx: manifest.vfx,
    characters: manifest.characters,
    items: manifest.items,
    repairRules: manifest.repairRules,
    skills: manifest.skills,
    lootTables: manifest.lootTables,
    chests: manifest.chests,
    currencies: manifest.currencies,
    mobs: manifest.mobs,
    zoneMobSpawns: manifest.zoneMobSpawns,
    bosses: manifest.bosses,
    zoneBossPlacements: manifest.zoneBossPlacements,
    stores: manifest.stores,
    npcs: manifest.npcs,
    zoneNpcPlacements: manifest.zoneNpcPlacements,
    events: manifest.events,
    portals: manifest.portals,
    propSpawns: manifest.propSpawns,
  };
  const manifestHash = computeManifestHash(hashable);
  const jsonText = JSON.stringify(manifest);
  const jsonBuffer = Buffer.from(jsonText, 'utf8');
  const gzipBuffer = zlib.gzipSync(jsonBuffer, { level: 6 });
  const etag = preview
    ? `"draft-${manifestHash.slice(0, 16)}"`
    : `"rel-v${versionNumber}-${manifestHash.slice(0, 16)}"`;

  return {
    manifest,
    manifestHash,
    jsonBuffer,
    gzipBuffer,
    etag,
  };
}

/**
 * Release Engine managing Working Draft (`global_balance_draft`) -> Validation -> Immutable `world_releases`
 * with gzip/ETag caching, Publish/Rollback, Room Pinning snapshots, and Admin Draft Playtest.
 */
export class WorldReleaseEngine {
  constructor(
    getPoolFn,
    {
      getActiveAssetOverrides = () => ({}),
      getSkins = async () => [],
      getVfx = async () => [],
      getCharacters = async () => [],
      getCurrencies = async () => [],
      getItems = async () => [],
      getRepairRules = async () => [],
      getMaps = async () => [],
      getZones = async () => [],
      getAssetDefinitions = async () => [],
      getZoneAssetSpawns = async () => [],
      getSkills = async () => [],
      getLootTables = async () => [],
      getChests = async () => [],
      getPortals = async () => [],
      getMobs = async () => [],
      getZoneMobSpawns = async () => [],
      getBosses = async () => [],
      getZoneBossPlacements = async () => [],
      getStores = async () => [],
      getNpcs = async () => [],
      getZoneNpcPlacements = async () => [],
      getEvents = async () => [],
    } = {}
  ) {
    this._getPool = typeof getPoolFn === 'function' ? getPoolFn : () => null;
    this._getActiveAssetOverrides = getActiveAssetOverrides;
    this._getSkins = getSkins;
    this._getVfx = getVfx;
    this._getCharacters = getCharacters;
    this._getCurrencies = getCurrencies;
    this._getItems = getItems;
    this._getRepairRules = getRepairRules;
    this._getMaps = getMaps;
    this._getZones = getZones;
    this._getAssetDefinitions = getAssetDefinitions;
    this._getZoneAssetSpawns = getZoneAssetSpawns;
    this._getSkills = getSkills;
    this._getLootTables = getLootTables;
    this._getChests = getChests;
    this._getPortals = getPortals;
    this._getMobs = getMobs;
    this._getZoneMobSpawns = getZoneMobSpawns;
    this._getBosses = getBosses;
    this._getZoneBossPlacements = getZoneBossPlacements;
    this._getStores = getStores;
    this._getNpcs = getNpcs;
    this._getZoneNpcPlacements = getZoneNpcPlacements;
    this._getEvents = getEvents;

    // In-memory active compiled release cache (read by Runtime & Room Pinning)
    this._activeRelease = null;

    // Pure in-memory fallback when PostgreSQL is offline during local dev
    this._memDraft = {
      ...sanitizeGlobalBalanceDraft({}, cloneDefaultGameConfig()),
      updatedBy: 'system',
      updatedAt: new Date().toISOString(),
    };
    this._memReleases = [];
    this._memReleaseSeq = 1;
  }

  _pool() {
    try {
      return this._getPool() || null;
    } catch {
      return null;
    }
  }

  _cacheCompiledRelease(row) {
    const manifest = row.manifest_json && typeof row.manifest_json === 'object' ? row.manifest_json : {};
    const manifestHash = String(row.manifest_hash || computeManifestHash(manifest));
    const versionNumber = Number(row.version_number || 1);
    const id = Number(row.id || 1);
    const jsonBuffer = Buffer.from(JSON.stringify(manifest), 'utf8');
    const gzipBuffer = zlib.gzipSync(jsonBuffer, { level: 6 });
    const etag = `"rel-v${versionNumber}-${manifestHash.slice(0, 16)}"`;

    this._activeRelease = {
      id,
      versionNumber,
      status: row.status || 'PUBLISHED',
      isActive: true,
      notes: row.notes || '',
      manifestHash,
      publishedBy: row.published_by || 'system',
      publishedAt: row.published_at || new Date().toISOString(),
      manifest,
      jsonBuffer,
      gzipBuffer,
      etag,
    };

    // Keep runtime gameConfig in sync with the active published release
    if (manifest?.globalBalance?.balanceConfig) {
      setActiveGameConfig(manifest.globalBalance.balanceConfig);
    }

    return this._activeRelease;
  }

  /**
   * Returns the currently active compiled release (for Runtime HTTP serving & Room Pinning).
   */
  getActiveRelease() {
    if (!this._activeRelease) {
      // Lazy bootstrap in-memory if accessed before init
      const draft = {
        globalBalance: {
          balanceConfig: getActiveGameConfig(),
          ...DEFAULT_GLOBAL_BALANCE_RULES,
        },
        assetOverrides: this._getActiveAssetOverrides(),
      };
      const compiled = compileManifestArtifact(draft, { versionNumber: 1, releaseId: 1 });
      this._activeRelease = {
        id: 1,
        versionNumber: 1,
        status: 'PUBLISHED',
        isActive: true,
        notes: 'Initial in-memory release',
        manifestHash: compiled.manifestHash,
        publishedBy: 'system',
        publishedAt: new Date().toISOString(),
        manifest: compiled.manifest,
        jsonBuffer: compiled.jsonBuffer,
        gzipBuffer: compiled.gzipBuffer,
        etag: compiled.etag,
      };
    }
    return this._activeRelease;
  }

  /**
   * Returns a lightweight immutable pinning snapshot for a newly created Room.
   */
  getRoomPinSnapshot() {
    const active = this.getActiveRelease();
    return {
      releaseId: active.id,
      versionNumber: active.versionNumber,
      manifestHash: active.manifestHash,
      etag: active.etag,
      manifest: active.manifest,
    };
  }

  async getGlobalBalanceDraft() {
    const pool = this._pool();
    if (!pool) {
      return { ...this._memDraft };
    }

    const res = await pool.query(
      `SELECT id, balance_config, default_inventory_slots, max_inventory_slots_cap,
              world_drop_despawn_sec, unarmed_base_damage, updated_by, updated_at
       FROM global_balance_draft
       WHERE id = 1`
    );

    if (res.rowCount === 0) {
      const defaults = sanitizeGlobalBalanceDraft({}, getActiveGameConfig());
      const ins = await pool.query(
        `INSERT INTO global_balance_draft (
           id, balance_config, default_inventory_slots, max_inventory_slots_cap,
           world_drop_despawn_sec, unarmed_base_damage, updated_by, updated_at
         )
         VALUES (1, $1::jsonb, $2, $3, $4, $5, 'system', NOW())
         ON CONFLICT (id) DO NOTHING
         RETURNING balance_config, default_inventory_slots, max_inventory_slots_cap,
                   world_drop_despawn_sec, unarmed_base_damage, updated_by, updated_at`,
        [
          JSON.stringify(defaults.balanceConfig),
          defaults.defaultInventorySlots,
          defaults.maxInventorySlotsCap,
          defaults.worldDropDespawnSec,
          defaults.unarmedBaseDamage,
        ]
      );
      const row = ins.rows[0];
      return {
        ...defaults,
        updatedBy: row?.updated_by || 'system',
        updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
      };
    }

    const r = res.rows[0];
    const hasCustomBalance = r.balance_config && Object.keys(r.balance_config).length > 0;
    return {
      balanceConfig: hasCustomBalance ? r.balance_config : getActiveGameConfig(),
      defaultInventorySlots: Number(r.default_inventory_slots),
      maxInventorySlotsCap: Number(r.max_inventory_slots_cap),
      worldDropDespawnSec: Number(r.world_drop_despawn_sec),
      unarmedBaseDamage: Number(r.unarmed_base_damage),
      updatedBy: r.updated_by || 'system',
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
    };
  }

  /**
   * Updates `global_balance_draft` with optional Optimistic Locking (`expectedUpdatedAt`)
   * and writes an `UPDATE_DRAFT` entry to `admin_audit_logs`.
   */
  async updateGlobalBalanceDraft(rawUpdate, { adminId = 'admin', expectedUpdatedAt = null } = {}) {
    const current = await this.getGlobalBalanceDraft();
    const merged = sanitizeGlobalBalanceDraft(
      {
        balanceConfig: rawUpdate.balanceConfig ?? current.balanceConfig,
        defaultInventorySlots: rawUpdate.defaultInventorySlots ?? current.defaultInventorySlots,
        maxInventorySlotsCap: rawUpdate.maxInventorySlotsCap ?? current.maxInventorySlotsCap,
        worldDropDespawnSec: rawUpdate.worldDropDespawnSec ?? current.worldDropDespawnSec,
        unarmedBaseDamage: rawUpdate.unarmedBaseDamage ?? current.unarmedBaseDamage,
      },
      current.balanceConfig
    );

    const pool = this._pool();
    if (!pool) {
      if (expectedUpdatedAt && expectedUpdatedAt !== this._memDraft.updatedAt) {
        return {
          ok: false,
          code: 'OPTIMISTIC_LOCK_CONFLICT',
          error: 'Bản nháp đã bị chỉnh sửa bởi tab khác. Vui lòng tải lại trước khi lưu.',
          currentUpdatedAt: this._memDraft.updatedAt,
        };
      }
      this._memDraft = {
        ...merged,
        updatedBy: adminId,
        updatedAt: new Date().toISOString(),
      };
      await recordAdminAuditLog(null, {
        adminId,
        action: 'UPDATE_DRAFT',
        entityType: 'global_balance_draft',
        entityId: '1',
        summary: 'Cập nhật global_balance_draft (in-memory)',
      });
      return { ok: true, draft: { ...this._memDraft } };
    }

    const params = [
      JSON.stringify(merged.balanceConfig),
      merged.defaultInventorySlots,
      merged.maxInventorySlotsCap,
      merged.worldDropDespawnSec,
      merged.unarmedBaseDamage,
      String(adminId || 'admin').slice(0, 64),
    ];

    let sql = `
      UPDATE global_balance_draft
      SET balance_config = $1::jsonb,
          default_inventory_slots = $2,
          max_inventory_slots_cap = $3,
          world_drop_despawn_sec = $4,
          unarmed_base_damage = $5,
          updated_by = $6,
          updated_at = NOW()
      WHERE id = 1
    `;
    if (expectedUpdatedAt) {
      params.push(expectedUpdatedAt);
      sql += ` AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $7::timestamptz)`;
    }
    sql += ` RETURNING balance_config, default_inventory_slots, max_inventory_slots_cap,
                       world_drop_despawn_sec, unarmed_base_damage, updated_by, updated_at`;

    const res = await pool.query(sql, params);
    if (res.rowCount === 0 && expectedUpdatedAt) {
      const fresh = await this.getGlobalBalanceDraft();
      return {
        ok: false,
        code: 'OPTIMISTIC_LOCK_CONFLICT',
        error: 'Bản nháp đã bị chỉnh sửa bởi tab/Admin khác. Vui lòng tải lại trước khi lưu.',
        currentUpdatedAt: fresh.updatedAt,
      };
    }

    const row = res.rows[0];
    const savedDraft = {
      ...merged,
      updatedBy: row?.updated_by || adminId,
      updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    };

    await recordAdminAuditLog(pool, {
      adminId,
      action: 'UPDATE_DRAFT',
      entityType: 'global_balance_draft',
      entityId: '1',
      summary: `Cập nhật global_balance_draft (slots=${merged.defaultInventorySlots}/${merged.maxInventorySlotsCap}, dropDespawn=${merged.worldDropDespawnSec}s)`,
    });

    return { ok: true, draft: savedDraft };
  }

  /**
   * Assembles the complete Working Draft ready for validation & compilation.
   */
  async buildWorkingDraft(draftOverrides = {}) {
    const [
      globalBalance,
      skins,
      vfx,
      characters,
      currencies,
      items,
      repairRules,
      maps,
      zones,
      assetDefinitions,
      zoneAssetSpawns,
      skills,
      lootTables,
      chests,
      portals,
      mobs,
      zoneMobSpawns,
      bosses,
      zoneBossPlacements,
      stores,
      npcs,
      zoneNpcPlacements,
      events,
    ] = await Promise.all([
      this.getGlobalBalanceDraft(),
      Promise.resolve(this._getSkins()).catch(() => []),
      Promise.resolve(this._getVfx()).catch(() => []),
      Promise.resolve(this._getCharacters()).catch(() => []),
      Promise.resolve(this._getCurrencies()).catch(() => []),
      Promise.resolve(this._getItems()).catch(() => []),
      Promise.resolve(this._getRepairRules()).catch(() => []),
      Promise.resolve(this._getMaps()).catch(() => []),
      Promise.resolve(this._getZones()).catch(() => []),
      Promise.resolve(this._getAssetDefinitions()).catch(() => []),
      Promise.resolve(this._getZoneAssetSpawns()).catch(() => []),
      Promise.resolve(this._getSkills()).catch(() => []),
      Promise.resolve(this._getLootTables()).catch(() => []),
      Promise.resolve(this._getChests()).catch(() => []),
      Promise.resolve(this._getPortals()).catch(() => []),
      Promise.resolve(this._getMobs()).catch(() => []),
      Promise.resolve(this._getZoneMobSpawns()).catch(() => []),
      Promise.resolve(this._getBosses()).catch(() => []),
      Promise.resolve(this._getZoneBossPlacements()).catch(() => []),
      Promise.resolve(this._getStores()).catch(() => []),
      Promise.resolve(this._getNpcs()).catch(() => []),
      Promise.resolve(this._getZoneNpcPlacements()).catch(() => []),
      Promise.resolve(this._getEvents()).catch(() => []),
    ]);
    const spawnsList = Array.isArray(zoneAssetSpawns) ? zoneAssetSpawns : [];
    return {
      globalBalance: {
        balanceConfig: globalBalance.balanceConfig,
        defaultInventorySlots: globalBalance.defaultInventorySlots,
        maxInventorySlotsCap: globalBalance.maxInventorySlotsCap,
        worldDropDespawnSec: globalBalance.worldDropDespawnSec,
        unarmedBaseDamage: globalBalance.unarmedBaseDamage,
        updatedAt: globalBalance.updatedAt,
      },
      assetOverrides: this._getActiveAssetOverrides(),
      maps: Array.isArray(maps) ? maps : [],
      zones: Array.isArray(zones) ? zones : [],
      assetDefinitions: Array.isArray(assetDefinitions) ? assetDefinitions : [],
      zoneAssetSpawns: spawnsList,
      skins: Array.isArray(skins) ? skins : [],
      vfx: Array.isArray(vfx) ? vfx : [],
      characters: Array.isArray(characters) ? characters : [],
      items: Array.isArray(items) ? items : [],
      repairRules: Array.isArray(repairRules) ? repairRules : [],
      skills: Array.isArray(skills) ? skills : [],
      lootTables: Array.isArray(lootTables) ? lootTables : [],
      chests: Array.isArray(chests) ? chests : [],
      currencies: Array.isArray(currencies) ? currencies : [],
      mobs: Array.isArray(mobs) ? mobs : [],
      zoneMobSpawns: Array.isArray(zoneMobSpawns) ? zoneMobSpawns : [],
      bosses: Array.isArray(bosses) ? bosses : [],
      zoneBossPlacements: Array.isArray(zoneBossPlacements) ? zoneBossPlacements : [],
      stores: Array.isArray(stores) ? stores : [],
      npcs: Array.isArray(npcs) ? npcs : [],
      zoneNpcPlacements: Array.isArray(zoneNpcPlacements) ? zoneNpcPlacements : [],
      events: Array.isArray(events) ? events : [],
      portals: Array.isArray(portals) ? portals : [],
      propSpawns: spawnsList,
      ...(draftOverrides && typeof draftOverrides === 'object' ? draftOverrides : {}),
    };
  }

  /**
   * Compiles Working Draft in-memory for Admin Draft Playtest (`/?preview=draft`)
   * without writing anything to `world_releases`.
   */
  async compileDraftPreview(draftOverrides = {}) {
    const draft = await this.buildWorkingDraft(draftOverrides);
    const validation = validateWorldDraft(draft);
    const compiled = compileManifestArtifact(draft, {
      versionNumber: 0,
      releaseId: null,
      preview: true,
    });
    return {
      ok: true,
      preview: true,
      validation,
      ...compiled,
    };
  }

  /**
   * Validates Working Draft via `worldValidator.mjs`, compiles immutable `manifest_json`,
   * atomically publishes a new `world_releases` row and flips the active pointer.
   */
  async publishRelease({ adminId = 'admin', notes = '', draftOverrides = {} } = {}) {
    const draft = await this.buildWorkingDraft(draftOverrides);
    const validation = validateWorldDraft(draft);
    if (!validation.valid) {
      return {
        ok: false,
        code: 'VALIDATION_FAILED',
        error: `Kiểm tra bản nháp thất bại (${validation.errors.length} lỗi). Không thể xuất bản.`,
        validation,
      };
    }

    const safeAdmin = String(adminId || 'admin').slice(0, 64);
    const safeNotes = String(notes || '').trim().slice(0, 500);
    const pool = this._pool();

    if (!pool) {
      const nextVersion = this._memReleaseSeq++;
      const compiled = compileManifestArtifact(draft, {
        versionNumber: nextVersion,
        releaseId: nextVersion,
      });
      for (const r of this._memReleases) {
        if (r.is_active) {
          r.is_active = false;
          r.status = 'ARCHIVED';
        }
      }
      const row = {
        id: nextVersion,
        version_number: nextVersion,
        status: 'PUBLISHED',
        is_active: true,
        notes: safeNotes,
        manifest_json: compiled.manifest,
        manifest_hash: compiled.manifestHash,
        published_by: safeAdmin,
        published_at: new Date().toISOString(),
      };
      this._memReleases.unshift(row);
      const cached = this._cacheCompiledRelease(row);
      await recordAdminAuditLog(null, {
        adminId: safeAdmin,
        action: 'PUBLISH',
        entityType: 'world_releases',
        entityId: String(row.id),
        summary: `Xuất bản release v${row.version_number}${safeNotes ? `: ${safeNotes}` : ''}`,
        metadata: { versionNumber: row.version_number, manifestHash: row.manifest_hash },
      });
      return { ok: true, release: this._toPublicReleaseMeta(cached), validation };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Deactivate previous active release inside transaction so partial unique index holds
      await client.query(
        `UPDATE world_releases SET is_active = FALSE, status = 'ARCHIVED' WHERE is_active = TRUE`
      );

      // Reserve next version number via insert with placeholder manifest, then update with exact id/version
      const draftCompiled = compileManifestArtifact(draft, { versionNumber: 0, releaseId: null });
      const insertRes = await client.query(
        `INSERT INTO world_releases (status, is_active, notes, manifest_json, manifest_hash, published_by, published_at)
         VALUES ('PUBLISHED', TRUE, $1, $2::jsonb, $3, $4, NOW())
         RETURNING id, version_number, status, is_active, notes, manifest_hash, published_by, published_at`,
        [safeNotes, JSON.stringify(draftCompiled.manifest), draftCompiled.manifestHash, safeAdmin]
      );
      const inserted = insertRes.rows[0];
      const finalCompiled = compileManifestArtifact(draft, {
        versionNumber: Number(inserted.version_number),
        releaseId: Number(inserted.id),
      });

      const updatedRes = await client.query(
        `UPDATE world_releases
         SET manifest_json = $2::jsonb,
             manifest_hash = $3
         WHERE id = $1
         RETURNING id, version_number, status, is_active, notes, manifest_json, manifest_hash, published_by, published_at`,
        [inserted.id, JSON.stringify(finalCompiled.manifest), finalCompiled.manifestHash]
      );
      await client.query('COMMIT');

      const row = updatedRes.rows[0];
      const cached = this._cacheCompiledRelease(row);

      await recordAdminAuditLog(pool, {
        adminId: safeAdmin,
        action: 'PUBLISH',
        entityType: 'world_releases',
        entityId: String(row.id),
        summary: `Xuất bản release v${row.version_number}${safeNotes ? `: ${safeNotes}` : ''}`,
        metadata: { versionNumber: Number(row.version_number), manifestHash: row.manifest_hash },
      });

      return { ok: true, release: this._toPublicReleaseMeta(cached), validation };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return {
        ok: false,
        error: `Xuất bản release thất bại: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      client.release();
    }
  }

  /**
   * Atomically rolls back the active release pointer to an earlier `world_releases.id`.
   * Active rooms keep their pinned release; new rooms & clients immediately serve the rolled-back release.
   */
  async rollbackRelease(releaseId, { adminId = 'admin', notes = '' } = {}) {
    const targetId = Number(releaseId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return { ok: false, error: 'releaseId không hợp lệ.' };
    }
    const safeAdmin = String(adminId || 'admin').slice(0, 64);
    const pool = this._pool();

    if (!pool) {
      const target = this._memReleases.find((r) => r.id === targetId);
      if (!target) {
        return { ok: false, error: `Không tìm thấy release #${targetId}.` };
      }
      for (const r of this._memReleases) {
        if (r.id === targetId) {
          r.is_active = true;
          r.status = 'PUBLISHED';
        } else if (r.is_active) {
          r.is_active = false;
          r.status = 'ARCHIVED';
        }
      }
      const cached = this._cacheCompiledRelease(target);
      await recordAdminAuditLog(null, {
        adminId: safeAdmin,
        action: 'ROLLBACK',
        entityType: 'world_releases',
        entityId: String(target.id),
        summary: `Rollback về release v${target.version_number}${notes ? `: ${notes}` : ''}`,
      });
      return { ok: true, release: this._toPublicReleaseMeta(cached) };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const checkRes = await client.query(
        'SELECT id, version_number FROM world_releases WHERE id = $1 FOR UPDATE',
        [targetId]
      );
      if (checkRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return { ok: false, error: `Không tìm thấy release #${targetId}.` };
      }

      await client.query(
        `UPDATE world_releases SET is_active = FALSE, status = 'ARCHIVED' WHERE is_active = TRUE`
      );
      const activateRes = await client.query(
        `UPDATE world_releases
         SET is_active = TRUE, status = 'PUBLISHED'
         WHERE id = $1
         RETURNING id, version_number, status, is_active, notes, manifest_json, manifest_hash, published_by, published_at`,
        [targetId]
      );
      await client.query('COMMIT');

      const row = activateRes.rows[0];
      const cached = this._cacheCompiledRelease(row);

      await recordAdminAuditLog(pool, {
        adminId: safeAdmin,
        action: 'ROLLBACK',
        entityType: 'world_releases',
        entityId: String(row.id),
        summary: `Rollback về release v${row.version_number}${notes ? `: ${notes}` : ''}`,
        metadata: { versionNumber: Number(row.version_number), manifestHash: row.manifest_hash },
      });

      return { ok: true, release: this._toPublicReleaseMeta(cached) };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return {
        ok: false,
        error: `Rollback thất bại: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      client.release();
    }
  }

  /**
   * Lists release history (metadata only — omits heavy manifest_json).
   */
  async listReleases({ limit = 30, offset = 0 } = {}) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const pool = this._pool();

    if (!pool) {
      return this._memReleases.slice(safeOffset, safeOffset + safeLimit).map((r) => ({
        id: r.id,
        versionNumber: r.version_number,
        status: r.status,
        isActive: r.is_active,
        notes: r.notes,
        manifestHash: r.manifest_hash,
        publishedBy: r.published_by,
        publishedAt: r.published_at,
      }));
    }

    const res = await pool.query(
      `SELECT id, version_number, status, is_active, notes, manifest_hash, published_by, published_at
       FROM world_releases
       ORDER BY version_number DESC
       LIMIT $1 OFFSET $2`,
      [safeLimit, safeOffset]
    );
    return res.rows.map((r) => ({
      id: Number(r.id),
      versionNumber: Number(r.version_number),
      status: r.status,
      isActive: Boolean(r.is_active),
      notes: r.notes || '',
      manifestHash: r.manifest_hash,
      publishedBy: r.published_by || 'system',
      publishedAt: r.published_at,
    }));
  }

  /**
   * Loads active release from PostgreSQL on startup, or auto-publishes v1 bootstrap release.
   */
  async ensureActiveReleaseOnBoot() {
    const pool = this._pool();
    if (!pool) {
      if (this._memReleases.length === 0) {
        await this.publishRelease({ adminId: 'system', notes: 'Initial v1 bootstrap release' });
      }
      return this.getActiveRelease();
    }

    const res = await pool.query(
      `SELECT id, version_number, status, is_active, notes, manifest_json, manifest_hash, published_by, published_at
       FROM world_releases
       WHERE is_active = TRUE
       LIMIT 1`
    );
    if (res.rowCount > 0) {
      return this._cacheCompiledRelease(res.rows[0]);
    }

    // Bootstrap Release v1 from global_balance_draft so runtime always has an active immutable manifest
    await this.publishRelease({
      adminId: 'system',
      notes: 'Initial v1 bootstrap release (auto-migrated from game_config)',
    });
    return this.getActiveRelease();
  }

  /**
   * Checks whether Working Draft differs from the currently active published release.
   */
  async getDraftStatus() {
    const active = this.getActiveRelease();
    const draft = await this.buildWorkingDraft();
    const compiled = compileManifestArtifact(draft, {
      versionNumber: 0,
      releaseId: null,
      preview: true,
    });
    const activeHash = active?.manifestHash || null;
    const hasUnpublishedChanges = !activeHash || compiled.manifestHash !== activeHash;
    return {
      hasUnpublishedChanges,
      draftManifestHash: compiled.manifestHash,
      activeManifestHash: activeHash,
      activeVersionNumber: active?.versionNumber ?? 0,
    };
  }

  /**
   * Exports either the entire Working Draft or a single Map (with all child Zones, Spawns, Bosses,
   * NPC placements, World Stores, and Portals) as a versioned JSON package.
   */
  async exportWorkingDraft({ mapId = null } = {}) {
    const draft = await this.buildWorkingDraft();
    const cleanMapId = mapId ? String(mapId).trim() : null;

    if (cleanMapId) {
      const targetMap = (draft.maps || []).find((m) => m.id === cleanMapId);
      if (!targetMap) {
        return { ok: false, status: 404, error: `Không tìm thấy bản đồ "${cleanMapId}".` };
      }
      const mapZones = (draft.zones || []).filter((z) => z.mapId === cleanMapId);
      const zoneIdSet = new Set(mapZones.map((z) => z.id));
      const zoneAssetSpawns = (draft.zoneAssetSpawns || []).filter((s) => zoneIdSet.has(s.zoneId));
      const zoneMobSpawns = (draft.zoneMobSpawns || []).filter((s) => zoneIdSet.has(s.zoneId));
      const zoneBossPlacements = (draft.zoneBossPlacements || []).filter((b) => zoneIdSet.has(b.zoneId));
      const zoneNpcPlacements = (draft.zoneNpcPlacements || []).filter((p) => zoneIdSet.has(p.zoneId));
      const stores = (draft.stores || []).filter((st) => st.zoneId && zoneIdSet.has(st.zoneId));
      const portals = (draft.portals || []).filter(
        (p) => (p.zoneId && zoneIdSet.has(p.zoneId)) || p.destMapId === cleanMapId
      );

      return {
        ok: true,
        exportData: {
          format: 'lumina-world-draft-v1',
          schemaVersion: MANIFEST_SCHEMA_VERSION,
          scope: 'map',
          mapId: cleanMapId,
          exportedAt: new Date().toISOString(),
          data: {
            maps: [targetMap],
            zones: mapZones,
            zoneAssetSpawns,
            zoneMobSpawns,
            zoneBossPlacements,
            zoneNpcPlacements,
            stores,
            portals,
          },
        },
      };
    }

    return {
      ok: true,
      exportData: {
        format: 'lumina-world-draft-v1',
        schemaVersion: MANIFEST_SCHEMA_VERSION,
        scope: 'full',
        mapId: null,
        exportedAt: new Date().toISOString(),
        data: {
          globalBalance: draft.globalBalance,
          maps: draft.maps || [],
          zones: draft.zones || [],
          assetDefinitions: draft.assetDefinitions || [],
          zoneAssetSpawns: draft.zoneAssetSpawns || [],
          zoneMobSpawns: draft.zoneMobSpawns || [],
          zoneBossPlacements: draft.zoneBossPlacements || [],
          zoneNpcPlacements: draft.zoneNpcPlacements || [],
          stores: draft.stores || [],
          portals: draft.portals || [],
        },
      },
    };
  }

  /**
   * Validates and imports a JSON World Draft (single Map or Full Draft) atomically inside a
   * PostgreSQL transaction so Active Release is never corrupted and partial writes roll back cleanly.
   * Records `IMPORT_JSON` in `admin_audit_logs`.
   */
  async importWorkingDraft(rawPayload, { adminId = 'admin' } = {}) {
    if (!rawPayload || typeof rawPayload !== 'object') {
      return { ok: false, status: 400, error: 'JSON import rỗng hoặc sai định dạng đối tượng.' };
    }
    const pkg = rawPayload.exportData && typeof rawPayload.exportData === 'object' ? rawPayload.exportData : rawPayload;
    if (pkg.format && pkg.format !== 'lumina-world-draft-v1') {
      return { ok: false, status: 400, error: `Định dạng JSON không được hỗ trợ: "${pkg.format}".` };
    }
    const data = pkg.data && typeof pkg.data === 'object' ? pkg.data : pkg;
    const arrayKeys = [
      'maps',
      'zones',
      'assetDefinitions',
      'zoneAssetSpawns',
      'zoneMobSpawns',
      'zoneBossPlacements',
      'zoneNpcPlacements',
      'stores',
      'portals',
    ];
    let hasAnySection = Boolean(data.globalBalance && typeof data.globalBalance === 'object');
    for (const k of arrayKeys) {
      if (data[k] !== undefined) {
        if (!Array.isArray(data[k])) {
          return { ok: false, status: 400, error: `Trường "${k}" phải là một mảng (array) hợp lệ.` };
        }
        for (let i = 0; i < data[k].length; i++) {
          const item = data[k][i];
          if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim()) {
            return { ok: false, status: 400, error: `Phần tử ${k}[${i}] thiếu "id" dạng chuỗi hợp lệ.` };
          }
        }
        hasAnySection = true;
      }
    }
    if (!hasAnySection) {
      return { ok: false, status: 400, error: 'File JSON không chứa bất kỳ dữ liệu bản đồ/thực thể nào để import.' };
    }

    // Merge with current draft in memory and validate BEFORE touching PostgreSQL
    const currentDraft = await this.buildWorkingDraft();
    const mergeById = (baseArr, incArr) => {
      if (!Array.isArray(incArr)) return baseArr;
      const map = new Map((baseArr || []).map((x) => [x.id, x]));
      for (const item of incArr) map.set(item.id, item);
      return Array.from(map.values());
    };
    const mergedDraft = {
      ...currentDraft,
      globalBalance: data.globalBalance
        ? sanitizeGlobalBalanceDraft(data.globalBalance, currentDraft.globalBalance?.balanceConfig)
        : currentDraft.globalBalance,
      maps: mergeById(currentDraft.maps, data.maps),
      zones: mergeById(currentDraft.zones, data.zones),
      assetDefinitions: mergeById(currentDraft.assetDefinitions, data.assetDefinitions),
      zoneAssetSpawns: mergeById(currentDraft.zoneAssetSpawns, data.zoneAssetSpawns),
      zoneMobSpawns: mergeById(currentDraft.zoneMobSpawns, data.zoneMobSpawns),
      zoneBossPlacements: mergeById(currentDraft.zoneBossPlacements, data.zoneBossPlacements),
      zoneNpcPlacements: mergeById(currentDraft.zoneNpcPlacements, data.zoneNpcPlacements),
      stores: mergeById(currentDraft.stores, data.stores),
      portals: mergeById(currentDraft.portals, data.portals),
    };
    const validation = validateWorldDraft(mergedDraft);
    if (!validation.valid) {
      return {
        ok: false,
        status: 422,
        code: 'VALIDATION_FAILED',
        error: `Dữ liệu JSON không vượt qua kiểm tra hợp lệ (${validation.errors.length} lỗi). Không ghi vào DB.`,
        validation,
      };
    }

    const pool = this._pool();
    if (!pool) {
      return { ok: false, status: 503, error: 'PostgreSQL chưa kết nối, không thể chạy transaction Import JSON.' };
    }

    const safeAdmin = String(adminId || 'admin').slice(0, 64);
    const counts = {};
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      if (Array.isArray(data.maps)) {
        for (const m of data.maps) {
          await client.query(
            `INSERT INTO maps (
               id, slug, map_type, name_i18n, description_i18n, lore_i18n,
               shape, origin_x, origin_z, width, height, polygon_points,
               blend_width, blend_noise_scale, theme_config, sort_order, updated_at
             )
             VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15::jsonb,$16,NOW())
             ON CONFLICT (id) DO UPDATE SET
               slug = EXCLUDED.slug,
               map_type = EXCLUDED.map_type,
               name_i18n = EXCLUDED.name_i18n,
               description_i18n = EXCLUDED.description_i18n,
               lore_i18n = EXCLUDED.lore_i18n,
               shape = EXCLUDED.shape,
               origin_x = EXCLUDED.origin_x,
               origin_z = EXCLUDED.origin_z,
               width = EXCLUDED.width,
               height = EXCLUDED.height,
               polygon_points = EXCLUDED.polygon_points,
               blend_width = EXCLUDED.blend_width,
               blend_noise_scale = EXCLUDED.blend_noise_scale,
               theme_config = EXCLUDED.theme_config,
               sort_order = EXCLUDED.sort_order,
               updated_at = NOW()`,
            [
              m.id,
              String(m.slug || m.id).toLowerCase(),
              m.mapType || 'open_world',
              JSON.stringify(m.name || { vi: m.id, en: m.id }),
              JSON.stringify(m.description || { vi: '', en: '' }),
              JSON.stringify(m.lore || { vi: '', en: '' }),
              m.shape || 'ROUNDED_RECT',
              Number(m.originX ?? 0),
              Number(m.originZ ?? 0),
              Number(m.width ?? 256),
              Number(m.height ?? 256),
              JSON.stringify(Array.isArray(m.polygon) ? m.polygon : []),
              Number(m.blendWidth ?? 32),
              Number(m.blendNoiseScale ?? 0.04),
              JSON.stringify(m.themeConfig || {}),
              Math.round(Number(m.sortOrder ?? 0)),
            ]
          );
        }
        counts.maps = data.maps.length;
      }

      if (Array.isArray(data.zones)) {
        for (const z of data.zones) {
          await client.query(
            `INSERT INTO zones (
               id, map_id, name_i18n, description_i18n, lore_i18n,
               shape, center_x, center_z, radius, polygon_points,
               recommended_level_min, recommended_level_max, fog_reveal_radius,
               is_safe_zone, sort_order, updated_at
             )
             VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,NOW())
             ON CONFLICT (id) DO UPDATE SET
               map_id = EXCLUDED.map_id,
               name_i18n = EXCLUDED.name_i18n,
               description_i18n = EXCLUDED.description_i18n,
               lore_i18n = EXCLUDED.lore_i18n,
               shape = EXCLUDED.shape,
               center_x = EXCLUDED.center_x,
               center_z = EXCLUDED.center_z,
               radius = EXCLUDED.radius,
               polygon_points = EXCLUDED.polygon_points,
               recommended_level_min = EXCLUDED.recommended_level_min,
               recommended_level_max = EXCLUDED.recommended_level_max,
               fog_reveal_radius = EXCLUDED.fog_reveal_radius,
               is_safe_zone = EXCLUDED.is_safe_zone,
               sort_order = EXCLUDED.sort_order,
               updated_at = NOW()`,
            [
              z.id,
              z.mapId,
              JSON.stringify(z.name || { vi: z.id, en: z.id }),
              JSON.stringify(z.description || { vi: '', en: '' }),
              JSON.stringify(z.lore || { vi: '', en: '' }),
              z.shape || 'CIRCLE',
              Number(z.centerX ?? 0),
              Number(z.centerZ ?? 0),
              Number(z.radius ?? 48),
              JSON.stringify(Array.isArray(z.polygon) ? z.polygon : []),
              Math.round(Number(z.recommendedLevelMin ?? 1)),
              Math.round(Number(z.recommendedLevelMax ?? 5)),
              Number(z.fogRevealRadius ?? 32),
              Boolean(z.isSafeZone),
              Math.round(Number(z.sortOrder ?? 0)),
            ]
          );
        }
        counts.zones = data.zones.length;
      }

      if (Array.isArray(data.assetDefinitions)) {
        for (const a of data.assetDefinitions) {
          await client.query(
            `INSERT INTO asset_definitions (
               id, is_special, name_i18n, description_i18n, lore_i18n,
               default_skin_id, animation_mode, collider_type, collider_config,
               special_effects, idle_vfx_id, trigger_vfx_id, harvest_loot_table_id, updated_at
             )
             VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,NOW())
             ON CONFLICT (id) DO UPDATE SET
               is_special = EXCLUDED.is_special,
               name_i18n = EXCLUDED.name_i18n,
               description_i18n = EXCLUDED.description_i18n,
               lore_i18n = EXCLUDED.lore_i18n,
               default_skin_id = EXCLUDED.default_skin_id,
               animation_mode = EXCLUDED.animation_mode,
               collider_type = EXCLUDED.collider_type,
               collider_config = EXCLUDED.collider_config,
               special_effects = EXCLUDED.special_effects,
               idle_vfx_id = EXCLUDED.idle_vfx_id,
               trigger_vfx_id = EXCLUDED.trigger_vfx_id,
               harvest_loot_table_id = EXCLUDED.harvest_loot_table_id,
               updated_at = NOW()`,
            [
              a.id,
              Boolean(a.isSpecial),
              JSON.stringify(a.name || { vi: a.id, en: a.id }),
              JSON.stringify(a.description || { vi: '', en: '' }),
              JSON.stringify(a.lore || { vi: '', en: '' }),
              a.defaultSkinId || null,
              a.animationMode || 'NONE',
              a.colliderType || 'NONE',
              JSON.stringify(a.colliderConfig || {}),
              JSON.stringify(Array.isArray(a.specialEffects) ? a.specialEffects : []),
              a.idleVfxId || null,
              a.triggerVfxId || null,
              a.harvestLootTableId || null,
            ]
          );
        }
        counts.assetDefinitions = data.assetDefinitions.length;
      }

      if (Array.isArray(data.zoneAssetSpawns)) {
        for (const s of data.zoneAssetSpawns) {
          await client.query(
            `INSERT INTO zone_asset_spawns (
               id, zone_id, asset_id, skin_id, placement_mode, region_polygon,
               target_count, frequency_weight, min_spacing_m, scale_distribution,
               random_rotation_y, updated_at
             )
             VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10::jsonb,$11,NOW())
             ON CONFLICT (id) DO UPDATE SET
               zone_id = EXCLUDED.zone_id,
               asset_id = EXCLUDED.asset_id,
               skin_id = EXCLUDED.skin_id,
               placement_mode = EXCLUDED.placement_mode,
               region_polygon = EXCLUDED.region_polygon,
               target_count = EXCLUDED.target_count,
               frequency_weight = EXCLUDED.frequency_weight,
               min_spacing_m = EXCLUDED.min_spacing_m,
               scale_distribution = EXCLUDED.scale_distribution,
               random_rotation_y = EXCLUDED.random_rotation_y,
               updated_at = NOW()`,
            [
              s.id,
              s.zoneId,
              s.assetId,
              s.skinId || null,
              s.placementMode || 'WHOLE_ZONE',
              JSON.stringify(Array.isArray(s.regionPolygon) ? s.regionPolygon : []),
              Math.round(Number(s.targetCount ?? 12)),
              Number(s.frequencyWeight ?? 1),
              Number(s.minSpacingM ?? 4),
              JSON.stringify(Array.isArray(s.scaleDistribution) ? s.scaleDistribution : []),
              s.randomRotationY !== false,
            ]
          );
        }
        counts.zoneAssetSpawns = data.zoneAssetSpawns.length;
      }

      if (Array.isArray(data.portals)) {
        for (const p of data.portals) {
          await client.query(
            `INSERT INTO portal_definitions (
               id, name_i18n, description_i18n, lore_i18n, skin_id, idle_vfx_id, activate_vfx_id,
               teleport_mode, dest_map_id, dest_x, dest_z, unlocked_by_default, zone_id, pos_x, pos_z, updated_at
             )
             VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NOW())
             ON CONFLICT (id) DO UPDATE SET
               name_i18n = EXCLUDED.name_i18n,
               description_i18n = EXCLUDED.description_i18n,
               lore_i18n = EXCLUDED.lore_i18n,
               skin_id = EXCLUDED.skin_id,
               idle_vfx_id = EXCLUDED.idle_vfx_id,
               activate_vfx_id = EXCLUDED.activate_vfx_id,
               teleport_mode = EXCLUDED.teleport_mode,
               dest_map_id = EXCLUDED.dest_map_id,
               dest_x = EXCLUDED.dest_x,
               dest_z = EXCLUDED.dest_z,
               unlocked_by_default = EXCLUDED.unlocked_by_default,
               zone_id = EXCLUDED.zone_id,
               pos_x = EXCLUDED.pos_x,
               pos_z = EXCLUDED.pos_z,
               updated_at = NOW()`,
            [
              p.id,
              JSON.stringify(p.name || { vi: p.id, en: p.id }),
              JSON.stringify(p.description || { vi: '', en: '' }),
              JSON.stringify(p.lore || { vi: '', en: '' }),
              p.skinId || null,
              p.idleVfxId || null,
              p.activateVfxId || null,
              p.teleportMode || 'FIXED_DESTINATION',
              p.destMapId || null,
              Number(p.destX ?? 0),
              Number(p.destZ ?? 0),
              p.unlockedByDefault !== false,
              p.zoneId || null,
              Number(p.posX ?? 0),
              Number(p.posZ ?? 0),
            ]
          );
        }
        counts.portals = data.portals.length;
      }

      if (Array.isArray(data.zoneMobSpawns)) {
        for (const s of data.zoneMobSpawns) {
          await client.query(
            `INSERT INTO zone_mob_spawns (
               id, zone_id, mob_id, skin_id, override_name_i18n, override_description_i18n,
               override_lore_i18n, level_min, level_max, hp, base_damage, spawn_count, respawn_sec,
               spawn_area_polygon, skills_config, reward_mode, loot_table_id, chest_id, updated_at
             )
             VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16,$17,$18,NOW())
             ON CONFLICT (id) DO UPDATE SET
               zone_id = EXCLUDED.zone_id,
               mob_id = EXCLUDED.mob_id,
               skin_id = EXCLUDED.skin_id,
               override_name_i18n = EXCLUDED.override_name_i18n,
               override_description_i18n = EXCLUDED.override_description_i18n,
               override_lore_i18n = EXCLUDED.override_lore_i18n,
               level_min = EXCLUDED.level_min,
               level_max = EXCLUDED.level_max,
               hp = EXCLUDED.hp,
               base_damage = EXCLUDED.base_damage,
               spawn_count = EXCLUDED.spawn_count,
               respawn_sec = EXCLUDED.respawn_sec,
               spawn_area_polygon = EXCLUDED.spawn_area_polygon,
               skills_config = EXCLUDED.skills_config,
               reward_mode = EXCLUDED.reward_mode,
               loot_table_id = EXCLUDED.loot_table_id,
               chest_id = EXCLUDED.chest_id,
               updated_at = NOW()`,
            [
              s.id,
              s.zoneId,
              s.mobId,
              s.skinId || null,
              s.overrideName ? JSON.stringify(s.overrideName) : null,
              s.overrideDescription ? JSON.stringify(s.overrideDescription) : null,
              s.overrideLore ? JSON.stringify(s.overrideLore) : null,
              Math.round(Number(s.levelMin ?? 1)),
              Math.round(Number(s.levelMax ?? 5)),
              s.hp != null ? Number(s.hp) : null,
              s.baseDamage != null ? Number(s.baseDamage) : null,
              Math.round(Number(s.spawnCount ?? 4)),
              Math.round(Number(s.respawnSec ?? 30)),
              JSON.stringify(Array.isArray(s.spawnAreaPolygon) ? s.spawnAreaPolygon : []),
              JSON.stringify(Array.isArray(s.skillsConfig) ? s.skillsConfig : []),
              s.rewardMode || 'DIRECT_DROP',
              s.lootTableId || null,
              s.chestId || null,
            ]
          );
        }
        counts.zoneMobSpawns = data.zoneMobSpawns.length;
      }

      if (Array.isArray(data.zoneBossPlacements)) {
        for (const b of data.zoneBossPlacements) {
          await client.query(
            `INSERT INTO zone_boss_placements (
               id, zone_id, boss_id, skin_id, arena_x, arena_z, arena_radius,
               override_name_i18n, override_description_i18n, override_lore_i18n,
               hp, base_damage, skills_config, phases_override, boss_respawn_sec,
               reward_mode, loot_table_id, chest_id, spawn_portal_id, updated_at
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11,$12,$13::jsonb,$14::jsonb,$15,$16,$17,$18,$19,NOW())
             ON CONFLICT (id) DO UPDATE SET
               zone_id = EXCLUDED.zone_id,
               boss_id = EXCLUDED.boss_id,
               skin_id = EXCLUDED.skin_id,
               arena_x = EXCLUDED.arena_x,
               arena_z = EXCLUDED.arena_z,
               arena_radius = EXCLUDED.arena_radius,
               override_name_i18n = EXCLUDED.override_name_i18n,
               override_description_i18n = EXCLUDED.override_description_i18n,
               override_lore_i18n = EXCLUDED.override_lore_i18n,
               hp = EXCLUDED.hp,
               base_damage = EXCLUDED.base_damage,
               skills_config = EXCLUDED.skills_config,
               phases_override = EXCLUDED.phases_override,
               boss_respawn_sec = EXCLUDED.boss_respawn_sec,
               reward_mode = EXCLUDED.reward_mode,
               loot_table_id = EXCLUDED.loot_table_id,
               chest_id = EXCLUDED.chest_id,
               spawn_portal_id = EXCLUDED.spawn_portal_id,
               updated_at = NOW()`,
            [
              b.id,
              b.zoneId,
              b.bossId,
              b.skinId || null,
              Number(b.arenaX ?? 0),
              Number(b.arenaZ ?? 0),
              Number(b.arenaRadius ?? 14),
              b.overrideName ? JSON.stringify(b.overrideName) : null,
              b.overrideDescription ? JSON.stringify(b.overrideDescription) : null,
              b.overrideLore ? JSON.stringify(b.overrideLore) : null,
              b.hp != null ? Number(b.hp) : null,
              b.baseDamage != null ? Number(b.baseDamage) : null,
              JSON.stringify(Array.isArray(b.skillsConfig) ? b.skillsConfig : []),
              JSON.stringify(Array.isArray(b.phasesOverride) ? b.phasesOverride : []),
              b.bossRespawnSec != null ? Math.round(Number(b.bossRespawnSec)) : null,
              b.rewardMode || 'CHEST_SPAWN',
              b.lootTableId || null,
              b.chestId || null,
              b.spawnPortalId || null,
            ]
          );
        }
        counts.zoneBossPlacements = data.zoneBossPlacements.length;
      }

      if (Array.isArray(data.stores)) {
        for (const st of data.stores) {
          await client.query(
            `INSERT INTO store_definitions (
               id, name_i18n, description_i18n, lore_i18n, skin_id, idle_vfx_id,
               placement_type, zone_id, pos_x, pos_z, offers, updated_at
             )
             VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb,$5,$6,$7,$8,$9,$10,$11::jsonb,NOW())
             ON CONFLICT (id) DO UPDATE SET
               name_i18n = EXCLUDED.name_i18n,
               description_i18n = EXCLUDED.description_i18n,
               lore_i18n = EXCLUDED.lore_i18n,
               skin_id = EXCLUDED.skin_id,
               idle_vfx_id = EXCLUDED.idle_vfx_id,
               placement_type = EXCLUDED.placement_type,
               zone_id = EXCLUDED.zone_id,
               pos_x = EXCLUDED.pos_x,
               pos_z = EXCLUDED.pos_z,
               offers = EXCLUDED.offers,
               updated_at = NOW()`,
            [
              st.id,
              JSON.stringify(st.name || { vi: st.id, en: st.id }),
              JSON.stringify(st.description || { vi: '', en: '' }),
              JSON.stringify(st.lore || { vi: '', en: '' }),
              st.skinId || null,
              st.idleVfxId || null,
              st.placementType || 'NPC_BOUND',
              st.zoneId || null,
              Number(st.posX ?? 0),
              Number(st.posZ ?? 0),
              JSON.stringify(Array.isArray(st.offers) ? st.offers : []),
            ]
          );
        }
        counts.stores = data.stores.length;
      }

      if (Array.isArray(data.zoneNpcPlacements)) {
        for (const np of data.zoneNpcPlacements) {
          await client.query(
            `INSERT INTO zone_npc_placements (
               id, zone_id, npc_id, movement_mode, pos_x, pos_z, facing_y,
               roam_polygon, roam_speed, updated_at
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,NOW())
             ON CONFLICT (id) DO UPDATE SET
               zone_id = EXCLUDED.zone_id,
               npc_id = EXCLUDED.npc_id,
               movement_mode = EXCLUDED.movement_mode,
               pos_x = EXCLUDED.pos_x,
               pos_z = EXCLUDED.pos_z,
               facing_y = EXCLUDED.facing_y,
               roam_polygon = EXCLUDED.roam_polygon,
               roam_speed = EXCLUDED.roam_speed,
               updated_at = NOW()`,
            [
              np.id,
              np.zoneId,
              np.npcId,
              np.movementMode || 'STATIC',
              Number(np.posX ?? 0),
              Number(np.posZ ?? 0),
              Number(np.facingY ?? 0),
              JSON.stringify(Array.isArray(np.roamPolygon) ? np.roamPolygon : []),
              Number(np.roamSpeed ?? 1.8),
            ]
          );
        }
        counts.zoneNpcPlacements = data.zoneNpcPlacements.length;
      }

      if (data.globalBalance && typeof data.globalBalance === 'object') {
        const gb = sanitizeGlobalBalanceDraft(data.globalBalance, currentDraft.globalBalance?.balanceConfig);
        await client.query(
          `UPDATE global_balance_draft
           SET balance_config = $1::jsonb,
               default_inventory_slots = $2,
               max_inventory_slots_cap = $3,
               world_drop_despawn_sec = $4,
               unarmed_base_damage = $5,
               updated_by = $6,
               updated_at = NOW()
           WHERE id = 1`,
          [
            JSON.stringify(gb.balanceConfig),
            gb.defaultInventorySlots,
            gb.maxInventorySlotsCap,
            gb.worldDropDespawnSec,
            gb.unarmedBaseDamage,
            safeAdmin,
          ]
        );
        counts.globalBalance = 1;
      }

      const scope = pkg.scope === 'map' && pkg.mapId ? `map:${pkg.mapId}` : 'full';
      const summary = `Import JSON (${scope}): ${Object.entries(counts)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ')}`;

      await client.query(
        `INSERT INTO admin_audit_logs (admin_id, action, entity_type, entity_id, summary, metadata)
         VALUES ($1, 'IMPORT_JSON', 'world_draft', $2, $3, $4::jsonb)`,
        [safeAdmin, pkg.mapId || 'full', summary.slice(0, 500), JSON.stringify({ scope, counts })]
      );

      await client.query('COMMIT');
      return { ok: true, scope, counts, summary };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return {
        ok: false,
        status: 400,
        error: `Import JSON thất bại và đã tự động Rollback transaction: ${err.message}`,
      };
    } finally {
      client.release();
    }
  }

  _toPublicReleaseMeta(rel) {
    return {
      id: rel.id,
      versionNumber: rel.versionNumber,
      status: rel.status,
      isActive: rel.isActive,
      notes: rel.notes,
      manifestHash: rel.manifestHash,
      etag: rel.etag,
      publishedBy: rel.publishedBy,
      publishedAt: rel.publishedAt,
    };
  }
}
