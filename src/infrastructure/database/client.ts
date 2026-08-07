import { Pool } from 'pg';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../adapter/repository/db/schema';
import { config } from '../config';
import { log } from '../logger';

export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: config.DB_POOL_MAX,
  connectionTimeoutMillis: config.DB_CONNECT_TIMEOUT_MS,
  statement_timeout: config.DB_STATEMENT_TIMEOUT_MS,
  idleTimeoutMillis: 30_000,
});

// Errors on idle clients (database restart, network drop) are emitted on the pool,
// not on a query promise. Without this listener they would crash the process.
pool.on('error', (err) => {
  log.error({ err }, 'unexpected error on idle postgres client');
});

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });

export type Database = typeof db;

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
