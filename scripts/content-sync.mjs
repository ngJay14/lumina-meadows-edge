#!/usr/bin/env node
import '../server/loadEnv.mjs';
import path from 'node:path';
import pg from 'pg';
import {
  DEFAULT_SNAPSHOT_DIR,
  applyContentSnapshot,
  exportContentSnapshot,
  validateContentSnapshot,
} from '../server/contentSnapshot.mjs';

const { Pool } = pg;

function parseArgs(argv) {
  const args = argv.slice(2);
  const command = args[0] || '';
  const flags = {
    dir: DEFAULT_SNAPSHOT_DIR,
    allSkins: false,
    includeOrphans: false,
    force: false,
    allowMissing: false,
    mode: process.env.CONTENT_SYNC_MODE || 'upsert',
  };

  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === '--all-skins') flags.allSkins = true;
    else if (a === '--include-orphans') flags.includeOrphans = true;
    else if (a === '--force') flags.force = true;
    else if (a === '--allow-missing') flags.allowMissing = true;
    else if (a.startsWith('--dir=')) flags.dir = path.resolve(a.slice('--dir='.length));
    else if (a.startsWith('--mode=')) flags.mode = a.slice('--mode='.length);
  }

  return { command, flags };
}

function createPgPool() {
  const useSsl =
    String(process.env.PGSSL || '').toLowerCase() === 'true' ||
    String(process.env.PGSSL || '').toLowerCase() === 'require' ||
    String(process.env.DATABASE_URL || '').includes('sslmode=require');

  if (process.env.DATABASE_URL) {
    return new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 4,
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
  }

  return new Pool({
    host: process.env.PGHOST || '127.0.0.1',
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER || process.env.USER || 'postgres',
    password: process.env.PGPASSWORD || undefined,
    database: process.env.PGDATABASE || 'lumina_game',
    max: 4,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
}

function printUsage() {
  console.log(`Usage:
  npm run content:export [-- --all-skins --include-orphans --dir=path]
  npm run content:validate [-- --allow-missing --dir=path]
  npm run content:import [-- --force --mode=upsert|mirror --dir=path]`);
}

async function main() {
  const { command, flags } = parseArgs(process.argv);

  if (command === 'validate') {
    const result = await validateContentSnapshot({ dir: flags.dir });
    if (!result.exists && flags.allowMissing) {
      console.log(`[Content Sync] No snapshot directory at ${flags.dir} — skipping validation.`);
      process.exit(0);
    }
    if (!result.ok) {
      console.error('[Content Sync] Snapshot validation FAILED:');
      for (const err of result.errors) console.error(`  - ${err}`);
      process.exit(1);
    }
    console.log(
      `[Content Sync] Snapshot OK (hash=${result.snapshotHash.slice(0, 12)}, ` +
        `maps=${result.counts.worldMapConfig}, mapAssets=${result.counts.mapAssets}, ` +
        `creatures=${result.counts.creatureAssets}, skills=${result.counts.skillDefinitions}, ` +
        `blobs=${result.counts.blobs}, skins=${result.counts.assetSkins}, ` +
        `binaries=${result.totalBinaryFormatted})`
    );
    process.exit(0);
  }

  if (command !== 'export' && command !== 'import') {
    printUsage();
    process.exit(command ? 1 : 0);
  }

  const pool = createPgPool();
  try {
    await pool.query('SELECT 1');

    if (command === 'export') {
      const res = await exportContentSnapshot(pool, {
        outDir: flags.dir,
        includeInactiveSkins: flags.allSkins,
        includeOrphanBlobs: flags.includeOrphans,
      });
      console.log(`[Content Sync] Exported snapshot -> ${res.outDir}`);
      console.log(`  hash          : ${res.snapshotHash}`);
      console.log(
        `  records       : game_config=${res.counts.gameConfig}, world_map=${res.counts.worldMapConfig}, ` +
          `map_assets=${res.counts.mapAssets}, creature_assets=${res.counts.creatureAssets}, ` +
          `skills=${res.counts.skillDefinitions}, skins=${res.counts.assetSkins}`
      );
      console.log(
        `  blobs         : ${res.counts.blobs} exported (${res.counts.skippedOrphanBlobs} orphan skipped)`
      );
      console.log(`  total size    : ${res.sizes.totalFormatted}`);
      if (res.sizes.exceedsWarningThreshold) {
        console.warn(
          `[Content Sync] WARNING: Snapshot size (${res.sizes.totalFormatted}) exceeds 50 MB. ` +
            `Consider pruning unused models or moving binary blobs to external object storage (R2/S3).`
        );
      }
      return;
    }

    if (command === 'import') {
      // Ensure tracking table exists even if running import before first server boot
      await pool.query(`
        CREATE TABLE IF NOT EXISTS content_sync_state (
          id TEXT PRIMARY KEY DEFAULT 'default',
          applied_snapshot_hash TEXT,
          sync_mode TEXT NOT NULL DEFAULT 'upsert',
          summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      const res = await applyContentSnapshot(pool, {
        dir: flags.dir,
        mode: flags.mode,
        force: flags.force,
      });
      if (res.skipped) {
        console.log(
          `[Content Sync] Skipped import (reason=${res.reason}${res.snapshotHash ? `, hash=${res.snapshotHash.slice(0, 12)}` : ''}).`
        );
      } else {
        console.log(
          `[Content Sync] Applied snapshot (hash=${res.snapshotHash.slice(0, 12)}, mode=${res.mode}):`,
          JSON.stringify(res.stats)
        );
      }
    }
  } finally {
    await pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('[Content Sync] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
