import type {
  ConnectedAccount,
  CoachAdviceRecord,
  CoachAdviceResponse,
  CoachContext,
  AIProvidersResponse,
  AIProviderStatus,
  CoachChatResponse,
  CoachGoalsResponse,
  CoachMessage,
  DailySummary,
  MeResponse,
  MetricCatalog,
  NotificationRecord,
  ProviderInfo,
  ProviderSetup,
  Rule,
} from './types';

const BASE_URL = import.meta.env.VITE_BACKEND_URL ?? 'http://127.0.0.1:3000';
const SESSION_KEY = 'health-pulse-session';

export function getSessionToken(): string | null {
  return localStorage.getItem(SESSION_KEY);
}
export function setSessionToken(token: string): void {
  localStorage.setItem(SESSION_KEY, token);
}
export function clearSessionToken(): void {
  localStorage.removeItem(SESSION_KEY);
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const session = getSessionToken();
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      ...(session ? { authorization: `Bearer ${session}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as { message?: string };
      if (payload.message) message = payload.message;
    } catch {
      // keep status fallback
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export const api = {
  summary: () => request<DailySummary>('/api/v1/summaries/today'),
  rules: () => request<Rule[]>('/api/v1/rules'),
  notifications: () => request<NotificationRecord[]>('/api/v1/notifications'),
  providers: () => request<ProviderInfo[]>('/api/v1/providers'),
  metrics: () => request<MetricCatalog>('/api/v1/metrics'),
  accounts: () => request<ConnectedAccount[]>('/api/v1/accounts'),
  setup: (provider: string) => request<ProviderSetup>(`/api/v1/providers/${provider}/setup`),
  connectGarmin: (apiKey: string) =>
    request<{ account: ConnectedAccount }>('/api/v1/accounts/garmin/connect', 'POST', { apiKey }),
  disconnect: (provider: string) =>
    request<{ deleted: boolean }>(`/api/v1/accounts/${provider}`, 'DELETE'),
  me: () => request<MeResponse>('/api/v1/me'),
  googleStart: (redirect: string) => request<{ authorizationUrl: string }>(`/api/v1/auth/google/start?redirect=${encodeURIComponent(redirect)}`),
  saveProfile: (name: string, email: string) => request<{ profile: unknown; sessionToken: string }>('/api/v1/me', 'PUT', { name, email }),
  logout: () => request<{ signedOut: boolean }>('/api/v1/auth/logout', 'POST'),
  coachGoals: () => request<CoachGoalsResponse>('/api/v1/coach/goals'),
  setCoachGoals: (goals: string[]) => request<{ goals: string[]; updatedAt: string }>('/api/v1/coach/goals', 'PUT', { goals }),
  coachContext: () => request<CoachContext>('/api/v1/coach/context'),
  coachHistory: () => request<{ history: CoachAdviceRecord[] }>('/api/v1/coach/advice'),
  askCoach: (question?: string) => request<CoachAdviceResponse>('/api/v1/coach/advice', 'POST', question ? { question } : {}),
  coachMessages: () => request<{ messages: CoachMessage[] }>('/api/v1/coach/messages'),
  chat: (message: string, provider?: 'gemini' | 'openai') => request<CoachChatResponse>('/api/v1/coach/chat', 'POST', provider ? { message, provider } : { message }),
  clearCoachChat: () => request<{ cleared: boolean }>('/api/v1/coach/messages', 'DELETE'),
  aiProviders: () => request<AIProvidersResponse>('/api/v1/settings/ai-providers'),
  saveAIKey: (provider: 'gemini' | 'openai', apiKey: string, model?: string) =>
    request<{ provider: AIProviderStatus }>(`/api/v1/settings/ai-providers/${provider}`, 'PUT', { apiKey, model }),
  removeAIKey: (provider: 'gemini' | 'openai') =>
    request<{ removed: boolean; providers: AIProviderStatus[] }>(`/api/v1/settings/ai-providers/${provider}`, 'DELETE'),
};
