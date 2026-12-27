import type { DailySummary, HealthDataProvider, MetricKey, MetricUnit, OAuthTokens } from '@health-pulse/core';

const GARMIN_PERSONAL_TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';

const METRIC_UNITS: Partial<Record<MetricKey, MetricUnit>> = {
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

export const GARMIN_PERSONAL_METRICS: readonly MetricKey[] = [
  'calories_burned',
  'active_calories_goal',
  'calories_in',
  'calories_goal',
  'protein_grams',
  'carbs_grams',
  'fat_grams',
  'water_ml',
  'steps',
  'steps_goal',
  'active_minutes',
  'resting_hr',
  'sleep_minutes',
];

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function firstNum(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = num(obj[key]);
    if (value !== undefined) return value;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function getJson(baseUrl: string, path: string, accessToken: string): Promise<unknown> {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${accessToken}`, accept: '*/*' },
  });
  if (response.status === 204) return null;
  if (response.status === 401) throw new Error('Garmin access token is invalid or revoked');
  if (!response.ok) return null;
  const text = await response.text();
  if (!text || text === 'null') return null;
  return JSON.parse(text) as unknown;
}

export interface GarminActivity {
  id: string;
  name: string;
  type: string;
  startTime?: string;
  durationSeconds?: number;
  distanceMeters?: number;
  calories?: number;
  avgHeartRate?: number;
}

export interface GarminWorkout {
  id: string;
  name: string;
  type?: string;
  description?: string;
}

function textOf(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

export class GarminPersonalApiProvider implements HealthDataProvider {
  readonly id = 'garmin';
  readonly displayName = 'Garmin Connect (Personal API)';
  readonly supportedMetrics = GARMIN_PERSONAL_METRICS;

  constructor(private readonly baseUrl: string) {}

  getAuthorizationUrl(_options: { state: string }): string {
    return 'https://connect.garmin.com/app/settings/personalApiToken';
  }

  async connectWithApiKey(apiKey: string): Promise<OAuthTokens> {
    const trimmed = apiKey.trim();
    if (!trimmed) throw new Error('Personal API key is required');
    const response = await fetch(`${this.baseUrl}${GARMIN_PERSONAL_TOKEN_PATH}`, {
      method: 'POST',
      headers: { authorization: `ApiKey ${trimmed}`, accept: '*/*' },
    });
    if (!response.ok) {
      throw new Error(`Garmin Personal API key rejected (${response.status})`);
    }
    const accessToken = (await response.text()).trim();
    if (!accessToken) throw new Error('Garmin token response was empty');
    return {
      accessToken,
      refreshToken: trimmed,
      expiresAt: new Date(Date.now() + 23 * 60 * 60 * 1000).toISOString(),
    };
  }

  async exchangeAuthorizationCode(code: string): Promise<OAuthTokens> {
    return this.connectWithApiKey(code);
  }

  async refreshAccessToken(refreshToken: string): Promise<OAuthTokens> {
    return this.connectWithApiKey(refreshToken);
  }

  async fetchDailySummary(tokens: OAuthTokens, date: string, timezone: string): Promise<DailySummary> {
    const metrics: DailySummary['metrics'] = {};
    const add = (key: MetricKey, value: number | undefined): void => {
      if (value === undefined) return;
      metrics[key] = {
        key,
        value,
        unit: METRIC_UNITS[key] ?? 'kcal',
        provider: this.id,
        updatedAt: new Date().toISOString(),
      };
    };

    const daily = await getJson(
      this.baseUrl,
      `/usersummary-service/usersummary/daily?calendarDate=${encodeURIComponent(date)}`,
      tokens.accessToken,
    );
    if (isRecord(daily)) {
      add('calories_burned', firstNum(daily, ['totalKilocalories']));
      add('active_calories_goal', firstNum(daily, ['netCalorieGoal']));
      add('steps', firstNum(daily, ['totalSteps']));
      add('steps_goal', firstNum(daily, ['dailyStepGoal']));
      const consumed = firstNum(daily, ['consumedKilocalories']);
      const remaining = firstNum(daily, ['remainingKilocalories']);
      add('calories_in', consumed);
      if (consumed !== undefined && remaining !== undefined) {
        add('calories_goal', consumed + remaining);
      }
      const highlyActiveSeconds = firstNum(daily, ['highlyActiveSeconds']);
      if (highlyActiveSeconds !== undefined) add('active_minutes', highlyActiveSeconds / 60);
    }

    const [sleep, heartRate, hydration, nutrition] = await Promise.all([
      getJson(this.baseUrl, `/sleep-service/sleep/dailySleep?date=${encodeURIComponent(date)}`, tokens.accessToken),
      getJson(this.baseUrl, `/wellness-service/wellness/dailyHeartRate?date=${encodeURIComponent(date)}`, tokens.accessToken),
      getJson(
        this.baseUrl,
        `/usersummary-service/stats/hydration/daily/${encodeURIComponent(date)}/${encodeURIComponent(date)}`,
        tokens.accessToken,
      ),
      getJson(
        this.baseUrl,
        `/nutrition-service/food/logs/${encodeURIComponent(date)}?includeGoals=true&includeNutrition=true`,
        tokens.accessToken,
      ),
    ]);

    if (isRecord(sleep)) {
      const sleepSeconds = firstNum(sleep, ['sleepTimeSeconds']);
      if (sleepSeconds !== undefined) add('sleep_minutes', sleepSeconds / 60);
    }
    if (isRecord(heartRate)) {
      add('resting_hr', firstNum(heartRate, ['restingHeartRate']));
    }
    const hydrationItem = Array.isArray(hydration) ? hydration[0] : hydration;
    if (isRecord(hydrationItem)) {
      add('water_ml', firstNum(hydrationItem, ['valueInML']));
    }
    if (isRecord(nutrition)) {
      const goals = nutrition['dailyNutritionGoals'];
      const content = nutrition['dailyNutritionContent'];
      if (goals && typeof goals === 'object') {
        const goalObj = goals as Record<string, unknown>;
        add('calories_goal', firstNum(goalObj, ['calories', 'kilocalories', 'energyKcal']));
      }
      if (content && typeof content === 'object') {
        const contentObj = content as Record<string, unknown>;
        add('calories_in', firstNum(contentObj, ['calories', 'kilocalories', 'energyKcal']));
        add('protein_grams', firstNum(contentObj, ['protein', 'proteinGrams']));
        add('carbs_grams', firstNum(contentObj, ['carbohydrates', 'carbs', 'carbsGrams']));
        add('fat_grams', firstNum(contentObj, ['fat', 'fatGrams']));
      }
    }

    return { date, timezone, metrics, sources: [this.id] };
  }

  async fetchActivities(tokens: OAuthTokens, limit = 50): Promise<GarminActivity[]> {
    const paths = [
      `/activitylist-service/activities/search/activities?start=0&limit=${limit}`,
      `/activity-service/activity/activities?start=0&limit=${limit}`,
    ];
    for (const path of paths) {
      const raw = await getJson(this.baseUrl, path, tokens.accessToken);
      if (!Array.isArray(raw)) continue;
      return raw.filter(isRecord).map((a, index): GarminActivity => {
        const activityType = isRecord(a['activityType']) ? a['activityType'] : {};
        const typeKey = textOf(activityType, ['typeKey', 'parentTypeId', 'name']) ?? 'unknown';
        const typeName = textOf(activityType, ['typeName', 'name']) ?? typeKey;
        return {
          id: String(a['activityId'] ?? a['id'] ?? index),
          name: textOf(a, ['activityName', 'name']) ?? typeName,
          type: typeName,
          startTime: textOf(a, ['startTimeLocal', 'startTimeGMT', 'startTime']),
          durationSeconds: firstNum(a, ['duration', 'elapsedDuration', 'movingDuration']),
          distanceMeters: firstNum(a, ['distance', 'totalDistance']),
          calories: firstNum(a, ['calories', 'activeKilocalories']),
          avgHeartRate: firstNum(a, ['averageHR', 'avgHeartRate']),
        };
      });
    }
    return [];
  }

  async fetchWorkouts(tokens: OAuthTokens): Promise<GarminWorkout[]> {
    const raw = await getJson(this.baseUrl, '/workout-service/workouts', tokens.accessToken);
    if (!Array.isArray(raw)) return [];
    return raw.filter(isRecord).map((w, index): GarminWorkout => ({
      id: String(w['workoutId'] ?? w['id'] ?? index),
      name: textOf(w, ['workoutName', 'name', 'title']) ?? 'Workout',
      type: textOf(w, ['type', 'category', 'sportType']),
      description: textOf(w, ['description', 'notes']),
    }));
  }
}
