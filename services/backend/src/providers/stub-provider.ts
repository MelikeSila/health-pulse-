import type { DailySummary, HealthDataProvider, MetricKey, MetricUnit, OAuthTokens } from '@health-pulse/core';
import { GARMIN_METRICS } from './garmin.js';
import { YAZIO_METRICS } from './yazio.js';

const UNITS: Partial<Record<MetricKey, MetricUnit>> = {
  calories_in: 'kcal',
  calories_goal: 'kcal',
  calories_burned: 'kcal',
  active_calories_goal: 'kcal',
  fat_burned_grams: 'g',
  protein_grams: 'g',
  carbs_grams: 'g',
  fat_grams: 'g',
  water_ml: 'ml',
  steps: 'steps',
  steps_goal: 'steps',
  active_minutes: 'min',
  resting_hr: 'bpm',
  sleep_minutes: 'min',
};

export class StubHealthProvider implements HealthDataProvider {
  constructor(
    public readonly id: string,
    public readonly displayName: string,
    public readonly supportedMetrics: readonly MetricKey[],
    private readonly values: Partial<Record<MetricKey, number>>,
  ) {}

  getAuthorizationUrl(options: { state: string }): string {
    return `/api/v1/oauth/${this.id}/callback?state=${encodeURIComponent(options.state)}&code=stub`;
  }

  async exchangeAuthorizationCode(): Promise<OAuthTokens> {
    return { accessToken: `stub-${this.id}-access`, refreshToken: `stub-${this.id}-refresh` };
  }

  async refreshAccessToken(): Promise<OAuthTokens> {
    return this.exchangeAuthorizationCode();
  }

  async fetchDailySummary(_tokens: OAuthTokens, date: string, timezone: string): Promise<DailySummary> {
    const now = new Date().toISOString();
    const metrics: DailySummary['metrics'] = {};
    for (const key of this.supportedMetrics) {
      const value = this.values[key];
      if (value !== undefined) {
        metrics[key] = { key, value, unit: UNITS[key] ?? 'kcal', provider: this.id, updatedAt: now };
      }
    }
    return { date, timezone, metrics, sources: [this.id] };
  }
}

export function createStubYazio(): StubHealthProvider {
  return new StubHealthProvider('yazio', 'Yazio (stub)', YAZIO_METRICS, {
    calories_in: 1000,
    calories_goal: 2000,
    protein_grams: 65,
    carbs_grams: 110,
    fat_grams: 32,
    water_ml: 750,
  });
}

export function createStubGarmin(): StubHealthProvider {
  return new StubHealthProvider('garmin', 'Garmin Connect (stub)', GARMIN_METRICS, {
    calories_burned: 380,
    active_calories_goal: 700,
    fat_burned_grams: 12,
    steps: 3200,
    steps_goal: 10000,
    active_minutes: 28,
    resting_hr: 58,
    sleep_minutes: 430,
  });
}
