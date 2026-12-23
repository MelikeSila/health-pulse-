import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { GarminPersonalApiProvider } from './garmin-personal.js';

describe('GarminPersonalApiProvider', () => {
  const originalFetch = globalThis.fetch;

  after(() => {
    globalThis.fetch = originalFetch;
  });

  it('exchanges a personal API key for a JWT', async () => {
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      assert.match(String(url), /personalapitoken-service/);
      assert.equal((init?.headers as Record<string, string>)['authorization'], 'ApiKey GCDC_TEST_KEY');
      assert.equal(init?.method, 'POST');
      return new Response('jwt-token-value', { status: 200 });
    }) as typeof fetch;

    const provider = new GarminPersonalApiProvider('https://personal.connectapi.garmin.com');
    const tokens = await provider.connectWithApiKey('GCDC_TEST_KEY');
    assert.equal(tokens.accessToken, 'jwt-token-value');
    assert.equal(tokens.refreshToken, 'GCDC_TEST_KEY');
    assert.ok(tokens.expiresAt);
  });

  it('normalizes daily summary metrics from Garmin endpoints', async () => {
    globalThis.fetch = (async (url: string | URL | Request) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/usersummary/daily')) {
        return new Response(JSON.stringify({
          totalKilocalories: 2100,
          netCalorieGoal: 1900,
          consumedKilocalories: 1100,
          remainingKilocalories: 900,
          totalSteps: 7400,
          dailyStepGoal: 10000,
          highlyActiveSeconds: 1800,
        }), { status: 200 });
      }
      if (path.endsWith('/dailySleep')) {
        return new Response(JSON.stringify({ sleepTimeSeconds: 27000 }), { status: 200 });
      }
      if (path.endsWith('/dailyHeartRate')) {
        return new Response(JSON.stringify({ restingHeartRate: 54 }), { status: 200 });
      }
      if (path.includes('/hydration/')) {
        return new Response(JSON.stringify([{ valueInML: 1200 }]), { status: 200 });
      }
      if (path.includes('/food/logs/')) {
        return new Response('null', { status: 200 });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const provider = new GarminPersonalApiProvider('https://personal.connectapi.garmin.com');
    const summary = await provider.fetchDailySummary(
      { accessToken: 'jwt', refreshToken: 'GCDC_TEST_KEY' },
      '2026-12-22',
      'Europe/Berlin',
    );
    assert.equal(summary.date, '2026-12-22');
    assert.equal(summary.metrics['steps']?.value, 7400);
    assert.equal(summary.metrics['calories_in']?.value, 1100);
    assert.equal(summary.metrics['calories_goal']?.value, 2000);
    assert.equal(summary.metrics['active_minutes']?.value, 30);
    assert.equal(summary.metrics['sleep_minutes']?.value, 450);
    assert.equal(summary.metrics['resting_hr']?.value, 54);
    assert.equal(summary.metrics['water_ml']?.value, 1200);
  });
});
