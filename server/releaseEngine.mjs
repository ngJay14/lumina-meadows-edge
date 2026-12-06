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
