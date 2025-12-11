/**
 * URL Shortener - Cloudflare Worker
 *
 * High-performance URL shortener with:
 * - Edge-optimized redirects (<10ms globally)
 * - Redis caching (Upstash)
 * - Persistent storage (Turso)
 * - Analytics tracking
 * - Rate limiting
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { timing } from 'hono/timing';

import { createRedisClient, createRateLimiter, getCachedUrl, cacheUrl, incrementClickCount as redisIncrementClick, queueClickEvent } from './lib/cache';
import { createDbClient, getUrlByShortCode, createUrl, shortCodeExists, incrementClickCount as dbIncrementClick, getClickStats, getUrlsByUser, deleteUrl, migrate, getNextCounter } from './lib/db';
import { generateSequentialId, generateRandomId, isValidShortCode, SnowflakeGenerator } from './lib/base62';
import { isValidUrl, normalizeUrl, hashIp, getClientIp, getGeoInfo, isSuspiciousUrl, jsonResponse, errorResponse, redirectResponse, getRateLimitKey } from './lib/utils';

// Environment bindings
interface Env {
  UPSTASH_REDIS_REST_URL: string;
  UPSTASH_REDIS_REST_TOKEN: string;
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
  RATE_LIMIT_REQUESTS: string;
  RATE_LIMIT_WINDOW: string;
  SHORT_CODE_LENGTH: string;
  BASE_URL: string;
  IP_SALT?: string;
}

const app = new Hono<{ Bindings: Env }>();

// Middleware
app.use('*', cors());
app.use('*', logger());
app.use('*', timing());

// Health check
app.get('/health', (c) => {
  return jsonResponse({ status: 'healthy', timestamp: new Date().toISOString() });
});

// API Routes

/**
 * POST /api/shorten - Create a shortened URL
 *
 * Body:
 * {
 *   "url": "https://example.com/very-long-url",
 *   "customAlias": "my-link" (optional),
 *   "expiresIn": 86400 (optional, seconds)
 * }
 */
app.post('/api/shorten', async (c) => {
  const env = c.env;

  // Rate limiting
  const redis = createRedisClient(env);
  const rateLimiter = createRateLimiter(
    redis,
    parseInt(env.RATE_LIMIT_REQUESTS || '100'),
    `${env.RATE_LIMIT_WINDOW || '60'} s` as `${number} s`
  );

  const rateLimitKey = getRateLimitKey(c.req.raw);
  const { success, limit, remaining, reset } = await rateLimiter.limit(rateLimitKey);

  if (!success) {
    return errorResponse('Rate limit exceeded. Please try again later.', 429, 'RATE_LIMIT_EXCEEDED');
  }

  // Parse request body
  let body: { url: string; customAlias?: string; expiresIn?: number };
  try {
    body = await c.req.json();
  } catch {
    return errorResponse('Invalid JSON body', 400, 'INVALID_JSON');
  }

  const { url, customAlias, expiresIn } = body;

  // Validate URL
  if (!url) {
    return errorResponse('URL is required', 400, 'URL_REQUIRED');
  }

  const normalizedUrl = normalizeUrl(url);

  if (!isValidUrl(normalizedUrl)) {
    return errorResponse('Invalid URL format', 400, 'INVALID_URL');
  }

  // Check for suspicious URLs
  if (isSuspiciousUrl(normalizedUrl)) {
    return errorResponse('URL appears suspicious and cannot be shortened', 400, 'SUSPICIOUS_URL');
  }

  // Generate or validate short code
  let shortCode: string;
  const db = createDbClient(env);
  const codeLength = parseInt(env.SHORT_CODE_LENGTH || '7');

  if (customAlias) {
    // Validate custom alias
    if (!isValidShortCode(customAlias)) {
      return errorResponse('Invalid custom alias. Use only alphanumeric characters.', 400, 'INVALID_ALIAS');
    }

    if (customAlias.length < 3 || customAlias.length > 20) {
      return errorResponse('Custom alias must be between 3 and 20 characters', 400, 'INVALID_ALIAS_LENGTH');
    }

    // Check if alias is taken
    if (await shortCodeExists(db, customAlias)) {
      return errorResponse('Custom alias already taken', 409, 'ALIAS_TAKEN');
    }

    shortCode = customAlias;
  } else {
    // Generate unique random short code (like real URL shorteners: Xk9mQ2, abc123)
    let attempts = 0;
    const maxAttempts = 10;

    do {
      shortCode = generateRandomId(codeLength);
      attempts++;
    } while ((await shortCodeExists(db, shortCode)) && attempts < maxAttempts);

    if (await shortCodeExists(db, shortCode)) {
      return errorResponse('Failed to generate unique short code. Please try again.', 500, 'GENERATION_FAILED');
    }
  }

  // Calculate expiration
  const expiresAt = expiresIn
    ? new Date(Date.now() + expiresIn * 1000)
    : undefined;

  // Save to database
  try {
    const record = await createUrl(db, shortCode, normalizedUrl, {
      expiresAt,
      customAlias: !!customAlias,
    });

    // Cache the URL
    await cacheUrl(redis, shortCode, {
      originalUrl: normalizedUrl,
      createdAt: record.created_at,
      expiresAt: record.expires_at || undefined,
    });

    const baseUrl = env.BASE_URL || `https://${c.req.header('host')}`;

    return jsonResponse({
      success: true,
      shortUrl: `${baseUrl}/${shortCode}`,
      shortCode,
      originalUrl: normalizedUrl,
      expiresAt: record.expires_at,
      createdAt: record.created_at,
    }, 201, {
      'X-RateLimit-Limit': limit.toString(),
      'X-RateLimit-Remaining': remaining.toString(),
      'X-RateLimit-Reset': reset.toString(),
    });
  } catch (err) {
    console.error('Failed to create URL:', err);
    return errorResponse('Failed to create shortened URL', 500, 'DATABASE_ERROR');
  }
});

