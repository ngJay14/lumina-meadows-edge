import crypto from 'node:crypto';

export const MAX_GLB_BLOB_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ICON_BLOB_BYTES = 512 * 1024; // 512 KB
export const BLOB_LRU_MAX_BYTES = 32 * 1024 * 1024; // 32 MB

const ALLOWED_MIME_TYPES = new Set([
  'model/gltf-binary',
  'model/gltf+json',
  'image/png',
  'image/webp',
  'image/jpeg',
  'image/svg+xml',
  'application/octet-stream',
]);

export function isValidSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
}

export function normalizeMimeType(rawMime) {
  const cleaned = String(rawMime || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return ALLOWED_MIME_TYPES.has(cleaned) ? cleaned : 'application/octet-stream';
}

export function validateBlobUpload(buffer, rawMimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, error: 'Dữ liệu nhị phân rỗng hoặc không hợp lệ.' };
  }
  const mimeType = normalizeMimeType(rawMimeType);
  const isImage = mimeType.startsWith('image/');
  const maxBytes = isImage ? MAX_ICON_BLOB_BYTES : MAX_GLB_BLOB_BYTES;

  if (buffer.length > maxBytes) {
    return {
      ok: false,
      error: isImage
        ? `Ảnh/Icon vượt quá giới hạn ${Math.round(MAX_ICON_BLOB_BYTES / 1024)} KB.`
        : `File 3D (.glb/.gltf) vượt quá giới hạn ${(MAX_GLB_BLOB_BYTES / (1024 * 1024)).toFixed(0)} MB.`,
    };
  }

  // Validate GLB magic bytes ("glTF" = 0x46546c67) when declared as model/gltf-binary
  if (mimeType === 'model/gltf-binary') {
    if (buffer.length < 12 || buffer.toString('ascii', 0, 4) !== 'glTF') {
      return { ok: false, error: 'File không đúng định dạng GLB nhị phân (thiếu header glTF).' };
    }
  }

  return { ok: true, mimeType, byteSize: buffer.length };
}

/**
 * Bounded byte-budget LRU cache (default 32 MB) for content-addressed immutable blobs.
 */
export class ByteBudgetLruCache {
  constructor(maxBytes = BLOB_LRU_MAX_BYTES) {
    this.maxBytes = Math.max(1024 * 1024, maxBytes);
    /** @type {Map<string, { sha256: string, mimeType: string, byteSize: number, data: Buffer, externalUrl: string | null }>} */
    this.map = new Map();
    this.currentBytes = 0;
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    // Promote to MRU
    this.map.delete(key);
    this.map.set(key, entry);
    return entry;
  }

  set(key, entry) {
    if (!entry || !entry.data) return;
    const size = entry.data.length;
    if (size > this.maxBytes) return;

    const existing = this.map.get(key);
    if (existing) {
      this.currentBytes -= existing.data.length;
      this.map.delete(key);
    }

    while (this.currentBytes + size > this.maxBytes && this.map.size > 0) {
      const oldestKey = this.map.keys().next().value;
      const oldest = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldest) {
        this.currentBytes -= oldest.data.length;
      }
    }

    this.map.set(key, entry);
    this.currentBytes += size;
  }

  delete(key) {
    const existing = this.map.get(key);
    if (!existing) return false;
    this.map.delete(key);
    this.currentBytes -= existing.data.length;
    return true;
  }

  clear() {
    this.map.clear();
    this.currentBytes = 0;
  }

  getStats() {
    return {
      entries: this.map.size,
      bytes: this.currentBytes,
      maxBytes: this.maxBytes,
    };
  }
}

/**
 * Abstract BlobStorageAdapter interface.
 * Drop-in replaceable with R2S3BlobAdapter in the future without touching callers.
 */
