import { randomBytes } from 'crypto';
import getRedisClient from './redis';

const KEY_PREFIX = 'rate-limit:';

/**
 * Atomic sliding-window check via Redis ZSET.
 * Returns [allowed (1|0), oldestScoreOrZero].
 */
const TAKE_TOKEN_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local max = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)

if count >= max then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestScore = now
  if oldest[2] ~= nil then
    oldestScore = tonumber(oldest[2])
  end
  return {0, oldestScore}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, 0}
`;

export type RateLimitTakeResult = {
  allowed: boolean;
  retryAfterSec: number;
};

export function rateLimitRedisKey(profileName: string, bucketKey: string): string {
  const safe = bucketKey.replace(/\s+/g, '_');
  return `${KEY_PREFIX}${profileName}:${safe}`;
}

/**
 * Consume one request slot for the given profile/bucket via Redis.
 * Throws when Redis is unavailable so callers can fail closed.
 */
export async function takeRateLimitToken(
  profileName: string,
  bucketKey: string,
  max: number,
  windowMs: number,
  now = Date.now(),
): Promise<RateLimitTakeResult> {
  const redis = getRedisClient();
  const key = rateLimitRedisKey(profileName, bucketKey);
  const member = `${now}-${randomBytes(4).toString('hex')}`;

  const raw = (await redis.eval(TAKE_TOKEN_LUA, {
    keys: [key],
    arguments: [String(now), String(windowMs), String(max), member],
  })) as unknown;

  const allowedFlag = Number(Array.isArray(raw) ? raw[0] : 0);
  const oldestScore = Number(Array.isArray(raw) ? raw[1] : now);

  if (allowedFlag === 1) {
    return { allowed: true, retryAfterSec: 0 };
  }

  const retryAfterSec = Math.max(1, Math.ceil((oldestScore + windowMs - now) / 1000));
  return { allowed: false, retryAfterSec };
}

/**
 * @internal Best-effort clear of Redis rate-limit keys (tests with live Redis).
 */
export async function __resetRateLimitRedisBucketsForTests(): Promise<void> {
  const redis = getRedisClient();

  let cursor: string = '0';
  do {
    const result = await redis.scan(cursor, {
      MATCH: `${KEY_PREFIX}*`,
      COUNT: 100,
    });
    cursor = String(result.cursor);
    if (result.keys.length > 0) {
      await redis.del(result.keys);
    }
  } while (cursor !== '0');
}
