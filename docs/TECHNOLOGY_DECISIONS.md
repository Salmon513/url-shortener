# Technology Decisions

A detailed explanation of why we chose each technology over available alternatives.

---

## Overview

| Component | Chosen | Alternatives Considered |
|-----------|--------|------------------------|
| Backend Runtime | Cloudflare Workers | AWS Lambda, Vercel Functions, Deno Deploy |
| Web Framework | Hono | Express, Fastify, Elysia |
| Database | Turso | PostgreSQL, PlanetScale, MongoDB, DynamoDB |
| Cache | Upstash Redis | Redis Cloud, Momento, Cloudflare KV |
| Frontend | Next.js | Remix, Astro, SvelteKit |
| Styling | Tailwind CSS | CSS Modules, Styled Components, Chakra UI |
| ID Generation | Base62 Random | UUID, Nanoid, Snowflake, Hash-based |

---

## Backend Runtime: Cloudflare Workers

### Why Cloudflare Workers?

```
✅ Chosen: Cloudflare Workers
❌ Rejected: AWS Lambda, Vercel Functions, Deno Deploy
```

| Factor | Cloudflare Workers | AWS Lambda | Vercel Functions |
|--------|-------------------|------------|------------------|
| **Cold Start** | 0ms (V8 Isolates) | 100-500ms | 50-250ms |
| **Global Distribution** | 200+ locations | ~30 regions | ~20 regions |
| **Pricing** | 100k req/day free | Complex pricing | 100k req/month free |
| **Latency** | <10ms globally | Region-dependent | Region-dependent |

### Decision Rationale

**1. Zero Cold Starts**

```
AWS Lambda Architecture:
┌─────────────────────────────────────────────┐
│ Request → Spin up container → Load code    │
│         → Initialize runtime → Execute     │
│                                             │
│ Cold Start: 100-500ms                       │
└─────────────────────────────────────────────┘

Cloudflare Workers Architecture:
┌─────────────────────────────────────────────┐
│ Request → Execute in existing V8 Isolate   │
│                                             │
│ Cold Start: 0ms                             │
└─────────────────────────────────────────────┘
```

For a URL shortener, every millisecond matters. Users expect instant redirects.

**2. True Global Distribution**

```
AWS Lambda:
- User in India → Nearest region: Mumbai
- User in Brazil → Nearest region: São Paulo
- Limited to ~30 regions

Cloudflare Workers:
- User in India → Nearest edge: Mumbai, Chennai, Hyderabad, Delhi...
- User in Brazil → Nearest edge: São Paulo, Rio, Porto Alegre...
- 200+ edge locations in 100+ countries
```

**3. Cost Efficiency**

```
At 10M requests/month:

AWS Lambda:
- Compute: ~$2.00
- API Gateway: ~$35.00
- Data transfer: ~$10.00
- Total: ~$47/month

Cloudflare Workers:
- First 10M requests: $5.00
- Total: $5/month

Savings: 89%
```

**4. Why NOT AWS Lambda?**

- Cold starts kill user experience for redirects
- Requires API Gateway (additional cost & latency)
- Complex IAM configuration
- Regional, not truly global

**5. Why NOT Vercel Functions?**

- Built on AWS Lambda (inherits cold start issues)
- Optimized for Next.js, not standalone APIs
- Limited free tier (100k/month vs 100k/day)
- Less control over caching

**6. Why NOT Deno Deploy?**

- Smaller edge network (~35 regions)
- Less mature ecosystem
- Limited middleware options
- Fewer integrations

---

## Web Framework: Hono

### Why Hono?

```
✅ Chosen: Hono
❌ Rejected: Express, Fastify, Elysia, itty-router
```

| Factor | Hono | Express | Fastify |
|--------|------|---------|---------|
| **Size** | 14KB | 208KB | 165KB |
| **Edge Support** | Native | Needs adapters | Needs adapters |
| **TypeScript** | First-class | Add-on | Add-on |
| **Performance** | Excellent | Good | Excellent |

### Decision Rationale

**1. Built for Edge**

```typescript
// Hono: Works natively on Workers
import { Hono } from 'hono';
const app = new Hono();
export default app;

// Express: Needs adapter, doesn't fully work
import express from 'express';
// ❌ Many features broken on edge
```

**2. Ultra Lightweight**

