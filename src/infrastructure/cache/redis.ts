import { createClient, RedisClientType } from 'redis';
import { config } from '../config';
import { log } from '../logger';

let redisClient: RedisClientType | null = null;

function redisUrl(): string {
  const { REDIS_HOST, REDIS_PORT, REDIS_PASS } = config;
  if (REDIS_PASS) {
    return `redis://:${encodeURIComponent(REDIS_PASS)}@${REDIS_HOST}:${REDIS_PORT}`;
  }
  return `redis://${REDIS_HOST}:${REDIS_PORT}`;
}

/**
 * Initialize and connect to Redis (singleton). Safe to call more than once.
 */
export async function initializeRedis(): Promise<RedisClientType> {
  if (redisClient?.isOpen) {
    return redisClient;
  }

  redisClient = createClient({ url: redisUrl() });

  redisClient.on('error', (err: Error) => {
    log.error({ err }, 'redis client error');
  });

  await redisClient.connect();
  log.info(
    { host: config.REDIS_HOST, port: config.REDIS_PORT },
    'redis connected',
  );

  return redisClient;
}

/**
 * Get the connected Redis client. Throws if `initializeRedis()` has not run.
 */
export function getRedisClient(): RedisClientType {
  if (!redisClient?.isOpen) {
    throw new Error('Redis client not initialized. Call initializeRedis() first.');
  }
  return redisClient;
}

/** Close the Redis connection (best-effort during shutdown). */
export async function closeRedis(): Promise<void> {
  if (redisClient) {
    try {
      if (redisClient.isOpen) {
        await redisClient.quit();
      }
    } finally {
      redisClient = null;
    }
  }
}

export default getRedisClient;
