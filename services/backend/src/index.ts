import 'dotenv/config';
import { buildApp, buildContext } from './app.js';
import { loadConfig } from './config.js';
import { installStarterRules } from './starter-rules.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const ctx = buildContext(config);
  const app = await buildApp(ctx);

  if (config.garminPersonalApiKey && !ctx.accounts.getByProvider('garmin')) {
    const garmin = ctx.providers.getGarminPersonal();
    if (garmin) {
      const tokens = await garmin.connectWithApiKey(config.garminPersonalApiKey);
      ctx.accounts.upsert('garmin', tokens, garmin.displayName);
    }
  }

  installStarterRules(ctx);

  await app.listen({ host: config.host, port: config.port });
  ctx.scheduler.start();
  await ctx.scheduler.tick();

  const shutdown = async (): Promise<void> => {
    ctx.scheduler.stop();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((error) => {
  console.error('Failed to start Health Pulse backend:', error instanceof Error ? error.message : error);
  process.exit(1);
});
