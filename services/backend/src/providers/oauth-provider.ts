import type {
  DailySummary,
  HealthDataProvider,
  MetricKey,
  OAuthTokens,
} from '@health-pulse/core';
import type { ProviderEndpointConfig } from '../config.js';

export type SummaryFetcher = (tokens: OAuthTokens, date: string, timezone: string) => Promise<DailySummary>;

export class OAuthHealthProvider implements HealthDataProvider {
  constructor(
    public readonly id: string,
    public readonly displayName: string,
    public readonly supportedMetrics: readonly MetricKey[],
    private readonly config: ProviderEndpointConfig,
    private readonly fetchSummary: SummaryFetcher,
  ) {}

  getAuthorizationUrl(options: { state: string; redirectUri: string; scopes?: string[] }): string {
    if (!this.config.authorizationUrl) {
      throw new Error(`Authorization URL is not configured for ${this.id}`);
    }
    const url = new URL(this.config.authorizationUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('redirect_uri', options.redirectUri || this.config.redirectUri);
    url.searchParams.set('state', options.state);
    const scopes = options.scopes ?? this.config.scopes;
    if (scopes.length > 0) url.searchParams.set('scope', scopes.join(' '));
    return url.toString();
  }

  async exchangeAuthorizationCode(code: string, redirectUri: string): Promise<OAuthTokens> {
    return this.requestTokens({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    });
  }

  async refreshAccessToken(refreshToken: string): Promise<OAuthTokens> {
    return this.requestTokens({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    });
  }

  fetchDailySummary(tokens: OAuthTokens, date: string, timezone: string): Promise<DailySummary> {
    return this.fetchSummary(tokens, date, timezone);
  }

  private async requestTokens(body: Record<string, string>): Promise<OAuthTokens> {
    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(body),
    });
    if (!response.ok) {
      throw new Error(`Token request failed for ${this.id} (${response.status})`);
    }
    const data = (await response.json()) as Record<string, unknown>;
    const accessToken = data['access_token'];
    if (typeof accessToken !== 'string') {
      throw new Error(`Token response for ${this.id} did not include access_token`);
    }
    const expiresIn = typeof data['expires_in'] === 'number' ? data['expires_in'] : undefined;
    return {
      accessToken,
      refreshToken: typeof data['refresh_token'] === 'string' ? data['refresh_token'] : undefined,
      expiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : undefined,
      scope: typeof data['scope'] === 'string' ? data['scope'] : undefined,
    };
  }
}