/**
 * GET /api/urls/:code - Get URL info
 */
app.get('/api/urls/:code', async (c) => {
  const shortCode = c.req.param('code');
  const env = c.env;

  if (!isValidShortCode(shortCode)) {
    return errorResponse('Invalid short code', 400, 'INVALID_CODE');
  }

  const db = createDbClient(env);
  const record = await getUrlByShortCode(db, shortCode);

  if (!record) {
    return errorResponse('URL not found', 404, 'NOT_FOUND');
  }

  // Check expiration
  if (record.expires_at && new Date(record.expires_at) < new Date()) {
    return errorResponse('URL has expired', 410, 'EXPIRED');
  }

  return jsonResponse({
    shortCode: record.short_code,
    originalUrl: record.original_url,
    createdAt: record.created_at,
    expiresAt: record.expires_at,
    clickCount: record.click_count,
    customAlias: record.custom_alias,
  });
});

/**
 * GET /api/urls/:code/stats - Get URL analytics
 */
app.get('/api/urls/:code/stats', async (c) => {
  const shortCode = c.req.param('code');
  const days = parseInt(c.req.query('days') || '30');
  const env = c.env;

  if (!isValidShortCode(shortCode)) {
    return errorResponse('Invalid short code', 400, 'INVALID_CODE');
  }

  const db = createDbClient(env);
  const record = await getUrlByShortCode(db, shortCode);

  if (!record) {
    return errorResponse('URL not found', 404, 'NOT_FOUND');
  }

  const stats = await getClickStats(db, shortCode, days);

  return jsonResponse({
    shortCode,
    originalUrl: record.original_url,
    ...stats,
  });
});

/**
 * DELETE /api/urls/:code - Delete a URL
 */
app.delete('/api/urls/:code', async (c) => {
  const shortCode = c.req.param('code');
  const env = c.env;

  if (!isValidShortCode(shortCode)) {
    return errorResponse('Invalid short code', 400, 'INVALID_CODE');
  }

  const db = createDbClient(env);
  const redis = createRedisClient(env);

  const deleted = await deleteUrl(db, shortCode);

  if (!deleted) {
    return errorResponse('URL not found', 404, 'NOT_FOUND');
  }

  // Clear from cache
  await redis.del(`url:${shortCode}`);

  return jsonResponse({ success: true, message: 'URL deleted' });
});

