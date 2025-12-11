# System Architecture

## High-Level Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              INTERNET                                        │
└─────────────────────────────────┬───────────────────────────────────────────┘
                                  │
                    ┌─────────────┴─────────────┐
                    │                           │
                    ▼                           ▼
┌───────────────────────────────┐ ┌───────────────────────────────────────────┐
│      FRONTEND (UI)            │ │              BACKEND (API)                 │
│   Cloudflare Pages            │ │          Cloudflare Workers                │
│                               │ │                                           │
│ • Next.js Static Export       │ │ • Hono Framework                          │
│ • Tailwind CSS                │ │ • Edge Runtime                            │
│ • url-shortener-ui.pages.dev  │ │ • url-shortener.*.workers.dev             │
└───────────────────────────────┘ └─────────────────┬─────────────────────────┘
                                                    │
                          ┌─────────────────────────┼─────────────────────────┐
                          │                         │                         │
                          ▼                         ▼                         ▼
                ┌─────────────────┐       ┌─────────────────┐       ┌─────────────────┐
                │  UPSTASH REDIS  │       │   TURSO DB      │       │  CLOUDFLARE     │
                │                 │       │                 │       │  (GEO DATA)     │
                │ • URL Cache     │       │ • URLs Table    │       │                 │
                │ • Rate Limits   │       │ • Clicks Table  │       │ • CF-IPCountry  │
                │ • Click Counts  │       │ • Counters      │       │ • CF-IPCity     │
                │ • Analytics Q   │       │                 │       │                 │
                └─────────────────┘       └─────────────────┘       └─────────────────┘
```

---

## Request Flow Diagrams

### 1. URL Shortening Flow

```
┌──────────┐     ┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Client  │     │ Cloudflare Edge │     │  Upstash Redis  │     │    Turso DB     │
└────┬─────┘     └────────┬────────┘     └────────┬────────┘     └────────┬────────┘
     │                    │                       │                       │
     │ POST /api/shorten  │                       │                       │
     │ {url: "https://..."}                       │                       │
     │───────────────────>│                       │                       │
     │                    │                       │                       │
     │                    │ Check Rate Limit      │                       │
     │                    │──────────────────────>│                       │
     │                    │<──────────────────────│                       │
     │                    │                       │                       │
     │                    │ Validate URL          │                       │
     │                    │ Generate Base62 ID    │                       │
     │                    │                       │                       │
     │                    │ Check if exists       │                       │
     │                    │──────────────────────────────────────────────>│
     │                    │<──────────────────────────────────────────────│
     │                    │                       │                       │
     │                    │ Insert URL record     │                       │
     │                    │──────────────────────────────────────────────>│
     │                    │<──────────────────────────────────────────────│
     │                    │                       │                       │
     │                    │ Cache URL             │                       │
     │                    │──────────────────────>│                       │
     │                    │<──────────────────────│                       │
     │                    │                       │                       │
     │ 201 Created        │                       │                       │
     │ {shortUrl: "..."}  │                       │                       │
     │<───────────────────│                       │                       │
     │                    │                       │                       │
```

### 2. URL Redirect Flow (Optimized Path)

```
┌──────────┐     ┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Client  │     │ Cloudflare Edge │     │  Upstash Redis  │     │    Turso DB     │
└────┬─────┘     └────────┬────────┘     └────────┬────────┘     └────────┬────────┘
     │                    │                       │                       │
     │ GET /abc123        │                       │                       │
     │───────────────────>│                       │                       │
     │                    │                       │                       │
     │                    │ Cache Lookup          │                       │
     │                    │──────────────────────>│                       │
     │                    │<──────────────────────│                       │
     │                    │ (Cache HIT - 1ms)     │                       │
     │                    │                       │                       │
     │ 302 Redirect       │                       │                       │
     │ Location: https://original-url.com         │                       │
     │<───────────────────│                       │                       │
     │                    │                       │                       │
     │                    │ [ASYNC] Track Click   │                       │
     │                    │──────────────────────>│                       │
     │                    │                       │                       │
```

### 3. Cache Miss Flow

```
┌──────────┐     ┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  Client  │     │ Cloudflare Edge │     │  Upstash Redis  │     │    Turso DB     │
└────┬─────┘     └────────┬────────┘     └────────┬────────┘     └────────┬────────┘
     │                    │                       │                       │
     │ GET /xyz789        │                       │                       │
     │───────────────────>│                       │                       │
     │                    │                       │                       │
     │                    │ Cache Lookup          │                       │
     │                    │──────────────────────>│                       │
     │                    │<──────────────────────│                       │
     │                    │ (Cache MISS)          │                       │
     │                    │                       │                       │
     │                    │ DB Lookup             │                       │
     │                    │──────────────────────────────────────────────>│
     │                    │<──────────────────────────────────────────────│
     │                    │                       │                       │
     │                    │ Update Cache          │                       │
     │                    │──────────────────────>│                       │
     │                    │                       │                       │
     │ 302 Redirect       │                       │                       │
     │<───────────────────│                       │                       │
     │                    │                       │                       │
