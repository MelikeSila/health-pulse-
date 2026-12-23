import type { AppConfig } from './config.js';
import type { TokenCipher } from './crypto.js';
import type {
  AccountRepository,
  DailySummaryRepository,
  NotificationRepository,
  RulesRepository,
} from './db/repositories.js';
import type { NotificationDispatcher } from './notifications/dispatcher.js';
import type { ProviderRegistry } from './providers/registry.js';
import type { SchedulerEngine } from './scheduler/engine.js';

export interface AppContext {
  config: AppConfig;
  cipher: TokenCipher;
  accounts: AccountRepository;
  summaries: DailySummaryRepository;
  rules: RulesRepository;
  notifications: NotificationRepository;
  providers: ProviderRegistry;
  dispatcher: NotificationDispatcher;
  scheduler: SchedulerEngine;
}
