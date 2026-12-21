import fs from 'node:fs';
import path from 'node:path';
import { ensureSeeded } from '../src/db/seed.ts';
import { getPgliteClient } from '../src/db/index.ts';

const DATA_DIR = path.resolve(process.cwd(), '.hireginie-pgdata');
const PG_VERSION_FILE = path.join(DATA_DIR, 'PG_VERSION');

async function main() {
  if (fs.existsSync(PG_VERSION_FILE)) {
    console.log('[Hireginie DB] Pre-existing .hireginie-pgdata found; skipping build-time init.');
    return;
  }

  console.log('[Hireginie DB] Pre-initializing database during build to keep runtime RAM low...');
  try {
    await ensureSeeded();
    const client = getPgliteClient();
    await client.close();
    console.log('[Hireginie DB] Database pre-initialized and flushed cleanly.');
  } catch (err) {
    console.warn('[Hireginie DB] Build-time DB init skipped due to warning:', err);
  }
}

main().catch((err) => {
  console.warn('[Hireginie DB] Non-fatal build-time init error:', err);
});
