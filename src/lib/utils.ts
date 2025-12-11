/**
 * Utility Functions
 */

/**
 * Validate URL format
 */
export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Normalize URL (add https if missing, trim whitespace)
 */
export function normalizeUrl(url: string): string {
  let normalized = url.trim();

  // Add protocol if missing
  if (!normalized.match(/^https?:\/\//i)) {
    normalized = `https://${normalized}`;
  }

  return normalized;
}

/**
 * Hash IP address for privacy
 * Uses SHA-256 with a salt for anonymization
 */
export async function hashIp(ip: string, salt: string = ''): Promise<string> {
  const data = new TextEncoder().encode(ip + salt);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Get client IP from request
 */
export function getClientIp(request: Request): string {
  // Cloudflare provides the real IP in CF-Connecting-IP header
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0].trim() ||
    request.headers.get('X-Real-IP') ||
    '0.0.0.0'
  );
}

/**
 * Get geo information from Cloudflare
 */
export function getGeoInfo(request: Request): {
  country?: string;
  city?: string;
  region?: string;
} {
  // Cloudflare provides geo data in cf object
  const cf = (request as unknown as { cf?: CloudflareRequestProperties }).cf;
  return {
    country: cf?.country as string | undefined,
    city: cf?.city as string | undefined,
    region: cf?.region as string | undefined,
  };
}

interface CloudflareRequestProperties {
  country?: string;
  city?: string;
  region?: string;
}

/**
 * Parse user agent for analytics
 */
export function parseUserAgent(ua: string): {
  browser: string;
  os: string;
  device: string;
} {
  const browser = getBrowser(ua);
  const os = getOS(ua);
  const device = getDevice(ua);

  return { browser, os, device };
}

function getBrowser(ua: string): string {
  if (ua.includes('Chrome') && !ua.includes('Edg')) return 'Chrome';
  if (ua.includes('Firefox')) return 'Firefox';
  if (ua.includes('Safari') && !ua.includes('Chrome')) return 'Safari';
  if (ua.includes('Edg')) return 'Edge';
  if (ua.includes('Opera') || ua.includes('OPR')) return 'Opera';
  return 'Other';
}

function getOS(ua: string): string {
  if (ua.includes('Windows')) return 'Windows';
  if (ua.includes('Mac')) return 'macOS';
  if (ua.includes('Linux') && !ua.includes('Android')) return 'Linux';
  if (ua.includes('Android')) return 'Android';
  if (ua.includes('iPhone') || ua.includes('iPad')) return 'iOS';
  return 'Other';
}

function getDevice(ua: string): string {
  if (ua.includes('Mobile') || ua.includes('Android')) return 'Mobile';
  if (ua.includes('Tablet') || ua.includes('iPad')) return 'Tablet';
  return 'Desktop';
}

/**
 * Generate a short, URL-safe hash of a string
 */
export async function shortHash(input: string, length: number = 8): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));

  const CHARSET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let result = '';

  for (let i = 0; i < length; i++) {
    result += CHARSET[hashArray[i] % 62];
  }

  return result;
}

/**
 * Check if URL is potentially malicious
 */
export function isSuspiciousUrl(url: string): boolean {
  const suspicious = [
    // Common phishing patterns
    /login.*\.(?!com|org|net|gov|edu)/i,
    /paypal.*\.(?!com)/i,
    /bank.*\.(?!com|co\.[a-z]{2})/i,
    /apple.*\.(?!com)/i,
    /microsoft.*\.(?!com)/i,
    /google.*\.(?!com)/i,

    // Suspicious TLDs
    /\.(tk|ml|ga|cf|gq)$/i,

    // Too many subdomains
    /(\.[a-z0-9-]+){5,}\./i,

    // IP address URLs
    /https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/i,
  ];

  return suspicious.some((pattern) => pattern.test(url));
}

/**
 * Rate limit key generator
 */
export function getRateLimitKey(
  request: Request,
  type: 'ip' | 'user' = 'ip'
): string {
  if (type === 'user') {
    const auth = request.headers.get('Authorization');
    if (auth) {
      return `user:${auth.substring(0, 32)}`;
    }
  }

  return `ip:${getClientIp(request)}`;
}

/**
 * CORS headers for API responses
 */
export function corsHeaders(origin?: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

/**
 * Create JSON response with proper headers
 */
export function jsonResponse(
  data: unknown,
  status: number = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(),
      ...headers,
    },
  });
}

/**
 * Create error response
 */
export function errorResponse(
  message: string,
  status: number = 400,
  code?: string
): Response {
  return jsonResponse(
    {
      error: true,
      message,
      code: code || `ERR_${status}`,
    },
    status
  );
}

/**
 * Redirect response with caching
 */
export function redirectResponse(
  url: string,
  permanent: boolean = false
): Response {
  return new Response(null, {
    status: permanent ? 301 : 302,
    headers: {
      Location: url,
      'Cache-Control': permanent
        ? 'public, max-age=31536000, immutable'
        : 'no-cache, no-store',
    },
  });
}
