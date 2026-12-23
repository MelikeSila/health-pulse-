import type { MetricKey } from '@health-pulse/core';
import type { ProviderEndpointConfig } from '../config.js';
import { OAuthHealthProvider } from './oauth-provider.js';
import { fetchMappedSummary } from './summary-mapper.js';

export const YAZIO_METRICS: readonly MetricKey[] = [
  'calories_in',
  'calories_goal',
  'protein_grams',
  'carbs_grams',
  'fat_grams',
  'water_ml',
];

export function createYazioProvider(config: ProviderEndpointConfig): OAuthHealthProvider {
  return new OAuthHealthProvider('yazio', 'Yazio', YAZIO_METRICS, config, (tokens, date, timezone) =>
    fetchMappedSummary('yazio', config, tokens, date, timezone, YAZIO_METRICS),
  );
}
