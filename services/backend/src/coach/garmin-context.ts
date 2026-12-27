import { localClock, type DailySummary, type OAuthTokens } from '@health-pulse/core';
import type { AppContext } from '../context.js';
import { GarminPersonalApiProvider, type GarminActivity, type GarminWorkout } from '../providers/garmin-personal.js';

export interface DailyPoint {
  date: string;
  steps?: number;
  stepsGoal?: number;
  activeMinutes?: number;
  caloriesBurned?: number;
  sleepMinutes?: number;
  restingHr?: number;
  hydrationMl?: number;
  caloriesIn?: number;
  proteinGrams?: number;
}

export interface GarminSnapshot {
  connected: boolean;
  status: string | null;
  displayName: string | null;
  connectedAt: string | null;
  keyExpiresAt: string | null;
  keyPageUrl: string;
  activities: GarminActivity[];
  workouts: GarminWorkout[];
  dailyHistory: DailyPoint[];
  today: DailySummary | null;
}

const KEY_PAGE_URL = 'https://connect.garmin.com/app/settings/personalApiToken';

function num(summary: DailySummary, key: Parameters<typeof summaryValue>[1]): number | undefined {
  return summaryValue(summary, key);
}

function summaryValue(summary: DailySummary, key: string): number | undefined {
  return summary.metrics[key as keyof typeof summary.metrics]?.value;
}

function toDailyPoint(summary: DailySummary): DailyPoint {
  return {
    date: summary.date,
    steps: num(summary, 'steps'),
    stepsGoal: num(summary, 'steps_goal'),
    activeMinutes: num(summary, 'active_minutes'),
    caloriesBurned: num(summary, 'calories_burned'),
    sleepMinutes: num(summary, 'sleep_minutes'),
    restingHr: num(summary, 'resting_hr'),
    hydrationMl: num(summary, 'hydration_ml'),
    caloriesIn: num(summary, 'calories_in'),
    proteinGrams: num(summary, 'protein_grams'),
  };
}

export async function freshGarminTokens(ctx: AppContext): Promise<OAuthTokens | null> {
  const account = ctx.accounts.getByProvider('garmin');
  if (account?.status !== 'connected') return null;
  let tokens = ctx.accounts.getTokensByProvider('garmin');
  if (!tokens) return null;
  const provider = ctx.providers.get('garmin');
  if (provider instanceof GarminPersonalApiProvider && tokens.expiresAt && Date.parse(tokens.expiresAt) <= Date.now() + 60_000) {
    if (!tokens.refreshToken) {
      ctx.accounts.setStatus(account.id, 'expired');
      return null;
    }
    try {
      const refreshed = await provider.refreshAccessToken(tokens.refreshToken);
      tokens = { ...tokens, ...refreshed };
      ctx.accounts.upsert('garmin', tokens, account.displayName);
    } catch {
      ctx.accounts.setStatus(account.id, 'expired');
      return null;
    }
  }
  return tokens;
}

export async function buildGarminSnapshot(ctx: AppContext): Promise<GarminSnapshot> {
  const account = ctx.accounts.getByProvider('garmin');
  const tokens = await freshGarminTokens(ctx);
  const timezone = ctx.config.appTimezone;
  const todayKey = localClock(new Date(), timezone).dateKey;
  const history: DailyPoint[] = [];
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(`${todayKey}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - offset);
    const key = d.toISOString().slice(0, 10);
    const summary = ctx.summaries.getMerged(key, timezone);
    if (summary) history.push(toDailyPoint(summary));
  }

  let activities: GarminActivity[] = [];
  let workouts: GarminWorkout[] = [];
  if (tokens) {
    const provider = ctx.providers.get('garmin');
    if (provider instanceof GarminPersonalApiProvider) {
      [activities, workouts] = await Promise.all([
        provider.fetchActivities(tokens, 100).catch(() => []),
        provider.fetchWorkouts(tokens).catch(() => []),
      ]);
    }
  }

  return {
    connected: Boolean(tokens),
    status: account?.status ?? null,
    displayName: account?.displayName ?? null,
    connectedAt: account?.connectedAt ?? null,
    keyExpiresAt: tokens?.expiresAt ?? null,
    keyPageUrl: KEY_PAGE_URL,
    activities,
    workouts,
    dailyHistory: history,
    today: ctx.summaries.getMerged(todayKey, timezone),
  };
}
