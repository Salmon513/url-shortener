# Code Walkthrough

A detailed explanation of every component in the URL shortener.

---

## Project Structure

```
url-shortener/
├── src/                          # Backend source code
│   ├── index.ts                  # Main entry point & API routes
│   └── lib/
│       ├── base62.ts             # ID generation
│       ├── cache.ts              # Redis operations
│       ├── db.ts                 # Database operations
│       └── utils.ts              # Helper functions
├── frontend/                     # Next.js frontend
│   └── src/app/
│       ├── page.tsx              # Main UI
│       ├── layout.tsx            # Root layout
│       └── icons.tsx             # Icon components
├── docs/                         # Documentation
├── wrangler.toml                 # Cloudflare Workers config
├── package.json                  # Dependencies
└── tsconfig.json                 # TypeScript config
```

---

## Backend Components

### 1. Main Entry Point (`src/index.ts`)

```typescript
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { timing } from 'hono/timing';
```

**Why Hono?**
- Ultra-lightweight (~14KB)
- Built for edge runtimes
- Express-like API
- Built-in middleware

**App Setup:**
```typescript
const app = new Hono<{ Bindings: Env }>();

// Middleware chain
app.use('*', cors());    // Enable CORS for all routes
app.use('*', logger());  // Log all requests
app.use('*', timing());  // Add server timing headers
```

**Route Handlers:**

```typescript
// POST /api/shorten - The main shortening logic
app.post('/api/shorten', async (c) => {
  const env = c.env;

  // 1. Rate limiting check
  const redis = createRedisClient(env);
  const rateLimiter = createRateLimiter(redis, 100, '60 s');
  const { success } = await rateLimiter.limit(getRateLimitKey(c.req.raw));

  if (!success) {
    return errorResponse('Rate limit exceeded', 429);
  }

  // 2. Parse and validate input
  const { url, customAlias, expiresIn } = await c.req.json();
  const normalizedUrl = normalizeUrl(url);

  if (!isValidUrl(normalizedUrl)) {
    return errorResponse('Invalid URL format', 400);
  }

  // 3. Generate unique short code
  let shortCode = customAlias || generateRandomId(6);

  // 4. Save to database
  const db = createDbClient(env);
  await createUrl(db, shortCode, normalizedUrl, { expiresAt });

  // 5. Cache for fast redirects
  await cacheUrl(redis, shortCode, { originalUrl: normalizedUrl });

  // 6. Return response
  return jsonResponse({ success: true, shortUrl: `${BASE_URL}/${shortCode}` });
});
```

**Redirect Handler (Optimized for Speed):**
```typescript
app.get('/:code', async (c) => {
  const shortCode = c.req.param('code');
  const redis = createRedisClient(c.env);

  // Try cache first (fastest path)
  let url = await getCachedUrl(redis, shortCode);

  // Cache miss - fetch from DB
  if (!url) {
    const db = createDbClient(c.env);
    const record = await getUrlByShortCode(db, shortCode);
    url = record?.original_url;

    // Update cache for next time
    if (url) await cacheUrl(redis, shortCode, { originalUrl: url });
  }

  // Track analytics asynchronously (non-blocking!)
  c.executionCtx.waitUntil(trackClick(c.env, shortCode, c.req.raw));

  // Immediate redirect
  return redirectResponse(url);
});
```

**Key Insight: `waitUntil()`**
- Sends response immediately
- Analytics tracking continues in background
- User doesn't wait for DB writes

---

### 2. Base62 ID Generation (`src/lib/base62.ts`)

```typescript
const CHARSET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
// 62 characters = Base62
```

**Why Base62?**
- URL-safe (no special characters)
- Case-sensitive (more combinations)
- 62^6 = 56 billion unique codes

**Random ID Generation:**
```typescript
export function generateRandomId(length: number = 6): string {
  // Cryptographically secure random bytes
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);

  // Map each byte to a Base62 character
  let result = '';
  for (let i = 0; i < length; i++) {
    result += CHARSET[bytes[i] % 62];
  }
  return result;
}
// Output: "Xk9mQ2", "aB3xYz", "7pLqNw"
```

**Why Not Sequential IDs?**
```typescript
// Bad: Sequential IDs reveal information
// 0000001, 0000002, 0000003
// - Competitors can count your URLs
// - Users can enumerate/guess URLs
// - Looks unprofessional

// Good: Random IDs
// Xk9mQ2, 7pLqNw, aB3xYz
// - Unpredictable
// - Professional appearance
// - No information leakage
```

