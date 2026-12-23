import { evaluateRule, localClock, renderNotification } from '@health-pulse/core';
import type {
  ConnectedAccount,
  DailySummary,
  HealthDataProvider,
  NotificationRecord,
  OAuthTokens,
  Rule,
} from '@health-pulse/core';
import type { AppConfig } from '../config.js';
import type { AccountRepository, DailySummaryRepository, NotificationRepository, RulesRepository } from '../db/repositories.js';
import type { NotificationDispatcher } from '../notifications/dispatcher.js';
import type { ProviderRegistry } from '../providers/registry.js';

export interface SchedulerDeps {
  config: AppConfig;
  accounts: AccountRepository;
  summaries: DailySummaryRepository;
  rules: RulesRepository;
  notifications: NotificationRepository;
  providers: ProviderRegistry;
  dispatcher: NotificationDispatcher;
}

export class SchedulerEngine {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(private readonly deps: SchedulerDeps) {}

  start(): void {
    if (this.timer) return;
    const ms = this.deps.config.schedulerTickSeconds * 1000;
    this.timer = setInterval(() => {
      void this.tick();
    }, ms);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(now = new Date()): Promise<NotificationRecord[]> {
    if (this.running) return [];
    this.running = true;
    try {
      await this.syncConnectedAccounts(now);
      return await this.evaluateRules(now);
    } finally {
      this.running = false;
    }
  }

  async syncConnectedAccounts(now = new Date()): Promise<void> {
    const date = localClock(now, this.deps.config.appTimezone).dateKey;
    for (const account of this.deps.accounts.list()) {
      if (account.status !== 'connected') continue;
      try {
        const tokens = this.deps.accounts.getTokensByProvider(account.provider);
        if (!tokens) continue;
        const provider = this.deps.providers.get(account.provider);
        const refreshed = await this.ensureFreshTokens(account, provider, tokens);
        const summary = await provider.fetchDailySummary(refreshed, date, this.deps.config.appTimezone);
        this.deps.summaries.upsert(summary, account.provider);
      } catch (error) {
        this.deps.config.logLevel === 'debug' &&
          console.error(`Sync failed for ${account.provider}:`, error instanceof Error ? error.message : error);
      }
    }
  }

  async evaluateRules(now = new Date()): Promise<NotificationRecord[]> {
    const date = localClock(now, this.deps.config.appTimezone).dateKey;
    const summary = this.deps.summaries.getMerged(date, this.deps.config.appTimezone) as DailySummary | null;
    const fired: NotificationRecord[] = [];
    const tickMinutes = Math.max(1, this.deps.config.schedulerTickSeconds / 60);

    for (const rule of this.deps.rules.list()) {
      const result = evaluateRule(rule, {
        now,
        timezone: this.deps.config.appTimezone,
        summary,
        tickMinutes,
      });
      if (!result.shouldFire) continue;

      const rendered = renderNotification(rule, summary);
      const record = this.deps.notifications.create({
        ruleId: rule.id,
        title: rendered.title,
        body: rendered.body,
        channels: rule.channels,
      });
      fired.push(record);
      this.deps.rules.setLastFiredAt(rule.id, now.toISOString());

      try {
        await this.deps.dispatcher.dispatch(record);
        this.deps.notifications.markSent(record.id);
        record.status = 'sent';
        record.sentAt = now.toISOString();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.deps.notifications.markFailed(record.id, message);
        record.status = 'failed';
        record.error = message;
      }
    }
    return fired;
  }

  private async ensureFreshTokens(
    account: ConnectedAccount,
    provider: HealthDataProvider,
    tokens: OAuthTokens,
  ): Promise<OAuthTokens> {
    if (!tokens.expiresAt || Date.parse(tokens.expiresAt) > Date.now() + 60_000) {
      return tokens;
    }
    if (!tokens.refreshToken) {
      this.deps.accounts.setStatus(account.id, 'expired');
      throw new Error(`Tokens expired for ${account.provider} and no refresh token is available`);
    }
    const refreshed = await provider.refreshAccessToken(tokens.refreshToken);
    const merged: OAuthTokens = { ...tokens, ...refreshed };
    this.deps.accounts.upsert(account.provider, merged, account.displayName);
    return merged;
  }
}
