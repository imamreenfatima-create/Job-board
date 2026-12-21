import fs from 'node:fs';
import path from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import type { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _pgliteClient: PGlite | undefined;
  var _pgPool: Pool | undefined;
  var _drizzleDb: PgliteDatabase<typeof schema> | undefined;
}

const DATA_DIR = path.resolve(process.cwd(), '.hireginie-pgdata');

function getExternalPgConfig(): { connectionString: string } | null {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    return { connectionString: databaseUrl };
  }

  const host = (process.env.SQL_HOST || '').trim();
  const dbName = (process.env.SQL_DB_NAME || '').trim();
  const user = (process.env.SQL_ADMIN_USER || '').trim();
  const password = (process.env.SQL_ADMIN_PASSWORD || '').trim();

  if (host && dbName && user && password) {
    const port = (process.env.SQL_PORT || '5432').trim();
    const encodedUser = encodeURIComponent(user);
    const encodedPass = encodeURIComponent(password);
    const encodedDb = encodeURIComponent(dbName);
    return {
      connectionString: `postgresql://${encodedUser}:${encodedPass}@${host}:${port}/${encodedDb}`,
    };
  }

  return null;
}

export function isExternalPostgresConfigured(): boolean {
  return getExternalPgConfig() !== null;
}

function shouldUseSsl(connectionString: string): boolean {
  if (/sslmode=disable/i.test(connectionString)) return false;
  if (/sslmode=(require|verify-ca|verify-full)/i.test(connectionString)) return true;
  return !/@(localhost|127\.0\.0\.1|\:\:1)([:/]|$)/i.test(connectionString);
}

let initPromise: Promise<void> | null = null;

async function initExternalPg(): Promise<void> {
  const config = getExternalPgConfig();
  if (!config) return;
  if (global._pgPool && global._drizzleDb) return;

  const [{ Pool: PgPool }, { drizzle }] = await Promise.all([
    import('pg'),
    import('drizzle-orm/node-postgres'),
  ]);

  const pool = new PgPool({
    connectionString: config.connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: shouldUseSsl(config.connectionString) ? { rejectUnauthorized: false } : undefined,
  });

  global._pgPool = pool;
  global._drizzleDb = drizzle(pool, { schema }) as unknown as PgliteDatabase<typeof schema>;
}

async function createPgliteInstance(memoryOnly = false): Promise<PGlite> {
  const { PGlite: PGliteCtor } = await import('@electric-sql/pglite');
  const leanStartParams = [
    ...PGliteCtor.defaultStartParams,
    '-c',
    'shared_buffers=4MB',
    '-c',
    'work_mem=1MB',
    '-c',
    'maintenance_work_mem=4MB',
    '-c',
    'temp_buffers=1MB',
  ];

  if (memoryOnly) {
    return new PGliteCtor({ startParams: leanStartParams });
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    return new PGliteCtor(DATA_DIR, { startParams: leanStartParams });
  } catch (err) {
    console.warn('[Hireginie DB] Disk pgdata unavailable, falling back to in-memory PGlite:', err);
    return new PGliteCtor({ startParams: leanStartParams });
  }
}

async function initEmbeddedPglite(): Promise<void> {
  if (!global._pgliteClient) {
    global._pgliteClient = await createPgliteInstance(false);
  }
  await global._pgliteClient.waitReady;

  if (!global._drizzleDb) {
    const { drizzle } = await import('drizzle-orm/pglite');
    global._drizzleDb = drizzle(global._pgliteClient, { schema });
  }
}

export async function ensureDbReady(): Promise<void> {
  if (global._drizzleDb) return;
  if (!initPromise) {
    initPromise = (
      isExternalPostgresConfigured() ? initExternalPg() : initEmbeddedPglite()
    ).catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

export async function queryRawRows<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  await ensureDbReady();
  if (global._pgPool) {
    const res = await global._pgPool.query(sql);
    return res.rows as T[];
  }
  const client = global._pgliteClient;
  if (!client) {
    throw new Error('Embedded database client is not initialized.');
  }
  const res = await client.query<T>(sql);
  return res.rows;
}

export async function executeRawSql(sql: string): Promise<void> {
  await ensureDbReady();
  if (global._pgPool) {
    await global._pgPool.query(sql);
    return;
  }
  const client = global._pgliteClient;
  if (!client) {
    throw new Error('Embedded database client is not initialized.');
  }
  await client.exec(sql);
}

export async function closeDb(): Promise<void> {
  initPromise = null;
  if (global._pgPool) {
    const pool = global._pgPool;
    global._pgPool = undefined;
    global._drizzleDb = undefined;
    await pool.end();
    return;
  }
  if (global._pgliteClient) {
    const client = global._pgliteClient;
    global._pgliteClient = undefined;
    global._drizzleDb = undefined;
    await client.close();
  }
}

export async function resetPgliteClient(options?: {
  wipeDisk?: boolean;
  memoryOnly?: boolean;
}): Promise<PGlite> {
  initPromise = null;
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

  const next = await createPgliteInstance(Boolean(options?.memoryOnly));
  const { drizzle } = await import('drizzle-orm/pglite');
  global._pgliteClient = next;
  global._drizzleDb = drizzle(next, { schema });
  await next.waitReady;
  return next;
}

export const db: PgliteDatabase<typeof schema> = new Proxy(
  {} as PgliteDatabase<typeof schema>,
  {
    get(_target, prop, receiver) {
      const activeDb = global._drizzleDb as any;
      if (!activeDb) {
        throw new Error('Database is not ready yet. Ensure ensureSeeded() completes before querying.');
      }
      const value = Reflect.get(activeDb, prop, receiver);
      return typeof value === 'function' ? value.bind(activeDb) : value;
    },
  }
);
