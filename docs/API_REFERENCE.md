# API Reference

Base URL: `https://url-shortener.salmondommeti-1634.workers.dev`

---

## Endpoints

### Health Check

```http
GET /health
```

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2025-12-11T12:00:00.000Z"
}
```

---

### Create Short URL

```http
POST /api/shorten
Content-Type: application/json
```

**Request Body:**
```json
{
  "url": "https://example.com/very-long-url-here",
  "customAlias": "my-link",    // optional (3-20 chars, alphanumeric)
  "expiresIn": 86400           // optional (seconds until expiration)
}
```

**Success Response (201):**
```json
{
  "success": true,
  "shortUrl": "https://url-shortener.salmondommeti-1634.workers.dev/Xk9mQ2",
  "shortCode": "Xk9mQ2",
  "originalUrl": "https://example.com/very-long-url-here",
  "createdAt": "2025-12-11T12:00:00.000Z",
  "expiresAt": null
}
```

**Error Responses:**

| Status | Code | Message |
|--------|------|---------|
| 400 | `URL_REQUIRED` | URL is required |
| 400 | `INVALID_URL` | Invalid URL format |
| 400 | `SUSPICIOUS_URL` | URL appears suspicious |
| 400 | `INVALID_ALIAS` | Invalid custom alias |
| 400 | `INVALID_ALIAS_LENGTH` | Alias must be 3-20 chars |
| 409 | `ALIAS_TAKEN` | Custom alias already taken |
| 429 | `RATE_LIMIT_EXCEEDED` | Too many requests |
| 500 | `GENERATION_FAILED` | Failed to generate code |

**Rate Limit Headers:**
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 99
X-RateLimit-Reset: 1702300800
```

---

### Redirect to Original URL

```http
GET /:code
```

**Success Response (302):**
```
HTTP/2 302
Location: https://original-url.com
Cache-Control: no-cache, no-store
```

**Error Responses:**

| Status | Code | Message |
|--------|------|---------|
| 400 | `INVALID_CODE` | Invalid short code |
| 404 | `NOT_FOUND` | URL not found |
| 410 | `EXPIRED` | URL has expired |

---

### Get URL Information

```http
GET /api/urls/:code
```

**Success Response (200):**
```json
{
  "shortCode": "Xk9mQ2",
  "originalUrl": "https://example.com/very-long-url-here",
  "createdAt": "2025-12-11T12:00:00.000Z",
  "expiresAt": null,
  "clickCount": 42,
  "customAlias": false
}
```

**Error Responses:**

| Status | Code | Message |
|--------|------|---------|
| 400 | `INVALID_CODE` | Invalid short code |
| 404 | `NOT_FOUND` | URL not found |
| 410 | `EXPIRED` | URL has expired |

---

### Get URL Analytics

```http
GET /api/urls/:code/stats?days=30
```

**Query Parameters:**
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `days` | number | 30 | Number of days to analyze |

**Success Response (200):**
```json
{
  "shortCode": "Xk9mQ2",
  "originalUrl": "https://example.com/very-long-url-here",
  "totalClicks": 1547,
  "uniqueVisitors": 892,
  "clicksByDay": [
    { "date": "2025-12-11", "count": 45 },
    { "date": "2025-12-10", "count": 62 },
    { "date": "2025-12-09", "count": 38 }
  ],
  "clicksByCountry": [
    { "country": "US", "count": 523 },
    { "country": "IN", "count": 312 },
    { "country": "GB", "count": 198 }
  ],
  "topReferers": [
    { "referer": "https://twitter.com", "count": 234 },
    { "referer": "https://linkedin.com", "count": 156 }
  ]
}
```

---

### Delete URL

```http
DELETE /api/urls/:code
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "URL deleted"
}
```

**Error Responses:**

| Status | Code | Message |
|--------|------|---------|
| 400 | `INVALID_CODE` | Invalid short code |
| 404 | `NOT_FOUND` | URL not found |

---

### Run Database Migration

```http
POST /api/migrate
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Migration completed"
}
```

> ⚠️ **Note:** This endpoint should be protected in production.

---

## Error Response Format

All error responses follow this format:

```json
{
  "error": true,
  "message": "Human readable error message",
  "code": "ERROR_CODE"
}
```

---

## CORS

All endpoints include CORS headers:

```
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS
Access-Control-Allow-Headers: Content-Type, Authorization
Access-Control-Max-Age: 86400
```

---

## Rate Limiting

- **Limit:** 100 requests per minute per IP
- **Algorithm:** Sliding window
- **Scope:** Per IP address

When rate limited, you'll receive:
```json
{
  "error": true,
  "message": "Rate limit exceeded. Please try again later.",
  "code": "RATE_LIMIT_EXCEEDED"
}
```

---

## Code Examples

### cURL

```bash
# Shorten URL
curl -X POST https://url-shortener.salmondommeti-1634.workers.dev/api/shorten \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com"}'

# With custom alias
curl -X POST https://url-shortener.salmondommeti-1634.workers.dev/api/shorten \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com", "customAlias": "my-link"}'

# Get stats
curl https://url-shortener.salmondommeti-1634.workers.dev/api/urls/Xk9mQ2/stats

# Delete URL
curl -X DELETE https://url-shortener.salmondommeti-1634.workers.dev/api/urls/Xk9mQ2
```

### JavaScript/TypeScript

```typescript
// Shorten URL
const response = await fetch('https://url-shortener.salmondommeti-1634.workers.dev/api/shorten', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    url: 'https://example.com/long-url',
    customAlias: 'my-link',  // optional
    expiresIn: 86400         // optional
  })
});

const data = await response.json();
console.log(data.shortUrl);  // https://url-shortener.../my-link
```

### Python

```python
import requests

# Shorten URL
response = requests.post(
    'https://url-shortener.salmondommeti-1634.workers.dev/api/shorten',
    json={'url': 'https://example.com/long-url'}
)
data = response.json()
print(data['shortUrl'])

# Get stats
stats = requests.get(
    'https://url-shortener.salmondommeti-1634.workers.dev/api/urls/Xk9mQ2/stats'
).json()
print(f"Total clicks: {stats['totalClicks']}")
```

### Go

```go
package main

import (
    "bytes"
    "encoding/json"
    "net/http"
)

func main() {
    payload := map[string]string{"url": "https://example.com"}
    body, _ := json.Marshal(payload)

    resp, _ := http.Post(
        "https://url-shortener.salmondommeti-1634.workers.dev/api/shorten",
        "application/json",
        bytes.NewBuffer(body),
    )
    defer resp.Body.Close()

    var result map[string]interface{}
    json.NewDecoder(resp.Body).Decode(&result)
    println(result["shortUrl"].(string))
}
```
