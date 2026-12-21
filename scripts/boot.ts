import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

dotenv.config();

const hasExternalPg = Boolean(
  (process.env.DATABASE_URL || '').trim() ||
    ((process.env.SQL_HOST || '').trim() &&
      (process.env.SQL_DB_NAME || '').trim() &&
      (process.env.SQL_ADMIN_USER || '').trim() &&
      (process.env.SQL_ADMIN_PASSWORD || '').trim())
);

async function boot() {
  // Pre-warm embedded PGlite BEFORE Express, Drizzle, Firebase Admin, and Gemini SDKs
  // expand the V8 heap/malloc arenas. This cuts peak RSS from ~450 MB down to ~320 MB.
  if (!hasExternalPg) {
    const { default: fs } = await import('node:fs');
    const dataDir = path.resolve(process.cwd(), '.hireginie-pgdata');
    if (fs.existsSync(path.join(dataDir, 'PG_VERSION'))) {
      const { PGlite } = await import('@electric-sql/pglite');
      const client = new PGlite(dataDir, {
        startParams: [
          ...PGlite.defaultStartParams,
          '-c',
          'shared_buffers=4MB',
          '-c',
          'work_mem=1MB',
          '-c',
          'maintenance_work_mem=4MB',
          '-c',
          'temp_buffers=1MB',
        ],
      });
      await client.waitReady;
      (globalThis as Record<string, unknown>)._pgliteClient = client;
    }
  }

  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const serverEntryUrl = pathToFileURL(path.join(currentDir, 'server.mjs')).href;
  await import(serverEntryUrl);
}

boot().catch((err) => {
  console.error('[Hireginie Boot] Fatal startup error:', err);
  process.exit(1);
});
