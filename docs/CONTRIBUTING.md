# Contributing Guide

Thank you for your interest in contributing to the URL Shortener project!

---

## Getting Started

### Prerequisites

- Node.js 20+
- npm or pnpm
- Git
- Cloudflare account (for deployment)
- Upstash account (for Redis)
- Turso account (for database)

### Local Development Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/url-shortener.git
   cd url-shortener
   ```

2. **Install dependencies**
   ```bash
   npm install
   cd frontend && npm install && cd ..
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .dev.vars
   # Edit .dev.vars with your credentials
   ```

4. **Run locally**
   ```bash
   # Terminal 1: Backend
   npm run dev

   # Terminal 2: Frontend
   cd frontend && npm run dev
   ```

5. **Run database migration**
   ```bash
   curl -X POST http://localhost:8787/api/migrate
   ```

---

## Project Structure

```
url-shortener/
├── src/                    # Backend (Cloudflare Workers)
│   ├── index.ts            # Main entry & routes
│   └── lib/                # Core libraries
│       ├── base62.ts       # ID generation
│       ├── cache.ts        # Redis operations
│       ├── db.ts           # Database operations
│       └── utils.ts        # Helpers
├── frontend/               # Frontend (Next.js)
│   └── src/app/            # App router pages
├── docs/                   # Documentation
├── scripts/                # Utility scripts
└── tests/                  # Test files
```

---

## Development Workflow

### 1. Create a Branch

```bash
git checkout -b feature/your-feature-name
# or
git checkout -b fix/bug-description
```

### 2. Make Changes

- Follow the existing code style
- Add comments for complex logic
- Update documentation if needed

### 3. Test Your Changes

```bash
# Run type checking
npx tsc --noEmit

# Test locally
npm run dev
```

### 4. Commit Your Changes

Follow conventional commits:

```bash
git commit -m "feat: add QR code generation"
git commit -m "fix: handle expired URLs correctly"
git commit -m "docs: update API reference"
git commit -m "refactor: simplify cache logic"
```

**Commit Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation only
- `refactor`: Code change that neither fixes a bug nor adds a feature
- `test`: Adding tests
- `chore`: Maintenance tasks

### 5. Push and Create PR

```bash
git push origin feature/your-feature-name
```

Then create a Pull Request on GitHub.

---

## Code Style Guide

### TypeScript

```typescript
// Use explicit types
function shortenUrl(url: string): Promise<ShortUrl> { ... }

// Use interfaces for objects
interface UrlRecord {
  id: string;
  shortCode: string;
  originalUrl: string;
}

// Use const for constants
const MAX_ALIAS_LENGTH = 20;

// Use async/await over .then()
const result = await db.execute(query);
```

### Naming Conventions

```typescript
// Variables: camelCase
const shortCode = 'abc123';

// Functions: camelCase
function generateRandomId() { ... }

// Interfaces/Types: PascalCase
interface UrlRecord { ... }

// Constants: UPPER_SNAKE_CASE
const MAX_URL_LENGTH = 2048;

// Files: kebab-case
// base62.ts, rate-limiter.ts
```

### Error Handling

```typescript
// Always handle errors explicitly
try {
  await db.execute(query);
} catch (error) {
  console.error('Database error:', error);
  return errorResponse('Database error', 500);
}

// Use typed errors when possible
if (!isValidUrl(url)) {
  return errorResponse('Invalid URL format', 400, 'INVALID_URL');
}
```

---

## Adding New Features

### 1. New API Endpoint

1. Add route handler in `src/index.ts`
2. Add types if needed
3. Update `docs/API_REFERENCE.md`
4. Add tests

Example:
```typescript
// src/index.ts
app.get('/api/urls/:code/qr', async (c) => {
  const shortCode = c.req.param('code');
  // Generate QR code
  return new Response(qrCodeBuffer, {
    headers: { 'Content-Type': 'image/png' }
  });
});
```

### 2. New Library Function

1. Add function in appropriate `src/lib/*.ts` file
2. Export from the file
3. Add JSDoc comments
4. Add tests

Example:
```typescript
// src/lib/utils.ts

/**
 * Generate QR code for a URL
 * @param url - The URL to encode
 * @param size - Size in pixels (default: 200)
 * @returns PNG buffer
 */
export async function generateQrCode(
  url: string,
  size: number = 200
): Promise<ArrayBuffer> {
  // Implementation
}
```

### 3. New Frontend Feature

1. Add component in `frontend/src/app/`
2. Update styles if needed
3. Test responsive design

---

## Testing

### Manual Testing Checklist

- [ ] URL shortening works
- [ ] Custom aliases work
- [ ] Invalid URLs are rejected
- [ ] Rate limiting works
- [ ] Redirects work
- [ ] Analytics are tracked
- [ ] Expired URLs return 410
- [ ] Frontend displays correctly on mobile

### API Testing with cURL

```bash
# Test shortening
curl -X POST http://localhost:8787/api/shorten \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com"}'

# Test redirect
curl -I http://localhost:8787/abc123

# Test stats
curl http://localhost:8787/api/urls/abc123/stats
```

---

## Documentation

### When to Update Docs

- New API endpoints → Update `docs/API_REFERENCE.md`
- Architecture changes → Update `docs/ARCHITECTURE.md`
- New code patterns → Update `docs/CODE_WALKTHROUGH.md`
- New deployment steps → Update `DEPLOYMENT_GUIDE.md`

### Documentation Style

- Use clear, concise language
- Include code examples
- Add diagrams for complex flows
- Keep README.md high-level

---

## Pull Request Guidelines

### PR Title

Use conventional commit format:
```
feat: add QR code generation for short URLs
fix: handle edge case in URL validation
docs: add API examples for Python
```

### PR Description Template

```markdown
## Description
Brief description of changes

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Documentation
- [ ] Refactoring

## Testing
- [ ] Tested locally
- [ ] Added/updated tests

## Screenshots (if UI changes)
[Add screenshots]

## Checklist
- [ ] Code follows project style
- [ ] Documentation updated
- [ ] No console errors
```

---

## Need Help?

- Check existing issues and PRs
- Open a new issue for questions
- Tag maintainers for review

---

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
