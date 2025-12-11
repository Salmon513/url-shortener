# URL Shortener - Deployment Guide

Complete step-by-step guide to deploy the URL shortener to production.

---

## Prerequisites

- **Node.js 20+** (use `nvm use 20`)
- **Cloudflare account** (free)
- **Upstash account** (free tier)
- **Turso account** (free tier)

---

## Step 1: Set Up External Services

### 1.1 Upstash Redis

1. Go to https://console.upstash.com
2. Click **"Create Database"**
3. Choose:
   - Name: `url-shortener`
   - Region: Select closest to your users
   - Type: `Regional` (free) or `Global` (paid)
4. Click **"Create"**
5. Go to your database → **"REST API"** section
6. Copy these values:
   ```
   UPSTASH_REDIS_REST_URL = https://xxx.upstash.io
   UPSTASH_REDIS_REST_TOKEN = AXxxxx...
   ```

### 1.2 Turso Database

1. Go to https://turso.tech and sign up
2. Create a database:
   ```bash
   # Install Turso CLI (optional, can use dashboard)
   curl -sSfL https://get.tur.so/install.sh | bash

   # Login
   turso auth login

   # Create database
   turso db create url-shortener

   # Get URL
   turso db show url-shortener --url
   # Output: libsql://url-shortener-xxx.turso.io

   # Create token
   turso db tokens create url-shortener
   # Output: eyJhbGc...
   ```

3. Or via Dashboard:
   - Go to https://turso.tech/app
   - Click **"Create Database"**
   - Name: `url-shortener`
   - Region: Select closest
   - Click database → **"Connect"** to get credentials

4. Save these values:
   ```
   TURSO_DATABASE_URL = libsql://url-shortener-xxx.turso.io
   TURSO_AUTH_TOKEN = eyJhbGc...
   ```

---

## Step 2: Set Up Cloudflare

### 2.1 Create Cloudflare Account

1. Go to https://dash.cloudflare.com
2. Sign up or login

### 2.2 Create API Token

1. Go to https://dash.cloudflare.com/profile/api-tokens
2. Click **"Create Token"**
3. Use **"Edit Cloudflare Workers"** template
4. Add these permissions:
   - Account - Workers Scripts: **Edit**
   - Account - Account Settings: **Read**
   - User - Memberships: **Read**
   - User - User Details: **Read**
