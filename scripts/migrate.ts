/**
 * Database Migration Script
 *
 * Run with: npx tsx scripts/migrate.ts
 */

import { createClient } from '@libsql/client';
import * as dotenv from 'dotenv';

dotenv.config();

async function migrate() {
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;

  if (!url || !authToken) {
    console.error('Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN');
    process.exit(1);
  }

  const db = createClient({ url, authToken });

  console.log('Running migrations...');

  try {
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

    console.log('Migrations completed successfully!');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

migrate();
