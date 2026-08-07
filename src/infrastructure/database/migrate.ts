import path from 'path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { closeDatabase, db } from './client';
import { log } from '../logger';

const MIGRATIONS_FOLDER = path.resolve(__dirname, '../../../database/migrations');

export async function runMigrations(): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

async function main(): Promise<void> {
  log.info({ folder: MIGRATIONS_FOLDER }, 'running migrations');
  await runMigrations();
  log.info('migrations applied');
  await closeDatabase();
}

if (require.main === module) {
  main().catch((err) => {
    log.fatal({ err }, 'migration failed');
    process.exit(1);
  });
}
