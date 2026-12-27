import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { DomainError, type NotificationChannel } from '@health-pulse/core';
import type { AppConfig } from './config.js';
import { createTokenCipher } from './crypto.js';
import type { AppContext } from './context.js';
import {
  AccountRepository,
  DailySummaryRepository,
  NotificationRepository,
  RulesRepository,
} from './db/repositories.js';
import { ProfileRepository } from './db/profile.js';
import { CoachRepository } from './db/coach.js';
import { AIKeyRepository } from './db/ai-keys.js';
import { openDatabase } from './db/database.js';
import {
  InAppSink,
  NotificationDispatcher,
  UnconfiguredPushSink,
  type NotificationSink,
} from './notifications/dispatcher.js';
import { ProviderRegistry } from './providers/registry.js';
import { SchedulerEngine } from './scheduler/engine.js';
import { registerRoutes } from './routes/index.js';

export function buildContext(config: AppConfig): AppContext {
  const db = openDatabase(config.dbPath);
  const cipher = createTokenCipher(config.encryptionKey, config.dataDir);
  const accounts = new AccountRepository(db, cipher);
  const summaries = new DailySummaryRepository(db);
  const rules = new RulesRepository(db);
  const notifications = new NotificationRepository(db);
  const profile = new ProfileRepository(db);
  const coach = new CoachRepository(db);
  const aiKeys = new AIKeyRepository(db, cipher);
  const providers = new ProviderRegistry(config);
  const dispatcher = new NotificationDispatcher(
    new Map<NotificationChannel, NotificationSink>([
      ['in_app', new InAppSink()],
      ['push_ios', new UnconfiguredPushSink('push_ios')],
      ['push_desktop', new UnconfiguredPushSink('push_desktop')],
    ]),
  );
  const scheduler = new SchedulerEngine({
    config,
    accounts,
    summaries,
    rules,
    notifications,
    providers,
    dispatcher,
  });
  return { config, cipher, accounts, summaries, rules, notifications, profile, coach, aiKeys, providers, dispatcher, scheduler };
}

export async function buildApp(ctx: AppContext): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: ctx.config.logLevel } });

  await app.register(cors, { origin: ctx.config.corsOrigins });

  app.addHook('onRequest', async (request, reply) => {
    const url = request.raw.url ?? '';
    if (url.startsWith('/api/v1/auth/google/callback') || url.startsWith('/api/v1/auth/google/complete') || url.startsWith('/api/v1/health')) return;
    const auth = request.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '';
    if (ctx.config.apiToken) {
      if (token === ctx.config.apiToken) return;
      if (token && ctx.profile.hasSession(token)) return;
      return reply.code(401).send({ error: 'UNAUTHORIZED' });
    }
    // No static API token configured: allow local access; if a session token is sent, validate it.
    if (token && !ctx.profile.hasSession(token)) {
      return reply.code(401).send({ error: 'UNAUTHORIZED' });
    }
  });

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    if (error instanceof DomainError) {
      return reply.code(error.statusCode).send({ error: error.code, message: error.message });
    }
    if (!error.statusCode || error.statusCode >= 500) {
      app.log.error({ err: error }, 'Unhandled server error');
    }
    return reply.code(error.statusCode ?? 500).send({
      error: 'INTERNAL_ERROR',
      message: error.statusCode && error.statusCode < 500 ? error.message : 'Internal server error',
    });
  });

  await registerRoutes(app, ctx);
  return app;
}