export class BlobStorageAdapter {
  async put(_buffer, _mimeType) {
    throw new Error('BlobStorageAdapter.put() not implemented');
  }
  async getBySha256(_sha256) {
    throw new Error('BlobStorageAdapter.getBySha256() not implemented');
  }
  async getMetaBySha256(_sha256) {
    throw new Error('BlobStorageAdapter.getMetaBySha256() not implemented');
  }
  async listMeta(_options) {
    throw new Error('BlobStorageAdapter.listMeta() not implemented');
  }
  async getStorageStats() {
    throw new Error('BlobStorageAdapter.getStorageStats() not implemented');
  }
  async deleteBySha256(_sha256) {
    throw new Error('BlobStorageAdapter.deleteBySha256() not implemented');
  }
  async pruneOrphans(_options) {
    throw new Error('BlobStorageAdapter.pruneOrphans() not implemented');
  }
}

/**
 * Extracts all 64-char hex sha256 hashes found anywhere inside a JSON object/string.
 */
export function extractReferencedSha256s(value, outSet = new Set()) {
  if (!value) return outSet;
  if (typeof value === 'string') {
    const matches = value.match(/[a-f0-9]{64}/gi);
    if (matches) {
      for (const m of matches) outSet.add(m.toLowerCase());
    }
    return outSet;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      extractReferencedSha256s(value[i], outSet);
    }
    return outSet;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) {
      extractReferencedSha256s(v, outSet);
    }
  }
  return outSet;
}

/**
 * Hardened PostgreSQL BYTEA BlobStorageAdapter with:
 * - Strict upload size caps (<= 5MB GLB, <= 512KB icons)
 * - SHA-256 content-addressed deduplication
 * - 32MB bounded server-side LRU cache
 * - Zero `SELECT data` in metadata/list/stats queries
 * - Orphan Blob GC across active/published manifests + legacy skins
 * - Automatic in-memory fallback when PostgreSQL is offline during local dev
 */
export class PostgresBlobAdapter extends BlobStorageAdapter {
  constructor(getPoolFn, { lruMaxBytes = BLOB_LRU_MAX_BYTES } = {}) {
    super();
    this._getPool = typeof getPoolFn === 'function' ? getPoolFn : () => null;
    this.lru = new ByteBudgetLruCache(lruMaxBytes);
    /** @type {Map<string, { id: number, sha256: string, mimeType: string, byteSize: number, data: Buffer, externalUrl: string | null, createdAt: string }>} */
    this.memoryFallback = new Map();
    this._memSeq = 1;
  }

  _pool() {
    try {
      return this._getPool() || null;
    } catch {
      return null;
    }
  }

