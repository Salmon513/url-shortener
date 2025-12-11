/**
 * Turso Database Layer
 *
 * Handles persistent storage for URLs and analytics.
 * Turso is edge-optimized SQLite - perfect for read-heavy workloads.
 */

import { createClient, Client } from '@libsql/client/web';

export interface UrlRecord {
  id: string;
  short_code: string;
  original_url: string;
  created_at: string;
  expires_at: string | null;
  click_count: number;
  user_id: string | null;
  custom_alias: boolean;
  is_active: boolean;
}

export interface ClickRecord {
  id: string;
  short_code: string;
  clicked_at: string;
  ip_hash: string;
  user_agent: string;
  referer: string | null;
  country: string | null;
  city: string | null;
}

export interface Env {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
}

export function createDbClient(env: Env): Client {
  return createClient({
    url: env.TURSO_DATABASE_URL,
    authToken: env.TURSO_AUTH_TOKEN,
  });
}

/**
 * URL Operations
 */
export async function createUrl(
  db: Client,
  shortCode: string,
  originalUrl: string,
  options?: {
    expiresAt?: Date;
    userId?: string;
    customAlias?: boolean;
  }
): Promise<UrlRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const expiresAt = options?.expiresAt?.toISOString() ?? null;

  await db.execute({
    sql: `
      INSERT INTO urls (id, short_code, original_url, created_at, expires_at, user_id, custom_alias, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `,
    args: [
      id,
      shortCode,
      originalUrl,
      now,
      expiresAt,
      options?.userId ?? null,
      options?.customAlias ? 1 : 0,
    ],
  });

  return {
    id,
    short_code: shortCode,
    original_url: originalUrl,
    created_at: now,
    expires_at: expiresAt,
    click_count: 0,
    user_id: options?.userId ?? null,
    custom_alias: options?.customAlias ?? false,
    is_active: true,
  };
}

export async function getUrlByShortCode(
  db: Client,
  shortCode: string
): Promise<UrlRecord | null> {
  const result = await db.execute({
    sql: `
      SELECT id, short_code, original_url, created_at, expires_at, click_count, user_id, custom_alias, is_active
      FROM urls
      WHERE short_code = ? AND is_active = 1
    `,
    args: [shortCode],
  });

  if (result.rows.length === 0) return null;

  const row = result.rows[0];
  return {
    id: row.id as string,
    short_code: row.short_code as string,
    original_url: row.original_url as string,
    created_at: row.created_at as string,
    expires_at: row.expires_at as string | null,
    click_count: row.click_count as number,
    user_id: row.user_id as string | null,
    custom_alias: Boolean(row.custom_alias),
    is_active: Boolean(row.is_active),
  };
}

export async function shortCodeExists(
  db: Client,
  shortCode: string
): Promise<boolean> {
  const result = await db.execute({
    sql: 'SELECT 1 FROM urls WHERE short_code = ? LIMIT 1',
    args: [shortCode],
  });
  return result.rows.length > 0;
}

export async function incrementClickCount(
  db: Client,
  shortCode: string
): Promise<void> {
  await db.execute({
    sql: 'UPDATE urls SET click_count = click_count + 1 WHERE short_code = ?',
    args: [shortCode],
  });
}

export async function deleteUrl(
  db: Client,
  shortCode: string,
  userId?: string
): Promise<boolean> {
  const sql = userId
    ? 'UPDATE urls SET is_active = 0 WHERE short_code = ? AND user_id = ?'
    : 'UPDATE urls SET is_active = 0 WHERE short_code = ?';

  const args = userId ? [shortCode, userId] : [shortCode];

  const result = await db.execute({ sql, args });
  return result.rowsAffected > 0;
}

export async function getUrlsByUser(
  db: Client,
  userId: string,
  limit: number = 50,
  offset: number = 0
): Promise<UrlRecord[]> {
  const result = await db.execute({
    sql: `
      SELECT id, short_code, original_url, created_at, expires_at, click_count, user_id, custom_alias, is_active
      FROM urls
      WHERE user_id = ? AND is_active = 1
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `,
    args: [userId, limit, offset],
  });

  return result.rows.map((row) => ({
    id: row.id as string,
    short_code: row.short_code as string,
    original_url: row.original_url as string,
    created_at: row.created_at as string,
    expires_at: row.expires_at as string | null,
    click_count: row.click_count as number,
    user_id: row.user_id as string | null,
    custom_alias: Boolean(row.custom_alias),
    is_active: Boolean(row.is_active),
  }));
}

