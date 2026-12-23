import type { DailySummary, MetricKey, MetricUnit, OAuthTokens, ProviderId } from '@health-pulse/core';
import type { ProviderEndpointConfig } from '../config.js';

const METRIC_UNITS: Partial<Record<MetricKey, MetricUnit>> = {
  calories_in: 'kcal',
  calories_goal: 'kcal',
  calories_burned: 'kcal',
  fat_burned_grams: 'g',
  active_calories_goal: 'kcal',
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

export async function fetchMappedSummary(
  provider: ProviderId,
  config: ProviderEndpointConfig,
  tokens: OAuthTokens,
  date: string,
  timezone: string,
  supportedMetrics: readonly MetricKey[],
): Promise<DailySummary> {
  if (!config.summaryUrlTemplate) {
    throw new Error(`Summary URL template is not configured for ${provider}`);
  }
  const url = config.summaryUrlTemplate
    .replace('{date}', encodeURIComponent(date))
    .replace('{timezone}', encodeURIComponent(timezone));

  const response = await fetch(url, {
    headers: { authorization: `Bearer ${tokens.accessToken}`, accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Daily summary request failed for ${provider} (${response.status})`);
  }
  const payload = (await response.json()) as Record<string, unknown>;
  const now = new Date().toISOString();
  const metrics: DailySummary['metrics'] = {};

  for (const key of supportedMetrics) {
    const raw = payload[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      metrics[key] = { key, value: raw, unit: METRIC_UNITS[key] ?? 'kcal', provider, updatedAt: now };
    }
  }
  return { date, timezone, metrics, sources: [provider] };
}
