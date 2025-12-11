/**
 * Redis Cache Layer (Upstash)
 *
 * High-performance caching for URL redirects.
 * Uses Upstash Redis for edge-optimized, globally distributed caching.
 */

import { Redis } from '@upstash/redis/cloudflare';
import { Ratelimit } from '@upstash/ratelimit';

export interface CacheEnv {
  UPSTASH_REDIS_REST_URL: string;
  UPSTASH_REDIS_REST_TOKEN: string;
}

export interface CachedUrl {
  originalUrl: string;
  createdAt: string;
  expiresAt?: string;
}

const URL_PREFIX = 'url:';
const COUNTER_KEY = 'url:counter';
const ANALYTICS_PREFIX = 'analytics:';

/**
 * Create Redis client from environment
 */
export function createRedisClient(env: CacheEnv): Redis {
  return new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });
}

/**
 * Create rate limiter
 */
export function createRateLimiter(
  redis: Redis,
  requests: number = 100,
  window: string = '60 s'
): Ratelimit {
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(requests, window as `${number} s`),
    analytics: true,
    prefix: 'ratelimit:',
  });
}

/**
 * URL Cache Operations
 */
export async function cacheUrl(
  redis: Redis,
  shortCode: string,
  data: CachedUrl,
  ttlSeconds: number = 86400 // 24 hours default
): Promise<void> {
  const key = `${URL_PREFIX}${shortCode}`;
  await redis.set(key, JSON.stringify(data), { ex: ttlSeconds });
}

export async function getCachedUrl(
  redis: Redis,
  shortCode: string
): Promise<CachedUrl | null> {
  const key = `${URL_PREFIX}${shortCode}`;
  const cached = await redis.get<string>(key);

  if (!cached) return null;

  try {
    return typeof cached === 'string' ? JSON.parse(cached) : cached;
  } catch {
    return null;
  }
}

export async function deleteCachedUrl(
  redis: Redis,
  shortCode: string
): Promise<void> {
  const key = `${URL_PREFIX}${shortCode}`;
  await redis.del(key);
}

/**
 * Counter Operations (for distributed ID generation)
 */
export async function getNextId(redis: Redis): Promise<bigint> {
  const value = await redis.incr(COUNTER_KEY);
  return BigInt(value);
}

export async function getCurrentCounter(redis: Redis): Promise<bigint> {
  const value = await redis.get<number>(COUNTER_KEY);
  return BigInt(value ?? 0);
}

/**
 * Analytics Caching
 * Store click counts in Redis for fast reads, batch write to DB
 */
export async function incrementClickCount(
  redis: Redis,
  shortCode: string
): Promise<number> {
  const key = `${ANALYTICS_PREFIX}clicks:${shortCode}`;
  return await redis.incr(key);
}

export async function getClickCount(
  redis: Redis,
  shortCode: string
): Promise<number> {
  const key = `${ANALYTICS_PREFIX}clicks:${shortCode}`;
  const count = await redis.get<number>(key);
  return count ?? 0;
}

/**
 * Batch analytics - store clicks for batch processing
 */
export async function queueClickEvent(
  redis: Redis,
  shortCode: string,
  metadata: {
    timestamp: number;
    ipHash: string;
    userAgent: string;
    referer?: string;
    country?: string;
    city?: string;
  }
): Promise<void> {
  const key = `${ANALYTICS_PREFIX}queue`;
  const event = {
    shortCode,
    ...metadata,
  };
  await redis.lpush(key, JSON.stringify(event));
}

export async function getQueuedClicks(
  redis: Redis,
  count: number = 100
): Promise<
  {
    shortCode: string;
    timestamp: number;
    ipHash: string;
    userAgent: string;
    referer?: string;
    country?: string;
    city?: string;
  }[]
> {
  const key = `${ANALYTICS_PREFIX}queue`;
  const items = await redis.lrange(key, 0, count - 1);

  // Remove processed items
  if (items.length > 0) {
    await redis.ltrim(key, items.length, -1);
  }

  return items.map((item) =>
    typeof item === 'string' ? JSON.parse(item) : item
  );
}

/**
 * Hot URL detection
 * Track URLs that get frequent hits for special handling
 */
export async function trackHotUrl(
  redis: Redis,
  shortCode: string,
  windowSeconds: number = 300 // 5 minutes
): Promise<number> {
  const key = `${ANALYTICS_PREFIX}hot:${shortCode}`;
  const pipeline = redis.pipeline();
  pipeline.incr(key);
  pipeline.expire(key, windowSeconds);
  const results = await pipeline.exec();
  return results[0] as number;
}

export async function isHotUrl(
  redis: Redis,
  shortCode: string,
  threshold: number = 100
): Promise<boolean> {
  const key = `${ANALYTICS_PREFIX}hot:${shortCode}`;
  const count = await redis.get<number>(key);
  return (count ?? 0) >= threshold;
}

/**
 * Block list for malicious URLs
 */
export async function blockUrl(
  redis: Redis,
  originalUrl: string
): Promise<void> {
  const key = 'blocklist:urls';
  await redis.sadd(key, originalUrl);
}

export async function isUrlBlocked(
  redis: Redis,
  originalUrl: string
): Promise<boolean> {
  const key = 'blocklist:urls';
  return (await redis.sismember(key, originalUrl)) === 1;
}

/**
 * IP-based blocking for abuse prevention
 */
export async function blockIp(
  redis: Redis,
  ipHash: string,
  ttlSeconds: number = 86400
): Promise<void> {
  const key = `blocklist:ip:${ipHash}`;
  await redis.set(key, '1', { ex: ttlSeconds });
}

export async function isIpBlocked(
  redis: Redis,
  ipHash: string
): Promise<boolean> {
  const key = `blocklist:ip:${ipHash}`;
  return (await redis.exists(key)) === 1;
}