/**
 * POST /api/migrate - Run database migrations (admin only)
 */
app.post('/api/migrate', async (c) => {
  const env = c.env;
  const adminKey = c.req.header('X-Admin-Key');

  // Add your own admin key validation here
  // if (adminKey !== env.ADMIN_KEY) {
  //   return errorResponse('Unauthorized', 401, 'UNAUTHORIZED');
  // }

  const db = createDbClient(env);

  try {
    await migrate(db);
    return jsonResponse({ success: true, message: 'Migration completed' });
  } catch (err) {
    console.error('Migration failed:', err);
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    return jsonResponse({ error: true, message: 'Migration failed', details: errorMessage }, 500);
  }
});

/**
 * GET /:code - Redirect to original URL
 *
 * This is the main redirect endpoint - optimized for speed
 */
app.get('/:code', async (c) => {
  const shortCode = c.req.param('code');
  const env = c.env;

  // Skip API routes and static files
  if (shortCode.startsWith('api') || shortCode.includes('.')) {
    return c.notFound();
  }

  if (!isValidShortCode(shortCode)) {
    return errorResponse('Invalid short code', 400, 'INVALID_CODE');
  }

  const redis = createRedisClient(env);

  // Try cache first (fastest path)
  let originalUrl: string | null = null;
  let cacheHit = false;

  const cached = await getCachedUrl(redis, shortCode);

  if (cached) {
    // Check expiration
    if (cached.expiresAt && new Date(cached.expiresAt) < new Date()) {
      return errorResponse('URL has expired', 410, 'EXPIRED');
    }
    originalUrl = cached.originalUrl;
    cacheHit = true;
  }

  // Cache miss - fetch from database
  if (!originalUrl) {
    const db = createDbClient(env);
    const record = await getUrlByShortCode(db, shortCode);

    if (!record) {
      return errorResponse('URL not found', 404, 'NOT_FOUND');
    }

    // Check expiration
    if (record.expires_at && new Date(record.expires_at) < new Date()) {
      return errorResponse('URL has expired', 410, 'EXPIRED');
    }

    originalUrl = record.original_url;

    // Cache for future requests
    await cacheUrl(redis, shortCode, {
      originalUrl,
      createdAt: record.created_at,
      expiresAt: record.expires_at || undefined,
    });
  }

  // Track analytics asynchronously (don't block redirect)
  c.executionCtx.waitUntil(
    trackClick(env, shortCode, c.req.raw)
  );

  // Redirect (301 for SEO, 302 if you want to track better)
  return redirectResponse(originalUrl, false);
});

/**
 * Track click analytics
 */
async function trackClick(env: Env, shortCode: string, request: Request): Promise<void> {
  try {
    const redis = createRedisClient(env);
    const ip = getClientIp(request);
    const ipHash = await hashIp(ip, env.IP_SALT || 'default-salt');
    const geo = getGeoInfo(request);

    // Increment counter in Redis (fast)
    await redisIncrementClick(redis, shortCode);

    // Queue detailed click event for batch processing
    await queueClickEvent(redis, shortCode, {
      timestamp: Date.now(),
      ipHash,
      userAgent: request.headers.get('User-Agent') || 'Unknown',
      referer: request.headers.get('Referer') || undefined,
      country: geo.country,
      city: geo.city,
    });
  } catch (err) {
    console.error('Failed to track click:', err);
  }
}

// 404 handler
app.notFound((c) => {
  return errorResponse('Not found', 404, 'NOT_FOUND');
});

// Error handler
app.onError((err, c) => {
  console.error('Unhandled error:', err);
  const message = err instanceof Error ? err.message : 'Unknown error';
  return jsonResponse({ error: true, message, stack: err instanceof Error ? err.stack : undefined }, 500);
});

export default app;