/**
 * Analytics Operations
 */
export async function recordClick(
  db: Client,
  shortCode: string,
  metadata: {
    ipHash: string;
    userAgent: string;
    referer?: string;
    country?: string;
    city?: string;
  }
): Promise<void> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.execute({
    sql: `
      INSERT INTO clicks (id, short_code, clicked_at, ip_hash, user_agent, referer, country, city)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      id,
      shortCode,
      now,
      metadata.ipHash,
      metadata.userAgent,
      metadata.referer ?? null,
      metadata.country ?? null,
      metadata.city ?? null,
    ],
  });
}

export async function getClickStats(
  db: Client,
  shortCode: string,
  days: number = 30
): Promise<{
  totalClicks: number;
  uniqueVisitors: number;
  clicksByDay: { date: string; count: number }[];
  clicksByCountry: { country: string; count: number }[];
  topReferers: { referer: string; count: number }[];
}> {
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceStr = since.toISOString();

  // Total clicks and unique visitors
  const statsResult = await db.execute({
    sql: `
      SELECT
        COUNT(*) as total_clicks,
        COUNT(DISTINCT ip_hash) as unique_visitors
      FROM clicks
      WHERE short_code = ? AND clicked_at >= ?
    `,
    args: [shortCode, sinceStr],
  });

  // Clicks by day
  const byDayResult = await db.execute({
    sql: `
      SELECT DATE(clicked_at) as date, COUNT(*) as count
      FROM clicks
      WHERE short_code = ? AND clicked_at >= ?
      GROUP BY DATE(clicked_at)
      ORDER BY date DESC
    `,
    args: [shortCode, sinceStr],
  });

  // Clicks by country
  const byCountryResult = await db.execute({
    sql: `
      SELECT country, COUNT(*) as count
      FROM clicks
      WHERE short_code = ? AND clicked_at >= ? AND country IS NOT NULL
      GROUP BY country
      ORDER BY count DESC
      LIMIT 10
    `,
    args: [shortCode, sinceStr],
  });

  // Top referers
  const refererResult = await db.execute({
    sql: `
      SELECT referer, COUNT(*) as count
      FROM clicks
      WHERE short_code = ? AND clicked_at >= ? AND referer IS NOT NULL
      GROUP BY referer
      ORDER BY count DESC
      LIMIT 10
    `,
    args: [shortCode, sinceStr],
  });

  const stats = statsResult.rows[0];

  return {
    totalClicks: (stats?.total_clicks as number) ?? 0,
    uniqueVisitors: (stats?.unique_visitors as number) ?? 0,
    clicksByDay: byDayResult.rows.map((r) => ({
      date: r.date as string,
      count: r.count as number,
    })),
    clicksByCountry: byCountryResult.rows.map((r) => ({
      country: r.country as string,
      count: r.count as number,
    })),
    topReferers: refererResult.rows.map((r) => ({
      referer: r.referer as string,
      count: r.count as number,
    })),
  };
}

/**
 * Database Schema Migration
 */
export async function migrate(db: Client): Promise<void> {
  await db.executeMultiple(`
    -- URLs table
    CREATE TABLE IF NOT EXISTS urls (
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

    CREATE INDEX IF NOT EXISTS idx_urls_short_code ON urls(short_code);
    CREATE INDEX IF NOT EXISTS idx_urls_user_id ON urls(user_id);
    CREATE INDEX IF NOT EXISTS idx_urls_created_at ON urls(created_at);

    -- Clicks table for analytics
    CREATE TABLE IF NOT EXISTS clicks (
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

    CREATE INDEX IF NOT EXISTS idx_clicks_short_code ON clicks(short_code);
    CREATE INDEX IF NOT EXISTS idx_clicks_clicked_at ON clicks(clicked_at);
    CREATE INDEX IF NOT EXISTS idx_clicks_country ON clicks(country);

    -- Counter table for sequential ID generation
    CREATE TABLE IF NOT EXISTS counters (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL DEFAULT 0
    );

    INSERT OR IGNORE INTO counters (name, value) VALUES ('url_counter', 0);
  `);
}

/**
 * Get and increment counter atomically
 */
export async function getNextCounter(
  db: Client,
  name: string = 'url_counter'
): Promise<bigint> {
  const result = await db.execute({
    sql: `
      UPDATE counters SET value = value + 1 WHERE name = ?
      RETURNING value
    `,
    args: [name],
  });

  return BigInt(result.rows[0].value as number);
}
