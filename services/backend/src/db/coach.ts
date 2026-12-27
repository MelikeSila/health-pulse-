import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

export type FitnessGoal =
  | 'lose_weight'
  | 'gain_muscle'
  | 'recomposition'
  | 'endurance'
  | 'general_health';

export const FITNESS_GOALS: readonly { id: FitnessGoal; label: string; description: string }[] = [
  { id: 'lose_weight', label: 'Kilo vermek', description: 'Yağ kaybı ve kalori açığı' },
  { id: 'gain_muscle', label: 'Kas kazanmak', description: 'Direnç antrenmanı ve kas büyümesi' },
  { id: 'recomposition', label: 'Kilo verirken kas kazanmak', description: 'Yağ kaybı + kas koruma/kazanım' },
  { id: 'endurance', label: 'Dayanıklılık / performans', description: 'Koşu, bisiklet, kardiyo kapasitesi' },
  { id: 'general_health', label: 'Genel sağlık / aktif kalmak', description: 'Düzenli hareket ve dengeli rutin' },
];

export interface CoachPreferences {
  goals: FitnessGoal[];
  updatedAt: string;
}

export interface CoachAdviceRecord {
  id: string;
  goals: FitnessGoal[];
  mode: 'ai' | 'local';
  advice: string;
  createdAt: string;
}

export interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode: 'ai' | 'local' | null;
  provider: 'gemini' | 'openai' | null;
  createdAt: string;
}

interface PrefRow { goals_json: string; updated_at: string }
interface HistoryRow { id: string; goals_json: string; mode: string; advice: string; created_at: string }
interface MessageRow { id: string; role: string; content: string; mode: string | null; provider: string | null; created_at: string }

export class CoachRepository {
  constructor(private readonly db: DatabaseSync) {}

  getPreferences(): CoachPreferences {
    const row = this.db.prepare('SELECT * FROM coach_preferences WHERE id = 1').get() as PrefRow | undefined;
    if (!row) return { goals: [], updatedAt: '' };
    return { goals: JSON.parse(row.goals_json) as FitnessGoal[], updatedAt: row.updated_at };
  }

  setPreferences(goals: FitnessGoal[]): CoachPreferences {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO coach_preferences (id, goals_json, updated_at) VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET goals_json = excluded.goals_json, updated_at = excluded.updated_at
    `).run(JSON.stringify(goals), now);
    return { goals, updatedAt: now };
  }

  addAdvice(goals: FitnessGoal[], mode: 'ai' | 'local', advice: string): CoachAdviceRecord {
    const now = new Date().toISOString();
    const id = randomUUID();
    this.db.prepare('INSERT INTO coach_history (id, goals_json, mode, advice, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, JSON.stringify(goals), mode, advice, now);
    return { id, goals, mode, advice, createdAt: now };
  }

  listAdvice(limit = 20): CoachAdviceRecord[] {
    const rows = this.db.prepare('SELECT * FROM coach_history ORDER BY created_at DESC LIMIT ?')
      .all(limit) as unknown as HistoryRow[];
    return rows.map((r) => ({
      id: r.id,
      goals: JSON.parse(r.goals_json) as FitnessGoal[],
      mode: r.mode as 'ai' | 'local',
      advice: r.advice,
      createdAt: r.created_at,
    }));
  }

  addMessage(
    role: 'user' | 'assistant',
    content: string,
    mode: 'ai' | 'local' | null = null,
    provider: 'gemini' | 'openai' | null = null,
  ): CoachMessage {
    const now = new Date().toISOString();
    const id = randomUUID();
    this.db.prepare('INSERT INTO coach_messages (id, role, content, mode, provider, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, role, content, mode, provider, now);
    return { id, role, content, mode, provider, createdAt: now };
  }

  listMessages(limit = 100): CoachMessage[] {
    const rows = this.db.prepare('SELECT * FROM (SELECT * FROM coach_messages ORDER BY created_at DESC, id DESC LIMIT ?) ORDER BY created_at ASC, id ASC')
      .all(limit) as unknown as MessageRow[];
    return rows.map((r) => ({
      id: r.id,
      role: r.role as 'user' | 'assistant',
      content: r.content,
      mode: (r.mode as 'ai' | 'local' | null) ?? null,
      provider: (r.provider as 'gemini' | 'openai' | null) ?? null,
      createdAt: r.created_at,
    }));
  }

  clearMessages(): void {
    this.db.prepare('DELETE FROM coach_messages').run();
  }

  deleteMessage(id: string): void {
    this.db.prepare('DELETE FROM coach_messages WHERE id = ?').run(id);
  }
}
