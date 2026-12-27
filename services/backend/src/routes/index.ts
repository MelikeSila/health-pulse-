import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { GarminPersonalApiProvider } from '../providers/garmin-personal.js';
import { GOAL_PAIRS, METRIC_CATALOG, localClock } from '@health-pulse/core';
import type { AppContext } from '../context.js';
import { createRuleSchema, updateRuleSchema } from './schemas.js';
import { z } from 'zod';
import { installStarterRules } from '../starter-rules.js';
import { registerAuthRoutes } from './auth.js';
import { registerCoachRoutes } from './coach.js';
import { registerAIKeyRoutes } from './ai-keys.js';

const GARMIN_PERSONAL_SETUP_STEPS = [
  'Log in to your Garmin Connect Web account at connect.garmin.com.',
  'Open Settings → Personal API Keys (connect.garmin.com/app/settings/personalApiToken) and select Create Key.',
  'Accept the terms, choose an expiry (30 / 90 / 180 days or 1 year), then copy the key — it is displayed only once.',
  'Paste the key into the field below and select Connect. Health Pulse stores it encrypted and never displays it again.',
];

const GARMIN_PERSONAL_SETUP_NOTE =
  'Treat this key like a password. You can revoke it any time by deleting it in Garmin Connect Web.';

export async function registerRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  await registerAuthRoutes(app, ctx);
  await registerCoachRoutes(app, ctx);
  await registerAIKeyRoutes(app, ctx);
  app.get('/api/v1/health', async () => ({
    status: 'ok',
    time: new Date().toISOString(),
    timezone: ctx.config.appTimezone,
  }));

  app.get('/api/v1/providers', async () => ctx.providers.list());

  app.get('/api/v1/metrics', async () => ({ metrics: METRIC_CATALOG, goalPairs: GOAL_PAIRS }));

  app.get('/api/v1/accounts', async () => ctx.accounts.list());

  app.get<{ Params: { provider: string } }>('/api/v1/providers/:provider/setup', async (request) => {
    const provider = ctx.providers.get(request.params.provider);
    const mode = provider instanceof GarminPersonalApiProvider
      ? 'api_key'
      : provider.displayName.includes('(stub)')
        ? 'stub'
        : 'real';
    const account = ctx.accounts.getByProvider(provider.id);
    let keyPageUrl: string | null = null;
    try {
      keyPageUrl = provider.getAuthorizationUrl({ state: randomUUID(), redirectUri: '' });
    } catch {
      keyPageUrl = null;
    }
    return {
      providerId: provider.id,
      displayName: provider.displayName,
      mode,
      keyPageUrl,
      steps: mode === 'api_key' ? GARMIN_PERSONAL_SETUP_STEPS : [],
      note: mode === 'api_key' ? GARMIN_PERSONAL_SETUP_NOTE : null,
      connected: account?.status === 'connected',
      accountStatus: account?.status ?? null,
    };
  });

  app.post('/api/v1/accounts/garmin/connect', async (request, reply) => {
    const garmin = ctx.providers.getGarminPersonal();
    if (!garmin) {
      return reply.code(400).send({
        error: 'PROVIDER_MODE',
        message: 'Garmin Personal API is not active (PROVIDER_MODE=stub or real). Use PROVIDER_MODE=auto.',
      });
    }
    const parsed = z.object({ apiKey: z.string().min(1) }).safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'apiKey is required' });
    }
    let tokens;
    try {
      tokens = await garmin.connectWithApiKey(parsed.data.apiKey);
    } catch {
      return reply.code(400).send({
        error: 'INVALID_API_KEY',
        message: 'Garmin rejected the Personal API key. Create a new key in Garmin Connect Web and try again.',
      });
    }
    const account = ctx.accounts.upsert('garmin', tokens, garmin.displayName);
    return { account };
  });

  app.get<{ Params: { provider: string } }>('/api/v1/oauth/:provider/start', async (request) => {
    const provider = ctx.providers.get(request.params.provider);
    const state = randomUUID();
    const mode = provider.displayName.includes('(stub)')
      ? 'stub'
      : provider instanceof GarminPersonalApiProvider
        ? 'api_key'
        : 'oauth2';
    return {
      provider: provider.id,
      mode,
      state,
      authorizationUrl: provider.getAuthorizationUrl({
        state,
        redirectUri: `/api/v1/oauth/${provider.id}/callback`,
      }),
    };
  });

  app.get<{ Params: { provider: string }; Querystring: { code?: string; state?: string } }>(
    '/api/v1/oauth/:provider/callback',
    async (request, reply) => {
      const provider = ctx.providers.get(request.params.provider);
      if (provider instanceof GarminPersonalApiProvider) {
        return reply.code(400).send({
          error: 'USE_API_KEY_ENDPOINT',
          message: 'Use POST /api/v1/accounts/garmin/connect with your Personal API key instead of a URL query parameter.',
        });
      }
      if (!request.query.code) {
        return reply.code(400).send({ error: 'MISSING_CODE', message: 'Authorization code is required' });
      }
      const tokens = await provider.exchangeAuthorizationCode(
        request.query.code,
        `/api/v1/oauth/${provider.id}/callback`,
      );
      const account = ctx.accounts.upsert(provider.id, tokens, provider.displayName);
      return { account, next: `/api/v1/summaries/today` };
    },
  );

  app.delete<{ Params: { provider: string } }>('/api/v1/accounts/:provider', async (request, reply) => {
    const removed = ctx.accounts.delete(request.params.provider);
    if (!removed) return reply.code(404).send({ error: 'NOT_FOUND' });
    return { deleted: true };
  });

  app.get('/api/v1/rules', async () => ctx.rules.list());

  app.post('/api/v1/rules/starter', async () => ({ added: installStarterRules(ctx), rules: ctx.rules.list() }));

  app.post('/api/v1/rules', async (request, reply) => {
    const parsed = createRuleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', details: z.flattenError(parsed.error) });
    }
    return reply.code(201).send(ctx.rules.create(parsed.data));
  });

  app.put<{ Params: { id: string } }>('/api/v1/rules/:id', async (request, reply) => {
    const parsed = updateRuleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', details: z.flattenError(parsed.error) });
    }
    const updated = ctx.rules.update(request.params.id, parsed.data);
    if (!updated) return reply.code(404).send({ error: 'NOT_FOUND' });
    return updated;
  });

  app.delete<{ Params: { id: string } }>('/api/v1/rules/:id', async (request, reply) => {
    const removed = ctx.rules.delete(request.params.id);
    if (!removed) return reply.code(404).send({ error: 'NOT_FOUND' });
    return { deleted: true };
  });

  app.get('/api/v1/summaries/today', async () => {
    const date = localClock(new Date(), ctx.config.appTimezone).dateKey;
    return ctx.summaries.getMerged(date, ctx.config.appTimezone) ?? { date, timezone: ctx.config.appTimezone, metrics: {}, sources: [] };
  });

  app.get<{ Params: { date: string } }>('/api/v1/summaries/:date', async (request, reply) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(request.params.date)) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Date must be YYYY-MM-DD' });
    }
    return ctx.summaries.getMerged(request.params.date, ctx.config.appTimezone) ?? {
      date: request.params.date,
      timezone: ctx.config.appTimezone,
      metrics: {},
      sources: [],
    };
  });

  app.get('/api/v1/notifications', async () => ctx.notifications.list());

  app.post('/api/v1/scheduler/tick', async () => {
    const fired = await ctx.scheduler.tick();
    return { firedCount: fired.length, notifications: fired };
  });
}
