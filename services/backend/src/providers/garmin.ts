import type { MetricKey } from '@health-pulse/core';
import type { ProviderEndpointConfig } from '../config.js';
import { OAuthHealthProvider } from './oauth-provider.js';
import { fetchMappedSummary } from './summary-mapper.js';

export const GARMIN_METRICS: readonly MetricKey[] = [
  'calories_burned',
  'active_calories_goal',
  'fat_burned_grams',
  'steps',
  'steps_goal',
  'active_minutes',
  'resting_hr',
  'sleep_minutes',
];

export function createGarminProvider(config: ProviderEndpointConfig): OAuthHealthProvider {
  return new OAuthHealthProvider('garmin', 'Garmin Connect', GARMIN_METRICS, config, (tokens, date, timezone) =>
    fetchMappedSummary('garmin', config, tokens, date, timezone, GARMIN_METRICS),
  );
}