5. Account Resources: **Include - All accounts**
6. Zone Resources: **Include - All zones**
7. Click **"Continue to summary"** → **"Create Token"**
8. **Copy the token** (you won't see it again!)
   ```
   CLOUDFLARE_API_TOKEN = hnvNv1pJu3-xxx
   ```

### 2.3 Enable Workers.dev Subdomain

1. Go to https://dash.cloudflare.com
2. Click **"Workers & Pages"** in sidebar
3. If prompted, create a workers.dev subdomain (e.g., `myname`)
4. Your worker will be at: `https://url-shortener.myname.workers.dev`

---

## Step 3: Configure Project

### 3.1 Update wrangler.toml

Edit `wrangler.toml` with your account ID:

```toml
name = "url-shortener"
main = "src/index.ts"
compatibility_date = "2024-12-01"
compatibility_flags = ["nodejs_compat"]
account_id = "YOUR_ACCOUNT_ID"  # Find in Cloudflare dashboard

[vars]
RATE_LIMIT_REQUESTS = "100"
RATE_LIMIT_WINDOW = "60"
SHORT_CODE_LENGTH = "6"
BASE_URL = "https://url-shortener.YOUR_SUBDOMAIN.workers.dev"
```

**Find your Account ID:**
- Go to Cloudflare Dashboard → Workers & Pages
- Account ID is in the right sidebar

### 3.2 Create Local Dev Config

Create `.dev.vars` for local development:

```bash
# .dev.vars
UPSTASH_REDIS_REST_URL=https://xxx.upstash.io
UPSTASH_REDIS_REST_TOKEN=AXxxxx...
TURSO_DATABASE_URL=libsql://url-shortener-xxx.turso.io
TURSO_AUTH_TOKEN=eyJhbGc...
IP_SALT=any-random-string
BASE_URL=http://localhost:8787
```

---

## Step 4: Deploy Backend

### 4.1 Set Environment Variable

```bash
export CLOUDFLARE_API_TOKEN="your-api-token-here"
```

### 4.2 Add Secrets to Cloudflare

```bash
# Use Node 20
nvm use 20

# Add each secret (enter value when prompted, or pipe it)
npx wrangler secret put UPSTASH_REDIS_REST_URL <<< "https://xxx.upstash.io"
npx wrangler secret put UPSTASH_REDIS_REST_TOKEN <<< "AXxxxx..."
npx wrangler secret put TURSO_DATABASE_URL <<< "libsql://url-shortener-xxx.turso.io"
npx wrangler secret put TURSO_AUTH_TOKEN <<< "eyJhbGc..."
```

### 4.3 Deploy Worker

```bash
npx wrangler deploy
```

Expected output:
```
Uploaded url-shortener (7.00 sec)
Deployed url-shortener triggers (3.00 sec)
  https://url-shortener.YOUR_SUBDOMAIN.workers.dev
```

### 4.4 Run Database Migration

```bash
curl -X POST https://url-shortener.YOUR_SUBDOMAIN.workers.dev/api/migrate
```

Expected output:
```json
{"success":true,"message":"Migration completed"}
```

### 4.5 Test Backend

```bash
# Health check
curl https://url-shortener.YOUR_SUBDOMAIN.workers.dev/health

# Shorten a URL
curl -X POST https://url-shortener.YOUR_SUBDOMAIN.workers.dev/api/shorten \
  -H "Content-Type: application/json" \
  -d '{"url": "https://google.com"}'
```

---

## Step 5: Deploy Frontend

### 5.1 Configure Frontend

Edit `frontend/.env.local`:

```bash
NEXT_PUBLIC_API_URL=https://url-shortener.YOUR_SUBDOMAIN.workers.dev
```

### 5.2 Build Frontend

```bash
cd frontend
npm install
npm run build
```

### 5.3 Deploy to Cloudflare Pages

**Option A: Via CLI**
```bash
npx wrangler pages deploy .next --project-name=url-shortener-frontend
```

**Option B: Via Dashboard (Recommended)**
1. Go to https://dash.cloudflare.com → Workers & Pages
2. Click **"Create"** → **"Pages"**
3. Connect your GitHub repo OR use Direct Upload
4. For Direct Upload:
   - Upload the `frontend/.next` folder
   - Or upload the entire `frontend` folder with build command: `npm run build`
5. Set environment variable:
   - `NEXT_PUBLIC_API_URL` = `https://url-shortener.YOUR_SUBDOMAIN.workers.dev`

### 5.4 Get Frontend URL

After deployment, your frontend will be at:
```
https://url-shortener-frontend.pages.dev
```

---

## Step 6: Custom Domain (Optional)

### 6.1 Add Domain to Cloudflare

1. Go to Cloudflare Dashboard → **"Add a Site"**
2. Enter your domain (e.g., `short.yourdomain.com`)
3. Update nameservers at your registrar

### 6.2 Add Custom Domain to Worker

1. Go to Workers & Pages → url-shortener → Settings → Triggers
2. Click **"Add Custom Domain"**
3. Enter your domain: `short.yourdomain.com`

### 6.3 Update BASE_URL

Edit `wrangler.toml`:
```toml
BASE_URL = "https://short.yourdomain.com"
```

Redeploy:
```bash
npx wrangler deploy
```

---

## Troubleshooting

### "URL_INVALID: The URL '' is not in a valid format"
- Secrets not set correctly
- Run: `npx wrangler secret list` to verify
- Re-add secrets: `npx wrangler secret put TURSO_DATABASE_URL`

### "Authentication error"
- API token missing permissions
- Create new token with all required permissions

### "workers.dev subdomain not registered"
- Go to Workers & Pages dashboard
- Enable workers.dev for your worker

### Migration fails
- Check Turso credentials are correct
- Verify database exists in Turso dashboard
- Check logs: `npx wrangler tail`

### CORS errors on frontend
- Ensure `NEXT_PUBLIC_API_URL` is set correctly
- Backend CORS is enabled by default

---

## Commands Reference

```bash
# Switch to Node 20
nvm use 20

# Set API token
export CLOUDFLARE_API_TOKEN="your-token"

# Deploy worker
npx wrangler deploy

# Add secret
npx wrangler secret put SECRET_NAME

# List secrets
npx wrangler secret list

# View logs
npx wrangler tail

# Local development
npm run dev

# Deploy frontend
cd frontend && npx wrangler pages deploy .next --project-name=url-shortener-frontend
```

---

## Environment Variables Summary

| Variable | Where | Value |
|----------|-------|-------|
| `CLOUDFLARE_API_TOKEN` | Local terminal | Your API token |
| `UPSTASH_REDIS_REST_URL` | Cloudflare Secret | `https://xxx.upstash.io` |
| `UPSTASH_REDIS_REST_TOKEN` | Cloudflare Secret | `AXxxxx...` |
| `TURSO_DATABASE_URL` | Cloudflare Secret | `libsql://xxx.turso.io` |
| `TURSO_AUTH_TOKEN` | Cloudflare Secret | `eyJhbGc...` |
| `NEXT_PUBLIC_API_URL` | Frontend .env | Worker URL |

---

## Final URLs

After successful deployment:

- **API:** `https://url-shortener.YOUR_SUBDOMAIN.workers.dev`
- **Frontend:** `https://url-shortener-frontend.pages.dev`
- **Short URLs:** `https://url-shortener.YOUR_SUBDOMAIN.workers.dev/abc123`

---

## Cost Summary

| Service | Free Tier | Paid (at scale) |
|---------|-----------|-----------------|
| Cloudflare Workers | 100k req/day | ~$5/mo |
| Upstash Redis | 10k cmd/day | ~$20/mo |
| Turso | 500 DBs, 9GB | ~$29/mo |
| Cloudflare Pages | Unlimited | Free |
| **Total** | **$0** | **~$54/mo** |
