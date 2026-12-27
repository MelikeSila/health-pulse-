import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

export interface ProviderEndpointConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authorizationUrl: string;
  tokenUrl: string;
  apiBaseUrl: string;
  summaryUrlTemplate: string;
  scopes: string[];
}

export interface AppConfig {
  host: string;
  port: number;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
  dataDir: string;
  dbPath: string;
  corsOrigins: string[];
  apiToken: string;
  schedulerTickSeconds: number;
  appTimezone: string;
  providerMode: 'real' | 'stub' | 'auto';
  encryptionKey: string;
  garminPersonalApiKey: string;
  garminPersonalBaseUrl: string;
  googleClientId: string;
  googleClientSecret: string;
  googleRedirectUri: string;
  providers: {
    yazio: ProviderEndpointConfig;
    garmin: ProviderEndpointConfig;
  };
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function providerConfig(prefix: string, defaults: Omit<ProviderEndpointConfig, 'clientId' | 'clientSecret' | 'redirectUri'>): ProviderEndpointConfig {
  return {
    clientId: process.env[`${prefix}_CLIENT_ID`] ?? '',
    clientSecret: process.env[`${prefix}_CLIENT_SECRET`] ?? '',
    redirectUri: process.env[`${prefix}_REDIRECT_URI`] ?? `http://localhost:${process.env.PORT ?? 3000}/api/v1/oauth/${prefix.toLowerCase()}/callback`,
    authorizationUrl: process.env[`${prefix}_AUTH_URL`] ?? defaults.authorizationUrl,
    tokenUrl: process.env[`${prefix}_TOKEN_URL`] ?? defaults.tokenUrl,
    apiBaseUrl: process.env[`${prefix}_API_BASE_URL`] ?? defaults.apiBaseUrl,
    summaryUrlTemplate: process.env[`${prefix}_SUMMARY_URL_TEMPLATE`] ?? defaults.summaryUrlTemplate,
    scopes: (process.env[`${prefix}_SCOPES`] ?? defaults.scopes.join(' ')).split(' ').filter(Boolean),
  };
}

export function loadConfig(): AppConfig {
  const dataDir = resolve(process.env.DATA_DIR ?? './.data');
  mkdirSync(dataDir, { recursive: true });

  return {
    host: process.env.HOST ?? '127.0.0.1',
    port: intEnv('PORT', 3000),
    logLevel: (process.env.LOG_LEVEL as AppConfig['logLevel']) ?? 'info',
    dataDir,
    dbPath: resolve(dataDir, 'health-pulse.sqlite'),
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:1420,http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    apiToken: process.env.API_TOKEN ?? '',
    schedulerTickSeconds: intEnv('SCHEDULER_TICK_SECONDS', 30),
    appTimezone: process.env.APP_TIMEZONE ?? 'UTC',
    providerMode: (process.env.PROVIDER_MODE as AppConfig['providerMode']) ?? 'auto',
    encryptionKey: process.env.TOKEN_ENCRYPTION_KEY ?? '',
    garminPersonalApiKey: process.env.GARMIN_PERSONAL_API_KEY ?? '',
    garminPersonalBaseUrl: process.env.GARMIN_PERSONAL_BASE_URL ?? 'https://personal.connectapi.garmin.com',
    googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    googleRedirectUri: process.env.GOOGLE_REDIRECT_URI ?? `http://localhost:${process.env.PORT ?? 3000}/api/v1/auth/google/callback`,
    providers: {
      yazio: providerConfig('YAZIO', {
        authorizationUrl: '',
        tokenUrl: '',
        apiBaseUrl: '',
        summaryUrlTemplate: '',
        scopes: [],
      }),
      garmin: providerConfig('GARMIN', {
        authorizationUrl: '',
        tokenUrl: '',
        apiBaseUrl: '',
        summaryUrlTemplate: '',
        scopes: [],
      }),
    },
  };
}

export function isProviderConfigured(cfg: ProviderEndpointConfig): boolean {
  return Boolean(
    cfg.clientId &&
    cfg.clientSecret &&
    cfg.authorizationUrl &&
    cfg.tokenUrl &&
    cfg.apiBaseUrl &&
    cfg.summaryUrlTemplate,
  );
}
