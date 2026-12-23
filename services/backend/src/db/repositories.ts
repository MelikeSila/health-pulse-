import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  ConnectedAccount,
  DailySummary,
  MetricKey,
  MetricValue,
  NotificationChannel,
  NotificationRecord,
  NotificationStatus,
  OAuthTokens,
  ProviderId,
  Rule,
  Trigger,
} from '@health-pulse/core';
import type { TokenCipher } from '../crypto.js';

interface AccountRow {
  id: string;
  provider: string;
  display_name: string | null;
  encrypted_tokens: string;
  status: string;
  connected_at: string;
  updated_at: string;
}

interface SummaryRow {
  date: string;
  timezone: string;
  source: string;
  metrics_json: string;
  synced_at: string;
}

interface RuleRow {
  id: string;
  name: string;
  enabled: number;
  trigger_json: string;
  title: string;
  message: string;
  channels_json: string;
  cooldown_minutes: number;
  last_fired_at: string | null;
  created_at: string;
  updated_at: string;
}

interface NotificationRow {
  id: string;
  rule_id: string | null;
  title: string;
  body: string;
  channels_json: string;
  status: string;
  created_at: string;
  sent_at: string | null;
  error: string | null;
}

function parseJson<T>(raw: string): T {
  return JSON.parse(raw) as T;
}

export class AccountRepository {
  constructor(private readonly db: DatabaseSync, private readonly cipher: TokenCipher) {}

  upsert(provider: ProviderId, tokens: OAuthTokens, displayName?: string): ConnectedAccount {
    const now = new Date().toISOString();
    const existing = this.getByProvider(provider);
    const id = existing?.id ?? randomUUID();
    const encrypted = this.cipher.encrypt(JSON.stringify(tokens));
    this.db.prepare(`
      INSERT INTO connected_accounts (id, provider, display_name, encrypted_tokens, status, connected_at, updated_at)
      VALUES (?, ?, ?, ?, 'connected', ?, ?)
      ON CONFLICT(provider) DO UPDATE SET
        display_name = excluded.display_name,
        encrypted_tokens = excluded.encrypted_tokens,
        status = 'connected',
        updated_at = excluded.updated_at
    `).run(id, provider, displayName ?? existing?.displayName ?? null, encrypted, now, now);
    return this.getById(id)!;
  }

  setStatus(id: string, status: ConnectedAccount['status']): void {
    this.db.prepare('UPDATE connected_accounts SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, new Date().toISOString(), id);
  }

  getById(id: string): ConnectedAccount | null {
    const row = this.db.prepare('SELECT * FROM connected_accounts WHERE id = ?').get(id) as AccountRow | undefined;
    return row ? this.toPublic(row) : null;
  }

  getByProvider(provider: ProviderId): ConnectedAccount | null {
    const row = this.db.prepare('SELECT * FROM connected_accounts WHERE provider = ?').get(provider) as AccountRow | undefined;
    return row ? this.toPublic(row) : null;
  }

  list(): ConnectedAccount[] {
    const rows = this.db.prepare('SELECT * FROM connected_accounts ORDER BY connected_at DESC').all() as unknown as AccountRow[];
    return rows.map((r) => this.toPublic(r));
  }

  getTokensByProvider(provider: ProviderId): OAuthTokens | null {
    const row = this.db.prepare('SELECT encrypted_tokens FROM connected_accounts WHERE provider = ?')
      .get(provider) as { encrypted_tokens: string } | undefined;
    return row ? parseJson<OAuthTokens>(this.cipher.decrypt(row.encrypted_tokens)) : null;
  }

  delete(provider: ProviderId): boolean {
    return this.db.prepare('DELETE FROM connected_accounts WHERE provider = ?').run(provider).changes > 0;
  }

  private toPublic(row: AccountRow): ConnectedAccount {
    return {
      id: row.id,
      provider: row.provider,
      displayName: row.display_name ?? undefined,
      status: row.status as ConnectedAccount['status'],
      connectedAt: row.connected_at,
    };
  }
}

export class DailySummaryRepository {
  constructor(private readonly db: DatabaseSync) {}

  upsert(summary: DailySummary, source: ProviderId): void {
    this.db.prepare(`
      INSERT INTO daily_summaries (date, timezone, source, metrics_json, synced_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(date, source) DO UPDATE SET
        timezone = excluded.timezone,
        metrics_json = excluded.metrics_json,
        synced_at = excluded.synced_at
    `).run(summary.date, summary.timezone, source, JSON.stringify(summary.metrics), new Date().toISOString());
  }