```

---

## Component Details

### Frontend (Cloudflare Pages)

```
frontend/
├── src/
│   └── app/
│       ├── page.tsx          # Main UI - URL shortening form
│       ├── layout.tsx        # Root layout with SEO metadata
│       ├── icons.tsx         # SVG icon components
│       └── globals.css       # Tailwind CSS styles
├── .env.production           # Production API URL
├── next.config.ts            # Static export configuration
└── tailwind.config.ts        # Tailwind configuration
```

**Tech Stack:**
- Next.js 16 (Static Export)
- Tailwind CSS
- TypeScript

**Features:**
- Responsive design
- Dark mode UI
- Copy to clipboard
- Recent URLs history (client-side)
- Loading states
- Error handling

---

### Backend (Cloudflare Workers)

```
src/
├── index.ts                  # Main entry - Hono app & routes
└── lib/
    ├── base62.ts             # ID generation algorithms
    ├── cache.ts              # Redis operations
    ├── db.ts                 # Database operations
    └── utils.ts              # Helper functions
```

**Endpoints:**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| POST | `/api/shorten` | Create short URL |
| GET | `/api/urls/:code` | Get URL info |
| GET | `/api/urls/:code/stats` | Get analytics |
| DELETE | `/api/urls/:code` | Delete URL |
| POST | `/api/migrate` | Run DB migrations |
| GET | `/:code` | Redirect to original URL |

---

### Database Schema (Turso/SQLite)

```sql
-- URLs table
CREATE TABLE urls (
    id TEXT PRIMARY KEY,
    short_code TEXT UNIQUE NOT NULL,
    original_url TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT,
    click_count INTEGER DEFAULT 0,
    user_id TEXT,
    custom_alias INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1
);

-- Indexes for fast lookups
CREATE INDEX idx_urls_short_code ON urls(short_code);
CREATE INDEX idx_urls_user_id ON urls(user_id);
CREATE INDEX idx_urls_created_at ON urls(created_at);

-- Clicks table (analytics)
CREATE TABLE clicks (
    id TEXT PRIMARY KEY,
    short_code TEXT NOT NULL,
    clicked_at TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    user_agent TEXT,
    referer TEXT,
    country TEXT,
    city TEXT,
    FOREIGN KEY (short_code) REFERENCES urls(short_code)
);

-- Indexes for analytics queries
CREATE INDEX idx_clicks_short_code ON clicks(short_code);
CREATE INDEX idx_clicks_clicked_at ON clicks(clicked_at);
CREATE INDEX idx_clicks_country ON clicks(country);

-- Counter for ID generation
CREATE TABLE counters (
    name TEXT PRIMARY KEY,
    value INTEGER NOT NULL DEFAULT 0
);
```

---

### Cache Schema (Upstash Redis)

```
Key Patterns:
─────────────────────────────────────────────────────────
url:{shortCode}           → JSON {originalUrl, createdAt, expiresAt}
                            TTL: 24 hours

analytics:clicks:{code}   → Integer (click count)
                            TTL: none (persistent)

analytics:queue           → List of click events
                            (for batch processing)

analytics:hot:{code}      → Integer (recent hits)
                            TTL: 5 minutes

ratelimit:{ip}            → Rate limit data
                            TTL: 60 seconds

blocklist:urls            → Set of blocked URLs
blocklist:ip:{hash}       → Block flag
                            TTL: 24 hours
```

---

## Security Measures

### 1. Rate Limiting
```
Algorithm: Sliding Window
Limit: 100 requests per minute per IP
Implementation: Upstash Ratelimit
```

### 2. URL Validation
```typescript
// Checks performed:
✓ Valid URL format (http/https only)
✓ Suspicious pattern detection
✓ Phishing domain detection
✓ IP-based URL blocking
✓ Malicious TLD filtering
```

### 3. Privacy
```typescript
// IP addresses are hashed before storage
const ipHash = SHA256(ip + salt);

// No PII stored
// Aggregated analytics only
```

### 4. Input Sanitization
```typescript
// All inputs validated
✓ URL normalization
✓ Custom alias character filtering
✓ Length limits enforced
```

---

## Performance Optimizations

### 1. Edge Computing
- Code runs in 200+ global locations
- No single origin server
- Requests handled at nearest edge

### 2. Caching Strategy
```
Layer 1: Cloudflare Edge Cache (0ms)
Layer 2: Upstash Redis (1-5ms)
Layer 3: Turso Database (10-20ms)
```

### 3. Async Analytics
```typescript
// Non-blocking click tracking
c.executionCtx.waitUntil(trackClick(env, shortCode, request));
return redirect(url);  // Immediate response
```

### 4. Connection Pooling
- Turso: Persistent connections via libSQL
- Redis: HTTP-based (stateless, edge-optimized)

---

## Scalability Considerations

### Current Capacity
```
Requests/second: 10,000+ per edge location
Total capacity: 2,000,000+ RPS globally
Storage: 9GB (Turso free tier)
```

### Future Scaling Options

1. **Database Sharding**
   ```
   Shard by first character of short code:
   0-9 → Shard 1
   a-z → Shard 2
   A-Z → Shard 3
   ```

2. **Cold Storage**
   ```
   Move old URLs (>1 year) to R2/S3
   Keep hot URLs in primary DB
   ```

3. **Read Replicas**
   ```
   Turso supports automatic edge replicas
   Enable for high-traffic regions
   ```
