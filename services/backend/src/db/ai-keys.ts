import type { DatabaseSync } from 'node:sqlite';
import type { TokenCipher } from '../crypto.js';

export type AIProvider = 'gemini' | 'openai';

export interface AIProviderSpec {
  id: AIProvider;
  label: string;
  baseUrl: string;
  defaultModel: string;
  keyPageUrl: string;
  keyHintPrefix: string;
}

export const AI_PROVIDERS: readonly AIProviderSpec[] = [
  {
    id: 'gemini',
    label: 'Google Gemini (AI Studio)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-3.5-flash-lite',
    keyPageUrl: 'https://aistudio.google.com/apikey',
    keyHintPrefix: 'AIza',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    keyPageUrl: 'https://platform.openai.com/api-keys',
    keyHintPrefix: 'sk-',
  },
];

export function getProviderSpec(id: string): AIProviderSpec | undefined {
  return AI_PROVIDERS.find((p) => p.id === id);
}

export interface StoredAIKey {
  provider: AIProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
  updatedAt: string;
}

export interface AIKeyStatus {
  provider: AIProvider;
  label: string;
  configured: boolean;
  model: string;
  defaultModel: string;
  baseUrl: string;
  keyPageUrl: string;
  keyHint: string | null;
  updatedAt: string | null;
}

interface Row {
  provider: string;
  encrypted_key: string;
  model: string;
  updated_at: string;
}

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export class AIKeyRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly cipher: TokenCipher,
  ) {}

  get(owner: string, provider: AIProvider): StoredAIKey | null {
    const row = this.db.prepare('SELECT * FROM user_ai_keys WHERE owner = ? AND provider = ?')
      .get(owner, provider) as unknown as Row | undefined;
    if (!row) return null;
    const spec = getProviderSpec(row.provider);
    if (!spec) return null;
    return {
      provider: spec.id,
      apiKey: this.cipher.decrypt(row.encrypted_key),
      model: row.model || spec.defaultModel,
      baseUrl: spec.baseUrl,
      updatedAt: row.updated_at,
    };
  }

  save(owner: string, provider: AIProvider, apiKey: string, model?: string): AIKeyStatus {
    const spec = getProviderSpec(provider);
    if (!spec) throw new Error('Unsupported AI provider');
    const cleanKey = apiKey.trim();
    const cleanModel = (model?.trim() || spec.defaultModel).slice(0, 80);
    const now = new Date().toISOString();
    const encrypted = this.cipher.encrypt(cleanKey);
    this.db.prepare(`
      INSERT INTO user_ai_keys (owner, provider, encrypted_key, model, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(owner, provider) DO UPDATE SET
        encrypted_key = excluded.encrypted_key,
        model = excluded.model,
        updated_at = excluded.updated_at
    `).run(owner, provider, encrypted, cleanModel, now);
    return this.status(owner).find((s) => s.provider === provider)!;
  }

  delete(owner: string, provider: AIProvider): boolean {
    const info = this.db.prepare('DELETE FROM user_ai_keys WHERE owner = ? AND provider = ?').run(owner, provider);
    return Number(info.changes) > 0;
  }

  status(owner: string): AIKeyStatus[] {
    const rows = this.db.prepare('SELECT * FROM user_ai_keys WHERE owner = ?').all(owner) as unknown as Row[];
    const byProvider = new Map(rows.map((r) => [r.provider, r]));
    return AI_PROVIDERS.map((spec) => {
      const row = byProvider.get(spec.id);
      let keyHint: string | null = null;
      if (row) {
        try { keyHint = maskKey(this.cipher.decrypt(row.encrypted_key)); } catch { keyHint = null; }
      }
      return {
        provider: spec.id,
        label: spec.label,
        configured: Boolean(keyHint),
        model: row?.model || spec.defaultModel,
        defaultModel: spec.defaultModel,
        baseUrl: spec.baseUrl,
        keyPageUrl: spec.keyPageUrl,
        keyHint,
        updatedAt: row?.updated_at ?? null,
      };
    });
  }
}
