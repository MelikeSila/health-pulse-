import { DatabaseSync } from 'node:sqlite';

export function openDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS connected_accounts (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      display_name TEXT,
      encrypted_tokens TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'connected',
      connected_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(provider)
    );

    CREATE TABLE IF NOT EXISTS daily_summaries (
      date TEXT NOT NULL,
      timezone TEXT NOT NULL,
      source TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      synced_at TEXT NOT NULL,
      PRIMARY KEY (date, source)
    );

    CREATE TABLE IF NOT EXISTS rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      trigger_json TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      channels_json TEXT NOT NULL,
      cooldown_minutes INTEGER NOT NULL DEFAULT 60,
      last_fired_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      rule_id TEXT REFERENCES rules(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      channels_json TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sent_at TEXT,
      error TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_summaries_date ON daily_summaries(date);

    CREATE TABLE IF NOT EXISTS user_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT,
      email TEXT,
      avatar_url TEXT,
      provider TEXT,
      provider_subject TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coach_preferences (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      goals_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coach_history (
      id TEXT PRIMARY KEY,
      goals_json TEXT NOT NULL,
      mode TEXT NOT NULL,
      advice TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coach_messages (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      mode TEXT,
      provider TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_coach_messages_created ON coach_messages(created_at);

    CREATE TABLE IF NOT EXISTS user_ai_keys (
      owner TEXT NOT NULL,
      provider TEXT NOT NULL,
      encrypted_key TEXT NOT NULL,
      model TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (owner, provider)
    );
  `);
  try { db.exec('ALTER TABLE coach_messages ADD COLUMN provider TEXT'); } catch {}
}