```
Bundle Size Comparison:

Hono:     14KB  ████
itty:     3KB   █
Express:  208KB ████████████████████████████████
Fastify:  165KB ██████████████████████████

For edge computing, smaller = faster cold starts
```

**3. Familiar API**

```typescript
// If you know Express, you know Hono
app.get('/users/:id', (c) => {
  const id = c.req.param('id');
  return c.json({ id });
});

// Built-in middleware
app.use('*', cors());
app.use('*', logger());
```

**4. Why NOT Express?**

- Too heavy for edge (208KB)
- Not designed for serverless
- Many features don't work on Workers
- Middleware ecosystem incompatible

**5. Why NOT Fastify?**

- Designed for Node.js servers, not edge
- Plugin system doesn't translate to Workers
- Heavier than needed

**6. Why NOT itty-router?**

- Too minimal (no built-in middleware)
- Less TypeScript support
- Smaller community

---

## Database: Turso

### Why Turso?

```
✅ Chosen: Turso (libSQL)
❌ Rejected: PostgreSQL, PlanetScale, MongoDB, DynamoDB, Cloudflare D1
```

| Factor | Turso | PostgreSQL | PlanetScale | DynamoDB |
|--------|-------|------------|-------------|----------|
| **Edge Replicas** | ✅ Built-in | ❌ Manual setup | ✅ Yes | ❌ No |
| **Latency** | 5-20ms | 50-200ms | 10-50ms | 10-50ms |
| **Pricing** | $0-29/mo | $15+/mo | $29+/mo | Pay per request |
| **Complexity** | Low (SQL) | Medium | Medium | High (NoSQL) |

### Decision Rationale

**1. Edge-Native Architecture**

```
Traditional PostgreSQL:
┌──────────────────────────────────────────────────────┐
│ User (Sydney) → Worker (Sydney) → DB (US-East)      │
│                                                      │
│ Database Latency: 200ms+                             │
└──────────────────────────────────────────────────────┘

Turso with Edge Replicas:
┌──────────────────────────────────────────────────────┐
│ User (Sydney) → Worker (Sydney) → DB Replica (Sydney)│
│                                                      │
│ Database Latency: 5-10ms                             │
└──────────────────────────────────────────────────────┘
```

**2. SQLite Simplicity**

```sql
-- Turso uses SQLite syntax - simple and familiar
CREATE TABLE urls (
    id TEXT PRIMARY KEY,
    short_code TEXT UNIQUE,
    original_url TEXT
);

-- No complex types, no ORM needed
-- Works exactly like SQLite you know
```

**3. Cost Comparison at Scale**

```
Storing 1M URLs, 10M reads/month:

PostgreSQL (AWS RDS):
- db.t3.medium: $50/mo
- Storage: $10/mo
- Total: ~$60/month

PlanetScale:
- Scaler plan: $29/mo
- Reads: included
- Total: ~$29/month

Turso:
- Starter: $0 (500 DBs, 9GB)
- Or Scaler: $29/mo
- Total: $0-29/month

DynamoDB:
- Storage: $2.50/mo
- Reads: $12.50/mo
- Writes: $12.50/mo
- Total: ~$27.50/month (but complex)
```

**4. Why NOT PostgreSQL?**

- No native edge replicas
- Higher latency from centralized server
- More expensive to run
- Overkill for simple key-value-like data

**5. Why NOT PlanetScale?**

- MySQL-based (less familiar than SQLite)
- Vitess complexity under the hood
- Similar price, less edge optimization
- Branching features unnecessary for this use case

**6. Why NOT MongoDB?**

- Document model unnecessary for structured URL data
- Higher latency than SQLite at edge
- More expensive at scale
- Overkill for this use case

**7. Why NOT DynamoDB?**

- Complex pricing model
- NoSQL requires different data modeling
- No SQL support (harder queries)
- AWS lock-in

**8. Why NOT Cloudflare D1?**

- Still in beta (less stable)
- Limited features compared to Turso
- Smaller community
- Less documentation

---

## Cache: Upstash Redis

### Why Upstash Redis?

```
✅ Chosen: Upstash Redis
❌ Rejected: Redis Cloud, Momento, Cloudflare KV, In-memory
```

