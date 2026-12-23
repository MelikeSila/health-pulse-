import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp, buildContext } from './app.js';
import { installStarterRules } from './starter-rules.js';
import { loadConfig } from './config.js';

describe('backend API', () => {
  let app: FastifyInstance;
  let dir: string;

  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'health-pulse-test-'));
    process.env.DATA_DIR = dir;
    process.env.PROVIDER_MODE = 'stub';
    process.env.LOG_LEVEL = 'silent';
    process.env.API_TOKEN = '';
    const config = loadConfig();
    const ctx = buildContext(config);
    app = await buildApp(ctx);
  });

  after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
    delete process.env.DATA_DIR;
    delete process.env.PROVIDER_MODE;
  });

  it('reports health and available providers', async () => {
    const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().status, 'ok');

    const providers = await app.inject({ method: 'GET', url: '/api/v1/providers' });
    assert.deepEqual(providers.json().map((p: { id: string }) => p.id), ['yazio', 'garmin']);

    const catalog = await app.inject({ method: 'GET', url: '/api/v1/metrics' });
    assert.equal(catalog.statusCode, 200);
    assert.ok(catalog.json().metrics.some((m: { key: string }) => m.key === 'steps'));
    assert.ok(catalog.json().goalPairs.some((g: { metric: string }) => g.metric === 'steps'));
  });

  it('connects stub providers, stores encrypted tokens, and evaluates rules', async () => {
    for (const provider of ['yazio', 'garmin']) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/oauth/${provider}/callback?code=stub` });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().account.status, 'connected');
    }

    const db = readFileSync(join(dir, 'health-pulse.sqlite'));
    assert.ok(!db.includes('stub-yazio-access'), 'raw access token must not appear in the database file');

    const rule = await app.inject({
      method: 'POST',
      url: '/api/v1/rules',
      payload: {
        name: 'Halfway calories',
        trigger: {
          type: 'condition',
          condition: {
            type: 'goal_percentage',
            metric: 'calories_in',
            goalMetric: 'calories_goal',
            operator: 'gte',
            percent: 50,
          },
        },
        title: 'Halfway there',
        message: 'You consumed {{calories_in}} of {{calories_goal}} kcal',
        channels: ['in_app'],
        cooldownMinutes: 60,
      },
    });
    assert.equal(rule.statusCode, 201);

    const tick = await app.inject({ method: 'POST', url: '/api/v1/scheduler/tick' });
    assert.equal(tick.statusCode, 200);
    assert.equal(tick.json().firedCount, 1);
    assert.equal(tick.json().notifications[0].body, 'You consumed 1000 of 2000 kcal');
    assert.equal(tick.json().notifications[0].status, 'sent');
  });
});

describe('Garmin Personal API connect', () => {
  let app: FastifyInstance;
  let dir: string;
  const originalFetch = globalThis.fetch;

  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'health-pulse-garmin-'));
    process.env.DATA_DIR = dir;
    process.env.PROVIDER_MODE = 'auto';
    process.env.GARMIN_PERSONAL_API_KEY = '';
    process.env.LOG_LEVEL = 'silent';
    globalThis.fetch = (async () => new Response('garmin-jwt', { status: 200 })) as typeof fetch;
    const config = loadConfig();
    const ctx = buildContext(config);
    app = await buildApp(ctx);
  });

  after(async () => {
    await app.close();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
    delete process.env.DATA_DIR;
    delete process.env.PROVIDER_MODE;
  });

  it('connects with a Personal API key and never echoes or stores the key in plaintext', async () => {
    const start = await app.inject({ method: 'GET', url: '/api/v1/oauth/garmin/start' });
    assert.equal(start.json().mode, 'api_key');

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts/garmin/connect',
      payload: { apiKey: 'GCDC_SECRET_KEY' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().account.status, 'connected');
    assert.equal(JSON.stringify(res.json()).includes('GCDC_SECRET_KEY'), false);

    const db = readFileSync(join(dir, 'health-pulse.sqlite'));
    assert.ok(!db.includes('GCDC_SECRET_KEY'), 'raw Personal API key must not appear in the database file');

    globalThis.fetch = (async () => new Response('', { status: 401 })) as typeof fetch;
    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts/garmin/connect',
      payload: { apiKey: 'GCDC_BAD_KEY' },
    });
    assert.equal(invalid.statusCode, 400);
    assert.equal(invalid.json().error, 'INVALID_API_KEY');
    assert.ok(invalid.json().message.includes('Personal API key'));
    globalThis.fetch = (async () => new Response('garmin-jwt', { status: 200 })) as typeof fetch;

    const callback = await app.inject({ method: 'GET', url: '/api/v1/oauth/garmin/callback?code=GCDC_SECRET_KEY' });
    assert.equal(callback.statusCode, 400);
    assert.equal(callback.json().error, 'USE_API_KEY_ENDPOINT');

    const setup = await app.inject({ method: 'GET', url: '/api/v1/providers/garmin/setup' });
    assert.equal(setup.statusCode, 200);
    assert.equal(setup.json().mode, 'api_key');
    assert.equal(setup.json().connected, true);
    assert.equal(setup.json().accountStatus, 'connected');
    assert.ok(setup.json().steps.length >= 3);
    assert.equal(setup.json().keyPageUrl, 'https://connect.garmin.com/app/settings/personalApiToken');

    const disconnected = await app.inject({ method: 'DELETE', url: '/api/v1/accounts/garmin' });
    assert.equal(disconnected.statusCode, 200);
    const after = await app.inject({ method: 'GET', url: '/api/v1/providers/garmin/setup' });
    assert.equal(after.json().connected, false);
    assert.equal(after.json().accountStatus, null);
  });
});

describe('starter rules', () => {
  let app: FastifyInstance;
  let dir: string;

  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'health-pulse-starter-'));
    process.env.DATA_DIR = dir;
    process.env.PROVIDER_MODE = 'stub';
    process.env.LOG_LEVEL = 'silent';
    process.env.API_TOKEN = '';
    const ctx = buildContext(loadConfig());
    installStarterRules(ctx);
    app = await buildApp(ctx);
  });

  after(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
    delete process.env.DATA_DIR;
    delete process.env.PROVIDER_MODE;
  });

  it('installs once and fires conditional nudges from synced metrics', async () => {
    const installed = await app.inject({ method: 'POST', url: '/api/v1/rules/starter' });
    assert.equal(installed.statusCode, 200);
    assert.equal(installed.json().added, 0);
    assert.equal(installed.json().rules.length, 4);

    await app.inject({ method: 'GET', url: '/api/v1/oauth/garmin/callback?code=stub' });
    const quiet = await app.inject({ method: 'POST', url: '/api/v1/scheduler/tick' });
    assert.equal(quiet.json().firedCount, 0);

    const move = installed.json().rules.find((r: { name: string }) => r.name === 'Move nudge');
    const updated = await app.inject({
      method: 'PUT',
      url: `/api/v1/rules/${move.id}`,
      payload: { trigger: { type: 'condition', condition: { type: 'metric', metric: 'steps', operator: 'lt', value: 4000 } } },
    });
    assert.equal(updated.statusCode, 200);

    const tick = await app.inject({ method: 'POST', url: '/api/v1/scheduler/tick' });
    assert.equal(tick.json().firedCount, 1);
    assert.equal(tick.json().notifications[0].title, 'Time to move');
    assert.equal(tick.json().notifications[0].body, 'Only 3200 of 10000 steps today — a short walk will get you going.');
    assert.equal(tick.json().notifications[0].status, 'sent');
  });
});
