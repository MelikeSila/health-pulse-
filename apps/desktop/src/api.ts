import type {
  ConnectedAccount,
  DailySummary,
  MetricCatalog,
  NotificationRecord,
  ProviderInfo,
  ProviderSetup,
  Rule,
} from './types';

const BASE_URL = import.meta.env.VITE_BACKEND_URL ?? 'http://127.0.0.1:3000';

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      accept: 'application/json',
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
};
