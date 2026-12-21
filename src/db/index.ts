import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import * as schema from './schema.ts';

declare global {
  var _pgliteClient: PGlite | undefined;
  var _drizzleDb: PgliteDatabase<typeof schema> | undefined;
}

const DATA_DIR = path.resolve(process.cwd(), '.hireginie-pgdata');

const LEAN_START_PARAMS = [
  ...PGlite.defaultStartParams,
  '-c',
  'shared_buffers=8MB',
  '-c',
  'work_mem=2MB',
  '-c',
  'maintenance_work_mem=8MB',
  '-c',
  'temp_buffers=1MB',
];

function createPgliteInstance(memoryOnly = false): PGlite {
  if (memoryOnly) {
    return new PGlite({ startParams: LEAN_START_PARAMS });
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    return new PGlite(DATA_DIR, { startParams: LEAN_START_PARAMS });
  } catch (err) {
    console.warn('[Hireginie DB] Disk pgdata unavailable, falling back to in-memory PGlite:', err);
    return new PGlite({ startParams: LEAN_START_PARAMS });
  }
}

export const getPgliteClient = (): PGlite => {
  if (!global._pgliteClient) {
    global._pgliteClient = createPgliteInstance(false);
  }
  return global._pgliteClient;
};

export function getDrizzleDb(): PgliteDatabase<typeof schema> {
  const client = getPgliteClient();
  if (!global._drizzleDb) {
    global._drizzleDb = drizzle(client, { schema });
  }
  return global._drizzleDb;
}

export async function resetPgliteClient(options?: {
  wipeDisk?: boolean;
  memoryOnly?: boolean;
}): Promise<PGlite> {
  const prev = global._pgliteClient;
  global._pgliteClient = undefined;
  global._drizzleDb = undefined;

  if (prev) {
    try {
      await prev.close();
    } catch {
      // Ignore close errors on corrupted client
    }
  }

  if (options?.wipeDisk) {
    try {
      if (fs.existsSync(DATA_DIR)) {
        const trashDir = `${DATA_DIR}.broken.${Date.now()}`;
        try {
          fs.renameSync(DATA_DIR, trashDir);
          fs.rmSync(trashDir, { recursive: true, force: true });
        } catch {
          fs.rmSync(DATA_DIR, { recursive: true, force: true });
        }
      }
    } catch (err) {
      console.warn('[Hireginie DB] Could not clear pgdata directory during recovery:', err);
    }
  }

  const next = createPgliteInstance(Boolean(options?.memoryOnly));
  global._pgliteClient = next;
  global._drizzleDb = drizzle(next, { schema });
  await next.waitReady;
  return next;
}

export const db: PgliteDatabase<typeof schema> = new Proxy(
  {} as PgliteDatabase<typeof schema>,
  {
    get(_target, prop, receiver) {
      const activeDb = getDrizzleDb() as any;
      const value = Reflect.get(activeDb, prop, receiver);
      return typeof value === 'function' ? value.bind(activeDb) : value;
    },
  }
);

