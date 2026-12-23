import type { DailySummary, MetricKey, OAuthTokens, ProviderId } from '../domain/types.js';

export interface AuthorizationUrlOptions {
  state: string;
  redirectUri: string;
  scopes?: string[];
}

export interface HealthDataProvider {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly supportedMetrics: readonly MetricKey[];

  getAuthorizationUrl(options: AuthorizationUrlOptions): string;
  exchangeAuthorizationCode(code: string, redirectUri: string): Promise<OAuthTokens>;
  refreshAccessToken(refreshToken: string): Promise<OAuthTokens>;
  fetchDailySummary(tokens: OAuthTokens, date: string, timezone: string): Promise<DailySummary>;
  revoke?(tokens: OAuthTokens): Promise<void>;
}