  async put(buffer, rawMimeType = 'application/octet-stream') {
    const check = validateBlobUpload(buffer, rawMimeType);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const mimeType = check.mimeType;
    const byteSize = check.byteSize;
    const pool = this._pool();

    if (!pool) {
      let existing = this.memoryFallback.get(sha256);
      const deduplicated = Boolean(existing);
      if (!existing) {
        existing = {
          id: this._memSeq++,
          sha256,
          mimeType,
          byteSize,
          data: Buffer.from(buffer),
          externalUrl: null,
          createdAt: new Date().toISOString(),
        };
        this.memoryFallback.set(sha256, existing);
      }
      this.lru.set(sha256, {
        sha256,
        mimeType: existing.mimeType,
        byteSize: existing.byteSize,
        data: existing.data,
        externalUrl: null,
      });
      return {
        ok: true,
        deduplicated,
        id: existing.id,
        sha256,
        mimeType: existing.mimeType,
        byteSize: existing.byteSize,
        url: `/api/blobs/${sha256}`,
        createdAt: existing.createdAt,
      };
    }

    try {
      const insertRes = await pool.query(
        `INSERT INTO asset_blobs (sha256, mime_type, byte_size, data)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (sha256) DO NOTHING
         RETURNING id, sha256, mime_type, byte_size, external_url, created_at`,
        [sha256, mimeType, byteSize, buffer]
      );

      let row = insertRes.rows[0];
      const deduplicated = !row;
      if (!row) {
        const metaRes = await pool.query(
          `SELECT id, sha256, mime_type, byte_size, external_url, created_at
           FROM asset_blobs
           WHERE sha256 = $1`,
          [sha256]
        );
        row = metaRes.rows[0];
      }

      this.lru.set(sha256, {
        sha256,
        mimeType: row.mime_type,
        byteSize: Number(row.byte_size),
        data: Buffer.from(buffer),
        externalUrl: row.external_url || null,
      });

      return {
        ok: true,
        deduplicated,
        id: Number(row.id),
        sha256: row.sha256,
        mimeType: row.mime_type,
        byteSize: Number(row.byte_size),
        externalUrl: row.external_url || null,
        url: `/api/blobs/${row.sha256}`,
        createdAt: row.created_at,
      };
    } catch (err) {
      return {
        ok: false,
        error: `Không thể lưu blob vào database: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async getBySha256(rawSha256) {
    if (!isValidSha256(rawSha256)) return null;
    const sha256 = rawSha256.toLowerCase();

    const cached = this.lru.get(sha256);
    if (cached) return cached;

    const pool = this._pool();
    if (!pool) {
      const mem = this.memoryFallback.get(sha256);
      if (!mem) return null;
      const entry = {
        sha256: mem.sha256,
        mimeType: mem.mimeType,
        byteSize: mem.byteSize,
        data: mem.data,
        externalUrl: mem.externalUrl,
      };
      this.lru.set(sha256, entry);
      return entry;
    }

    try {
      const res = await pool.query(
        `SELECT sha256, mime_type, byte_size, data, external_url
         FROM asset_blobs
         WHERE sha256 = $1`,
        [sha256]
      );
      if (res.rowCount === 0) return null;
      const r = res.rows[0];
      const entry = {
        sha256: r.sha256,
        mimeType: r.mime_type,
        byteSize: Number(r.byte_size),
        data: r.data ? Buffer.from(r.data) : null,
        externalUrl: r.external_url || null,
      };
      if (entry.data) {
        this.lru.set(sha256, entry);
      }
      return entry;
    } catch (err) {
      console.warn('[Lumina Blobs] getBySha256 failed:', err.message);
      return null;
    }
  }

  /**
   * Metadata lookup ONLY — NEVER selects `data` BYTEA.
   */
  async getMetaBySha256(rawSha256) {
    if (!isValidSha256(rawSha256)) return null;
    const sha256 = rawSha256.toLowerCase();
    const pool = this._pool();

    if (!pool) {
      const mem = this.memoryFallback.get(sha256);
      if (!mem) return null;
      return {
        id: mem.id,
        sha256: mem.sha256,
        mimeType: mem.mimeType,
        byteSize: mem.byteSize,
        externalUrl: mem.externalUrl,
        url: `/api/blobs/${mem.sha256}`,
        createdAt: mem.createdAt,
      };
    }

    const res = await pool.query(
      `SELECT id, sha256, mime_type, byte_size, external_url, created_at
       FROM asset_blobs
       WHERE sha256 = $1`,
      [sha256]
    );
    if (res.rowCount === 0) return null;
    const r = res.rows[0];
    return {
      id: Number(r.id),
      sha256: r.sha256,
      mimeType: r.mime_type,
      byteSize: Number(r.byte_size),
      externalUrl: r.external_url || null,
      url: `/api/blobs/${r.sha256}`,
      createdAt: r.created_at,
    };
  }

  /**
   * Lists blob metadata ONLY — strictly zero `SELECT data`.
   */
  async listMeta({ limit = 100, offset = 0, mimePrefix = '' } = {}) {
    const safeLimit = Math.max(1, Math.min(250, Number(limit) || 100));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const pool = this._pool();

    if (!pool) {
      const items = Array.from(this.memoryFallback.values())
        .filter((b) => !mimePrefix || b.mimeType.startsWith(mimePrefix))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(safeOffset, safeOffset + safeLimit)
        .map((b) => ({
          id: b.id,
          sha256: b.sha256,
          mimeType: b.mimeType,
          byteSize: b.byteSize,
          externalUrl: b.externalUrl,
          url: `/api/blobs/${b.sha256}`,
          createdAt: b.createdAt,
        }));
      return items;
    }

    const params = [];
    let where = '';
    if (mimePrefix) {
      params.push(`${mimePrefix}%`);
      where = `WHERE mime_type LIKE $${params.length}`;
    }
    params.push(safeLimit, safeOffset);

    const res = await pool.query(
      `SELECT id, sha256, mime_type, byte_size, external_url, created_at
       FROM asset_blobs
       ${where}
       ORDER BY created_at DESC, id DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return res.rows.map((r) => ({
      id: Number(r.id),
      sha256: r.sha256,
      mimeType: r.mime_type,
      byteSize: Number(r.byte_size),
      externalUrl: r.external_url || null,
      url: `/api/blobs/${r.sha256}`,
      createdAt: r.created_at,
    }));
  }

  /**
   * Storage statistics for Admin DB usage bar — zero `SELECT data`.
   */
  async getStorageStats() {
    const pool = this._pool();
    const lruStats = this.lru.getStats();

    if (!pool) {
      let totalBytes = 0;
      let glbCount = 0;
      let iconCount = 0;
      for (const b of this.memoryFallback.values()) {
        totalBytes += b.byteSize;
        if (b.mimeType.startsWith('image/')) iconCount++;
        else glbCount++;
      }
      return {
        totalBlobs: this.memoryFallback.size,
        totalBytes,
        glbCount,
        iconCount,
        lru: lruStats,
      };
    }

    const res = await pool.query(`
      SELECT
        COUNT(*)::int AS total_blobs,
        COALESCE(SUM(byte_size), 0)::bigint AS total_bytes,
        COUNT(*) FILTER (WHERE mime_type LIKE 'image/%')::int AS icon_count,
        COUNT(*) FILTER (WHERE mime_type NOT LIKE 'image/%')::int AS glb_count
      FROM asset_blobs
    `);
    const r = res.rows[0] || {};
    return {
      totalBlobs: Number(r.total_blobs || 0),
      totalBytes: Number(r.total_bytes || 0),
      glbCount: Number(r.glb_count || 0),
      iconCount: Number(r.icon_count || 0),
      lru: lruStats,
    };
  }

  async deleteBySha256(rawSha256) {
    if (!isValidSha256(rawSha256)) return { ok: false, deleted: false };
    const sha256 = rawSha256.toLowerCase();
    this.lru.delete(sha256);
    const pool = this._pool();

    if (!pool) {
      const existed = this.memoryFallback.delete(sha256);
      return { ok: true, deleted: existed };
    }

    const res = await pool.query('DELETE FROM asset_blobs WHERE sha256 = $1 RETURNING byte_size', [
      sha256,
    ]);
    return {
      ok: true,
      deleted: res.rowCount > 0,
      freedBytes: res.rowCount > 0 ? Number(res.rows[0].byte_size || 0) : 0,
    };
  }

  /**
   * Orphan Blob Garbage Collector:
   * Deletes blobs not referenced by any active/published `world_releases.manifest_json`,
   * legacy `asset_skin_versions.sha256`, or caller-supplied `keepSha256s` (e.g. working drafts).
   * Respects `minAgeSeconds` grace period (default 300s unless forced with 0) so in-flight uploads are safe.
   */
  async pruneOrphans({ keepSha256s = [], minAgeSeconds = 300, dryRun = false } = {}) {
    const referenced = new Set();
    for (const h of keepSha256s) {
      if (isValidSha256(h)) referenced.add(h.toLowerCase());
    }

    const safeMinAge = Math.max(0, Number(minAgeSeconds) || 0);
    const pool = this._pool();

    if (!pool) {
      const nowMs = Date.now();
      const orphanRows = [];
      for (const b of this.memoryFallback.values()) {
        if (referenced.has(b.sha256)) continue;
        const ageSec = (nowMs - new Date(b.createdAt).getTime()) / 1000;
        if (ageSec < safeMinAge) continue;
        orphanRows.push(b);
      }
      let freedBytes = 0;
      const deletedSha256s = [];
      for (const b of orphanRows) {
        freedBytes += b.byteSize;
        deletedSha256s.push(b.sha256);
        if (!dryRun) {
          this.memoryFallback.delete(b.sha256);
          this.lru.delete(b.sha256);
        }
      }
      return {
        ok: true,
        dryRun,
        deletedCount: deletedSha256s.length,
        freedBytes,
        deletedSha256s,
      };
    }

    // 1. Collect references from all PUBLISHED world_releases manifests
    const relRes = await pool.query(
      `SELECT manifest_json FROM world_releases WHERE status = 'PUBLISHED' OR is_active = TRUE`
    );
    for (const row of relRes.rows) {
      extractReferencedSha256s(row.manifest_json, referenced);
    }

    // 2. Collect references from legacy asset_skin_versions (non-destructive compatibility)
    const skinRes = await pool.query('SELECT DISTINCT sha256 FROM asset_skin_versions');
    for (const row of skinRes.rows) {
      if (isValidSha256(row.sha256)) referenced.add(row.sha256.toLowerCase());
    }

    // 2b. Collect references from Phase 2 `model_skins` (Working Draft skins)
    const modelSkinRes = await pool
      .query(
        `SELECT DISTINCT ab.sha256
         FROM model_skins ms
         JOIN asset_blobs ab ON ab.id = ms.blob_id`
      )
      .catch(() => ({ rows: [] }));
    for (const row of modelSkinRes.rows) {
      if (isValidSha256(row.sha256)) referenced.add(row.sha256.toLowerCase());
    }

    // 2c. Collect references from Phase 3 `currencies` & `item_definitions` icons/logos
    const itemIconRes = await pool
      .query(
        `SELECT DISTINCT ab.sha256 FROM currencies c JOIN asset_blobs ab ON ab.id = c.logo_blob_id
         UNION
         SELECT DISTINCT ab.sha256 FROM item_definitions i JOIN asset_blobs ab ON ab.id = i.icon_blob_id`
      )
      .catch(() => ({ rows: [] }));
    for (const row of itemIconRes.rows) {
      if (isValidSha256(row.sha256)) referenced.add(row.sha256.toLowerCase());
    }

    // 3. Find candidate blobs older than minAgeSeconds (metadata only — zero SELECT data)
    const blobRes = await pool.query(
      `SELECT sha256, byte_size
       FROM asset_blobs
       WHERE created_at <= NOW() - ($1::int * INTERVAL '1 second')`,
      [safeMinAge]
    );

    const orphanSha256s = [];
    let freedBytes = 0;
    for (const row of blobRes.rows) {
      const h = String(row.sha256).toLowerCase();
      if (!referenced.has(h)) {
        orphanSha256s.push(h);
        freedBytes += Number(row.byte_size || 0);
      }
    }

    if (dryRun || orphanSha256s.length === 0) {
      return {
        ok: true,
        dryRun,
        deletedCount: orphanSha256s.length,
        freedBytes,
        deletedSha256s: orphanSha256s,
      };
    }

    await pool.query('DELETE FROM asset_blobs WHERE sha256 = ANY($1::text[])', [orphanSha256s]);
    for (const h of orphanSha256s) {
      this.lru.delete(h);
    }

    return {
      ok: true,
      dryRun: false,
      deletedCount: orphanSha256s.length,
      freedBytes,
      deletedSha256s: orphanSha256s,
    };
  }
}