  getMerged(date: string, timezone: string): DailySummary | null {
    const rows = this.db.prepare('SELECT * FROM daily_summaries WHERE date = ? ORDER BY synced_at ASC')
      .all(date) as unknown as SummaryRow[];
    if (rows.length === 0) return null;

    const metrics: Partial<Record<MetricKey, MetricValue>> = {};
    const sources: ProviderId[] = [];
    for (const row of rows) {
      if (!sources.includes(row.source)) sources.push(row.source);
      Object.assign(metrics, parseJson<Partial<Record<MetricKey, MetricValue>>>(row.metrics_json));
    }
    return { date, timezone, metrics, sources };
  }
}

export class RulesRepository {
  constructor(private readonly db: DatabaseSync) {}

  create(input: Omit<Rule, 'id' | 'createdAt' | 'updatedAt' | 'lastFiredAt'>): Rule {
    const now = new Date().toISOString();
    const id = randomUUID();
    this.db.prepare(`
      INSERT INTO rules (id, name, enabled, trigger_json, title, message, channels_json, cooldown_minutes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      input.name,
      input.enabled ? 1 : 0,
      JSON.stringify(input.trigger),
      input.title,
      input.message,
      JSON.stringify(input.channels),
      input.cooldownMinutes,
      now,
      now,
    );
    return this.getById(id)!;
  }

  update(id: string, patch: Partial<Omit<Rule, 'id' | 'createdAt' | 'updatedAt' | 'lastFiredAt'>>): Rule | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    const merged: Rule = { ...existing, ...patch, updatedAt: now };
    this.db.prepare(`
      UPDATE rules SET name = ?, enabled = ?, trigger_json = ?, title = ?, message = ?,
        channels_json = ?, cooldown_minutes = ?, updated_at = ? WHERE id = ?
    `).run(
      merged.name,
      merged.enabled ? 1 : 0,
      JSON.stringify(merged.trigger),
      merged.title,
      merged.message,
      JSON.stringify(merged.channels),
      merged.cooldownMinutes,
      now,
      id,
    );
    return this.getById(id);
  }

  setLastFiredAt(id: string, timestamp: string): void {
    this.db.prepare('UPDATE rules SET last_fired_at = ? WHERE id = ?').run(timestamp, id);
  }

  getById(id: string): Rule | null {
    const row = this.db.prepare('SELECT * FROM rules WHERE id = ?').get(id) as RuleRow | undefined;
    return row ? this.toDomain(row) : null;
  }

  list(): Rule[] {
    const rows = this.db.prepare('SELECT * FROM rules ORDER BY created_at ASC').all() as unknown as RuleRow[];
    return rows.map((r) => this.toDomain(r));
  }

  delete(id: string): boolean {
    return this.db.prepare('DELETE FROM rules WHERE id = ?').run(id).changes > 0;
  }

  private toDomain(row: RuleRow): Rule {
    return {
      id: row.id,
      name: row.name,
      enabled: row.enabled === 1,
      trigger: parseJson<Trigger>(row.trigger_json),
      title: row.title,
      message: row.message,
      channels: parseJson<NotificationChannel[]>(row.channels_json),
      cooldownMinutes: row.cooldown_minutes,
      lastFiredAt: row.last_fired_at ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}

export class NotificationRepository {
  constructor(private readonly db: DatabaseSync) {}

  create(input: Omit<NotificationRecord, 'id' | 'status' | 'createdAt'>): NotificationRecord {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO notifications (id, rule_id, title, body, channels_json, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?)
    `).run(id, input.ruleId, input.title, input.body, JSON.stringify(input.channels), now);
    return this.getById(id)!;
  }

  markSent(id: string): void {
    this.db.prepare("UPDATE notifications SET status = 'sent', sent_at = ? WHERE id = ?")
      .run(new Date().toISOString(), id);
  }

  markFailed(id: string, error: string): void {
    this.db.prepare("UPDATE notifications SET status = 'failed', error = ? WHERE id = ?")
      .run(error, id);
  }

  getById(id: string): NotificationRecord | null {
    const row = this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(id) as NotificationRow | undefined;
    return row ? this.toDomain(row) : null;
  }

  list(limit = 100): NotificationRecord[] {
    const rows = this.db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT ?')
      .all(limit) as unknown as NotificationRow[];
    return rows.map((r) => this.toDomain(r));
  }

  private toDomain(row: NotificationRow): NotificationRecord {
    return {
      id: row.id,
      ruleId: row.rule_id ?? '',
      title: row.title,
      body: row.body,
      channels: parseJson<NotificationChannel[]>(row.channels_json),
      status: row.status as NotificationStatus,
      createdAt: row.created_at,
      sentAt: row.sent_at ?? undefined,
      error: row.error ?? undefined,
    };
  }
}