**Snowflake Generator (For High Scale):**
```typescript
export class SnowflakeGenerator {
  // Format: timestamp (41 bits) | worker (10 bits) | sequence (12 bits)

  generate(): bigint {
    const timestamp = BigInt(Date.now()) - this.epoch;

    // Handle same-millisecond requests
    if (timestamp === this.lastTimestamp) {
      this.sequence = (this.sequence + 1n) & 4095n;
      if (this.sequence === 0n) {
        // Wait for next millisecond
        while (timestamp <= this.lastTimestamp) {
          timestamp = BigInt(Date.now()) - this.epoch;
        }
      }
    } else {
      this.sequence = 0n;
    }

    // Compose: timestamp | workerId | sequence
    return (timestamp << 22n) | (this.workerId << 12n) | this.sequence;
  }
}
```

**Snowflake Benefits:**
- Time-ordered (older URLs have smaller IDs)
- Distributed (no collisions across workers)
- 4,096 IDs per millisecond per worker

---

### 3. Redis Cache Layer (`src/lib/cache.ts`)

```typescript
import { Redis } from '@upstash/redis/cloudflare';
import { Ratelimit } from '@upstash/ratelimit';
```

**Why Upstash Redis?**
- Edge-optimized (low latency globally)
- HTTP-based (works in Workers)
- Pay-per-request pricing
- Built-in rate limiting

**URL Caching:**
```typescript
export async function cacheUrl(
  redis: Redis,
  shortCode: string,
  data: CachedUrl,
  ttlSeconds: number = 86400  // 24 hours
): Promise<void> {
  const key = `url:${shortCode}`;
  await redis.set(key, JSON.stringify(data), { ex: ttlSeconds });
}

export async function getCachedUrl(
  redis: Redis,
  shortCode: string
): Promise<CachedUrl | null> {
  const cached = await redis.get<string>(`url:${shortCode}`);
  return cached ? JSON.parse(cached) : null;
}
```

**Rate Limiting:**
```typescript
export function createRateLimiter(redis: Redis): Ratelimit {
  return new Ratelimit({
    redis,
    // Sliding window: 100 requests per 60 seconds
    limiter: Ratelimit.slidingWindow(100, '60 s'),
    analytics: true,
    prefix: 'ratelimit:',
  });
}
```

**Why Sliding Window?**
```
Fixed Window Problem:
├── Window 1: 0:00-1:00 │ 99 requests at 0:59
├── Window 2: 1:00-2:00 │ 99 requests at 1:01
└── Result: 198 requests in 2 seconds! ❌

Sliding Window Solution:
├── Always looks at last 60 seconds
├── 99 requests at 0:59 + 1 at 1:01 = blocked
└── True 100 req/minute limit ✓
```

**Analytics Queue:**
```typescript
// Queue clicks for batch processing (non-blocking)
export async function queueClickEvent(
  redis: Redis,
  shortCode: string,
  metadata: ClickMetadata
): Promise<void> {
  await redis.lpush('analytics:queue', JSON.stringify({
    shortCode,
    ...metadata,
    timestamp: Date.now()
  }));
}

// Process queue in batches (background job)
export async function getQueuedClicks(redis: Redis, count = 100) {
  const items = await redis.lrange('analytics:queue', 0, count - 1);
  await redis.ltrim('analytics:queue', items.length, -1);
  return items.map(JSON.parse);
}
```

---

### 4. Database Layer (`src/lib/db.ts`)

```typescript
import { createClient } from '@libsql/client/web';
```

**Why Turso?**
- SQLite at the edge
- Distributed replicas
- Low latency globally
- Simple SQL (no ORM needed)

**Client Creation:**
```typescript
export function createDbClient(env: Env): Client {
  return createClient({
    url: env.TURSO_DATABASE_URL,     // libsql://xxx.turso.io
    authToken: env.TURSO_AUTH_TOKEN,  // JWT token
  });
}
```

