import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

export interface UserProfile {
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  provider: string | null;
  providerSubject: string | null;
  updatedAt: string;
}

interface ProfileRow {
  name: string | null;
  email: string | null;
  avatar_url: string | null;
  provider: string | null;
  provider_subject: string | null;
  updated_at: string;
}

export class ProfileRepository {
  constructor(private readonly db: DatabaseSync) {}

  get(): UserProfile | null {
    const row = this.db.prepare('SELECT * FROM user_profile WHERE id = 1').get() as ProfileRow | undefined;
    if (!row) return null;
    return {
      name: row.name,
      email: row.email,
      avatarUrl: row.avatar_url,
      provider: row.provider,
      providerSubject: row.provider_subject,
      updatedAt: row.updated_at,
    };
  }

  upsert(input: Omit<UserProfile, 'updatedAt'>): UserProfile {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO user_profile (id, name, email, avatar_url, provider, provider_subject, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        avatar_url = excluded.avatar_url,
        provider = excluded.provider,
        provider_subject = excluded.provider_subject,
        updated_at = excluded.updated_at
    `).run(input.name, input.email, input.avatarUrl, input.provider, input.providerSubject, now);
    return this.get()!;
  }

  clear(): void {
    this.db.prepare('DELETE FROM user_profile WHERE id = 1').run();
    this.db.prepare('DELETE FROM auth_sessions').run();
  }

  createSession(): string {
    const token = randomUUID();
    this.db.prepare('INSERT INTO auth_sessions (token, created_at) VALUES (?, ?)').run(token, new Date().toISOString());
    return token;
  }

  hasSession(token: string): boolean {
    const row = this.db.prepare('SELECT token FROM auth_sessions WHERE token = ?').get(token) as { token: string } | undefined;
    return Boolean(row);
  }

  deleteSession(token: string): void {
    this.db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
  }
}