| Factor | Upstash | Redis Cloud | Cloudflare KV | Momento |
|--------|---------|-------------|---------------|---------|
| **Edge Optimized** | ✅ Yes | ❌ Regional | ✅ Yes | ✅ Yes |
| **Protocol** | HTTP/REST | TCP | HTTP | HTTP |
| **Workers Support** | Native | Needs proxy | Native | Native |
| **Rate Limiting** | Built-in | Manual | Manual | Manual |

### Decision Rationale

**1. HTTP-Based Protocol**

```
Traditional Redis (TCP):
┌─────────────────────────────────────────────────────┐
│ Cloudflare Workers don't support TCP sockets!       │
│                                                     │
│ Worker → ❌ TCP → Redis Cloud                       │
│                                                     │
│ Would need: Worker → HTTP Proxy → TCP → Redis      │
│ Extra latency + cost + complexity                   │
└─────────────────────────────────────────────────────┘

Upstash Redis (HTTP):
┌─────────────────────────────────────────────────────┐
│ Worker → HTTP → Upstash Redis                       │
│                                                     │
│ Direct connection, no proxy needed ✅               │
└─────────────────────────────────────────────────────┘
```

**2. Built-in Rate Limiting**

```typescript
// Upstash provides @upstash/ratelimit
import { Ratelimit } from '@upstash/ratelimit';

const ratelimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(100, '60 s'),
});

// No need to implement rate limiting ourselves!
const { success } = await ratelimit.limit(ip);
```

**3. Global Edge Replication**

```
Request from Tokyo:
┌─────────────────────────────────────────────────────┐
│ Upstash: Reads from Tokyo replica (1-5ms)           │
│ Redis Cloud: Reads from US/EU primary (100-200ms)  │
└─────────────────────────────────────────────────────┘
```

**4. Why NOT Redis Cloud?**

