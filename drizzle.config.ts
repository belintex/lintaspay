import 'dotenv/config';
import type { Config } from 'drizzle-kit';

export default {
  schema: './src/adapter/repository/db/schema/index.ts',
  out: './database/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/disbursement',
  },
  strict: true,
  verbose: true,
} satisfies Config;
