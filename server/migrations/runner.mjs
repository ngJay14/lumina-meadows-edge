import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Runs all numbered SQL files (`XXXX_*.sql`) in `server/migrations/` in sorted lexical order.
 * Every migration is executed inside a transaction and recorded in `schema_migrations`.
 * Re-running on an already-migrated database is a safe no-op (strictly idempotent).
 *
 * @param {import('pg').Pool} pool
 * @returns {Promise<{ applied: string[], skipped: string[] }>}
 */
export async function runSqlMigrations(pool) {
  if (!pool) {
    return { applied: [], skipped: [] };
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const entries = await fs.readdir(__dirname, { withFileTypes: true });
  const sqlFiles = entries
    .filter((e) => e.isFile() && /^\d{4}_.+\.sql$/i.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const appliedRes = await pool.query('SELECT filename FROM schema_migrations');
  const alreadyApplied = new Set(appliedRes.rows.map((r) => r.filename));

  const applied = [];
  const skipped = [];

  for (const filename of sqlFiles) {
    if (alreadyApplied.has(filename)) {
      skipped.push(filename);
      continue;
    }

    const fullPath = path.join(__dirname, filename);
    const sql = await fs.readFile(fullPath, 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
        [filename]
      );
      await client.query('COMMIT');
      applied.push(filename);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(`Migration ${filename} failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      client.release();
    }
  }

  return { applied, skipped };
}
