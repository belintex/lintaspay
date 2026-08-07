import dotenv from 'dotenv';
import path from 'path';

// `.env` for shared/default values; `.env.local` overrides (used by `npm run local`).
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), override: true });

export interface EnvConfig {
  SERVICE_NAME: string;
  NODE_ENV: 'development' | 'production' | 'staging' | 'test';
  PORT: number;
  LOG_LEVEL: string;
  OTEL_EXPORTER_OTLP_ENDPOINT: string;

  DATABASE_URL: string;
  DB_POOL_MAX: number;
  DB_CONNECT_TIMEOUT_MS: number;
  DB_STATEMENT_TIMEOUT_MS: number;

  JWT_SECRET: string;
  ACCESS_TOKEN_TTL_MINUTES: number;
  REFRESH_TOKEN_TTL_DAYS: number;
  BCRYPT_ROUNDS: number;

  IDEMPOTENCY_TTL_HOURS: number;

  RATE_LIMIT_WINDOW_MS: number;
  RATE_LIMIT_CREATE_MAX: number;
  RATE_LIMIT_DEFAULT_MAX: number;

  REDIS_HOST: string;
  REDIS_PORT: number;
  REDIS_PASS: string;

  CORS_ORIGIN: string[];
  CORS_CREDENTIALS: boolean;

  DISBURSEMENT_MIN_AMOUNT: number;
  ADMIN_FEE_THRESHOLD_AMOUNT: number;
  ADMIN_FEE_BELOW_THRESHOLD: number;
  ADMIN_FEE_ABOVE_THRESHOLD: number;
  BATCH_MAX_ITEMS: number;
}

const DEFAULT_JWT_SECRET = 'change-me-please-use-a-long-random-string';

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

/** Comma-separated origins, or `*` for any. Empty falls back to `*`. */
function corsOrigins(value: string | undefined): string[] {
  if (!value || value.trim() === '' || value.trim() === '*') return ['*'];
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function loadEnv(): EnvConfig {
  const NODE_ENV = (process.env.NODE_ENV as EnvConfig['NODE_ENV']) ?? 'development';
  const JWT_SECRET = process.env.JWT_SECRET ?? DEFAULT_JWT_SECRET;

  // Fail fast instead of silently booting production with a publicly known secret.
  if (NODE_ENV === 'production' && (JWT_SECRET === DEFAULT_JWT_SECRET || JWT_SECRET.length < 32)) {
    throw new Error('JWT_SECRET must be set to a unique value of at least 32 characters in production');
  }

  const DATABASE_URL = process.env.DATABASE_URL ?? '';
  if (!DATABASE_URL && NODE_ENV !== 'test') {
    throw new Error('DATABASE_URL is required');
  }

  return {
    SERVICE_NAME: process.env.SERVICE_NAME ?? 'disbursement-api',
    NODE_ENV,
    PORT: num(process.env.PORT, 3000),
    LOG_LEVEL: process.env.LOG_LEVEL || 'info',
    OTEL_EXPORTER_OTLP_ENDPOINT:
      process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318/v1/traces',

    DATABASE_URL,
    DB_POOL_MAX: num(process.env.DB_POOL_MAX, 10),
    DB_CONNECT_TIMEOUT_MS: num(process.env.DB_CONNECT_TIMEOUT_MS, 5000),
    DB_STATEMENT_TIMEOUT_MS: num(process.env.DB_STATEMENT_TIMEOUT_MS, 10000),

    JWT_SECRET,
    ACCESS_TOKEN_TTL_MINUTES: num(process.env.ACCESS_TOKEN_TTL_MINUTES, 15),
    REFRESH_TOKEN_TTL_DAYS: num(process.env.REFRESH_TOKEN_TTL_DAYS, 7),
    BCRYPT_ROUNDS: num(process.env.BCRYPT_ROUNDS, 10),

    IDEMPOTENCY_TTL_HOURS: num(process.env.IDEMPOTENCY_TTL_HOURS, 24),

    RATE_LIMIT_WINDOW_MS: num(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
    RATE_LIMIT_CREATE_MAX: num(process.env.RATE_LIMIT_CREATE_MAX, 30),
    RATE_LIMIT_DEFAULT_MAX: num(process.env.RATE_LIMIT_DEFAULT_MAX, 120),

    // Host port 6380 avoids clashing with a local Redis already on 6379.
    REDIS_HOST: process.env.REDIS_HOST ?? 'localhost',
    REDIS_PORT: num(process.env.REDIS_PORT, 6380),
    REDIS_PASS: process.env.REDIS_PASS ?? '',

    CORS_ORIGIN: corsOrigins(process.env.CORS_ORIGIN),
    CORS_CREDENTIALS: bool(process.env.CORS_CREDENTIALS, false),

    DISBURSEMENT_MIN_AMOUNT: num(process.env.DISBURSEMENT_MIN_AMOUNT, 10_000),
    ADMIN_FEE_THRESHOLD_AMOUNT: num(process.env.ADMIN_FEE_THRESHOLD_AMOUNT, 5_000_000),
    ADMIN_FEE_BELOW_THRESHOLD: num(process.env.ADMIN_FEE_BELOW_THRESHOLD, 2_500),
    ADMIN_FEE_ABOVE_THRESHOLD: num(process.env.ADMIN_FEE_ABOVE_THRESHOLD, 5_000),
    BATCH_MAX_ITEMS: num(process.env.BATCH_MAX_ITEMS, 50),
  };
}

export const config = loadEnv();