**URL Operations:**
```typescript
export async function createUrl(
  db: Client,
  shortCode: string,
  originalUrl: string,
  options?: { expiresAt?: Date; userId?: string }
): Promise<UrlRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.execute({
    sql: `
      INSERT INTO urls (id, short_code, original_url, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `,
    args: [id, shortCode, originalUrl, now, options?.expiresAt ?? null],
  });

  return { id, short_code: shortCode, original_url: originalUrl, ... };
}

export async function getUrlByShortCode(db: Client, shortCode: string) {
  const result = await db.execute({
    sql: `SELECT * FROM urls WHERE short_code = ? AND is_active = 1`,
    args: [shortCode],
  });
  return result.rows[0] ?? null;
}
```

**Analytics Queries:**
```typescript
export async function getClickStats(db: Client, shortCode: string, days = 30) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  // Multiple queries for different analytics
  const [total, byDay, byCountry, referers] = await Promise.all([
    // Total clicks & unique visitors
    db.execute({
      sql: `SELECT COUNT(*) as total, COUNT(DISTINCT ip_hash) as unique
            FROM clicks WHERE short_code = ? AND clicked_at >= ?`,
      args: [shortCode, since.toISOString()]
    }),

    // Clicks by day
    db.execute({
      sql: `SELECT DATE(clicked_at) as date, COUNT(*) as count
            FROM clicks WHERE short_code = ? AND clicked_at >= ?
            GROUP BY DATE(clicked_at) ORDER BY date DESC`,
      args: [shortCode, since.toISOString()]
    }),

    // ... more queries
  ]);

  return { totalClicks: total.rows[0].total, ... };
}
```

---

### 5. Utility Functions (`src/lib/utils.ts`)

**URL Validation:**
```typescript
export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

export function normalizeUrl(url: string): string {
  let normalized = url.trim();
  if (!normalized.match(/^https?:\/\//i)) {
    normalized = `https://${normalized}`;
  }
  return normalized;
}
```

**Suspicious URL Detection:**
```typescript
export function isSuspiciousUrl(url: string): boolean {
  const suspicious = [
    /paypal.*\.(?!com)/i,           // Fake PayPal
    /bank.*\.(?!com)/i,             // Fake bank
    /\.(tk|ml|ga|cf|gq)$/i,         // Suspicious TLDs
    /https?:\/\/\d+\.\d+\.\d+\.\d+/ // IP-based URLs
  ];
  return suspicious.some(pattern => pattern.test(url));
}
```

**Privacy-Preserving IP Hashing:**
```typescript
export async function hashIp(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(ip + salt);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}
// "192.168.1.1" → "a3f2b8c9d4e5..."
```

**Response Helpers:**
```typescript
export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export function redirectResponse(url: string, permanent = false): Response {
  return new Response(null, {
    status: permanent ? 301 : 302,
    headers: {
      'Location': url,
      'Cache-Control': permanent
        ? 'public, max-age=31536000'
        : 'no-cache',
    },
  });
}
```

---

## Frontend Components

### Main Page (`frontend/src/app/page.tsx`)

```typescript
'use client';  // Client-side rendering for interactivity

import { useState } from 'react';

export default function Home() {
  const [url, setUrl] = useState('');
  const [result, setResult] = useState<ShortenedUrl | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const shortenUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const res = await fetch(`${API_URL}/api/shorten`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    const data = await res.json();
    setResult(data);
    setLoading(false);
  };

  return (
    <form onSubmit={shortenUrl}>
      <input value={url} onChange={e => setUrl(e.target.value)} />
      <button disabled={loading}>
        {loading ? 'Shortening...' : 'Shorten URL'}
      </button>
    </form>
  );
}
```

**Key UI Features:**
- Gradient background with glassmorphism
- Copy to clipboard with feedback
- Recent URLs list (client-side state)
- Loading spinner
- Error display

---

## Configuration Files

### `wrangler.toml`

```toml
name = "url-shortener"
main = "src/index.ts"
compatibility_date = "2024-12-01"
compatibility_flags = ["nodejs_compat"]  # Enable Node.js APIs
account_id = "your-account-id"

[vars]
RATE_LIMIT_REQUESTS = "100"
RATE_LIMIT_WINDOW = "60"
SHORT_CODE_LENGTH = "6"
BASE_URL = "https://url-shortener.xxx.workers.dev"
```

### `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "types": ["@cloudflare/workers-types"]
  }
}
```

---

## Data Flow Summary

```
1. User enters URL in frontend
   ↓
2. Frontend sends POST to /api/shorten
   ↓
3. Worker validates URL, checks rate limit
   ↓
4. Worker generates Base62 short code
   ↓
5. Worker saves to Turso DB
   ↓
6. Worker caches in Redis
   ↓
7. Worker returns short URL to frontend
   ↓
8. User shares short URL
   ↓
9. Someone clicks short URL
   ↓
10. Worker checks Redis cache (fast path)
    ↓
11. Worker redirects to original URL
    ↓
12. Worker tracks analytics (async)
```