- TCP-based (doesn't work directly with Workers)
- Regional, not edge-distributed
- Would need HTTP proxy (extra latency)
- More expensive for edge use case

**5. Why NOT Cloudflare KV?**

- Eventually consistent (not ideal for counters)
- No atomic operations (INCR, etc.)
- No TTL flexibility
- No built-in rate limiting

**6. Why NOT Momento?**

- Newer, smaller ecosystem
- Less documentation
- Similar pricing but fewer features
- No built-in rate limiting library

**7. Why NOT In-Memory Cache?**

- Workers are stateless (memory cleared between requests)
- No sharing between edge locations
- Would lose cache on every cold start

---

## Frontend: Next.js

### Why Next.js?

```
✅ Chosen: Next.js (Static Export)
❌ Rejected: Remix, Astro, SvelteKit, Plain React
```

| Factor | Next.js | Remix | Astro | SvelteKit |
|--------|---------|-------|-------|-----------|
| **React Support** | Native | Native | Via integration | No (Svelte) |
| **Static Export** | ✅ Yes | ❌ No | ✅ Yes | ✅ Yes |
| **Community** | Largest | Growing | Growing | Medium |
| **Learning Curve** | Low | Medium | Low | Medium |

### Decision Rationale

**1. React Ecosystem**

```typescript
// Huge ecosystem of components
// Easy to find developers
// Extensive documentation

import { useState } from 'react';
// Familiar patterns
```

**2. Static Export for Edge**

```typescript
// next.config.ts
const nextConfig = {
  output: 'export',  // Pure static HTML
};

// Result: No server needed
// Deploy anywhere: Cloudflare Pages, S3, Netlify
```

**3. Why NOT Remix?**

- No static export option
- Requires server runtime
- More complex deployment
- Smaller ecosystem

**4. Why NOT Astro?**

- Less React integration
- Content-focused (blogs, docs)
- Overkill for single-page app
- Different mental model

**5. Why NOT SvelteKit?**

- Different framework (Svelte, not React)
- Smaller talent pool
- Less component libraries
- Learning curve for React developers

**6. Why NOT Plain React (Vite)?**

- No built-in routing
- No static optimization
- More configuration needed
- Less production-ready defaults

---

## Styling: Tailwind CSS

### Why Tailwind CSS?

```
✅ Chosen: Tailwind CSS
❌ Rejected: CSS Modules, Styled Components, Chakra UI
```

| Factor | Tailwind | CSS Modules | Styled Components | Chakra UI |
|--------|----------|-------------|-------------------|-----------|
| **Bundle Size** | Purged (small) | Small | Large runtime | Large |
| **Dev Speed** | Fast | Medium | Medium | Fast |
| **Customization** | Full | Full | Full | Limited |
| **Learning Curve** | Low | Low | Medium | Low |

### Decision Rationale

**1. Rapid Development**

```tsx
// Tailwind: Style directly in JSX
<button className="bg-purple-500 hover:bg-purple-600 text-white px-4 py-2 rounded-lg">
  Click me
</button>

// CSS Modules: Separate file, class naming
// styled-components: Runtime JS, separate definition
```

**2. Zero Runtime**

```
Tailwind: All CSS generated at build time
├── No JavaScript runtime
├── No CSS-in-JS overhead
└── Pure CSS output

Styled Components:
├── JavaScript runtime required
├── CSS generated at runtime
└── Larger bundle size
```

**3. Why NOT CSS Modules?**

- Slower development (switching between files)
- Class naming decisions
- No built-in design system
- More boilerplate

**4. Why NOT Styled Components?**

- Runtime overhead
- Larger bundle size
- More complex setup
- SSR hydration issues

**5. Why NOT Chakra UI?**

- Opinionated components (less flexible)
- Larger bundle size
- Harder to customize deeply
- Unnecessary abstraction for custom UI

---

## ID Generation: Base62 Random

### Why Base62 Random?

```
✅ Chosen: Random Base62
❌ Rejected: Sequential, UUID, Hash-based, Snowflake
```

| Factor | Base62 Random | Sequential | UUID | Hash-based |
|--------|--------------|------------|------|------------|
| **Length** | 6 chars | 7+ chars | 36 chars | 8+ chars |
| **Predictable** | No | Yes | No | Depends |
| **Collisions** | Rare | None | None | Possible |
| **URL-Safe** | Yes | Yes | Needs encoding | Needs encoding |

### Decision Rationale

**1. Compact & URL-Safe**

```
Base62 (6 chars):  Xk9mQ2
UUID (36 chars):   550e8400-e29b-41d4-a716-446655440000
Hash (8 chars):    a3f2b8c9

Shorter = Better for sharing
```

**2. Unpredictable**

```
Sequential IDs reveal information:
- /0000001 → First URL created
- /0000100 → 100th URL created
- Competitors can count your URLs
- Users can enumerate/guess URLs

Random IDs:
- /Xk9mQ2 → No information leaked
- /7pLqNw → Can't guess next ID
- /aB3xYz → Professional appearance
```

**3. Sufficient Uniqueness**

```
Base62 with 6 characters:
62^6 = 56,800,235,584 combinations

At 100 URLs/second:
56B / 100 = 568 million seconds = 18 years

Collision probability at 1M URLs:
P(collision) ≈ 0.0009% (negligible)
```

**4. Why NOT Sequential?**

- Reveals business metrics
- URLs are guessable
- Looks unprofessional
- Security concern (enumeration)

**5. Why NOT UUID?**

- Too long (36 characters)
- Contains hyphens (needs encoding)
- Overkill for URL shortener
- Harder to type/remember

**6. Why NOT Hash-based (MD5/SHA of URL)?**

- Same URL always gets same code (no custom aliases)
- Long URLs = long hashes = need truncation
- Truncation increases collision risk
- Can't support multiple users with same URL

**7. Why NOT Snowflake?**

- Time-based component unnecessary
- More complex implementation
- Longer IDs (13+ chars in Base62)
- Designed for distributed DBs, overkill here

---

## Summary: Design Principles

Our technology choices follow these principles:

### 1. Edge-First
> Every component should work optimally at the edge

- Cloudflare Workers (not regional Lambda)
- Upstash Redis (not TCP Redis)
- Turso (not centralized PostgreSQL)

### 2. Simplicity Over Features
> Choose the simplest tool that solves the problem

- SQLite over PostgreSQL
- Hono over Express
- Tailwind over CSS-in-JS

### 3. Performance Over Convenience
> User experience trumps developer convenience

- Zero cold starts (Workers)
- Sub-10ms redirects (edge caching)
- Static export (no SSR overhead)

### 4. Cost Efficiency
> Optimize for scale without breaking the bank

- ~$54/month at 100M URLs/day
- Generous free tiers for development
- Pay-per-use pricing models

### 5. Future-Proof
> Choose technologies with momentum

- Growing ecosystems (Cloudflare, Hono, Turso)
- Active development
- Strong communities
